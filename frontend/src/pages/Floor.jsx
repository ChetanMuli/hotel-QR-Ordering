import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { api, openFile, money, errMsg } from '../api.js';
import { useAuth, useToast } from '../store.js';
import { useSocket } from '../socket.js';
import { Modal, STATE_STYLE, Field, VegDot } from '../ui.jsx';

function useFloor() {
  const token = useAuth(s => s.accessToken);
  const push = useToast(s => s.push);
  const [tables, setTables] = useState([]);
  const [counters, setCounters] = useState(null);
  const [pending, setPending] = useState([]);
  const [offline, setOffline] = useState(false);

  const load = useCallback(async () => {
    if (!useAuth.getState().accessToken) return;
    try {
      const [t, c, p] = await Promise.all([
        api('/api/staff/tables'),
        api('/api/staff/counters'),
        api('/api/staff/pending'),
      ]);
      setTables(t); setCounters(c); setPending(p); setOffline(false);
    } catch (e) {
      if (!e.status) setOffline(true);
      else push(errMsg(e), 'error');
    }
  }, []);

  useEffect(() => { load(); const id = setInterval(load, 20000); return () => clearInterval(id); }, [load]);
  useSocket({ token }, () => { load(); }, load);
  return { tables, counters, pending, offline, load };
}

const Offline = () => <div className="bg-pend text-white text-center text-sm py-1.5">Offline — reconnecting…</div>;

