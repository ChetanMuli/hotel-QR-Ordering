import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, openFile, errMsg } from '../api.js';
import { useAuth, useToast } from '../store.js';
import { useSocket, beep } from '../socket.js';
import { mins, Modal } from '../ui.jsx';
import { IconKitchen, IconWine, IconBell, IconClock, IconPrint, IconDownload } from '../Icons.jsx';

const NEXT_BY_STATION = {
  KITCHEN: { NEW: ['PREPARING', 'Start Cooking'], PREPARING: ['READY', 'Mark Ready'], READY: ['SERVED', 'Serve ✓'] },
  BAR: { NEW: ['PREPARING', 'Start Mixing'], PREPARING: ['READY', 'Drink Ready'], READY: ['SERVED', 'Serve ✓'] },
};
const CLR = {
  NEW: 'border-l-blue-500 bg-blue-50/40',
  PREPARING: 'border-l-amber-500 bg-amber-50/40',
  READY: 'border-l-emerald-500 bg-emerald-50/40',
};
const STATUS_PILL = {
  NEW: 'bg-blue-50 text-blue-700 border border-blue-200',
  PREPARING: 'bg-amber-50 text-amber-700 border border-amber-200',
  READY: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
};
const HIST_CLR = {
  SERVED: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  CANCELLED: 'bg-red-50 text-red-600 border border-red-200 line-through',
};

