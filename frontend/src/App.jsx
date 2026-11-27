import React, { useCallback, useEffect, useState } from 'react';
import { Routes, Route, Navigate, NavLink, useNavigate, useLocation, Outlet } from 'react-router-dom';
import { useAuth, useToast } from './store.js';
import { api } from './api.js';
import { useSocket, beep } from './socket.js';
import { Toasts } from './ui.jsx';
import Login from './pages/Login.jsx';
import Customer from './pages/Customer.jsx';
import Kitchen from './pages/Kitchen.jsx';
import { Manager, Cashier } from './pages/Floor.jsx';
import Owner, { SectionPage, MenuAdmin, TablesAdmin, StaffAdmin, BankAdmin, SettingsAdmin, Reports } from './pages/Owner.jsx';
import Super from './pages/Super.jsx';

const HOME = { OWNER: '/manager', MANAGER: '/manager', WAITER: '/manager', CASHIER: '/manager', KITCHEN: '/kitchen', SUPER_ADMIN: '/super' };

function navLinksFor(user) {
  if (!user || user.role === 'SUPER_ADMIN') return [];
  const p = user.permissions || {};
  const isOwner = user.role === 'OWNER';
  const links = [];
  if (isOwner || p.floor_view || p.take_orders) links.push(['/manager', user.role === 'WAITER' ? '🗺️ Tables & Orders' : '🗺️ Floor & Control']);
  if (isOwner || p.billing_payments) links.push(['/cashier', '💳 Billing Counter']);
  if (isOwner || p.kitchen_access) links.push(['/kitchen', '🍳 Kitchen & Bar']);
  if (isOwner || p.manage_tables_qr) links.push(['/tables', '📱 Tables & QR']);
  if (isOwner || p.manage_menu) links.push(['/menu', '🍽️ Menu & Import']);
  if (isOwner || p.manage_staff) links.push(['/staff', '👥 Staff & Roles']);
  if (isOwner || p.view_reports) links.push(['/reports', '📊 Reports & Export']);
  if (isOwner || p.settings_access || p.billing_payments) links.push(['/bank', '🏦 Bank & UPI']);
  if (isOwner || p.settings_access) links.push(['/settings', '⚙️ Hotel Settings']);
  return links;
}

const SUPER_LINKS = [
  ['/super', '📊 Platform Overview'],
  ['/super/hotels', '🏨 Hotels & Subscriptions'],
  ['/super/plans', '💎 Plans & Pricing'],
  ['/super/payments', '💰 Subscription Payments'],
];

const SUPER_HOTEL_LINKS = [
  ['/super/hotel/floor', '🗺️ Floor & Billing'],
  ['/super/hotel/tables', '📱 Floors, Tables & QR'],
  ['/super/hotel/menu', '🍽️ Menu & Import'],
  ['/super/hotel/bank', '🏦 Bank & UPI'],
  ['/super/hotel/staff', '👥 Staff & Permissions'],
  ['/super/hotel/reports', '📊 Reports & Export'],
  ['/super/hotel/settings', '⚙️ Hotel Settings'],
];