export function Manager() {
  const { tables, counters, pending, offline, load } = useFloor();
  const user = useAuth(s => s.user);
  const perms = user?.permissions || {};
  const [open, setOpen] = useState(null);
  const [view, setView] = useState('floor');
  const [floor, setFloor] = useState('ALL');
  const [area, setArea] = useState('ALL');
  const [audit, setAudit] = useState([]);
  const [staffAct, setStaffAct] = useState([]);

  useEffect(() => {
    if (view === 'audit') api('/api/staff/audit').then(setAudit).catch(() => {});
    if (view === 'staff') api('/api/staff/staff-activity').then(setStaffAct).catch(() => {});
  }, [view]);

  const C = counters || {};
  const floors = ['ALL', ...new Set(tables.map(t => t.floor || 'Ground Floor'))];
  const floorFiltered = tables.filter(t => floor === 'ALL' || (t.floor || 'Ground Floor') === floor);
  const areas = ['ALL', ...new Set(floorFiltered.map(t => t.area || 'Main Hall'))];
  const filteredTables = floorFiltered.filter(t => area === 'ALL' || (t.area || 'Main Hall') === area);
  const groupKeys = [...new Set(filteredTables.map(t => `${t.floor || 'Ground Floor'} · ${t.area || 'Main Hall'}`))];
  const grouped = groupKeys.map(k => [k, filteredTables.filter(t => `${t.floor || 'Ground Floor'} · ${t.area || 'Main Hall'}` === k)]);

  const tabs = [
    ['floor', 'Floor map'],
    ['pending', `Pending (${pending.length})`],
    ...((perms.view_reports || perms.manage_staff || user?.role === 'CASHIER') ? [['staff', 'Staff Activity']] : []),
    ...((perms.void_reopen_transfer || perms.view_reports) ? [['audit', 'Audit log']] : []),
  ];

  return (
    <div>
      {offline && <Offline />}
      <div className="p-3 md:p-5 space-y-3 md:space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
          {[
            ['Today sales', money(C.todaySales)],
            ['Cash / Online', `${money(C.cash)} / ${money(C.online + C.card)}`],
            ['Open tables', `${C.openTables ?? 0}/${C.totalTables ?? 0}`],
            ['Pending amount', money(C.pendingAmount), C.pendingBills > 0],
          ].map(([l, v, warn]) => (
            <div key={l} className={`card !p-2.5 sm:!p-4 ${warn ? 'ring-2 ring-pend' : ''}`}>
              <div className="text-[11px] sm:text-xs text-slate-500">{l}</div>
              <div className="font-heading text-base sm:text-xl font-bold text-ink truncate">{v}</div>
            </div>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {tabs.map(([k, l]) => (
              <button key={k} className={`btn !min-h-[36px] !py-1.5 !px-3 text-xs whitespace-nowrap ${view === k ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setView(k)}>{l}</button>
            ))}
          </div>
          {(perms.manage_tables_qr || perms.view_reports || perms.settings_access || user?.role === 'SUPER_ADMIN') && (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              {(perms.manage_tables_qr || user?.role === 'SUPER_ADMIN') && (
                <Link to={user?.role === 'SUPER_ADMIN' ? '/super/hotel/tables' : '/tables'} className="btn btn-ghost !min-h-[34px] !py-1 !px-2.5 text-xs whitespace-nowrap">🏢 + Floor / QR</Link>
              )}
              {(perms.settings_access || perms.billing_payments || user?.role === 'SUPER_ADMIN') && (
                <Link to={user?.role === 'SUPER_ADMIN' ? '/super/hotel/bank' : '/bank'} className="btn btn-ghost !min-h-[34px] !py-1 !px-2.5 text-xs whitespace-nowrap">🏦 Bank &amp; UPI</Link>
              )}
              {(perms.view_reports || user?.role === 'SUPER_ADMIN') && (
                <Link to={user?.role === 'SUPER_ADMIN' ? '/super/hotel/reports' : '/reports'} className="btn btn-ghost !min-h-[34px] !py-1 !px-2.5 text-xs whitespace-nowrap">📊 Reports</Link>
              )}
            </div>
          )}
        </div>

        {view === 'floor' && <>
          {/* Mobile compact dropdown filters so tables are visible immediately */}
          <div className="sm:hidden grid grid-cols-2 gap-2">
            <select
              className="input !min-h-[38px] !py-1.5 text-xs font-semibold"
              value={floor}
              onChange={e => { setFloor(e.target.value); setArea('ALL'); }}
            >
              {floors.map(fl => (
                <option key={fl} value={fl}>{fl === 'ALL' ? `🏢 All Floors (${tables.length})` : `🏢 ${fl}`}</option>
              ))}
            </select>
            <select
              className="input !min-h-[38px] !py-1.5 text-xs font-semibold"
              value={area}
              onChange={e => setArea(e.target.value)}
            >
              {areas.map(a => (
                <option key={a} value={a}>{a === 'ALL' ? `📍 All Areas (${floorFiltered.length})` : `📍 ${a}`}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="hidden sm:block space-y-1.5">
              {tables.length > 0 && (
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {floors.map(fl => (
                    <button key={fl} className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border ${floor === fl ? 'bg-brand text-white border-brand' : 'bg-white border-slate-200'}`} onClick={() => { setFloor(fl); setArea('ALL'); }}>
                      {fl === 'ALL' ? `🏢 All Floors (${tables.length})` : `🏢 ${fl}`}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                {areas.map(a => (
                  <button key={a} className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap border ${area === a ? 'bg-ink text-white border-ink' : 'bg-white border-slate-200'}`} onClick={() => setArea(a)}>
                    {a === 'ALL' ? `All Areas (${floorFiltered.length})` : a}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-2 sm:gap-3 text-[11px] sm:text-xs flex-wrap">
              {[
                ['AVAILABLE', 'Free', 'bg-emerald-500'],
                ['OCCUPIED', 'Busy', 'bg-orange-400'],
                ['BILL_PENDING', 'Bill', 'bg-red-500'],
                ['DISABLED', 'Off', 'bg-slate-400'],
              ].map(([k, l, dot]) => (
                <span key={k} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600 font-medium">
                  <i className={`w-2 h-2 rounded-full ${dot}`} />{l}
                </span>
              ))}
            </div>
          </div>
          {grouped.map(([areaName, areaTables]) => (
            <div key={areaName} className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">{areaName}</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
                {areaTables.map(t => <Tile key={t.id} t={t} onClick={() => setOpen(t.id)} />)}
              </div>
            </div>
          ))}
          {!tables.length && <div className="card text-center py-8 text-slate-500">No tables configured yet. Go to Tables &amp; QR to create tables.</div>}
        </>}

        {view === 'pending' && (
          <div className="card overflow-x-auto">
            <table className="w-full zebra">
              <thead><tr><th className="th">Table</th><th className="th">Area</th><th className="th">Bill</th><th className="th">Due</th><th className="th">Waiting</th><th /></tr></thead>
              <tbody>
                {pending.map(p => (
                  <tr key={p.billId} className={p.alert ? 'bg-red-50' : ''}>
                    <td className="td font-semibold">T{p.tableNumber}</td>
                    <td className="td text-xs text-slate-500">{p.tableArea || 'Main Hall'}</td>
                    <td className="td">{p.billNumber}</td>
                    <td className="td">{money(p.due)}</td>
                    <td className={`td ${p.alert ? 'text-pend font-bold' : ''}`}>{p.waitingMinutes} min {p.alert && '⚠'}</td>
                    <td className="td"><button className="btn btn-ghost !py-1" onClick={() => setOpen(p.tableId)}>Open</button></td>
                  </tr>
                ))}
                {!pending.length && <tr><td className="td text-slate-400" colSpan={6}>No pending bills 🎉</td></tr>}
              </tbody>
            </table>
          </div>
        )}

        {view === 'staff' && (
          <div className="card overflow-x-auto">
            <h3 className="font-heading font-semibold mb-2">Today&apos;s Staff Activity &amp; Collections</h3>
            <table className="w-full zebra">
              <thead><tr><th className="th">Staff</th><th className="th">Role</th><th className="th">Status</th><th className="th">Orders Taken</th><th className="th">Payments Settled</th><th className="th">Amount Collected</th></tr></thead>
              <tbody>
                {staffAct.map(s => (
                  <tr key={s.id}>
                    <td className="td font-medium">{s.name}</td>
                    <td className="td"><span className="px-2 py-0.5 rounded bg-slate-100 text-xs font-medium">{s.role}</span></td>
                    <td className="td">{s.is_active ? '🟢 Active' : '⚪ Disabled'}</td>
                    <td className="td">{s.ordersToday}</td>
                    <td className="td">{s.paymentsToday}</td>
                    <td className="td font-semibold">{money(s.collectedToday)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {view === 'audit' && (
          <div className="card overflow-x-auto">
            <table className="w-full zebra text-sm">
              <thead><tr><th className="th">Time</th><th className="th">User</th><th className="th">Action</th><th className="th">Details</th><th className="th">Reason</th></tr></thead>
              <tbody>
                {audit.map(a => (
                  <tr key={a.id}>
                    <td className="td whitespace-nowrap">{new Date(a.createdAt).toLocaleString()}</td>
                    <td className="td">{a.userName || 'system'}</td>
                    <td className="td font-medium">{a.action}</td>
                    <td className="td text-xs text-slate-500 max-w-xs truncate">{a.after_json || a.before_json}</td>
                    <td className="td">{a.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {open && <TableDrawer tableId={open} onClose={() => { setOpen(null); load(); }} />}
    </div>
  );
}

const DOT_CLR = { AVAILABLE: 'bg-emerald-500', OCCUPIED: 'bg-orange-500', BILL_PENDING: 'bg-red-500', DISABLED: 'bg-slate-400' };

function Tile({ t, onClick }) {
  return (
    <button
      onClick={onClick}
      disabled={t.state === 'DISABLED'}
      className={`rounded-2xl p-3.5 text-left shadow-card min-h-[120px] relative transition hover:shadow-md flex flex-col justify-between ${STATE_STYLE[t.state]} ${t.alert ? 'ring-2 ring-red-400 animate-pulse' : ''}`}
    >
      <div className="flex items-start justify-between gap-1">
        <div>
          <div className="font-heading text-xl font-bold leading-tight">T{t.number}</div>
          <div className="text-[11px] opacity-75 mt-0.5 truncate">{t.floor || 'Ground Floor'} · {t.area || 'Main Hall'}</div>
        </div>
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/80 border border-black/5">
          <i className={`w-1.5 h-1.5 rounded-full ${DOT_CLR[t.state] || 'bg-slate-400'}`} />
          {t.state === 'AVAILABLE' ? 'Free' : t.state === 'OCCUPIED' ? 'Busy' : t.state === 'BILL_PENDING' ? 'Bill' : 'Off'}
        </span>
      </div>

      {t.openCalls > 0 && <span className="absolute bottom-2.5 right-2.5 text-base">🔔</span>}

      <div className="pt-2">
        {t.sessionId ? (
          <div className="font-heading font-bold text-base">{money(t.amountDue)}</div>
        ) : (
          <div className="text-xs opacity-60">Tap to take order</div>
        )}
        {t.waitingMinutes != null && <div className="text-[11px] font-medium opacity-80">⏱ waiting {t.waitingMinutes}m</div>}
      </div>
    </button>
  );
}

export function Cashier() {
  const { tables, counters, offline, load } = useFloor();
  const [open, setOpen] = useState(null);
  const [bankInfo, setBankInfo] = useState(null);
  useEffect(() => { api('/api/owner/settings').then(setBankInfo).catch(() => {}); }, []);

  return (
    <div>
      {offline && <Offline />}
      <div className="p-3 md:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="font-heading text-xl font-semibold">Billing · pending {money(counters?.pendingAmount)} · today {money(counters?.todaySales)}</h1>
          <div className="flex flex-wrap gap-2">
            <Link to="/bank" className="btn btn-ghost text-xs">🏦 Bank &amp; UPI</Link>
            <Link to="/tables" className="btn btn-ghost text-xs">🏢 Floors &amp; Tables</Link>
            <Link to="/reports" className="btn btn-ghost text-xs">📊 Reports</Link>
          </div>
        </div>
        {bankInfo && (
          <div className={`rounded-xl border px-3.5 py-2 text-xs flex flex-wrap items-center justify-between gap-2 ${bankInfo.upi_id ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
            <div>
              <b>🏦 Settlement Account:</b>{' '}
              {bankInfo.upi_id
                ? <>UPI <b>{bankInfo.upi_id}</b>{bankInfo.bank_name ? ` · ${bankInfo.bank_name}${bankInfo.bank_account_number ? ` (••••${bankInfo.bank_account_number.slice(-4)})` : ''}` : ''}</>
                : 'No Hotel UPI ID / Bank configured yet — online bill QR payments need UPI ID.'}
            </div>
            <Link to="/bank" className="font-semibold underline">Configure Bank / UPI →</Link>
          </div>
        )}
        <div className="card overflow-x-auto">
          <table className="w-full zebra">
            <thead><tr><th className="th">Table</th><th className="th">Floor &amp; Area</th><th className="th">Status</th><th className="th">Running total</th><th className="th">Due</th><th className="th">Waiting</th><th /></tr></thead>
            <tbody>
              {tables.filter(t => t.state !== 'DISABLED').map(t => (
                <tr key={t.id}>
                  <td className="td font-semibold">T{t.number}</td>
                  <td className="td text-xs text-slate-500">{t.floor || 'Ground Floor'} · {t.area || 'Main Hall'}</td>
                  <td className="td"><span className={`px-2 py-0.5 rounded-full text-xs ${STATE_STYLE[t.state]}`}>{t.state.replace('_', ' ')}</span></td>
                  <td className="td">{t.sessionId ? money(t.running) : '—'}</td>
                  <td className="td">{t.sessionId ? money(t.amountDue) : '—'}</td>
                  <td className="td">{t.waitingMinutes != null ? `${t.waitingMinutes} min` : ''}</td>
                  <td className="td"><button className="btn btn-ghost !py-1" onClick={() => setOpen(t.id)}>{t.sessionId ? 'Open' : 'Take Order'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {open && <TableDrawer tableId={open} onClose={() => { setOpen(null); load(); }} />}
    </div>
  );
}

export function TableDrawer({ tableId, onClose }) {
  const user = useAuth(s => s.user);
  const perms = user?.permissions || {};
  const canMgr = user?.role === 'SUPER_ADMIN' || !!perms.void_reopen_transfer;
  const canBill = user?.role === 'SUPER_ADMIN' || !!perms.billing_payments;
  const canOrder = user?.role === 'SUPER_ADMIN' || !!perms.take_orders || !!perms.floor_view;
  const push = useToast(s => s.push);
  const token = useAuth(s => s.accessToken);
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [disc, setDisc] = useState('');
  const [tip, setTip] = useState('');
  const [mode, setMode] = useState('CASH');
  const [amt, setAmt] = useState('');
  const [recv, setRecv] = useState('');
  const [ref, setRef] = useState('');
  const [menu, setMenu] = useState(false);
  const [sub, setSub] = useState(null);
  const [qr, setQr] = useState(null);
  const [change, setChange] = useState(null);

  const load = useCallback(() => api(`/api/staff/tables/${tableId}`).then(setD).catch(e => push(errMsg(e), 'error')), [tableId]);
  useEffect(() => { load(); }, [load]);
  useSocket({ token }, (ev, p) => { if (!p.tableId || p.tableId === tableId) load(); }, load);
  const bill = d?.bill && d.bill.status === 'PENDING' ? d.bill : null;
  const balance = bill ? +(bill.total - bill.paid_amount).toFixed(2) : 0;
  useEffect(() => { if (bill) setAmt(String(balance)); }, [bill?.id, balance]);

  const run = async (fn, ok) => { setBusy(true); try { const r = await fn(); if (ok) push(ok, 'ok'); await load(); return r; } catch (e) { push(errMsg(e), 'error'); } finally { setBusy(false); } };
  const P = (path, body, method = 'POST') => api(path, { method, body });
  const cancelItem = i => {
    const reason = i.status === 'NEW' ? prompt('Reason (optional)') : prompt('Reason for cancelling (required)');
    if (reason === null || (i.status !== 'NEW' && !reason)) return;
    run(() => P(`/api/staff/order-items/${i.id}/cancel`, { reason: reason || undefined }), 'Item cancelled');
  };
  const pay = async () => {
    const r = await run(() => P(`/api/staff/bills/${bill.id}/payments`, { mode, amount: +amt, received: mode === 'CASH' ? +(recv || amt) : undefined, reference: ref || undefined }));
    if (r) { if (r.change > 0) setChange(r.change); if (r.closed) { push('Paid — table released ✓', 'ok'); if (!(r.change > 0)) onClose(); } setRef(''); setRecv(''); }
  };
  const showQr = async () => { const r = await run(() => P(`/api/staff/bills/${bill.id}/online-link`)); if (r) setQr({ ...r, img: await QRCode.toDataURL(r.url, { width: 260, margin: 1 }) }); };
  useEffect(() => { if (!qr || !bill) return; const id = setInterval(() => api(`/api/staff/bills/${bill.id}/sync`, { method: 'POST' }).catch(() => {}), 8000); return () => clearInterval(id); }, [qr, bill?.id]);

  if (!d) return null;
  const pv = d.preview;
  const guestUrl = d.table.qr_token ? `${window.location.origin}/t/${d.table.slug}/${d.table.qr_token}` : null;

  return (
    <Modal title={`Table ${d.table.number} · ${d.table.floor || 'Ground Floor'} · ${d.table.area || 'Main Hall'} · ${d.table.state.replace('_', ' ')}`} onClose={onClose} wide>
      {guestUrl && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 rounded-xl px-3 py-2 mb-3 text-xs">
          <span className="text-slate-500 truncate">Customer QR URL: <b className="text-ink">/t/{d.table.slug}/{d.table.qr_token.slice(0, 10)}…</b></span>
          <div className="flex gap-2">
            <button className="btn btn-ghost !py-1 !min-h-[32px] text-xs" onClick={() => { navigator.clipboard?.writeText(guestUrl); push('QR link copied', 'ok'); }}>Copy QR Link</button>
            <a href={guestUrl} target="_blank" rel="noreferrer" className="btn btn-ghost !py-1 !min-h-[32px] text-xs">Open Customer Menu</a>
          </div>
        </div>
      )}

      {change != null && (
        <div className="rounded-xl bg-green-50 p-4 text-center mb-3">
          <div className="text-sm">Return change</div>
          <div className="font-heading text-3xl font-bold text-free">{money(change)}</div>
          <button className="btn btn-primary mt-3" onClick={onClose}>Done</button>
        </div>
      )}

      {!d.session ? (
        <div className="py-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-slate-500">No active session on this table.</p>
          {canOrder && <button className="btn btn-primary" onClick={() => setMenu(true)}>+ Take Order (Captain Menu)</button>}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="font-semibold">Orders</h4>
              {d.session.status === 'OPEN' && canOrder && <button className="btn btn-ghost !py-1.5" onClick={() => setMenu(true)}>+ Add order</button>}
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {d.orders.map(o => (
                <div key={o.id} className="rounded-xl border p-2">
                  <div className="text-xs text-slate-400">#{o.id} · {o.source} · {new Date(o.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                  {o.notes && <div className="text-xs text-amber-700 mt-0.5">Note: {o.notes}</div>}
                  {o.items.map(i => (
                    <div key={i.id} className={`flex items-start gap-2 text-sm py-1 ${i.status === 'CANCELLED' ? 'line-through text-slate-400' : ''}`}>
                      <div className="flex-1 min-w-0">
                        <div>{i.qty}× {i.name}</div>
                        {i.options?.length > 0 && <div className="text-[11px] text-slate-400">{i.options.map(x => x.name).join(', ')}</div>}
                        {i.notes && <div className="text-[11px] text-amber-600">“{i.notes}”</div>}
                      </div>
                      <span className="text-[11px] px-1.5 rounded bg-slate-100">{i.status}</span>
                      <span className="w-14 text-right">{money(i.line_total)}</span>
                      {i.status !== 'CANCELLED' && d.session.status === 'OPEN' && <button className="text-pend px-1" onClick={() => cancelItem(i)}>✕</button>}
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <h4 className="font-semibold mt-3 mb-1">Timeline</h4>
            <ul className="text-xs text-slate-500 space-y-0.5 max-h-28 overflow-y-auto">
              {d.timeline.map((x, i) => <li key={i}>{new Date(x.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {x.text}</li>)}
            </ul>
          </div>

          <div className="space-y-3">
            {canBill && (!bill ? (
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="flex justify-between text-sm"><span>Subtotal</span><span>{money(pv.subtotal)}</span></div>
                <div className="flex justify-between text-sm"><span>Tax + service</span><span>{money(pv.tax + pv.service_charge)}</span></div>
                <div className="flex justify-between font-semibold"><span>Estimated total</span><span>{money(pv.total)}</span></div>
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <Field label="Discount (₹)"><input className="input" inputMode="decimal" value={disc} onChange={e => setDisc(e.target.value)} /></Field>
                  <Field label="Tip (₹)"><input className="input" inputMode="decimal" value={tip} onChange={e => setTip(e.target.value)} /></Field>
                </div>
                <button className="btn btn-primary w-full" disabled={busy || d.session.status !== 'OPEN' || !pv.subtotal} onClick={() => run(() => P(`/api/staff/tables/${tableId}/bill`, { discount: +disc || 0, tip: +tip || 0 }), 'Bill generated')}>Generate bill</button>
              </div>
            ) : (
              <>
                <div className="rounded-xl bg-slate-50 p-3 text-sm space-y-0.5">
                  <div className="font-semibold">{bill.bill_number} · v{bill.version}</div>
                  <R l="Subtotal" v={bill.subtotal} />
                  {bill.discount > 0 && <R l="Discount" v={-bill.discount} />}
                  {bill.service_charge > 0 && <R l="Service" v={bill.service_charge} />}
                  <R l="Tax" v={bill.tax} />
                  {bill.tip > 0 && <R l="Tip" v={bill.tip} />}
                  <R l="Total" v={bill.total} b />
                  <R l="Paid" v={bill.paid_amount} />
                  <R l="Balance" v={balance} b />
                  <div className="flex gap-2 pt-2">
                    <input className="input" placeholder="Discount ₹" inputMode="decimal" value={disc} onChange={e => setDisc(e.target.value)} />
                    <button className="btn btn-ghost" disabled={busy || !disc} onClick={() => run(() => P(`/api/staff/bills/${bill.id}`, { discount: +disc }, 'PATCH'), 'Discount updated')}>Apply</button>
                  </div>
                </div>

                <div className="rounded-xl border p-3">
                  <div className="flex gap-2 mb-2">
                    {['CASH', 'ONLINE', 'CARD'].map(m => (
                      <button key={m} className={`btn flex-1 !py-2 ${mode === m ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setMode(m)}>
                        {m === 'ONLINE' ? 'UPI/Online' : m}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Amount"><input className="input" inputMode="decimal" value={amt} onChange={e => setAmt(e.target.value)} /></Field>
                    {mode === 'CASH'
                      ? <Field label="Cash received"><input className="input" inputMode="decimal" value={recv} onChange={e => setRecv(e.target.value)} placeholder={amt} /></Field>
                      : <Field label="Txn reference"><input className="input" value={ref} onChange={e => setRef(e.target.value)} /></Field>}
                  </div>
                  {mode === 'CASH' && +recv > +amt && <p className="text-sm text-free mb-2">Change: {money(+recv - +amt)}</p>}
                  <button className="btn btn-green w-full" disabled={busy || !+amt || (mode !== 'CASH' && !ref)} onClick={pay}>Confirm payment</button>
                  <button className="btn btn-ghost w-full mt-2" disabled={busy} onClick={showQr}>Show payment QR (exact {money(balance)})</button>
                  {qr && (
                    <div className="text-center mt-3 p-3 rounded-xl bg-slate-50">
                      <img src={qr.img} alt="pay" className="mx-auto rounded-xl border bg-white p-1" />
                      <p className="text-xs text-slate-600 mt-1.5 font-medium">{money(qr.amount)} {qr.upiId ? `→ ${qr.upiId}` : ''}</p>
                      <p className="text-[11px] text-slate-500">{qr.directUpi ? 'Customer scans with PhonePe / GPay / UPI, then confirm Online above.' : 'Confirms automatically on webhook'}</p>
                      {qr.url.includes('/mock-pay/') && (
                        <button className="btn btn-ghost mt-2" onClick={() => run(() => P('/api/dev/mock-pay', { providerOrderId: qr.providerOrderId }), 'DEV: simulated')}>
                          Simulate payment (dev)
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex gap-2 flex-wrap">
                  <button className="btn btn-ghost" onClick={() => openFile(`/api/staff/bills/${bill.id}/pdf`)}>🖨 Print bill</button>
                  {canMgr && <button className="btn btn-ghost" onClick={() => { const reason = prompt('Reason to reopen bill'); if (reason) run(() => P(`/api/staff/bills/${bill.id}/reopen`, { reason }), 'Bill reopened'); }}>Reopen bill</button>}
                </div>
              </>
            ))}

            {canMgr && d.session && (
              <div className="flex gap-2 flex-wrap">
                <button className="btn btn-ghost" onClick={() => setSub('transfer')}>Transfer table</button>
                <button className="btn btn-ghost" onClick={() => setSub('merge')}>Merge table</button>
              </div>
            )}
            {(canMgr || canBill) && d.session && (
              <button
                className="btn btn-danger w-full"
                disabled={busy}
                onClick={() => {
                  const reason = prompt(`Clear & release Table ${d.table.number} back to AVAILABLE? Enter reason (e.g. Guest walked out, Test order):`);
                  if (reason && reason.trim().length >= 2) {
                    run(() => P(`/api/staff/tables/${tableId}/release`, { reason: reason.trim() }), `Table ${d.table.number} released ✓`).then(r => r && onClose());
                  }
                }}
              >
                Clear / Release Table (Make Available)
              </button>
            )}
          </div>
        </div>
      )}

      {menu && <OrderPicker tableId={tableId} tableLabel={`Table ${d.table.number} (${d.table.area || 'Main Hall'})`} onClose={() => { setMenu(false); load(); }} />}
      {sub && <TablePick mode={sub} from={tableId} onClose={() => { setSub(null); onClose(); }} />}
    </Modal>
  );
}

const R = ({ l, v, b }) => <div className={`flex justify-between ${b ? 'font-semibold' : ''}`}><span>{l}</span><span>{money(v)}</span></div>;

function OrderPicker({ tableId, tableLabel, onClose }) {
  const push = useToast(s => s.push);
  const [menu, setMenu] = useState([]);
  const [catId, setCatId] = useState(null);
  const [vf, setVf] = useState('all'); // all | veg | nonveg | bar
  const [lines, setLines] = useState([]);
  const [orderNotes, setOrderNotes] = useState('');
  const [pick, setPick] = useState(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');

  useEffect(() => {
    api('/api/staff/menu').then(setMenu).catch(e => push(errMsg(e), 'error'));
  }, []);

  const visibleCats = menu.filter(c => vf !== 'bar' || c.station === 'BAR');
  const filteredItems = visibleCats
    .filter(c => !catId || c.id === catId)
    .flatMap(c => c.items.map(i => ({ ...i, categoryName: c.name, station: c.station })))
    .filter(i =>
      (vf === 'all' || vf === 'bar' || (vf === 'veg' && !!i.is_veg) || (vf === 'nonveg' && !i.is_veg)) &&
      (!q || i.name.toLowerCase().includes(q.toLowerCase()))
    );

  const total = lines.reduce((a, l) => a + l.qty * l.unit, 0);
  const qtyFor = id => lines.filter(l => l.item.id === id).reduce((s, l) => s + l.qty, 0);

  const quickAdd = item => {
    if (item.options?.length) { setPick(item); return; }
    setLines(ls => {
      const idx = ls.findIndex(x => x.item.id === item.id && !x.opts.length && !x.notes);
      if (idx >= 0) return ls.map((x, i) => i === idx ? { ...x, qty: x.qty + 1 } : x);
      return [...ls, { key: Math.random(), item, opts: [], qty: 1, notes: '', unit: item.price }];
    });
  };

  const quickMinus = id => {
    setLines(ls => {
      const idx = [...ls].reverse().findIndex(x => x.item.id === id);
      if (idx < 0) return ls;
      const real = ls.length - 1 - idx;
      return ls.map((x, i) => i === real ? { ...x, qty: x.qty - 1 } : x).filter(x => x.qty > 0);
    });
  };

  const addConfigured = (item, opts, qty, notes) => {
    const unit = item.price + opts.reduce((a, o) => a + o.price_delta, 0);
    setLines(ls => [...ls, { key: Math.random(), item, opts, qty, notes, unit }]);
    setPick(null);
  };

  const send = async () => {
    setBusy(true);
    try {
      await api(`/api/staff/tables/${tableId}/orders`, {
        method: 'POST',
        body: {
          items: lines.map(l => ({ menuItemId: l.item.id, qty: l.qty, optionIds: l.opts.map(o => o.id), notes: l.notes || undefined })),
          notes: orderNotes || undefined,
        },
      });
      push('Order sent to kitchen/bar ✓', 'ok');
      onClose();
    } catch (e) {
      push(errMsg(e), 'error');
      setBusy(false);
    }
  };

  return (
    <Modal title={`Take Order · ${tableLabel || ''}`} onClose={onClose} wide>
      <div className="space-y-2 mb-3">
        <input className="input" placeholder="Search dishes or drinks…" value={q} onChange={e => setQ(e.target.value)} />
        <div className="flex gap-1.5 overflow-x-auto">
          {[['all', 'All'], ['veg', '🟢 Veg'], ['nonveg', '🔴 Non-Veg'], ['bar', '🍸 Bar']].map(([k, l]) => (
            <button key={k} type="button" onClick={() => { setVf(k); if (k === 'bar' || k === 'all') setCatId(null); }} className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap border ${vf === k ? 'bg-ink text-white border-ink' : 'bg-white border-slate-200'}`}>
              {l}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          <button type="button" onClick={() => setCatId(null)} className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap ${!catId ? 'bg-brand text-white' : 'bg-slate-100 text-ink'}`}>All Categories</button>
          {visibleCats.map(c => (
            <button key={c.id} type="button" onClick={() => setCatId(c.id)} className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap ${catId === c.id ? 'bg-brand text-white' : 'bg-slate-100 text-ink'}`}>
              {c.station === 'BAR' ? '🍸 ' : ''}{c.name}
            </button>
          ))}
        </div>
      </div>

      <div className="max-h-64 overflow-y-auto divide-y">
        {filteredItems.map(i => {
          const qty = qtyFor(i.id);
          return (
            <div key={i.id} className={`flex items-center gap-2.5 py-2 ${!i.is_available ? 'opacity-40' : ''}`}>
              {i.image_url && <img src={i.image_url} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" />}
              <VegDot veg={i.is_veg} />
              <div className="flex-1 min-w-0 text-sm">
                <div className="font-medium truncate">{i.name}</div>
                <div className="text-[11px] text-slate-400">
                  {i.categoryName}{i.options?.length > 0 ? ` · ${i.options.map(o => o.name).join(' / ')}` : ''}
                </div>
              </div>
              <span className="text-sm font-semibold w-14 text-right">{money(i.price)}</span>
              {qty > 0 ? (
                <div className="inline-flex items-center rounded-lg bg-brand text-white text-xs">
                  <button type="button" onClick={() => quickMinus(i.id)} className="px-2.5 py-1.5 font-bold">−</button>
                  <span className="px-1.5 font-bold">{qty}</span>
                  <button type="button" disabled={!i.is_available} onClick={() => quickAdd(i)} className="px-2.5 py-1.5 font-bold">+</button>
                </div>
              ) : (
                <button type="button" className="btn btn-primary !py-1.5 !px-3 !min-h-[34px] text-xs" disabled={!i.is_available} onClick={() => quickAdd(i)}>+ Add</button>
              )}
            </div>
          );
        })}
        {!filteredItems.length && <p className="text-center text-sm text-slate-400 py-6">No items match filter</p>}
      </div>

      {lines.length > 0 && (
        <div className="mt-3 bg-slate-50 rounded-xl p-2.5 max-h-36 overflow-y-auto space-y-1.5">
          {lines.map(l => (
            <div key={l.key} className="flex items-center justify-between text-xs gap-2">
              <span className="flex-1">{l.qty}× {l.item.name}{l.opts.length ? ` (${l.opts.map(o => o.name).join(', ')})` : ''}{l.notes ? ` — “${l.notes}”` : ''}</span>
              <button type="button" className="px-2 py-0.5 rounded bg-white border" onClick={() => setLines(ls => ls.map(x => x.key === l.key ? { ...x, qty: x.qty - 1 } : x).filter(x => x.qty > 0))}>−</button>
              <button type="button" className="px-2 py-0.5 rounded bg-white border" onClick={() => setLines(ls => ls.map(x => x.key === l.key ? { ...x, qty: x.qty + 1 } : x))}>+</button>
              <span className="w-14 text-right font-semibold">{money(l.qty * l.unit)}</span>
            </div>
          ))}
        </div>
      )}

      <input className="input mt-3" placeholder="Kitchen / Bar order note (optional)" value={orderNotes} onChange={e => setOrderNotes(e.target.value)} />
      <button className="btn btn-primary w-full mt-3" disabled={busy || !lines.length} onClick={send}>Send to Kitchen / Bar · {money(total)}</button>
      {pick && <StaffItemModal item={pick} onClose={() => setPick(null)} onAdd={addConfigured} />}
    </Modal>
  );
}

function StaffItemModal({ item, onClose, onAdd }) {
  const variants = item.options.filter(o => o.type === 'VARIANT');
  const addons = item.options.filter(o => o.type === 'ADDON');
  const [variant, setVariant] = useState(variants.length ? (variants.find(v => v.price_delta === 0) || variants[0]).id : null);
  const [adds, setAdds] = useState([]);
  const [qty, setQty] = useState(1);
  const [notes, setNotes] = useState('');
  const chosen = [...variants.filter(v => v.id === variant), ...addons.filter(a => adds.includes(a.id))];
  const unit = item.price + chosen.reduce((a, o) => a + o.price_delta, 0);
  return (
    <Modal title={item.name} onClose={onClose}>
      {variants.length > 0 && <div className="mb-3">{variants.map(v => <label key={v.id} className="flex items-center justify-between py-2 border-b"><span><input type="radio" className="mr-2" checked={variant === v.id} onChange={() => setVariant(v.id)} />{v.name}</span><span className="text-sm font-medium">{money(item.price + v.price_delta)}</span></label>)}</div>}
      {addons.length > 0 && <div className="mb-3">{addons.map(a => <label key={a.id} className="flex items-center justify-between py-2 border-b"><span><input type="checkbox" className="mr-2" checked={adds.includes(a.id)} onChange={e => setAdds(x => e.target.checked ? [...x, a.id] : x.filter(i => i !== a.id))} />{a.name}</span><span className="text-sm text-slate-500">+{money(a.price_delta)}</span></label>)}</div>}
      <input className="input mb-3" placeholder="Special notes" maxLength={200} value={notes} onChange={e => setNotes(e.target.value)} />
      <div className="flex items-center gap-3">
        <button className="btn btn-ghost !px-4" onClick={() => setQty(q => Math.max(1, q - 1))}>−</button>
        <span className="font-semibold w-6 text-center">{qty}</span>
        <button className="btn btn-ghost !px-4" onClick={() => setQty(q => q + 1)}>+</button>
        <button className="btn btn-primary flex-1" onClick={() => onAdd(item, chosen, qty, notes)}>Add · {money(unit * qty)}</button>
      </div>
    </Modal>
  );
}

function TablePick({ mode, from, onClose }) {
  const push = useToast(s => s.push);
  const [tables, setTables] = useState([]);
  const [to, setTo] = useState('');
  useEffect(() => {
    api('/api/staff/tables').then(t => setTables(t.filter(x => x.id !== from && (mode === 'transfer' ? x.state === 'AVAILABLE' : x.state === 'OCCUPIED')))).catch(e => push(errMsg(e), 'error'));
  }, []);
  const go = async () => {
    try {
      await api(`/api/staff/tables/${from}/${mode}`, { method: 'POST', body: mode === 'transfer' ? { toTableId: +to } : { intoTableId: +to } });
      push('Done', 'ok');
      onClose();
    } catch (e) { push(errMsg(e), 'error'); }
  };
  return (
    <Modal title={mode === 'transfer' ? 'Transfer to a free table' : 'Merge into table'} onClose={() => onClose()}>
      <select className="input mb-3" value={to} onChange={e => setTo(e.target.value)}>
        <option value="">Select table</option>
        {tables.map(t => <option key={t.id} value={t.id}>Table {t.number} ({t.area || 'Main Hall'})</option>)}
      </select>
      {mode === 'merge' && <p className="text-xs text-slate-500 mb-3">Both tables must have no generated bill (reopen first).</p>}
      <button className="btn btn-primary w-full" disabled={!to} onClick={go}>Confirm</button>
    </Modal>
  );
}