export default function Kitchen({ fixedStation = null }) {
  const token = useAuth(s => s.accessToken);
  const hotel = useAuth(s => s.hotel);
  const user = useAuth(s => s.user);
  const isReadOnly = user?.role === 'MANAGER';
  const push = useToast(s => s.push);

  const lockedStation = user?.role === 'BAR' || (user?.permissions?.bar_access && !user?.permissions?.kitchen_access)
    ? 'BAR'
    : user?.role === 'KITCHEN' || (user?.permissions?.kitchen_access && !user?.permissions?.bar_access)
    ? 'KITCHEN'
    : fixedStation;

  const todayIso = new Date().toISOString().slice(0, 10);
  const [view, setView] = useState('live'); // live | history
  const [orders, setOrders] = useState([]);
  const [historyData, setHistoryData] = useState({ orders: [], summary: {} });
  const [station, setStation] = useState(lockedStation || 'KITCHEN');
  const effectiveStation = lockedStation || station;
  const isBar = effectiveStation === 'BAR';
  const NEXT = NEXT_BY_STATION[isBar ? 'BAR' : 'KITCHEN'];
  const [statusFilter, setStatusFilter] = useState('ALL'); // ALL | NEW | PREPARING | READY
  const [q, setQ] = useState('');
  const [rangePreset, setRangePreset] = useState('24h'); // 24h | today | 7d | 30d | custom
  const [from, setFrom] = useState(todayIso);
  const [to, setTo] = useState(todayIso);
  const [sound, setSound] = useState(false);
  const [, tick] = useState(0);
  const [stock, setStock] = useState(null);
  const [kot, setKot] = useState(null);

  const applyPreset = p => {
    setRangePreset(p);
    const now = new Date();
    const iso = d => d.toISOString().slice(0, 10);
    if (p === 'today') { setFrom(iso(now)); setTo(iso(now)); }
    else if (p === '7d') { setFrom(iso(new Date(now - 6 * 864e5))); setTo(iso(now)); }
    else if (p === '30d') { setFrom(iso(new Date(now - 29 * 864e5))); setTo(iso(now)); }
  };

  const historyQs = useMemo(() => {
    const p = new URLSearchParams();
    if (effectiveStation) p.set('station', effectiveStation);
    if (rangePreset !== '24h' && from && to) { p.set('from', from); p.set('to', to); }
    const str = p.toString();
    return str ? '?' + str : '';
  }, [effectiveStation, rangePreset, from, to]);

  const load = useCallback(() => {
    if (!useAuth.getState().accessToken) return;
    if (view === 'live') {
      const qs = effectiveStation ? `?station=${effectiveStation}` : '';
      api('/api/staff/kitchen/orders' + qs).then(setOrders).catch(e => push(errMsg(e), 'error'));
    } else {
      api('/api/staff/kitchen/history' + historyQs)
        .then(d => setHistoryData(Array.isArray(d) ? { orders: d, summary: {} } : d))
        .catch(e => push(errMsg(e), 'error'));
    }
  }, [effectiveStation, view, historyQs]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { window.scrollTo(0, 0); }, [view, fixedStation]);
  useEffect(() => { const id = setInterval(() => tick(x => x + 1), 30000); return () => clearInterval(id); }, []);
  useSocket({ token }, (ev) => {
    if (ev === 'order.created' && sound) beep(3);
    if (['order.created', 'order.status_changed', 'table.state_changed', 'session.closed'].includes(ev)) load();
  }, load);

  const setItem = async (id, status) => { try { await api(`/api/staff/order-items/${id}/status`, { method: 'PATCH', body: { status } }); load(); } catch (e) { push(errMsg(e), 'error'); } };
  const setAll = async (o, status) => { try { await api(`/api/staff/orders/${o.orderId}/status`, { method: 'PATCH', body: { status, station: effectiveStation || undefined } }); load(); } catch (e) { push(errMsg(e), 'error'); } };
  const openStock = async () => {
    try {
      const cats = await api('/api/staff/menu');
      setStock(cats.filter(c => !effectiveStation || c.station === effectiveStation).flatMap(c => c.items));
    } catch (e) { push(errMsg(e), 'error'); }
  };
  const toggle = async i => { try { await api(`/api/staff/menu-items/${i.id}/availability`, { method: 'POST', body: { available: !i.is_available } }); setStock(s => s.map(x => x.id === i.id ? { ...x, is_available: x.is_available ? 0 : 1 } : x)); } catch (e) { push(errMsg(e), 'error'); } };

  const allLiveItems = orders.flatMap(o => o.items);
  const counts = {
    ALL: orders.length,
    NEW: allLiveItems.filter(i => i.status === 'NEW').length,
    PREPARING: allLiveItems.filter(i => i.status === 'PREPARING').length,
    READY: allLiveItems.filter(i => i.status === 'READY').length,
  };

  const visibleOrders = useMemo(() => {
    const t = q.trim().toLowerCase();
    return orders.filter(o => {
      if (statusFilter !== 'ALL' && !o.items.some(i => i.status === statusFilter)) return false;
      if (!t) return true;
      return (
        String(o.tableNumber).toLowerCase().includes(t) ||
        (o.tableFloor || '').toLowerCase().includes(t) ||
        (o.tableArea || '').toLowerCase().includes(t) ||
        o.items.some(i => i.name.toLowerCase().includes(t))
      );
    });
  }, [orders, q, statusFilter]);

  // Live Dish Batch Summary for Chefs ("What needs to be cooked right now")
  const dishSummary = useMemo(() => {
    const map = new Map();
    for (const o of orders) {
      for (const i of o.items) {
        if (i.status === 'NEW' || i.status === 'PREPARING') {
          const opts = i.options?.length ? ` (${i.options.map(x => x.name).join(', ')})` : '';
          const k = i.name + opts;
          map.set(k, (map.get(k) || 0) + i.qty);
        }
      }
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [orders]);

  const history = historyData.orders || [];
  const summary = historyData.summary || {};

  return (
    <div className="p-3 md:p-5 text-ink min-h-screen space-y-4">
      <div className="card flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 !py-3">
        <div className="sm:mr-auto min-w-0">
          <h1 className="font-heading text-lg sm:text-xl font-bold text-ink inline-flex items-center gap-2">
            {isBar ? <IconWine className="w-5 h-5 text-purple-600 shrink-0" /> : <IconKitchen className="w-5 h-5 text-brand shrink-0" />}
            <span className="truncate">{isBar ? 'Bar Counter KOT Display' : 'Kitchen KOT Display'}</span>
          </h1>
          <div className="text-xs text-slate-500">
            {view === 'live'
              ? `${visibleOrders.length} active ${isBar ? 'bar' : 'kitchen'} ticket(s)`
              : `${history.length} completed ${isBar ? 'bar' : 'kitchen'} order(s)`}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex rounded-xl bg-slate-100 p-1">
          {[['live', 'Live KOT'], ['history', 'History & Reports']].map(([k, l]) => (
            <button key={k} onClick={() => setView(k)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${view === k ? 'bg-white text-ink shadow-sm' : 'text-slate-500'}`}>
              {l}
            </button>
          ))}
        </div>

        {!lockedStation && (
          <div className="flex flex-wrap gap-1.5">
            {(hotel?.has_bar ? ['', 'KITCHEN', 'BAR'] : ['', 'KITCHEN']).map(s => (
              <button key={s} onClick={() => setStation(s)} className={`btn !min-h-[38px] !py-1.5 !px-3 text-xs ${station === s ? 'btn-primary' : 'btn-ghost'}`}>
                {s === 'BAR' ? 'Bar' : s === 'KITCHEN' ? 'Kitchen' : 'All Stations'}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 sm:flex gap-2">
          <button className={`btn !min-h-[38px] !py-1.5 !px-3 text-xs ${sound ? 'btn-green' : 'btn-ghost'}`} onClick={() => { setSound(s => !s); beep(1); }}>
            <IconBell className="w-3.5 h-3.5" />
            <span>{sound ? 'Sound On' : 'Enable Sound'}</span>
          </button>
          {!isReadOnly && (
            <button className="btn btn-ghost !min-h-[38px] !py-1.5 !px-3 text-xs" onClick={openStock}>Out of Stock</button>
          )}
        </div>
      </div>

      {isReadOnly && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs font-medium text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <span><b>Manager View-Only Mode:</b> You can monitor live kitchen/bar preparation status and generate history reports. Kitchen/Bar staff updates dish status.</span>
        </div>
      )}

      {view === 'live' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
              {[
                ['ALL', `All Active (${counts.ALL})`, 'bg-slate-800 text-white border-slate-800', 'bg-white text-slate-600 border-slate-200'],
                ['NEW', `New (${counts.NEW})`, 'bg-blue-600 text-white border-blue-600', 'bg-blue-50 text-blue-700 border-blue-200'],
                ['PREPARING', `Preparing (${counts.PREPARING})`, 'bg-amber-500 text-white border-amber-500', 'bg-amber-50 text-amber-700 border-amber-200'],
                ['READY', `Ready (${counts.READY})`, 'bg-emerald-600 text-white border-emerald-600', 'bg-emerald-50 text-emerald-700 border-emerald-200'],
              ].map(([k, lbl, onCls, offCls]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setStatusFilter(k)}
                  className={`px-3 py-1.5 rounded-full border transition ${statusFilter === k ? onCls : offCls}`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <input
              className="input !w-60 !min-h-[38px] !py-1.5 text-xs"
              placeholder="Search table, floor or dish…"
              value={q}
              onChange={e => setQ(e.target.value)}
            />
          </div>

          {dishSummary.length > 0 && (
            <div className={`card !py-2.5 !px-3.5 flex flex-wrap items-center gap-2 ${isBar ? 'bg-purple-50/50 border-purple-200/70' : 'bg-orange-50/50 border-orange-200/70'}`}>
              <span className={`text-[11px] font-bold uppercase tracking-wider shrink-0 ${isBar ? 'text-purple-900' : 'text-orange-900'}`}>
                {isBar ? 'Active Bar Queue:' : 'Active Prep Queue:'}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {dishSummary.map(([dish, qty]) => (
                  <span key={dish} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border text-xs font-medium text-ink shadow-sm ${isBar ? 'border-purple-200/80' : 'border-orange-200/80'}`}>
                    <b className={isBar ? 'text-purple-700' : 'text-brand'}>{qty}×</b> {dish}
                  </span>
                ))}
              </div>
            </div>
          )}

          {!visibleOrders.length && (
            <div className="card text-center py-16 space-y-2">
              {isBar ? <IconWine className="w-10 h-10 text-purple-300 mx-auto" /> : <IconKitchen className="w-10 h-10 text-slate-300 mx-auto" />}
              <div className="font-heading font-semibold text-base text-ink">{isBar ? 'No Pending Bar Orders' : 'No Pending Kitchen Orders'}</div>
              <p className="text-xs text-slate-500">New {isBar ? 'bar & drinks' : 'kitchen food'} orders will pop in automatically with live updates.</p>
            </div>
          )}

          <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
            {visibleOrders.map(o => {
              const readyCnt = o.items.filter(i => i.status === 'READY' || i.status === 'SERVED').length;
              const pct = o.items.length ? Math.round((readyCnt / o.items.length) * 100) : 0;
              const wait = mins(o.createdAt);
              const allReady = o.items.every(i => i.status === 'READY' || i.status === 'SERVED');
              const hasNew = o.items.some(i => i.status === 'NEW');
              return (
                <div key={o.orderId} className={`card !p-4 border-t-4 flex flex-col justify-between gap-3 ${wait > 15 ? 'border-t-red-500 ring-1 ring-red-200' : allReady ? 'border-t-emerald-500' : 'border-t-brand'}`}>
                  <div>
                    <div className="flex items-start justify-between mb-2">
                      <div>
                        <div className="font-heading text-2xl font-bold text-ink">Table {o.tableNumber}</div>
                        <div className="text-xs text-slate-500">
                          Order #{o.orderId}{o.tableFloor ? ` · ${o.tableFloor}` : ''}{o.tableArea ? ` · ${o.tableArea}` : ''}
                        </div>
                      </div>
                      <div className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold ${wait > 15 ? 'bg-red-600 text-white' : wait > 10 ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-slate-100 text-slate-700'}`}>
                        <IconClock className="w-3.5 h-3.5" />
                        <span>{wait > 15 ? `URGENT · ${wait}m` : `${wait} min`}</span>
                      </div>
                    </div>

                    <div className="mb-2.5">
                      <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                        <span>Prep progress</span>
                        <span>{readyCnt}/{o.items.length} ready</span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
                      </div>
                    </div>

                    {o.notes && <div className="rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium px-3 py-2 mb-2.5">Note: {o.notes}</div>}
                    <div className="space-y-2">
                      {o.items.map(i => (
                        <div key={i.id} className={`rounded-xl border border-slate-200/80 border-l-4 p-3 ${CLR[i.status]}`}>
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-base text-ink">
                                <span className="text-brand font-bold mr-1.5">{i.qty}×</span>{i.name}
                              </div>
                              {i.options.length > 0 && <div className="text-slate-500 text-xs">{i.options.map(x => x.name).join(', ')}</div>}
                              {i.notes && <div className="text-amber-700 text-xs mt-0.5">“{i.notes}”</div>}
                              <span className="inline-block text-[10px] font-semibold uppercase tracking-wide text-slate-400 mt-1">{i.station === 'BAR' ? 'Bar' : 'Kitchen'}</span>
                            </div>
                            {isReadOnly ? (
                              <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 ${STATUS_PILL[i.status] || 'bg-slate-100'}`}>
                                {i.status}
                              </span>
                            ) : (
                              <button
                                className={`btn !min-h-[38px] !py-1.5 !px-3.5 text-xs shrink-0 ${
                                  i.status === 'NEW' ? 'btn-primary' : i.status === 'PREPARING' ? 'bg-amber-500 text-white hover:bg-amber-600' : 'btn-green'
                                }`}
                                onClick={() => setItem(i.id, NEXT[i.status][0])}
                              >
                                {NEXT[i.status][1]}
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="flex gap-2 pt-2 border-t border-slate-100">
                    {!isReadOnly && (
                      allReady ? (
                        <button className="btn btn-green flex-1 !min-h-[38px] text-xs" onClick={() => setAll(o, 'SERVED')}>Bump / Serve All ✓</button>
                      ) : (
                        <>
                          {hasNew && <button className="btn btn-ghost flex-1 !min-h-[38px] text-xs" onClick={() => setAll(o, 'PREPARING')}>Start All</button>}
                          <button className="btn btn-green flex-1 !min-h-[38px] text-xs" onClick={() => setAll(o, 'READY')}>All Ready</button>
                        </>
                      )
                    )}
                    <button className={`btn btn-ghost !min-h-[38px] !px-3 text-xs ${isReadOnly ? 'w-full' : ''}`} onClick={() => { setKot(o); setTimeout(() => window.print(), 150); }}>
                      <IconPrint className="w-3.5 h-3.5" />
                      <span>KOT</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {view === 'history' && (
        <div className="space-y-4">
          <div className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-heading font-semibold text-base">{isBar ? 'Bar Counter History Report' : 'Kitchen History Report'}</h3>
                <p className="text-xs text-slate-500">Filter by timeframe and export {isBar ? 'Bar Counter' : 'Kitchen'} order history as CSV, Excel, or PDF.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-ghost !min-h-[36px] !py-1.5 text-xs" onClick={() => openFile('/api/staff/kitchen/report.csv' + historyQs, { download: isBar ? 'bar-report.csv' : 'kitchen-report.csv' })}><IconDownload className="w-3.5 h-3.5" /> CSV</button>
                <button className="btn btn-ghost !min-h-[36px] !py-1.5 text-xs" onClick={() => openFile('/api/staff/kitchen/report.xlsx' + historyQs, { download: isBar ? 'bar-report.xlsx' : 'kitchen-report.xlsx' })}><IconDownload className="w-3.5 h-3.5" /> Excel (.xlsx)</button>
                <button className="btn btn-primary !min-h-[36px] !py-1.5 text-xs" onClick={() => openFile('/api/staff/kitchen/report.pdf' + historyQs)}><IconPrint className="w-3.5 h-3.5" /> PDF Report</button>
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-2 bg-slate-50 p-2.5 rounded-xl">
              <div className="flex gap-1.5 flex-wrap">
                {[['24h', 'Last 24h'], ['today', 'Today'], ['7d', 'Last 7 Days'], ['30d', 'Last 30 Days'], ['custom', 'Custom Dates']].map(([k, l]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => applyPreset(k)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${rangePreset === k ? 'bg-ink text-white border-ink' : 'bg-white border-slate-200 text-slate-600'}`}
                  >
                    {l}
                  </button>
                ))}
              </div>
              {rangePreset !== '24h' && (
                <div className="flex flex-wrap gap-2 items-center ml-auto">
                  <input type="date" className="input !w-auto !min-h-[36px] !py-1 text-xs !bg-white" value={from} onChange={e => { setRangePreset('custom'); setFrom(e.target.value); }} />
                  <span className="text-xs text-slate-400">to</span>
                  <input type="date" className="input !w-auto !min-h-[36px] !py-1 text-xs !bg-white" value={to} onChange={e => { setRangePreset('custom'); setTo(e.target.value); }} />
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-200/70"><div className="text-[11px] text-slate-500">Total Orders</div><div className="font-heading font-bold text-lg">{summary.totalOrders ?? history.length}</div></div>
              <div className="rounded-xl bg-orange-50/70 p-2.5 border border-orange-200/70"><div className="text-[11px] text-orange-800">Total Line Items</div><div className="font-heading font-bold text-lg text-brand">{summary.totalItems ?? 0}</div></div>
              <div className="rounded-xl bg-emerald-50/70 p-2.5 border border-emerald-200/70"><div className="text-[11px] text-emerald-700">Served Qty</div><div className="font-heading font-bold text-lg text-emerald-800">{summary.servedQty ?? 0}</div></div>
              <div className="rounded-xl bg-red-50/70 p-2.5 border border-red-200/70"><div className="text-[11px] text-red-700">Cancelled Qty</div><div className="font-heading font-bold text-lg text-red-700">{summary.cancelledQty ?? 0}</div></div>
              <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-200/70 col-span-2 sm:col-span-1"><div className="text-[11px] text-slate-500">Kitchen / Bar Qty</div><div className="font-heading font-bold text-lg">{summary.kitchenItems ?? 0} / {summary.barItems ?? 0}</div></div>
            </div>
          </div>

          {!history.length && <div className="card text-center py-16 text-slate-400">No served or cancelled orders in this timeframe.</div>}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {history.map(o => (
              <div key={o.orderId} className="card space-y-2.5">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div>
                    <div className="font-heading text-lg font-bold text-ink">Table {o.tableNumber} <span className="text-xs font-normal text-slate-400">#{o.orderId}</span></div>
                    <div className="text-xs text-slate-500">{o.tableFloor || 'Ground Floor'}{o.tableArea ? ` · ${o.tableArea}` : ''}</div>
                  </div>
                  <div className="text-xs text-slate-400 text-right">
                    <div>{new Date(o.createdAt).toLocaleDateString()}</div>
                    <div>{new Date(o.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                  </div>
                </div>
                <div className="space-y-1.5">
                  {o.items.map(i => (
                    <div key={i.id} className="rounded-xl bg-slate-50 px-3 py-2 flex items-center justify-between gap-2 text-sm">
                      <div className="min-w-0">
                        <span className="font-bold mr-1.5">{i.qty}×</span>
                        <span className={i.status === 'CANCELLED' ? 'line-through text-slate-400' : 'text-ink'}>{i.name}</span>
                        {i.options.length > 0 && <span className="text-xs text-slate-400"> ({i.options.map(x => x.name).join(', ')})</span>}
                        {i.cancel_reason && <div className="text-xs text-red-600">Reason: {i.cancel_reason}</div>}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${HIST_CLR[i.status]}`}>{i.status}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {stock && !isReadOnly && (
        <Modal title="Quick Out-of-Stock Toggle" onClose={() => setStock(null)}>
          <div className="divide-y divide-slate-100">
            {stock.map(i => (
              <div key={i.id} className="flex items-center justify-between py-2.5 gap-2">
                <span className={`text-sm font-medium ${i.is_available ? 'text-ink' : 'line-through text-slate-400'}`}>{i.name}</span>
                <button className={`btn !min-h-[34px] !py-1 !px-3 text-xs ${i.is_available ? 'btn-ghost' : 'btn-danger'}`} onClick={() => toggle(i)}>
                  {i.is_available ? 'In Stock' : 'Out of Stock'}
                </button>
              </div>
            ))}
          </div>
        </Modal>
      )}
      {kot && (
        <div className="print-area hidden print:block p-4 font-mono text-black">
          <h2 className="text-xl font-bold">KOT · Table {kot.tableNumber}</h2>
          <p>{new Date(kot.createdAt).toLocaleString()}</p>
          <hr />
          {kot.items.map(i => <div key={i.id} className="text-lg">{i.qty} × {i.name} {i.options.map(o => `(${o.name})`).join(' ')} {i.notes ? `- ${i.notes}` : ''}</div>)}
        </div>
      )}
    </div>
  );
}