function StaffLayout() {
  const { user, accessToken, hotel, subscription, blocked, logout, setSession, superHotelId, setSuperHotelId } = useAuth();
  const push = useToast(s => s.push);
  const nav = useNavigate();
  const loc = useLocation();
  const [calls, setCalls] = useState([]);
  const [superHotels, setSuperHotels] = useState([]);

  useEffect(() => {
    if (user && accessToken) api('/api/auth/me').then(p => setSession({ ...p })).catch(() => {});
  }, [user?.id, accessToken]);

  useEffect(() => {
    if (user?.role === 'SUPER_ADMIN' && accessToken) {
      const fetchHotels = () => api('/api/admin/hotels').then(setSuperHotels).catch(() => {});
      fetchHotels();
      window.addEventListener('hotelqr:hotels-changed', fetchHotels);
      return () => window.removeEventListener('hotelqr:hotels-changed', fetchHotels);
    }
  }, [user?.role, accessToken, loc.pathname]);

  const loadCalls = useCallback(() => {
    if (!user || !accessToken || user.role === 'SUPER_ADMIN') return;
    api('/api/staff/waiter-calls').then(setCalls).catch(() => {});
  }, [user?.id, user?.role, accessToken]);

  useEffect(() => {
    loadCalls();
    const id = setInterval(loadCalls, 8000);
    return () => clearInterval(id);
  }, [loadCalls]);

  useSocket(accessToken && user?.role !== 'SUPER_ADMIN' ? { token: accessToken } : null, (ev, p) => {
    if (ev === 'waiter.called') {
      beep(2);
      const msg = p.type === 'CASH'
        ? `Table ${p.tableNumber}: CASH payment requested!`
        : p.type === 'UPI'
        ? `Table ${p.tableNumber}: Guest paid via UPI${p.reference ? ` (Ref: ${p.reference})` : ''} — verify!`
        : p.type === 'BILL'
        ? `Table ${p.tableNumber}: Bill requested`
        : `Table ${p.tableNumber}: Waiter called`;
      push(`🔔 ${msg}`, 'info');
      loadCalls();
    }
    if (ev === 'table.state_changed' || ev === 'session.closed') loadCalls();
  }, loadCalls);

  if (!user || !accessToken) return <Navigate to="/login" replace />;
  const links = navLinksFor(user);
  const isSuper = user.role === 'SUPER_ADMIN';

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-soft text-ink" style={{ '--brand': hotel?.brand_color || '#F97316' }}>
      <aside className="md:w-64 md:sticky md:top-0 md:h-screen md:overflow-y-auto shrink-0 bg-white border-b md:border-b-0 md:border-r border-slate-200 flex md:flex-col items-center md:items-stretch gap-1 p-2.5 md:p-3.5 overflow-x-auto print:hidden z-30">
        <div className="hidden md:flex items-center gap-2.5 px-2.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200/70 mb-2">
          <div className="w-9 h-9 rounded-xl bg-brand text-white grid place-items-center font-heading font-bold text-sm shrink-0 shadow-sm">
            {isSuper ? 'SA' : (hotel?.name?.[0] || 'H')}
          </div>
          <div className="min-w-0">
            <div className="font-heading font-semibold text-sm leading-tight truncate text-ink">{isSuper ? 'SaaS Super Admin' : (hotel?.name || 'Hotel QR')}</div>
            <div className="text-[11px] text-slate-500 truncate mt-0.5">{user.name} · {user.role}</div>
          </div>
        </div>

        {!isSuper ? (
          links.map(([to, label]) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) => `px-3 py-2.5 rounded-xl text-sm whitespace-nowrap transition ${isActive ? 'bg-orange-50 text-brand font-semibold border border-orange-200/80' : 'text-slate-600 font-medium hover:bg-slate-50 hover:text-ink border border-transparent'}`}
            >
              {label}
            </NavLink>
          ))
        ) : (
          <>
            <div className="hidden md:block px-2.5 pt-1 pb-1 text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Platform</div>
            {SUPER_LINKS.map(([to, label]) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/super'}
                className={({ isActive }) => `px-3 py-2 rounded-xl text-sm whitespace-nowrap transition ${isActive ? 'bg-orange-50 text-brand font-semibold border border-orange-200/80' : 'text-slate-600 font-medium hover:bg-slate-50 hover:text-ink border border-transparent'}`}
              >
                {label}
              </NavLink>
            ))}

            <div className="hidden md:block px-2.5 pt-3 pb-1 text-[10px] uppercase tracking-wider text-slate-400 font-semibold border-t border-slate-100 mt-2">Manage Hotel</div>
            <div className="hidden md:block px-1 mb-1">
              <select
                className="w-full rounded-xl bg-slate-50 border border-slate-200 text-xs text-ink font-medium px-2.5 py-2 focus:outline-none focus:border-brand"
                value={superHotelId || ''}
                onChange={e => {
                  const id = e.target.value ? +e.target.value : null;
                  setSuperHotelId(id);
                  nav(id ? '/super/hotel/floor' : '/super/hotels');
                }}
              >
                <option value="">-- Choose a hotel --</option>
                {superHotels.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
              </select>
            </div>
            {superHotelId && SUPER_HOTEL_LINKS.map(([to, label]) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) => `px-3 py-2 rounded-xl text-sm whitespace-nowrap transition ${isActive ? 'bg-orange-50 text-brand font-semibold border border-orange-200/80' : 'text-slate-600 font-medium hover:bg-slate-50 hover:text-ink border border-transparent'}`}
              >
                {label}
              </NavLink>
            ))}
          </>
        )}

        <button className="md:mt-auto ml-auto md:ml-0 px-3 py-2 rounded-xl text-sm text-left font-medium text-slate-500 hover:bg-red-50 hover:text-red-600 transition" onClick={() => { logout(); nav('/login'); }}>
          ↩ Logout
        </button>
      </aside>

      <main className="flex-1 min-w-0">
        {calls.length > 0 && (
          <div className="bg-amber-50/90 border-b border-amber-200 px-3 md:px-5 py-2 flex flex-wrap items-center gap-2 print:hidden">
            <span className="text-xs font-bold text-amber-900 uppercase tracking-wide">🔔 Live Alerts ({calls.length})</span>
            <div className="flex flex-wrap gap-1.5">
              {calls.map(c => (
                <button
                  key={c.id}
                  onClick={async () => { await api(`/api/staff/waiter-calls/${c.id}/resolve`, { method: 'POST' }); loadCalls(); }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition shadow-sm ${c.type === 'CASH' ? 'bg-emerald-600 text-white' : c.type === 'UPI' ? 'bg-blue-600 text-white' : c.type === 'BILL' ? 'bg-red-600 text-white' : 'bg-white border border-amber-300 text-ink'}`}
                >
                  T{c.tableNumber}{c.tableArea ? ` (${c.tableArea})` : ''} · {c.type === 'CASH' ? '💵 Cash Pay' : c.type === 'UPI' ? '📱 UPI Paid (Verify)' : c.type === 'BILL' ? '🧾 Bill' : '🙋 Waiter'} ✓
                </button>
              ))}
            </div>
          </div>
        )}
        {subscription?.status === 'GRACE' && <div className="bg-amber-500 text-white text-sm font-medium px-4 py-2 text-center">{subscription.message} Contact support to renew.</div>}
        {blocked ? (
          <div className="p-8 max-w-lg mx-auto text-center">
            <h2 className="font-heading text-2xl font-semibold mb-2">Subscription needed</h2>
            <p className="mb-4 text-slate-600">{blocked}</p>
            <button className="btn btn-primary" onClick={() => useAuth.getState().setBlocked(null)}>Retry</button>
          </div>
        ) : <Outlet />}
      </main>
    </div>
  );
}

const Guard = ({ perm, roles, children }) => {
  const u = useAuth(s => s.user);
  if (!u) return <Navigate to="/login" replace />;
  if (roles && roles.includes(u.role)) return children;
  if (perm && perm.some(k => u.permissions?.[k])) return children;
  return <Navigate to={HOME[u.role] || '/login'} replace />;
};

export default function App() {
  const user = useAuth(s => s.user);
  return (
    <>
      <Toasts />
      <Routes>
        <Route path="/t/:slug/:token" element={<Customer />} />
        <Route path="/login" element={<Login home={HOME} />} />
        <Route element={<StaffLayout />}>
          <Route path="/manager" element={<Guard roles={['OWNER']} perm={['floor_view', 'take_orders']}><Manager /></Guard>} />
          <Route path="/cashier" element={<Guard roles={['OWNER']} perm={['billing_payments']}><Cashier /></Guard>} />
          <Route path="/kitchen" element={<Guard roles={['OWNER']} perm={['kitchen_access']}><Kitchen /></Guard>} />
          <Route path="/tables" element={<Guard roles={['OWNER']} perm={['manage_tables_qr']}><SectionPage><TablesAdmin /></SectionPage></Guard>} />
          <Route path="/menu" element={<Guard roles={['OWNER']} perm={['manage_menu']}><SectionPage><MenuAdmin /></SectionPage></Guard>} />
          <Route path="/staff" element={<Guard roles={['OWNER']} perm={['manage_staff']}><SectionPage><StaffAdmin /></SectionPage></Guard>} />
          <Route path="/reports" element={<Guard roles={['OWNER']} perm={['view_reports']}><SectionPage><Reports /></SectionPage></Guard>} />
          <Route path="/bank" element={<Guard roles={['OWNER']} perm={['settings_access', 'billing_payments']}><SectionPage><BankAdmin /></SectionPage></Guard>} />
          <Route path="/settings" element={<Guard roles={['OWNER']} perm={['settings_access']}><SectionPage><SettingsAdmin /></SectionPage></Guard>} />
          <Route path="/admin" element={<Guard roles={['OWNER', 'MANAGER', 'CASHIER']} perm={['manage_tables_qr', 'manage_menu', 'manage_staff', 'view_reports', 'settings_access']}><Owner /></Guard>} />
          <Route path="/super" element={<Guard roles={['SUPER_ADMIN']}><Super section="overview" /></Guard>} />
          <Route path="/super/hotels" element={<Guard roles={['SUPER_ADMIN']}><Super section="hotels" /></Guard>} />
          <Route path="/super/plans" element={<Guard roles={['SUPER_ADMIN']}><Super section="plans" /></Guard>} />
          <Route path="/super/payments" element={<Guard roles={['SUPER_ADMIN']}><Super section="payments" /></Guard>} />
          <Route path="/super/hotel/menu" element={<Guard roles={['SUPER_ADMIN']}><Super section="hotel-menu" /></Guard>} />
          <Route path="/super/hotel/tables" element={<Guard roles={['SUPER_ADMIN']}><Super section="hotel-tables" /></Guard>} />
          <Route path="/super/hotel/staff" element={<Guard roles={['SUPER_ADMIN']}><Super section="hotel-staff" /></Guard>} />
          <Route path="/super/hotel/floor" element={<Guard roles={['SUPER_ADMIN']}><Super section="hotel-floor" /></Guard>} />
          <Route path="/super/hotel/reports" element={<Guard roles={['SUPER_ADMIN']}><Super section="hotel-reports" /></Guard>} />
          <Route path="/super/hotel/bank" element={<Guard roles={['SUPER_ADMIN']}><Super section="hotel-bank" /></Guard>} />
          <Route path="/super/hotel/settings" element={<Guard roles={['SUPER_ADMIN']}><Super section="hotel-settings" /></Guard>} />
        </Route>
        <Route path="*" element={<Navigate to={user ? (HOME[user.role] || '/login') : '/login'} replace />} />
      </Routes>
    </>
  );
}
