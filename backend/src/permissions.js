export const ALL_PERMISSIONS = [
  { key: 'floor_view', label: 'Floor Map & Live Tables' },
  { key: 'take_orders', label: 'Take Staff Orders (Captain KOT)' },
  { key: 'billing_payments', label: 'Billing & Cash/Online Payments' },
  { key: 'manage_tables_qr', label: 'Tables, Areas & QR Codes' },
  { key: 'manage_menu', label: 'Menu, Prices & Bulk Import' },
  { key: 'manage_staff', label: 'Manage Staff, PINs & Permissions' },
  { key: 'view_reports', label: 'Reports & CSV/Excel/PDF Exports' },
  { key: 'void_reopen_transfer', label: 'Void Items, Reopen Bill, Transfer/Merge & Release Table' },
  { key: 'kitchen_access', label: 'Kitchen Live KOT Display' },
  { key: 'bar_access', label: 'Bar Counter Live KOT Display' },
  { key: 'settings_access', label: 'Hotel Settings, Tax & Gateway' },
];

export const ROLE_DEFAULTS = {
  SUPER_ADMIN: Object.fromEntries(ALL_PERMISSIONS.map(p => [p.key, true])),
  OWNER: Object.fromEntries(ALL_PERMISSIONS.map(p => [p.key, true])),
  CASHIER: {
    floor_view: true,
    take_orders: true,
    billing_payments: true,
    manage_tables_qr: true,
    manage_menu: true,
    manage_staff: true,
    view_reports: true,
    void_reopen_transfer: false,
    kitchen_access: true,
    bar_access: true,
    settings_access: false,
  },
  MANAGER: {
    floor_view: true,
    take_orders: true,
    billing_payments: true,
    manage_tables_qr: true,
    manage_menu: true,
    manage_staff: true,
    view_reports: true,
    void_reopen_transfer: true,
    kitchen_access: true,
    bar_access: true,
    settings_access: false,
  },
  WAITER: {
    floor_view: true,
    take_orders: true,
    billing_payments: false,
    manage_tables_qr: false,
    manage_menu: false,
    manage_staff: false,
    view_reports: false,
    void_reopen_transfer: false,
    kitchen_access: true,
    bar_access: true,
    settings_access: false,
  },
  KITCHEN: {
    floor_view: false,
    take_orders: false,
    billing_payments: false,
    manage_tables_qr: false,
    manage_menu: false,
    manage_staff: false,
    view_reports: false,
    void_reopen_transfer: false,
    kitchen_access: true,
    bar_access: false,
    settings_access: false,
  },
  BAR: {
    floor_view: false,
    take_orders: false,
    billing_payments: false,
    manage_tables_qr: false,
    manage_menu: false,
    manage_staff: false,
    view_reports: false,
    void_reopen_transfer: false,
    kitchen_access: false,
    bar_access: true,
    settings_access: false,
  },
};

export function resolvePermissions(role, permissionsJson) {
  const base = { ...(ROLE_DEFAULTS[role] || {}) };
  if (permissionsJson && role !== 'OWNER' && role !== 'SUPER_ADMIN') {
    try {
      const custom = typeof permissionsJson === 'string' ? JSON.parse(permissionsJson) : permissionsJson;
      for (const p of ALL_PERMISSIONS) {
        if (typeof custom?.[p.key] === 'boolean') base[p.key] = custom[p.key];
      }
    } catch { /* ignore invalid json */ }
  }
  return base;
}
