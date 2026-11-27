import React, { useCallback, useEffect, useState } from 'react';
import { api, errMsg } from '../api.js';
import { useAuth, useToast } from '../store.js';
import { useSocket, beep } from '../socket.js';
import { mins, Modal } from '../ui.jsx';

const NEXT = { NEW: ['PREPARING', 'Start'], PREPARING: ['READY', 'Ready'], READY: ['SERVED', 'Served'] };
const CLR = { NEW: 'border-blue-500', PREPARING: 'border-amber-400', READY: 'border-green-500' };
const HIST_CLR = { SERVED: 'bg-green-900/50 text-green-300', CANCELLED: 'bg-red-900/50 text-red-300 line-through' };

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
    <div className="p-3 text-white min-h-screen">
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <h1 className="font-heading text-2xl font-semibold mr-auto">
          {station === 'BAR' ? '🍸 Bar Screen' : '🍳 Kitchen'} · {view === 'live' ? `${orders.length} active` : `${history.length} completed (24h)`}
        </h1>
        <div className="flex rounded-xl bg-slate-800 p-1">
          {[['live', 'Live Orders'], ['history', 'History (24h)']].map(([k, l]) => (
            <button key={k} onClick={() => setView(k)} className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${view === k ? 'bg-brand text-white' : 'text-slate-300'}`}>{l}</button>
          ))}
        </div>
        {(hotel?.has_bar ? ['', 'KITCHEN', 'BAR'] : ['', 'KITCHEN']).map(s => (
          <button key={s} onClick={() => setStation(s)} className={`btn ${station === s ? 'btn-primary' : 'bg-slate-700 text-white'}`}>
            {s === 'BAR' ? '🍸 BAR' : s === 'KITCHEN' ? '🍳 KITCHEN' : 'All'}
          </button>
        ))}
        <button className={`btn ${sound ? 'btn-green' : 'bg-slate-700 text-white'}`} onClick={() => { setSound(s => !s); beep(1); }}>{sound ? '🔔 Sound on' : '🔕 Enable sound'}</button>
        <button className="btn bg-slate-700 text-white" onClick={openStock}>Out of stock</button>
      </div>

      {view === 'live' && (
        <>
          <div className="flex gap-2 mb-4 text-xs font-semibold">
            <span className="px-3 py-1 rounded-full bg-blue-950 text-blue-300 border border-blue-800">New: {counts.NEW}</span>
            <span className="px-3 py-1 rounded-full bg-amber-950 text-amber-300 border border-amber-800">Preparing: {counts.PREPARING}</span>
            <span className="px-3 py-1 rounded-full bg-green-950 text-green-300 border border-green-800">Ready: {counts.READY}</span>
          </div>
          {!orders.length && <p className="text-slate-400 text-center py-20 text-xl">No pending orders</p>}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {orders.map(o => (
              <div key={o.orderId} className="bg-slate-800 rounded-2xl p-4 border-l-8 border-blue-500">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <div className="font-heading text-4xl font-bold">T{o.tableNumber}</div>
                    <div className="text-xs text-slate-400">#{o.orderId} {o.tableArea ? `· ${o.tableArea}` : ''}</div>
                  </div>
                  <div className={`text-lg font-semibold ${mins(o.createdAt) > 15 ? 'text-red-400' : mins(o.createdAt) > 10 ? 'text-amber-300' : 'text-slate-300'}`}>
                    {mins(o.createdAt)} min
                  </div>
                </div>
                {o.notes && <p className="text-amber-300 text-sm mb-2">📝 {o.notes}</p>}
                <div className="space-y-2">
                  {o.items.map(i => (
                    <div key={i.id} className={`rounded-xl bg-slate-900 p-3 border-l-4 ${CLR[i.status]}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-2xl font-bold mr-2">{i.qty}×</span>
                          <span className="text-xl">{i.name}</span>
                          {i.options.length > 0 && <div className="text-slate-400 text-sm">{i.options.map(x => x.name).join(', ')}</div>}
                          {i.notes && <div className="text-amber-300 text-sm">“{i.notes}”</div>}
                          <span className="text-xs text-slate-400">{i.station === 'BAR' ? '🍸 BAR' : '🍳 KITCHEN'}</span>
                        </div>
                        <button className={`btn ${i.status === 'NEW' ? 'btn-primary' : i.status === 'PREPARING' ? 'bg-amber-500 text-black' : 'btn-green'} !text-lg`} onClick={() => setItem(i.id, NEXT[i.status][0])}>
                          {NEXT[i.status][1]}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2 mt-3">
                  <button className="btn bg-slate-700 text-white flex-1" onClick={() => setAll(o, 'PREPARING')}>Start all</button>
                  <button className="btn btn-green flex-1" onClick={() => setAll(o, 'READY')}>All ready</button>
                  <button className="btn bg-slate-700 text-white" onClick={() => { setKot(o); setTimeout(() => window.print(), 150); }}>KOT</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {view === 'history' && (
        <>
          {!history.length && <p className="text-slate-400 text-center py-20 text-xl">No served/cancelled orders in the last 24 hours</p>}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {history.map(o => (
              <div key={o.orderId} className="bg-slate-800/80 rounded-2xl p-4 border border-slate-700">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <div className="font-heading text-2xl font-bold">T{o.tableNumber} <span className="text-sm font-normal text-slate-400">#{o.orderId}</span></div>
                    {o.tableArea && <div className="text-xs text-slate-400">{o.tableArea}</div>}
                  </div>
                  <div className="text-xs text-slate-400">{new Date(o.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                </div>
                <div className="space-y-1.5">
                  {o.items.map(i => (
                    <div key={i.id} className="rounded-xl bg-slate-900/90 px-3 py-2 flex items-center justify-between gap-2 text-sm">
                      <div>
                        <span className="font-bold mr-1.5">{i.qty}×</span>
                        <span className={i.status === 'CANCELLED' ? 'line-through text-slate-400' : ''}>{i.name}</span>
                        {i.options.length > 0 && <span className="text-xs text-slate-400"> ({i.options.map(x => x.name).join(', ')})</span>}
                        {i.cancel_reason && <div className="text-xs text-red-400">Reason: {i.cancel_reason}</div>}
                      </div>
                      <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${HIST_CLR[i.status]}`}>{i.status}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {stock && <div className="text-ink"><Modal title="Mark items out of stock" onClose={() => setStock(null)}>{stock.map(i => <div key={i.id} className="flex items-center justify-between py-2 border-b"><span className={i.is_available ? '' : 'line-through text-slate-400'}>{i.name}</span><button className={`btn ${i.is_available ? 'btn-ghost' : 'btn-danger'}`} onClick={() => toggle(i)}>{i.is_available ? 'Available' : 'Out of stock'}</button></div>)}</Modal></div>}
      {kot && <div className="print-area hidden print:block p-4 font-mono text-black"><h2 className="text-xl font-bold">KOT · Table {kot.tableNumber}</h2><p>{new Date(kot.createdAt).toLocaleString()}</p><hr />{kot.items.map(i => <div key={i.id} className="text-lg">{i.qty} × {i.name} {i.options.map(o => `(${o.name})`).join(' ')} {i.notes ? `- ${i.notes}` : ''}</div>)}</div>}
    </div>
  );
}
