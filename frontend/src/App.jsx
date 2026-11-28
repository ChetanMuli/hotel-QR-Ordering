import React, { useCallback, useEffect, useState } from 'react';
import { Routes, Route, Navigate, NavLink, useNavigate, useLocation, Outlet } from 'react-router-dom';
import { useAuth, useToast } from './store.js';
import { api } from './api.js';
import { useSocket, beep } from './socket.js';
import { Modal, Toasts } from './ui.jsx';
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
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => { setMobileNavOpen(false); }, [loc.pathname]);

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
  const brandHex = (!hotel?.brand_color || hotel.brand_color.toUpperCase() === '#EA580C') ? '#F97316' : hotel.brand_color;
  const mobileQuickLinks = isSuper
    ? [['/super', 'Overview', '📊'], ['/super/hotels', 'Hotels', '🏨'], ['/super/plans', 'Plans', '💎']]
    : links.slice(0, 3).map(([to, label]) => {
        const [icon, ...rest] = label.split(' ');
        const short = rest[0] === 'Floor' ? 'Floor' : rest[0] === 'Billing' ? 'Billing' : rest[0] === 'Kitchen' ? 'Kitchen' : rest[0] === 'Tables' ? 'Tables' : rest.join(' ');
        return [to, short, icon];
      });

  const renderSidebarLinks = (onPick) => (
    <>
      {!isSuper ? (
        links.map(([to, label]) => (
          <NavLink
            key={to}
            to={to}
            onClick={onPick}
            className={({ isActive }) => `px-3 py-2.5 rounded-xl text-sm whitespace-nowrap transition ${isActive ? 'bg-orange-50 text-brand font-semibold border border-orange-200/80' : 'text-slate-600 font-medium hover:bg-slate-50 hover:text-ink border border-transparent'}`}
          >
            {label}
          </NavLink>
        ))
      ) : (
        <>
          <div className="px-2.5 pt-1 pb-1 text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Platform</div>
          {SUPER_LINKS.map(([to, label]) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/super'}
              onClick={onPick}
              className={({ isActive }) => `px-3 py-2 rounded-xl text-sm whitespace-nowrap transition ${isActive ? 'bg-orange-50 text-brand font-semibold border border-orange-200/80' : 'text-slate-600 font-medium hover:bg-slate-50 hover:text-ink border border-transparent'}`}
            >
              {label}
            </NavLink>
          ))}

          <div className="px-2.5 pt-3 pb-1 text-[10px] uppercase tracking-wider text-slate-400 font-semibold border-t border-slate-100 mt-2">Manage Hotel</div>
          <div className="px-1 mb-1">
            <select
              className="w-full rounded-xl bg-slate-50 border border-slate-200 text-xs text-ink font-medium px-2.5 py-2 focus:outline-none focus:border-brand"
              value={superHotelId || ''}
              onChange={e => {
                const id = e.target.value ? +e.target.value : null;
                setSuperHotelId(id);
                nav(id ? '/super/hotel/floor' : '/super/hotels');
                onPick?.();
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
              onClick={onPick}
              className={({ isActive }) => `px-3 py-2 rounded-xl text-sm whitespace-nowrap transition ${isActive ? 'bg-orange-50 text-brand font-semibold border border-orange-200/80' : 'text-slate-600 font-medium hover:bg-slate-50 hover:text-ink border border-transparent'}`}
            >
              {label}
            </NavLink>
          ))}
        </>
      )}
    </>
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-soft text-ink" style={{ '--brand': brandHex }}>
      {/* Mobile & Tablet Top Header Bar */}
      <header className="lg:hidden sticky top-0 z-30 bg-white border-b border-slate-200 px-3.5 md:px-5 py-2.5 flex items-center justify-between gap-2 print:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-orange-50 border border-orange-200 text-brand grid place-items-center font-heading font-bold text-sm shrink-0">
            {isSuper ? 'SA' : (hotel?.name?.[0] || 'H')}
          </div>
          <div className="min-w-0">
            <div className="font-heading font-semibold text-sm leading-tight truncate text-ink">{isSuper ? 'SaaS Super Admin' : (hotel?.name || 'Hotel QR')}</div>
            <div className="text-[11px] text-slate-500 truncate">{user.name} · {user.role}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-ink hover:bg-slate-50 shrink-0"
        >
          ☰ Menu
        </button>
      </header>

      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto shrink-0 bg-white border-r border-slate-200 flex-col gap-1 p-3.5 print:hidden z-30">
        <div className="flex items-center gap-2.5 px-2.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200/70 mb-2">
          <div className="w-9 h-9 rounded-xl bg-brand text-white grid place-items-center font-heading font-bold text-sm shrink-0 shadow-sm">
            {isSuper ? 'SA' : (hotel?.name?.[0] || 'H')}
          </div>
          <div className="min-w-0">
            <div className="font-heading font-semibold text-sm leading-tight truncate text-ink">{isSuper ? 'SaaS Super Admin' : (hotel?.name || 'Hotel QR')}</div>
            <div className="text-[11px] text-slate-500 truncate mt-0.5">{user.name} · {user.role}</div>
          </div>
        </div>

        {renderSidebarLinks()}

        <button className="mt-auto px-3 py-2 rounded-xl text-sm text-left font-medium text-slate-500 hover:bg-red-50 hover:text-red-600 transition" onClick={() => setConfirmLogout(true)}>
          ↩ Logout
        </button>
      </aside>

      {/* Mobile & Tablet Slide-Over Menu Drawer */}
      {mobileNavOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex justify-end print:hidden" onClick={() => setMobileNavOpen(false)}>
          <div className="w-72 max-w-[85vw] bg-white h-full overflow-y-auto p-4 flex flex-col gap-1 shadow-float" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 mb-2 border-b border-slate-100">
              <div>
                <div className="font-heading font-bold text-sm text-ink">{isSuper ? 'Super Admin Menu' : hotel?.name}</div>
                <div className="text-[11px] text-slate-500">{user.name} · {user.role}</div>
              </div>
              <button className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 grid place-items-center text-lg" onClick={() => setMobileNavOpen(false)}>×</button>
            </div>
            {renderSidebarLinks(() => setMobileNavOpen(false))}
            <button
              className="mt-auto pt-3 border-t border-slate-100 px-3 py-2.5 rounded-xl text-sm text-left font-semibold text-red-600 hover:bg-red-50"
              onClick={() => { setMobileNavOpen(false); setConfirmLogout(true); }}
            >
              ↩ Logout
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 min-w-0 pb-24 lg:pb-6">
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

      {/* Mobile & Tablet Fixed Bottom Quick Nav */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-slate-200 grid grid-cols-4 px-1.5 md:px-6 py-2.5 pb-[calc(0.6rem+env(safe-area-inset-bottom))] shadow-[0_-2px_10px_rgba(15,23,42,0.04)] print:hidden">
        {mobileQuickLinks.map(([to, short, icon]) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/super'}
            className={({ isActive }) => `flex flex-col items-center justify-center gap-1 py-0.5 text-xs transition ${isActive ? 'text-brand font-semibold' : 'text-slate-500 font-medium'}`}
          >
            <span className="text-lg leading-none">{icon}</span>
            <span className="truncate max-w-full">{short}</span>
          </NavLink>
        ))}
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          className="flex flex-col items-center justify-center gap-1 py-0.5 text-xs text-slate-500 font-medium"
        >
          <span className="text-lg leading-none">☰</span>
          <span>More</span>
        </button>
      </nav>

      {confirmLogout && (
        <Modal title="Confirm Logout" onClose={() => setConfirmLogout(false)}>
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Are you sure you want to log out from <b>{isSuper ? 'SaaS Super Admin' : (hotel?.name || 'your account')}</b>?
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmLogout(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => { setConfirmLogout(false); logout(); nav('/login'); }}
              >
                Yes, Logout
              </button>
            </div>
          </div>
        </Modal>
      )}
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
