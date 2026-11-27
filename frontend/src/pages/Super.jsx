import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, money, errMsg } from '../api.js';
import { useAuth, useToast } from '../store.js';
import { Modal, Field } from '../ui.jsx';
import { MenuAdmin, TablesAdmin, StaffAdmin, SettingsAdmin, Reports } from './Owner.jsx';
import { Manager } from './Floor.jsx';

const toast = (m, k = 'ok') => useToast.getState().push(m, k);
const STATUS_CLR = { ACTIVE: 'bg-green-100 text-green-700', GRACE: 'bg-amber-100 text-amber-700', EXPIRED: 'bg-red-100 text-red-700', SUSPENDED: 'bg-slate-200 text-slate-700' };

export default function Super({ section = 'overview' }) {
  const [stats, setStats] = useState(null);
  const [hotels, setHotels] = useState([]);
  const [plans, setPlans] = useState([]);
  const [pays, setPays] = useState([]);
  const [create, setCreate] = useState(null);
  const [planEdit, setPlanEdit] = useState(null);
  const superHotelId = useAuth(s => s.superHotelId);
  const setSuperHotelId = useAuth(s => s.setSuperHotelId);
  const nav = useNavigate();

  const load = useCallback(async () => {
    try {
      const [s, h, p, pp] = await Promise.all([api('/api/admin/stats'), api('/api/admin/hotels'), api('/api/admin/plans'), api('/api/admin/payments')]);
      setStats(s); setHotels(h); setPlans(p); setPays(pp);
    } catch (e) { toast(errMsg(e), 'error'); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const managing = hotels.find(h => h.id === superHotelId) || null;
  const openHotelWorkspace = (h, target = '/super/hotel/menu') => {
    setSuperHotelId(h.id);
    nav(target);
  };

  const sub = async (id, body, ok) => {
    try { await api(`/api/admin/hotels/${id}/subscription`, { method: 'POST', body }); toast(ok); load(); }
    catch (e) { toast(errMsg(e), 'error'); }
  };

  if (section.startsWith('hotel-')) {
    if (!managing) {
      return (
        <div className="p-4 md:p-6">
          <div className="card max-w-lg mx-auto text-center space-y-3 py-8">
            <div className="text-3xl">🏨</div>
            <h2 className="font-heading text-lg font-semibold">Select a Hotel to Manage</h2>
            <p className="text-sm text-slate-500">Pick a hotel from the sidebar or Hotels list to manage its Menu, Tables &amp; QR, Staff Permissions, Floor, or Reports.</p>
            <button className="btn btn-primary" onClick={() => nav('/super/hotels')}>Go to Hotels List</button>
          </div>
        </div>
      );
    }
    return (
      <div className="p-3 md:p-5 space-y-4">
        <div className="card flex flex-wrap items-center justify-between gap-2 !py-3">
          <div>
            <div className="text-xs text-slate-500">Managing Hotel</div>
            <div className="font-heading font-bold text-lg">{managing.name} <span className="text-xs font-normal text-slate-400">/{managing.slug} · {managing.plan}</span></div>
          </div>
          <button className="btn btn-ghost !py-1.5 text-xs" onClick={() => { setSuperHotelId(null); nav('/super/hotels'); }}>Exit Hotel View</button>
        </div>
        {section === 'hotel-menu' && <MenuAdmin key={managing.id} />}
        {section === 'hotel-tables' && <TablesAdmin key={managing.id} hotelOverride={managing} />}
        {section === 'hotel-staff' && <StaffAdmin key={managing.id} hotelOverride={managing} />}
        {section === 'hotel-floor' && <Manager key={managing.id} />}
        {section === 'hotel-reports' && <Reports key={managing.id} />}
        {section === 'hotel-settings' && <SettingsAdmin key={managing.id} />}
      </div>
    );
  }

  return (
    <div className="p-3 md:p-5 space-y-4">
      {(section === 'overview' || section === 'hotels') && stats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            ['Hotels', `${stats.activeHotels}/${stats.hotels} active`],
            ['Platform sales (GMV)', money(stats.platformGMV)],
            ['Paid bills', stats.paidBills],
            ['Subscription revenue (30d)', money(stats.subscriptionRevenue30d)],
          ].map(([l, v]) => <div key={l} className="card"><div className="text-xs text-slate-500">{l}</div><div className="font-heading text-xl font-semibold">{v}</div></div>)}
        </div>
      )}

      {(section === 'overview' || section === 'hotels') && (
        <div className="card overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="font-heading font-semibold">All Hotels &amp; Subscriptions</h3>
              <p className="text-xs text-slate-500">Click &ldquo;Manage Hotel&rdquo; to edit any hotel&apos;s Menu, Tables &amp; QR, Staff Permissions, Floor &amp; Reports.</p>
            </div>
            <button className="btn btn-primary" onClick={() => setCreate({ name: '', slug: '', plan_id: plans[0]?.id, months: 1, owner_name: '', owner_email: '', owner_password: '', amount_paid: 0, initial_tables: 5, table_area: 'Main Hall', has_bar: true, seed_bar_menu: true, brand_color: '#EA580C' })}>+ New hotel</button>
          </div>
          <table className="w-full zebra">
            <thead><tr><th className="th">Hotel</th><th className="th">Bar</th><th className="th">Plan</th><th className="th">Ends</th><th className="th">Status</th><th className="th">Tables</th><th className="th">Sales</th><th /></tr></thead>
            <tbody>
              {hotels.map(h => (
                <tr key={h.id}>
                  <td className="td font-medium">{h.name}<div className="text-xs text-slate-400">/{h.slug}</div></td>
                  <td className="td">
                    <button
                      className={`px-2 py-0.5 rounded-full text-xs font-medium ${h.has_bar ? 'bg-purple-100 text-purple-700' : 'bg-slate-100 text-slate-500'}`}
                      onClick={async () => { try { await api(`/api/admin/hotels/${h.id}`, { method: 'PATCH', body: { has_bar: !h.has_bar } }); toast('Updated'); load(); } catch (e) { toast(errMsg(e), 'error'); } }}
                    >
                      {h.has_bar ? '🍸 Yes' : 'No'}
                    </button>
                  </td>
                  <td className="td">
                    <select className="input !min-h-[36px] !py-1" value={h.plan_id || ''} onChange={e => sub(h.id, { action: 'change_plan', plan_id: +e.target.value }, 'Plan changed')}>
                      {plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </td>
                  <td className="td whitespace-nowrap">{h.end_date && new Date(h.end_date).toISOString().slice(0, 10)}</td>
                  <td className="td"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_CLR[h.effectiveStatus]}`}>{h.effectiveStatus}</span></td>
                  <td className="td">{h.tables}</td>
                  <td className="td">{money(h.revenue)}</td>
                  <td className="td whitespace-nowrap space-x-1">
                    <button className="btn btn-primary !py-1 !px-2.5 !min-h-[34px] text-xs" onClick={() => openHotelWorkspace(h)}>⚙ Manage Hotel</button>
                    <button className="btn btn-ghost !py-1 !min-h-[34px] text-xs" onClick={() => sub(h.id, { action: 'renew', months: 1 }, 'Renewed +1 month')}>Renew</button>
                    <button className="btn btn-ghost !py-1 !min-h-[34px] text-xs" onClick={() => sub(h.id, { action: 'extend', days: 7 }, 'Extended +7 days')}>+7d</button>
                    {h.effectiveStatus === 'SUSPENDED'
                      ? <button className="btn btn-green !py-1 !min-h-[34px] text-xs" onClick={() => sub(h.id, { action: 'unsuspend' }, 'Enabled')}>Enable</button>
                      : <button className="btn btn-ghost !py-1 !min-h-[34px] text-xs text-pend" onClick={() => confirm(`Suspend ${h.name}?`) && sub(h.id, { action: 'suspend' }, 'Suspended')}>Suspend</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(section === 'overview' || section === 'plans') && (
        <div className="card overflow-x-auto">
          <h3 className="font-heading font-semibold mb-2">Subscription Plans</h3>
          <table className="w-full zebra">
            <thead><tr><th className="th">Plan</th><th className="th">Price/mo</th><th className="th">Max tables</th><th className="th">Max staff</th><th className="th">Online pay</th><th className="th">Multi-lang</th><th /></tr></thead>
            <tbody>
              {plans.map(p => (
                <tr key={p.id}>
                  <td className="td font-semibold">{p.name}</td>
                  <td className="td">{money(p.price_monthly)}</td>
                  <td className="td">{p.max_tables}</td>
                  <td className="td">{p.max_staff}</td>
                  <td className="td">{p.online_payments ? '✅' : '—'}</td>
                  <td className="td">{p.multi_language ? '✅' : '—'}</td>
                  <td className="td"><button className="btn btn-ghost !py-1" onClick={() => setPlanEdit({ ...p, online_payments: !!p.online_payments, multi_language: !!p.multi_language, reports: !!p.reports })}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(section === 'overview' || section === 'payments') && (
        <div className="card overflow-x-auto">
          <h3 className="font-heading font-semibold mb-2">Subscription payments</h3>
          <table className="w-full zebra">
            <thead><tr><th className="th">Date</th><th className="th">Hotel</th><th className="th">Amount</th><th className="th">Months</th><th className="th">Note</th></tr></thead>
            <tbody>{pays.map(p => <tr key={p.id}><td className="td">{new Date(p.paid_at).toLocaleDateString()}</td><td className="td">{p.hotel}</td><td className="td">{money(p.amount)}</td><td className="td">{p.months}</td><td className="td">{p.note}</td></tr>)}</tbody>
          </table>
        </div>
      )}

      {create && (
        <Modal title="Create hotel" onClose={() => setCreate(null)}>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2"><Field label="Hotel name"><input className="input" value={create.name} onChange={e => setCreate({ ...create, name: e.target.value })} /></Field></div>
            <Field label="Brand color"><input className="input !p-1" type="color" value={create.brand_color} onChange={e => setCreate({ ...create, brand_color: e.target.value })} /></Field>
          </div>
          <Field label="URL slug (optional)"><input className="input" value={create.slug} onChange={e => setCreate({ ...create, slug: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Plan"><select className="input" value={create.plan_id} onChange={e => setCreate({ ...create, plan_id: +e.target.value })}>{plans.map(p => <option key={p.id} value={p.id}>{p.name} · {money(p.price_monthly)}/mo</option>)}</select></Field>
            <Field label="Months"><input className="input" type="number" min="1" value={create.months} onChange={e => setCreate({ ...create, months: +e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Initial tables"><input className="input" type="number" min="0" max="50" value={create.initial_tables} onChange={e => setCreate({ ...create, initial_tables: +e.target.value })} /></Field>
            <Field label="Default table area"><input className="input" value={create.table_area} onChange={e => setCreate({ ...create, table_area: e.target.value })} /></Field>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 mb-3 space-y-1.5 text-sm">
            <label className="flex items-center gap-2 font-medium cursor-pointer"><input type="checkbox" checked={create.has_bar} onChange={e => setCreate({ ...create, has_bar: e.target.checked })} /> Enable Bar / Drinks section</label>
            {create.has_bar && <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer"><input type="checkbox" checked={create.seed_bar_menu} onChange={e => setCreate({ ...create, seed_bar_menu: e.target.checked })} /> Auto-create starter Bar &amp; Drinks menu</label>}
          </div>
          <Field label="Owner name"><input className="input" value={create.owner_name} onChange={e => setCreate({ ...create, owner_name: e.target.value })} /></Field>
          <Field label="Owner email"><input className="input" type="email" value={create.owner_email} onChange={e => setCreate({ ...create, owner_email: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Owner password (8+)"><input className="input" type="password" value={create.owner_password} onChange={e => setCreate({ ...create, owner_password: e.target.value })} /></Field>
            <Field label="Amount received (₹)"><input className="input" type="number" value={create.amount_paid} onChange={e => setCreate({ ...create, amount_paid: +e.target.value })} /></Field>
          </div>
          <button className="btn btn-primary w-full" onClick={async () => { try { await api('/api/admin/hotels', { method: 'POST', body: { ...create, slug: create.slug || undefined } }); toast('Hotel created'); setCreate(null); load(); } catch (e) { toast(errMsg(e), 'error'); } }}>Create</button>
        </Modal>
      )}

      {planEdit && (
        <Modal title={`Edit ${planEdit.name} Plan`} onClose={() => setPlanEdit(null)}>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Price (₹/mo)"><input className="input" type="number" value={planEdit.price_monthly} onChange={e => setPlanEdit({ ...planEdit, price_monthly: +e.target.value })} /></Field>
            <Field label="Max tables"><input className="input" type="number" min="1" value={planEdit.max_tables} onChange={e => setPlanEdit({ ...planEdit, max_tables: +e.target.value })} /></Field>
            <Field label="Max staff"><input className="input" type="number" min="1" value={planEdit.max_staff} onChange={e => setPlanEdit({ ...planEdit, max_staff: +e.target.value })} /></Field>
          </div>
          <div className="flex gap-4 mb-3 text-sm">
            <label><input type="checkbox" checked={planEdit.online_payments} onChange={e => setPlanEdit({ ...planEdit, online_payments: e.target.checked })} /> Online payments</label>
            <label><input type="checkbox" checked={planEdit.multi_language} onChange={e => setPlanEdit({ ...planEdit, multi_language: e.target.checked })} /> Multi-language</label>
            <label><input type="checkbox" checked={planEdit.reports} onChange={e => setPlanEdit({ ...planEdit, reports: e.target.checked })} /> Reports</label>
          </div>
          <button className="btn btn-primary w-full" onClick={async () => { try { await api(`/api/admin/plans/${planEdit.id}`, { method: 'PUT', body: planEdit }); toast('Plan updated'); setPlanEdit(null); load(); } catch (e) { toast(errMsg(e), 'error'); } }}>Save plan</button>
        </Modal>
      )}
    </div>
  );
}
