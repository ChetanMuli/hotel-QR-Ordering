import React, { useCallback, useEffect, useState } from 'react';
import { api, errMsg } from '../api.js';
import { useAuth, useToast } from '../store.js';
import { useSocket, beep } from '../socket.js';
import { mins, Modal } from '../ui.jsx';

const NEXT = { NEW: ['PREPARING', 'Start'], PREPARING: ['READY', 'Ready'], READY: ['SERVED', 'Served'] };
const CLR = {
  NEW: 'border-l-blue-500 bg-blue-50/40',
  PREPARING: 'border-l-amber-500 bg-amber-50/40',
  READY: 'border-l-emerald-500 bg-emerald-50/40',
};
const HIST_CLR = {
  SERVED: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  CANCELLED: 'bg-red-50 text-red-600 border border-red-200 line-through',
};

export default function Kitchen() {
  const token = useAuth(s => s.accessToken);
  const hotel = useAuth(s => s.hotel);
  const push = useToast(s => s.push);
  const [view, setView] = useState('live'); // live | history
  const [orders, setOrders] = useState([]);
  const [history, setHistory] = useState([]);
  const [station, setStation] = useState('');
  const [sound, setSound] = useState(false);
  const [, tick] = useState(0);
  const [stock, setStock] = useState(null);
  const [kot, setKot] = useState(null);

  const load = useCallback(() => {
    if (!useAuth.getState().accessToken) return;
    const qs = station ? `?station=${station}` : '';
    if (view === 'live') {
      api('/api/staff/kitchen/orders' + qs).then(setOrders).catch(e => push(errMsg(e), 'error'));
    } else {
      api('/api/staff/kitchen/history' + qs).then(setHistory).catch(e => push(errMsg(e), 'error'));
    }
  }, [station, view]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { const id = setInterval(() => tick(x => x + 1), 30000); return () => clearInterval(id); }, []);
  useSocket({ token }, (ev) => {
    if (ev === 'order.created' && sound) beep(3);
    if (['order.created', 'order.status_changed', 'table.state_changed', 'session.closed'].includes(ev)) load();
  }, load);

  const setItem = async (id, status) => { try { await api(`/api/staff/order-items/${id}/status`, { method: 'PATCH', body: { status } }); load(); } catch (e) { push(errMsg(e), 'error'); } };
  const setAll = async (o, status) => { try { await api(`/api/staff/orders/${o.orderId}/status`, { method: 'PATCH', body: { status, station: station || undefined } }); load(); } catch (e) { push(errMsg(e), 'error'); } };
  const openStock = async () => { try { setStock((await api('/api/staff/menu')).flatMap(c => c.items)); } catch (e) { push(errMsg(e), 'error'); } };
  const toggle = async i => { try { await api(`/api/staff/menu-items/${i.id}/availability`, { method: 'POST', body: { available: !i.is_available } }); setStock(s => s.map(x => x.id === i.id ? { ...x, is_available: x.is_available ? 0 : 1 } : x)); } catch (e) { push(errMsg(e), 'error'); } };

  const allItems = orders.flatMap(o => o.items);
  const counts = {
    NEW: allItems.filter(i => i.status === 'NEW').length,
    PREPARING: allItems.filter(i => i.status === 'PREPARING').length,
    READY: allItems.filter(i => i.status === 'READY').length,
  };

  return (
    <div className="p-3 md:p-5 text-ink min-h-screen space-y-4">
      <div className="card flex flex-wrap items-center gap-2 !py-3">
        <div className="mr-auto">
          <h1 className="font-heading text-xl font-bold text-ink">
            {station === 'BAR' ? '🍸 Bar KOT Screen' : '🍳 Kitchen KOT Display'}
          </h1>
          <div className="text-xs text-slate-500">
            {view === 'live' ? `${orders.length} active ticket(s)` : `${history.length} completed (24h)`}
          </div>
        </div>

        <div className="flex rounded-xl bg-slate-100 p-1">
          {[['live', 'Live Orders'], ['history', 'History (24h)']].map(([k, l]) => (
            <button key={k} onClick={() => setView(k)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${view === k ? 'bg-white text-ink shadow-sm' : 'text-slate-500'}`}>
              {l}
            </button>
          ))}
        </div>

        <div className="flex gap-1.5">
          {(hotel?.has_bar ? ['', 'KITCHEN', 'BAR'] : ['', 'KITCHEN']).map(s => (
            <button key={s} onClick={() => setStation(s)} className={`btn !min-h-[38px] !py-1.5 !px-3 text-xs ${station === s ? 'btn-primary' : 'btn-ghost'}`}>
              {s === 'BAR' ? '🍸 Bar' : s === 'KITCHEN' ? '🍳 Kitchen' : 'All'}
            </button>
          ))}
        </div>

        <button className={`btn !min-h-[38px] !py-1.5 !px-3 text-xs ${sound ? 'btn-green' : 'btn-ghost'}`} onClick={() => { setSound(s => !s); beep(1); }}>
          {sound ? '🔔 Sound On' : '🔕 Enable Sound'}
        </button>
        <button className="btn btn-ghost !min-h-[38px] !py-1.5 !px-3 text-xs" onClick={openStock}>Out of Stock</button>
      </div>

      {view === 'live' && (
        <>
          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            <span className="px-3 py-1.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">● New: {counts.NEW}</span>
            <span className="px-3 py-1.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">● Preparing: {counts.PREPARING}</span>
            <span className="px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">● Ready: {counts.READY}</span>
          </div>

          {!orders.length && (
            <div className="card text-center py-16 space-y-2">
              <div className="text-4xl">👨‍🍳</div>
              <div className="font-heading font-semibold text-base text-ink">No Pending Kitchen Orders</div>
              <p className="text-xs text-slate-500">New table orders will pop in automatically with live status updates.</p>
            </div>
          )}

          <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
            {orders.map(o => (
              <div key={o.orderId} className="card !p-4 border-t-4 border-t-brand flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-start justify-between mb-2.5 pb-2 border-b border-slate-100">
                    <div>
                      <div className="font-heading text-2xl font-bold text-ink">Table {o.tableNumber}</div>
                      <div className="text-xs text-slate-500">Order #{o.orderId} {o.tableArea ? `· ${o.tableArea}` : ''}</div>
                    </div>
                    <div className={`px-2.5 py-1 rounded-lg text-xs font-bold ${mins(o.createdAt) > 15 ? 'bg-red-50 text-red-600 border border-red-200' : mins(o.createdAt) > 10 ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-slate-100 text-slate-700'}`}>
                      ⏱ {mins(o.createdAt)} min
                    </div>
                  </div>
                  {o.notes && <div className="rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium px-3 py-2 mb-2.5">📝 {o.notes}</div>}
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
                            <span className="inline-block text-[10px] font-semibold uppercase tracking-wide text-slate-400 mt-1">{i.station === 'BAR' ? '🍸 Bar' : '🍳 Kitchen'}</span>
                          </div>
                          <button
                            className={`btn !min-h-[38px] !py-1.5 !px-4 text-xs shrink-0 ${
                              i.status === 'NEW' ? 'btn-primary' : i.status === 'PREPARING' ? 'bg-amber-500 text-white hover:bg-amber-600' : 'btn-green'
                            }`}
                            onClick={() => setItem(i.id, NEXT[i.status][0])}
                          >
                            {NEXT[i.status][1]} →
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex gap-2 pt-2 border-t border-slate-100">
                  <button className="btn btn-ghost flex-1 !min-h-[36px] text-xs" onClick={() => setAll(o, 'PREPARING')}>Start All</button>
                  <button className="btn btn-green flex-1 !min-h-[36px] text-xs" onClick={() => setAll(o, 'READY')}>All Ready</button>
                  <button className="btn btn-ghost !min-h-[36px] !px-3 text-xs" onClick={() => { setKot(o); setTimeout(() => window.print(), 150); }}>🖨 KOT</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {view === 'history' && (
        <>
          {!history.length && <div className="card text-center py-16 text-slate-400">No served or cancelled orders in the last 24 hours.</div>}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {history.map(o => (
              <div key={o.orderId} className="card space-y-2.5">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div>
                    <div className="font-heading text-lg font-bold text-ink">Table {o.tableNumber} <span className="text-xs font-normal text-slate-400">#{o.orderId}</span></div>
                    {o.tableArea && <div className="text-xs text-slate-500">{o.tableArea}</div>}
                  </div>
                  <div className="text-xs text-slate-400">{new Date(o.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                </div>
                <div className="space-y-1.5">
                  {o.items.map(i => (
                    <div key={i.id} className="rounded-xl bg-slate-50 px-3 py-2 flex items-center justify-between gap-2 text-sm">
                      <div>
                        <span className="font-bold mr-1.5">{i.qty}×</span>
                        <span className={i.status === 'CANCELLED' ? 'line-through text-slate-400' : 'text-ink'}>{i.name}</span>
                        {i.options.length > 0 && <span className="text-xs text-slate-400"> ({i.options.map(x => x.name).join(', ')})</span>}
                        {i.cancel_reason && <div className="text-xs text-red-600">Reason: {i.cancel_reason}</div>}
                      </div>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${HIST_CLR[i.status]}`}>{i.status}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {stock && (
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
