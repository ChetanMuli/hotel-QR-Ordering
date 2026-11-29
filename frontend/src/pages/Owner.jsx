import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { api, BASE, openFile, money, errMsg } from '../api.js';
import { useAuth, useToast } from '../store.js';
import { Modal, Field, VegDot, STATE_STYLE, floorRank, sortFloors } from '../ui.jsx';
import { IconBank, IconBuilding, IconCamera, IconDownload, IconPrint, IconRefresh, IconTrash, IconUpload, IconWine, IconKitchen } from '../Icons.jsx';

const DEFAULT_FLOORS = ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor', 'Rooftop', 'Basement'];
const DEFAULT_AREAS = ['Main Hall', 'AC Hall', 'Non-AC', 'Garden', 'Bar Lounge', 'Rooftop', 'Family Room', 'VIP'];

export function SectionPage({ children }) {
  return <div className="p-3 md:p-5">{children}</div>;
}

export default function Owner() {
  const user = useAuth(s => s.user);
  const p = user?.permissions || {};
  const isOwner = user?.role === 'OWNER' || user?.role === 'SUPER_ADMIN';
  const tabs = [
    ...((isOwner || p.manage_tables_qr) ? ['Tables & QR'] : []),
    ...((isOwner || p.manage_menu) ? ['Menu'] : []),
    ...((isOwner || p.manage_staff) ? ['Staff'] : []),
    ...((isOwner || p.settings_access || p.billing_payments) ? ['Bank & UPI'] : []),
    ...((isOwner || p.settings_access) ? ['Settings'] : []),
    ...((isOwner || p.view_reports) ? ['Reports'] : []),
  ];
  const [tab, setTab] = useState(tabs[0] || 'Reports');
  useEffect(() => { if (tabs.length && !tabs.includes(tab)) setTab(tabs[0]); }, [tabs.join(',')]);
  useEffect(() => { window.scrollTo({ top: 0, left: 0, behavior: 'auto' }); }, [tab]);

  return (
    <div className="p-3 md:p-5">
      <div className="flex gap-2 overflow-x-auto mb-4">
        {tabs.map(t => (
          <button key={t} className={`btn whitespace-nowrap ${tab === t ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'Menu' && <MenuAdmin />}
      {tab === 'Tables & QR' && <TablesAdmin />}
      {tab === 'Staff' && <StaffAdmin />}
      {tab === 'Bank & UPI' && <BankAdmin />}
      {tab === 'Settings' && <SettingsAdmin />}
      {tab === 'Reports' && <Reports />}
    </div>
  );
}

const useApi = (path) => {
  const [d, setD] = useState(null);
  const load = useCallback(() => api(path).then(setD).catch(e => useToast.getState().push(errMsg(e), 'error')), [path]);
  useEffect(() => { load(); }, [load]);
  return [d, load];
};
const toast = (m, k = 'ok') => useToast.getState().push(m, k);
const wrap = (fn, ok, after) => async () => { try { await fn(); if (ok) toast(ok); after?.(); } catch (e) { toast(errMsg(e), 'error'); } };

async function uploadImageFile(file, maxDim = 720) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
  const res = await api('/api/owner/upload-image', { method: 'POST', body: { dataUrl } });
  return res.url;
}

function ImagePicker({ label, value, onChange, disabled }) {
  const [uploading, setUploading] = useState(false);
  const pick = async e => {
    const f = e.target.files?.[0];
    if (!f) return;
    setUploading(true);
    try {
      const url = await uploadImageFile(f);
      onChange(url);
      toast('Image uploaded');
    } catch (err) { toast(errMsg(err), 'error'); }
    finally { setUploading(false); e.target.value = ''; }
  };
  return (
    <div className="mb-3">
      <span className="label">{label}</span>
      <div className="flex items-center gap-3">
        {value ? (
          <img src={value} alt="Preview" className="w-16 h-16 rounded-xl object-cover border border-slate-200 bg-slate-50 shrink-0" />
        ) : (
          <div className="w-16 h-16 rounded-xl border border-dashed border-slate-300 bg-slate-50 grid place-items-center text-slate-400 shrink-0">
            <IconCamera className="w-5 h-5" />
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <label className={`btn btn-ghost !py-2 !min-h-[38px] text-xs cursor-pointer ${disabled || uploading ? 'opacity-50 pointer-events-none' : ''}`}>
            {uploading ? 'Uploading…' : value ? 'Change Photo' : 'Upload Photo'}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={disabled || uploading} onChange={pick} />
          </label>
          {value && !disabled && (
            <button type="button" className="btn btn-ghost !py-2 !min-h-[38px] text-xs text-pend" onClick={() => onChange('')}>Remove</button>
          )}
        </div>
      </div>
    </div>
  );
}

export function MenuAdmin() {
  const hotel = useAuth(s => s.hotel);
  const [cats, loadC] = useApi('/api/owner/categories');
  const [items, loadI] = useApi('/api/owner/items');
  const [edit, setEdit] = useState(null);
  const [cedit, setCedit] = useState(null);
  const [opt, setOpt] = useState(null);
  const [imp, setImp] = useState(null); // bulk import modal
  const [showLangs, setShowLangs] = useState(false);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [stationFilter, setStationFilter] = useState('ALL');
  const [dietFilter, setDietFilter] = useState('ALL');
  const [stockFilter, setStockFilter] = useState('ALL');
  const reload = () => { loadC(); loadI(); };
  const filtered = (items || []).filter(i => {
    if (catFilter && i.category_id !== +catFilter) return false;
    if (search && !i.name.toLowerCase().includes(search.toLowerCase())) return false;
    if (stationFilter !== 'ALL') {
      const st = cats?.find(c => c.id === i.category_id)?.station || 'KITCHEN';
      if (st !== stationFilter) return false;
    }
    if (dietFilter === 'VEG' && !i.is_veg) return false;
    if (dietFilter === 'NONVEG' && i.is_veg) return false;
    if (stockFilter === 'IN' && !i.is_available) return false;
    if (stockFilter === 'OUT' && i.is_available) return false;
    return true;
  });

  const openEditItem = i => {
    const half = i.options?.find(o => o.type === 'VARIANT' && o.name === 'Half');
    const ml30 = i.options?.find(o => o.type === 'VARIANT' && /\b30\s*ml\b/i.test(o.name));
    const ml60 = i.options?.find(o => o.type === 'VARIANT' && /\b60\s*ml\b/i.test(o.name));
    const ml90 = i.options?.find(o => o.type === 'VARIANT' && /\b90\s*ml\b/i.test(o.name));
    const ml180 = i.options?.find(o => o.type === 'VARIANT' && /\b180\s*ml\b|quarter|qtr/i.test(o.name));
    const mlBottle = i.options?.find(o => o.type === 'VARIANT' && /bottle|750/i.test(o.name));
    const catObj = cats?.find(c => c.id === i.category_id);
    const isAlcohol = !!(ml30 || ml60 || ml90 || ml180) || (catObj?.station === 'BAR' && /alcohol|bar|whisky|rum|vodka|gin|beer|wine|scotch|tequila/i.test(`${catObj?.name} ${i.name}`));
    const isSoftDrink = !isAlcohol && (catObj?.station === 'BAR' || /juice|cold|soda|shake|lassi|chaas|coffee|tea|mocktail/i.test(`${catObj?.name} ${i.name}`));
    setShowLangs(!!(i.name_mr || i.name_hi));
    setEdit({
      ...i,
      is_veg: !!i.is_veg,
      is_bestseller: !!i.is_bestseller,
      spice_level: i.spice_level || '',
      item_kind: isAlcohol ? 'ALCOHOL' : isSoftDrink ? 'SOFT_DRINK' : 'FOOD',
      has_half_full: !!half,
      half_price: half ? +(i.price + half.price_delta).toFixed(2) : Math.round(i.price * 0.65),
      has_ml: !!(ml30 || ml60 || ml90 || ml180),
      price_30ml: ml30 ? +(i.price + ml30.price_delta).toFixed(2) : Math.round(i.price * 0.6),
      price_60ml: ml60 ? +(i.price + ml60.price_delta).toFixed(2) : i.price,
      price_90ml: ml90 ? +(i.price + ml90.price_delta).toFixed(2) : '',
      price_180ml: ml180 ? +(i.price + ml180.price_delta).toFixed(2) : '',
      price_bottle: mlBottle ? +(i.price + mlBottle.price_delta).toFixed(2) : '',
    });
  };

  const saveItem = async () => {
    if (!edit.name?.trim()) { toast('Dish / Drink name is required', 'error'); return; }
    try {
      const basePrice = edit.item_kind === 'ALCOHOL' && edit.has_ml && (+edit.price_60ml > 0 || +edit.price_30ml > 0)
        ? (+edit.price_60ml > 0 ? +edit.price_60ml : +edit.price_30ml)
        : +edit.price;
      const body = {
        category_id: edit.category_id,
        name: edit.name.trim(),
        name_mr: edit.name_mr?.trim() || null,
        name_hi: edit.name_hi?.trim() || null,
        description: edit.description?.trim() || null,
        price: basePrice,
        is_veg: edit.item_kind === 'FOOD' ? !!edit.is_veg : true,
        is_bestseller: !!edit.is_bestseller,
        spice_level: edit.item_kind === 'FOOD' ? (edit.spice_level || '') : '',
        image_url: edit.image_url || '',
        is_available: !!edit.is_available,
        sort_order: +edit.sort_order || 0,
      };
      let itemId = edit.id;
      if (itemId) await api(`/api/owner/items/${itemId}`, { method: 'PUT', body });
      else itemId = (await api('/api/owner/items', { method: 'POST', body })).id;

      if (edit.item_kind === 'ALCOHOL' && edit.has_ml) {
        const variants = [];
        if (+edit.price_30ml > 0) variants.push({ name: '30 ml', price: +edit.price_30ml });
        if (+edit.price_60ml > 0) variants.push({ name: '60 ml', price: +edit.price_60ml });
        if (edit.price_90ml !== '' && +edit.price_90ml > 0) variants.push({ name: '90 ml', price: +edit.price_90ml });
        if (edit.price_180ml !== '' && +edit.price_180ml > 0) variants.push({ name: '180 ml', price: +edit.price_180ml });
        if (edit.price_bottle !== '' && +edit.price_bottle > 0) variants.push({ name: 'Full Bottle', price: +edit.price_bottle });
        await api(`/api/owner/items/${itemId}/variants`, { method: 'PUT', body: { variants } });
      } else if (edit.item_kind === 'FOOD' && (edit.has_half_full || edit.options?.some(o => o.type === 'VARIANT' && ['Half', 'Full'].includes(o.name)))) {
        await api(`/api/owner/items/${itemId}/half-full`, { method: 'PUT', body: { enabled: !!edit.has_half_full, half_price: +edit.half_price || 0 } });
      }
      toast('Saved');
      setEdit(null);
      reload();
    } catch (e) { toast(errMsg(e), 'error'); }
  };

  const onImportFile = e => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    if (f.name.toLowerCase().endsWith('.xlsx')) {
      reader.onload = () => setImp(x => ({ ...x, fileName: f.name, base64Xlsx: reader.result, csvText: '' }));
      reader.readAsDataURL(f);
    } else {
      reader.onload = () => setImp(x => ({ ...x, fileName: f.name, csvText: String(reader.result || ''), base64Xlsx: '' }));
      reader.readAsText(f);
    }
    e.target.value = '';
  };

  const runImport = async () => {
    try {
      const r = await api('/api/owner/menu/import', {
        method: 'POST',
        body: imp.base64Xlsx ? { base64Xlsx: imp.base64Xlsx } : { csvText: imp.csvText },
      });
      toast(`Imported ${r.itemsCreated} dishes across ${r.categoriesCreated} new categories ✓`);
      setImp(null);
      reload();
    } catch (e) { toast(errMsg(e), 'error'); }
  };

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div>
            <h3 className="font-heading font-semibold">Categories ({cats?.length || 0})</h3>
            <p className="text-xs text-slate-500">Route Food categories to Kitchen and Drinks/Alcohol to Bar.</p>
          </div>
          <div className="flex gap-2">
            <button className="btn btn-ghost" onClick={() => setImp({ csvText: 'Starters,KITCHEN,Crispy Paneer,Y,220,140,Medium,Y,Crispy spiced paneer\nBar & Alcoholic Drinks,BAR,Bira Blonde Beer,Y,260,,,N,Chilled craft beer', base64Xlsx: '', fileName: '' })}>
              <IconUpload className="w-4 h-4" />
              <span>Bulk Import Menu</span>
            </button>
            <button className="btn btn-primary" onClick={() => { setShowLangs(false); setCedit({ name: '', name_mr: '', name_hi: '', station: 'KITCHEN', sort_order: 0, is_active: true }); }}>+ Category</button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {cats?.map(c => (
            <button key={c.id} className="btn btn-ghost" onClick={() => { setShowLangs(!!(c.name_mr || c.name_hi)); setCedit(c); }}>
              {c.station === 'BAR' ? <IconWine className="w-4 h-4 text-purple-600" /> : <IconKitchen className="w-4 h-4 text-brand" />}
              <span>{c.name}</span>
              <span className="text-xs text-slate-400">{c.station}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="card overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="font-heading font-semibold">Menu Items ({filtered.length})</h3>
          <div className="flex flex-wrap gap-2 items-center">
            <input className="input !w-44 !min-h-[38px] !py-1.5 text-xs" placeholder="Search dish or drink…" value={search} onChange={e => setSearch(e.target.value)} />
            <select className="input !w-36 !min-h-[38px] !py-1.5 text-xs" value={catFilter} onChange={e => setCatFilter(e.target.value)}>
              <option value="">All Categories</option>
              {cats?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select className="input !w-32 !min-h-[38px] !py-1.5 text-xs" value={stationFilter} onChange={e => setStationFilter(e.target.value)}>
              <option value="ALL">All Stations</option>
              <option value="KITCHEN">Kitchen</option>
              <option value="BAR">Bar</option>
            </select>
            <select className="input !w-28 !min-h-[38px] !py-1.5 text-xs" value={dietFilter} onChange={e => setDietFilter(e.target.value)}>
              <option value="ALL">All Dietary</option>
              <option value="VEG">Veg</option>
              <option value="NONVEG">Non-Veg</option>
            </select>
            <select className="input !w-32 !min-h-[38px] !py-1.5 text-xs" value={stockFilter} onChange={e => setStockFilter(e.target.value)}>
              <option value="ALL">All Stock</option>
              <option value="IN">In Stock</option>
              <option value="OUT">Out of Stock</option>
            </select>
            <button className="btn btn-primary !min-h-[38px] text-xs" disabled={!cats?.length} onClick={() => {
              const firstCat = cats[0];
              const isBarCat = firstCat?.station === 'BAR';
              const isAlc = isBarCat && /alcohol|bar|whisky|beer|wine/i.test(firstCat.name);
              setShowLangs(false);
              setEdit({
                category_id: firstCat.id, name: '', name_mr: '', name_hi: '', description: '',
                price: 150, is_veg: true, is_bestseller: false, spice_level: '', image_url: '',
                is_available: true, sort_order: 0,
                item_kind: isAlc ? 'ALCOHOL' : isBarCat ? 'SOFT_DRINK' : 'FOOD',
                has_half_full: false, half_price: 100,
                has_ml: isAlc, price_30ml: 140, price_60ml: 240, price_90ml: 340, price_180ml: 640, price_bottle: '',
              });
            }}>+ Dish / Drink</button>
          </div>
        </div>
        <table className="w-full zebra">
          <thead><tr><th className="th">Item</th><th className="th">Category</th><th className="th">Price</th><th className="th">Half / Full &amp; Options</th><th className="th">Stock</th><th /></tr></thead>
          <tbody>
            {filtered.map(i => (
              <tr key={i.id}>
                <td className="td">
                  <div className="flex items-center gap-2">
                    {i.image_url && <img src={i.image_url} alt="" className="w-9 h-9 rounded-lg object-cover shrink-0" />}
                    <VegDot veg={i.is_veg} />
                    <div>
                      <div className="font-medium flex items-center gap-1.5">
                        {i.name}
                        {!!i.is_bestseller && <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">Bestseller</span>}
                      </div>
                      {i.spice_level && <span className="text-[11px] text-slate-400">{i.spice_level}</span>}
                    </div>
                  </div>
                </td>
                <td className="td">{cats?.find(c => c.id === i.category_id)?.name}</td>
                <td className="td font-medium">{money(i.price)}</td>
                <td className="td text-xs">
                  {i.options.map(o => (
                    <span key={o.id} className="inline-block bg-slate-100 rounded px-1.5 py-0.5 mr-1 mb-1">
                      {o.name} ({money(i.price + o.price_delta)})
                      <button className="text-pend ml-1" onClick={wrap(() => api(`/api/owner/options/${o.id}`, { method: 'DELETE' }), 'Removed', reload)}>×</button>
                    </span>
                  ))}
                  <button className="text-brand font-medium" onClick={() => setOpt({ item: i, type: 'VARIANT', name: '', price_delta: 0 })}>+ option</button>
                </td>
                <td className="td">
                  <button
                    className={`px-2 py-1 rounded-full text-xs font-medium ${i.is_available ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}
                    onClick={wrap(() => api(`/api/staff/menu-items/${i.id}/availability`, { method: 'POST', body: { available: !i.is_available } }), i.is_available ? 'Marked out of stock' : 'Marked available', reload)}
                  >
                    {i.is_available ? 'Available' : 'Out of stock'}
                  </button>
                </td>
                <td className="td whitespace-nowrap"><button className="btn btn-ghost !py-1" onClick={() => openEditItem(i)}>Edit</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {imp && (
        <Modal title="Bulk Menu Import (CSV / Excel)" onClose={() => setImp(null)} wide>
          <div className="space-y-3">
            <p className="text-xs text-slate-600">
              Upload an <b>.xlsx</b> or <b>.csv</b> file (or edit the CSV rows below) to create all categories, dishes, Half/Full pricing, Veg/Non-Veg, and Bar drinks at once.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-ghost !py-2 text-xs" onClick={() => openFile('/api/owner/menu/template.xlsx', { download: 'menu-import-template.xlsx' })}><IconDownload className="w-3.5 h-3.5" /> Excel Template (.xlsx)</button>
              <button type="button" className="btn btn-ghost !py-2 text-xs" onClick={() => openFile('/api/owner/menu/template.csv', { download: 'menu-import-template.csv' })}><IconDownload className="w-3.5 h-3.5" /> CSV Template</button>
              <label className="btn btn-primary !py-2 text-xs cursor-pointer">
                <IconUpload className="w-3.5 h-3.5" />
                <span>Choose .xlsx / .csv File</span>
                <input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={onImportFile} />
              </label>
            </div>
            {imp.fileName && <div className="text-xs text-free font-semibold">Selected file: {imp.fileName}</div>}
            {!imp.base64Xlsx && (
              <Field label="Or Paste CSV Rows (Category, Station, Name, Veg Y/N, Price, Half Price, Spice, Bestseller Y/N, Description)">
                <textarea className="input !min-h-[140px] font-mono text-xs" value={imp.csvText} onChange={e => setImp({ ...imp, csvText: e.target.value })} />
              </Field>
            )}
            <button className="btn btn-primary w-full" onClick={runImport}>Import Full Menu Now</button>
          </div>
        </Modal>
      )}

      {cedit && (
        <Modal title={cedit.id ? 'Edit category' : 'New category'} onClose={() => setCedit(null)}>
          <Field label="Category Name"><input className="input" placeholder="e.g. Starters, Bar & Cocktails" value={cedit.name} onChange={e => setCedit({ ...cedit, name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Station">
              <select className="input" value={cedit.station} onChange={e => setCedit({ ...cedit, station: e.target.value })}>
                <option value="KITCHEN">KITCHEN (Food)</option>
                <option value="BAR">BAR (Drinks / Alcohol){hotel?.has_bar ? '' : ' — Enable Bar in Settings'}</option>
              </select>
            </Field>
            <Field label="Sort order"><input className="input" type="number" value={cedit.sort_order} onChange={e => setCedit({ ...cedit, sort_order: +e.target.value })} /></Field>
          </div>
          <button type="button" className="text-xs text-brand font-medium mb-3" onClick={() => setShowLangs(s => !s)}>
            {showLangs ? '▾ Hide Marathi / Hindi (Optional)' : '▸ Add Marathi / Hindi translations (Optional)'}
          </button>
          {showLangs && (
            <div className="grid grid-cols-2 gap-2">
              <Field label="मराठी (Optional)"><input className="input" value={cedit.name_mr || ''} onChange={e => setCedit({ ...cedit, name_mr: e.target.value })} /></Field>
              <Field label="हिन्दी (Optional)"><input className="input" value={cedit.name_hi || ''} onChange={e => setCedit({ ...cedit, name_hi: e.target.value })} /></Field>
            </div>
          )}
          <div className="flex gap-2">
            <button className="btn btn-primary flex-1" onClick={wrap(() => api(cedit.id ? `/api/owner/categories/${cedit.id}` : '/api/owner/categories', { method: cedit.id ? 'PUT' : 'POST', body: { name: cedit.name, name_mr: cedit.name_mr || null, name_hi: cedit.name_hi || null, station: cedit.station, sort_order: cedit.sort_order, is_active: !!cedit.is_active } }), 'Saved', () => { setCedit(null); reload(); })}>Save</button>
            {cedit.id && <button className="btn btn-danger" onClick={() => confirm('Delete category?') && wrap(() => api(`/api/owner/categories/${cedit.id}`, { method: 'DELETE' }), 'Deleted', () => { setCedit(null); reload(); })()}>Delete</button>}
          </div>
        </Modal>
      )}

      {edit && (
        <Modal title={edit.id ? 'Edit Dish / Drink' : 'Add New Dish / Drink'} onClose={() => setEdit(null)}>
          <div className="mb-3">
            <span className="label">Item Type</span>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                ['FOOD', 'Food Dish'],
                ['SOFT_DRINK', 'Juice / Cold-Drinks'],
                ['ALCOHOL', 'Alcoholic (ml)'],
              ].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    const next = { ...edit, item_kind: k };
                    if (k === 'ALCOHOL') {
                      next.has_ml = true;
                      next.has_half_full = false;
                      next.is_veg = true;
                      next.spice_level = '';
                      const barCat = cats?.find(c => c.station === 'BAR' && /alcohol|bar/i.test(c.name)) || cats?.find(c => c.station === 'BAR');
                      if (barCat && !edit.id) next.category_id = barCat.id;
                    } else if (k === 'SOFT_DRINK') {
                      next.has_ml = false;
                      next.has_half_full = false;
                      next.is_veg = true;
                      next.spice_level = '';
                      const drinkCat = cats?.find(c => /juice|cold|drink|beverage/i.test(c.name) && !/alcohol/i.test(c.name)) || cats?.find(c => c.station === 'BAR');
                      if (drinkCat && !edit.id) next.category_id = drinkCat.id;
                    }
                    setEdit(next);
                  }}
                  className={`btn !min-h-[38px] !py-1.5 !px-2 text-xs ${edit.item_kind === k ? 'btn-primary' : 'btn-ghost'}`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {edit.item_kind === 'FOOD' && (
            <div className="mb-3">
              <span className="label">Food Type (Required)</span>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setEdit({ ...edit, is_veg: true })} className={`btn !min-h-[40px] ${edit.is_veg ? 'bg-emerald-600 text-white' : 'btn-ghost'}`}><VegDot veg={true} /> Veg</button>
                <button type="button" onClick={() => setEdit({ ...edit, is_veg: false })} className={`btn !min-h-[40px] ${!edit.is_veg ? 'bg-red-600 text-white' : 'btn-ghost'}`}><VegDot veg={false} /> Non-Veg</button>
              </div>
            </div>
          )}

          <Field label="Category">
            <select
              className="input"
              value={edit.category_id}
              onChange={e => {
                const cid = +e.target.value;
                const c = cats.find(x => x.id === cid);
                const next = { ...edit, category_id: cid };
                if (c?.station === 'BAR' && /alcohol|bar/i.test(c.name) && edit.item_kind === 'FOOD') {
                  next.item_kind = 'ALCOHOL'; next.has_ml = true; next.has_half_full = false;
                } else if (c?.station === 'BAR' && /juice|cold|drink/i.test(c.name) && edit.item_kind === 'FOOD') {
                  next.item_kind = 'SOFT_DRINK'; next.has_ml = false; next.has_half_full = false;
                }
                setEdit(next);
              }}
            >
              {cats.map(c => <option key={c.id} value={c.id}>{c.name} ({c.station})</option>)}
            </select>
          </Field>
          <Field label={edit.item_kind === 'ALCOHOL' ? 'Alcohol / Liquor Name' : edit.item_kind === 'SOFT_DRINK' ? 'Juice / Cold-Drink Name' : 'Dish Name'}>
            <input className="input" placeholder={edit.item_kind === 'ALCOHOL' ? 'e.g. Black Dog Whisky, Old Monk, Kingfisher' : edit.item_kind === 'SOFT_DRINK' ? 'e.g. Fresh Orange Juice, Sprite, Cold Coffee' : 'e.g. Paneer Tikka, Butter Chicken'} value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} />
          </Field>
          <Field label="Description (Optional)"><input className="input" placeholder="Short description for guests…" value={edit.description || ''} onChange={e => setEdit({ ...edit, description: e.target.value })} /></Field>

          <ImagePicker label="Photo (Optional)" value={edit.image_url || ''} onChange={url => setEdit({ ...edit, image_url: url })} />

          {edit.item_kind === 'ALCOHOL' ? (
            <div className="rounded-xl bg-purple-50/70 border border-purple-200 p-3 mb-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-sm font-semibold text-purple-950 cursor-pointer">
                  <input type="checkbox" checked={!!edit.has_ml} onChange={e => setEdit({ ...edit, has_ml: e.target.checked })} />
                  Peg / Bar Measures (30 / 60 / 90 / 180 ml)
                </label>
                {edit.has_ml && +edit.price_30ml > 0 && (
                  <button
                    type="button"
                    className="text-[11px] font-semibold text-purple-700 hover:underline"
                    onClick={() => {
                      const p30 = Math.round(+edit.price_30ml || 150);
                      setEdit({
                        ...edit,
                        price_30ml: p30,
                        price_60ml: Math.round(p30 * 1.7),
                        price_90ml: Math.round(p30 * 2.4),
                        price_180ml: Math.round(p30 * 4.5),
                        price: Math.round(p30 * 1.7),
                      });
                    }}
                  >
                    Auto-calc from 30 ml
                  </button>
                )}
              </div>
              {edit.has_ml ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <Field label="30 ml (Small Peg ₹)"><input className="input !bg-white !min-h-[38px]" type="number" min="0" value={edit.price_30ml} onChange={e => setEdit({ ...edit, price_30ml: e.target.value })} /></Field>
                  <Field label="60 ml (Large Peg ₹)"><input className="input !bg-white !min-h-[38px]" type="number" min="0" value={edit.price_60ml} onChange={e => setEdit({ ...edit, price_60ml: e.target.value, price: +e.target.value })} /></Field>
                  <Field label="90 ml Rate (₹)"><input className="input !bg-white !min-h-[38px]" type="number" min="0" placeholder="e.g. 360" value={edit.price_90ml} onChange={e => setEdit({ ...edit, price_90ml: e.target.value })} /></Field>
                  <Field label="180 ml (Quarter ₹)"><input className="input !bg-white !min-h-[38px]" type="number" min="0" placeholder="e.g. 680" value={edit.price_180ml ?? ''} onChange={e => setEdit({ ...edit, price_180ml: e.target.value })} /></Field>
                  <Field label="Full Bottle (Optional ₹)"><input className="input !bg-white !min-h-[38px]" type="number" min="0" placeholder="Optional" value={edit.price_bottle} onChange={e => setEdit({ ...edit, price_bottle: e.target.value })} /></Field>
                </div>
              ) : (
                <Field label="Single Peg / Pint / Bottle Price (₹)"><input className="input !bg-white" type="number" min="0" value={edit.price} onChange={e => setEdit({ ...edit, price: +e.target.value })} /></Field>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Field label={edit.has_half_full ? 'Full Price (₹)' : 'Price (₹)'}><input className="input" type="number" min="0" value={edit.price} onChange={e => setEdit({ ...edit, price: +e.target.value })} /></Field>
                {edit.item_kind === 'FOOD' ? (
                  <Field label="Spice Level">
                    <select className="input" value={edit.spice_level || ''} onChange={e => setEdit({ ...edit, spice_level: e.target.value })}>
                      <option value="">None / Not applicable</option>
                      <option value="Mild">Mild</option>
                      <option value="Medium">Medium</option>
                      <option value="Spicy">Spicy</option>
                    </select>
                  </Field>
                ) : (
                  <div className="text-xs text-slate-500 flex items-center pt-3">Listed under Juice / Cold-Drinks</div>
                )}
              </div>

              {edit.item_kind === 'FOOD' && (
                <div className="rounded-xl bg-slate-50 p-3 mb-3 space-y-2">
                  <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                    <input type="checkbox" checked={!!edit.has_half_full} onChange={e => setEdit({ ...edit, has_half_full: e.target.checked })} />
                    Offer Half &amp; Full portions
                  </label>
                  {edit.has_half_full && (
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Half Price (₹)"><input className="input" type="number" min="0" value={edit.half_price} onChange={e => setEdit({ ...edit, half_price: +e.target.value })} /></Field>
                      <Field label="Full Price (₹)"><input className="input bg-slate-100" readOnly value={edit.price} /></Field>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          <div className="flex flex-wrap gap-4 mb-3 text-sm">
            <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={!!edit.is_bestseller} onChange={e => setEdit({ ...edit, is_bestseller: e.target.checked })} /> Mark as Bestseller</label>
            <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={!!edit.is_available} onChange={e => setEdit({ ...edit, is_available: e.target.checked })} /> Available now</label>
          </div>

          <button type="button" className="text-xs text-brand font-medium mb-3 block" onClick={() => setShowLangs(s => !s)}>
            {showLangs ? '▾ Hide Marathi / Hindi (Optional)' : '▸ Add Marathi / Hindi translations (Optional)'}
          </button>
          {showLangs && (
            <div className="grid grid-cols-2 gap-2">
              <Field label="मराठी (Optional)"><input className="input" value={edit.name_mr || ''} onChange={e => setEdit({ ...edit, name_mr: e.target.value })} /></Field>
              <Field label="हिन्दी (Optional)"><input className="input" value={edit.name_hi || ''} onChange={e => setEdit({ ...edit, name_hi: e.target.value })} /></Field>
            </div>
          )}

          <div className="flex gap-2">
            <button className="btn btn-primary flex-1" onClick={saveItem}>Save {edit.item_kind === 'ALCOHOL' ? 'Drink' : edit.item_kind === 'SOFT_DRINK' ? 'Beverage' : 'Dish'}</button>
            {edit.id && <button className="btn btn-danger" onClick={() => confirm('Delete item?') && wrap(() => api(`/api/owner/items/${edit.id}`, { method: 'DELETE' }), 'Deleted', () => { setEdit(null); reload(); })()}>Delete</button>}
          </div>
        </Modal>
      )}

      {opt && (
        <Modal title={`Option for ${opt.item.name}`} onClose={() => setOpt(null)}>
          <Field label="Type"><select className="input" value={opt.type} onChange={e => setOpt({ ...opt, type: e.target.value })}><option value="VARIANT">Variant (size/portion — pick one)</option><option value="ADDON">Add-on (pick many)</option></select></Field>
          <Field label="Name (e.g. Half, Full, 30ml, 60ml, Pint, Extra Cheese)"><input className="input" value={opt.name} onChange={e => setOpt({ ...opt, name: e.target.value })} /></Field>
          <Field label="Price difference from base ₹ (e.g. -60 for Half, +30 for Extra)"><input className="input" type="number" value={opt.price_delta} onChange={e => setOpt({ ...opt, price_delta: +e.target.value })} /></Field>
          <button className="btn btn-primary w-full" disabled={!opt.name} onClick={wrap(() => api(`/api/owner/items/${opt.item.id}/options`, { method: 'POST', body: { type: opt.type, name: opt.name, price_delta: opt.price_delta } }), 'Added', () => { setOpt(null); reload(); })}>Add</button>
        </Modal>
      )}
    </div>
  );
}

export function TablesAdmin({ hotelOverride }) {
  const [tables, load] = useApi('/api/owner/tables');
  const authHotel = useAuth(s => s.hotel);
  const hotel = hotelOverride || authHotel;
  const sub = useAuth(s => s.subscription);
  const [addMode, setAddMode] = useState('single');
  const [singleNum, setSingleNum] = useState('');
  const [floor, setFloor] = useState('Ground Floor');
  const [customFloor, setCustomFloor] = useState('');
  const [area, setArea] = useState('Main Hall');
  const [customArea, setCustomArea] = useState('');
  const [bulk, setBulk] = useState({ prefix: '', start: 1, count: 1 });
  const [bulkInitialized, setBulkInitialized] = useState(false);
  const [nums, setNums] = useState('');
  const [floorFilter, setFloorFilter] = useState('ALL');
  const [areaFilter, setAreaFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [view, setView] = useState('cards');
  const [qrImgs, setQrImgs] = useState({});
  const [preview, setPreview] = useState(null);
  const [editTable, setEditTable] = useState(null);
  const [newFloor, setNewFloor] = useState(null);

  const tableUrl = t => `${window.location.origin}/t/${t.slug || hotel?.slug}/${t.qr_token}`;
  const effectiveFloor = floor === '__CUSTOM__' ? (customFloor.trim() || 'Ground Floor') : floor;
  const effectiveArea = area === '__CUSTOM__' ? (customArea.trim() || 'Main Hall') : area;

  useEffect(() => {
    if (!tables?.length) return;
    let alive = true;
    (async () => {
      const map = {};
      for (const t of tables) {
        map[t.id] = await QRCode.toDataURL(tableUrl(t), { width: 320, margin: 1, color: { dark: '#0F172A', light: '#FFFFFF' } });
      }
      if (alive) setQrImgs(map);
    })();
    return () => { alive = false; };
  }, [tables, hotel?.slug]);

  useEffect(() => {
    if (!tables || bulkInitialized) return;
    const numeric = tables.map(t => Number(t.number)).filter(n => Number.isInteger(n) && n > 0);
    const next = numeric.length ? Math.max(...numeric) + 1 : 1;
    setBulk(b => ({ ...b, start: next }));
    setSingleNum(String(next));
    setBulkInitialized(true);
  }, [tables, bulkInitialized]);

  const bulkNumbers = () => {
    const s = Math.max(1, Math.floor(+bulk.start || 1));
    const c = Math.max(1, Math.min(50, Math.floor(+bulk.count || 1)));
    const out = [];
    for (let i = 0; i < c; i++) out.push(`${bulk.prefix.trim()}${s + i}`);
    return out;
  };

  const addSingle = wrap(
    () => api('/api/owner/tables', { method: 'POST', body: { numbers: [singleNum.trim()], floor: effectiveFloor, area: effectiveArea } }),
    `Table ${singleNum.trim()} created with QR`,
    () => {
      const n = Number(singleNum);
      setSingleNum(Number.isInteger(n) && n > 0 ? String(n + 1) : '');
      load();
    }
  );
  const addBulk = wrap(
    () => api('/api/owner/tables', { method: 'POST', body: { numbers: bulkNumbers(), floor: effectiveFloor, area: effectiveArea } }),
    `${bulkNumbers().length} table(s) created with QR`,
    () => {
      const s = Math.max(1, Math.floor(+bulk.start || 1));
      const c = Math.max(1, Math.floor(+bulk.count || 1));
      setBulk(b => ({ ...b, start: s + c }));
      load();
    }
  );
  const addCustom = wrap(
    () => api('/api/owner/tables', { method: 'POST', body: { numbers: nums.split(',').map(s => s.trim()).filter(Boolean), floor: effectiveFloor, area: effectiveArea } }),
    'Tables & QR codes created',
    () => { setNums(''); load(); }
  );

  const downloadQrCard = async t => {
    const url = tableUrl(t);
    const qrData = await QRCode.toDataURL(url, { width: 520, margin: 2, color: { dark: '#0F172A', light: '#FFFFFF' } });
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 840;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = hotel?.brand_color || '#EA580C';
    ctx.lineWidth = 12;
    ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);
    ctx.fillStyle = hotel?.brand_color || '#EA580C';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(hotel?.name || 'Hotel QR Ordering', canvas.width / 2, 95);
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 80, 140, 480, 480);
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 52px sans-serif';
      ctx.fillText(`Table ${t.number}`, canvas.width / 2, 685);
      ctx.fillStyle = '#475569';
      ctx.font = '26px sans-serif';
      ctx.fillText(`${t.floor || 'Ground Floor'} · ${t.area || 'Main Hall'}`, canvas.width / 2, 730);
      ctx.fillStyle = '#64748B';
      ctx.font = '22px sans-serif';
      ctx.fillText('Scan to view menu, order & pay', canvas.width / 2, 775);
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `table-${t.number}-qr.png`;
      a.click();
    };
    img.src = qrData;
  };

  const floors = useMemo(() => ['ALL', ...sortFloors(new Set((tables || []).map(t => t.floor || 'Ground Floor')))], [tables]);
  const areas = useMemo(() => ['ALL', ...new Set((tables || []).map(t => t.area || 'Main Hall'))], [tables]);
  const visible = useMemo(() => [...(tables || [])]
    .filter(t => {
      if (floorFilter !== 'ALL' && (t.floor || 'Ground Floor') !== floorFilter) return false;
      if (areaFilter !== 'ALL' && (t.area || 'Main Hall') !== areaFilter) return false;
      if (statusFilter === 'ACTIVE' && !t.is_active) return false;
      if (statusFilter === 'DISABLED' && t.is_active) return false;
      if (statusFilter === 'BUSY' && (!t.is_active || t.state === 'AVAILABLE')) return false;
      return true;
    })
    .sort((a, b) => {
      const fr = floorRank(a.floor) - floorRank(b.floor);
      if (fr !== 0) return fr;
      const ar = String(a.area || 'Main Hall').localeCompare(String(b.area || 'Main Hall'));
      if (ar !== 0) return ar;
      return String(a.number).localeCompare(String(b.number), undefined, { numeric: true });
    }), [tables, floorFilter, areaFilter, statusFilter]);
  const maxTables = sub?.limits?.maxTables;
  const used = tables?.length || 0;
  const openNewFloorModal = () => {
    const numeric = (tables || []).map(t => Number(t.number)).filter(n => Number.isInteger(n) && n > 0);
    const nextNum = numeric.length ? Math.max(...numeric) + 1 : 1;
    const existing = new Set((tables || []).map(t => t.floor || 'Ground Floor'));
    const suggested = DEFAULT_FLOORS.find(fl => !existing.has(fl)) || 'Rooftop';
    setNewFloor({ floorName: suggested, areaName: 'Main Hall', prefix: '', start: nextNum, count: 4 });
  };

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="font-heading font-semibold text-lg inline-flex items-center gap-2"><IconBuilding className="w-5 h-5 text-brand" /> Floors &amp; Areas Setup</h3>
            <p className="text-xs text-slate-500">Click any floor below to filter tables, or click <b>+ Add New Floor</b> to create a new floor with tables &amp; QRs in one step.</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={openNewFloorModal}>+ Add New Floor</button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <button
            type="button"
            onClick={() => { setFloorFilter('ALL'); setAreaFilter('ALL'); }}
            className={`text-left p-3 rounded-xl border transition ${floorFilter === 'ALL' ? 'bg-ink text-white border-ink' : 'bg-slate-50 border-slate-200 hover:border-slate-400'}`}
          >
            <div className="text-xs opacity-75">All Floors</div>
            <div className="font-heading font-bold text-lg">{used} tables</div>
          </button>
          {floors.filter(fl => fl !== 'ALL').map(fl => {
            const flTables = (tables || []).filter(t => (t.floor || 'Ground Floor') === fl);
            const occ = flTables.filter(t => t.state !== 'AVAILABLE').length;
            return (
              <button
                key={fl}
                type="button"
                onClick={() => { setFloorFilter(fl); setFloor(DEFAULT_FLOORS.includes(fl) ? fl : '__CUSTOM__'); if (!DEFAULT_FLOORS.includes(fl)) setCustomFloor(fl); }}
                className={`text-left p-3 rounded-xl border transition ${floorFilter === fl ? 'bg-brand text-white border-brand shadow-sm' : 'bg-white border-slate-200 hover:border-brand'}`}
              >
                <div className="font-semibold text-sm truncate">{fl}</div>
                <div className={`text-xs mt-0.5 ${floorFilter === fl ? 'text-white/90' : 'text-slate-500'}`}>{flTables.length} tables · {occ} busy</div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="font-heading font-semibold text-lg">Tables, Floors, Areas &amp; QR Codes</h3>
            <p className="text-xs text-slate-500">
              Add tables to any floor (Ground, 1st, 2nd, Rooftop) and area (Garden, AC, Bar) and generate unique QR codes. {maxTables ? `Using ${used} of ${maxTables} tables (${sub?.plan} plan).` : `Total tables: ${used}`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" onClick={() => openFile(`/api/owner/tables-qr.pdf?origin=${encodeURIComponent(window.location.origin)}`)}>
              <IconPrint className="w-4 h-4" />
              <span>Printable QR Sheet (PDF)</span>
            </button>
            <div className="flex rounded-xl border overflow-hidden">
              {[['cards', 'QR Cards'], ['list', 'Table List']].map(([k, l]) => (
                <button key={k} className={`px-3 py-2 text-sm font-medium ${view === k ? 'bg-ink text-white' : 'bg-white text-ink'}`} onClick={() => setView(k)}>{l}</button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 mb-3 bg-slate-50 p-3 rounded-xl">
          <Field label="Select Floor">
            <select className="input" value={floor} onChange={e => setFloor(e.target.value)}>
              {DEFAULT_FLOORS.map(fl => <option key={fl} value={fl}>{fl}</option>)}
              <option value="__CUSTOM__">+ Custom Floor Name…</option>
            </select>
          </Field>
          {floor === '__CUSTOM__' && (
            <Field label="Custom Floor Name"><input className="input" placeholder="e.g. 4th Floor, Mezzanine" value={customFloor} onChange={e => setCustomFloor(e.target.value)} /></Field>
          )}
          <Field label="Select Area / Section">
            <select className="input" value={area} onChange={e => setArea(e.target.value)}>
              {DEFAULT_AREAS.map(a => <option key={a} value={a}>{a}</option>)}
              <option value="__CUSTOM__">+ Custom Area Name…</option>
            </select>
          </Field>
          {area === '__CUSTOM__' && (
            <Field label="Custom Area Name"><input className="input" placeholder="e.g. Poolside, Terrace" value={customArea} onChange={e => setCustomArea(e.target.value)} /></Field>
          )}
          <div className="flex items-end mb-3">
            <div className="flex gap-1.5 flex-wrap">
              {[['single', 'Add 1 Table'], ['bulk', 'Bulk Add (Exact Count)'], ['custom', 'Comma List']].map(([k, l]) => (
                <button key={k} type="button" className={`btn !py-2 !px-3 !min-h-[44px] text-xs ${addMode === k ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setAddMode(k)}>{l}</button>
              ))}
            </div>
          </div>
        </div>

        {addMode === 'single' && (
          <div className="flex flex-wrap gap-2 items-end bg-slate-50 p-3 rounded-xl">
            <div className="flex-1 min-w-[200px]">
              <Field label={`Table Number (${effectiveFloor} · ${effectiveArea})`}><input className="input" placeholder="e.g. 9, F2-1, AC-4" value={singleNum} onChange={e => setSingleNum(e.target.value)} /></Field>
            </div>
            <button className="btn btn-primary mb-3" disabled={!singleNum.trim()} onClick={addSingle}>+ Add 1 Table &amp; Create QR</button>
          </div>
        )}

        {addMode === 'bulk' && (
          <div className="grid sm:grid-cols-4 gap-2 items-end bg-slate-50 p-3 rounded-xl">
            <Field label="Prefix (optional, e.g. F2-)"><input className="input" placeholder="Optional" value={bulk.prefix} onChange={e => setBulk({ ...bulk, prefix: e.target.value })} /></Field>
            <Field label="Start Number"><input className="input" type="number" min="1" value={bulk.start} onChange={e => setBulk({ ...bulk, start: e.target.value })} /></Field>
            <Field label="How many tables to add?"><input className="input" type="number" min="1" max="50" value={bulk.count} onChange={e => setBulk({ ...bulk, count: e.target.value })} /></Field>
            <div className="mb-3">
              <button className="btn btn-primary w-full" onClick={addBulk}>+ Add {bulkNumbers().length} Table(s)</button>
            </div>
            <div className="sm:col-span-4 text-xs text-slate-500">Will create in <b>{effectiveFloor} · {effectiveArea}</b>: {bulkNumbers().slice(0, 10).join(', ')}{bulkNumbers().length > 10 ? ` … (${bulkNumbers().length} total)` : ''}</div>
          </div>
        )}

        {addMode === 'custom' && (
          <div className="flex flex-wrap gap-2 items-end bg-slate-50 p-3 rounded-xl">
            <div className="flex-1 min-w-[220px]">
              <Field label={`Comma-separated names (${effectiveFloor} · ${effectiveArea})`}>
                <input className="input" placeholder="A1, A2, Rooftop-1" value={nums} onChange={e => setNums(e.target.value)} />
              </Field>
            </div>
            <button className="btn btn-primary mb-3" disabled={!nums.trim()} onClick={addCustom}>+ Add Tables &amp; Generate QR</button>
          </div>
        )}
      </div>

      <div className="card !p-3 flex flex-wrap items-center gap-2">
        <select className="input !w-auto !min-h-[38px] !py-1.5 text-xs font-semibold" value={floorFilter} onChange={e => setFloorFilter(e.target.value)}>
          {floors.map(fl => <option key={fl} value={fl}>{fl === 'ALL' ? `All Floors (${tables?.length || 0})` : `${fl} (${(tables || []).filter(t => (t.floor || 'Ground Floor') === fl).length})`}</option>)}
        </select>
        <select className="input !w-auto !min-h-[38px] !py-1.5 text-xs font-semibold" value={areaFilter} onChange={e => setAreaFilter(e.target.value)}>
          {areas.map(a => <option key={a} value={a}>{a === 'ALL' ? `All Areas (${tables?.length || 0})` : `${a} (${(tables || []).filter(t => (t.area || 'Main Hall') === a).length})`}</option>)}
        </select>
        <select className="input !w-auto !min-h-[38px] !py-1.5 text-xs font-semibold" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="ALL">All Status</option>
          <option value="ACTIVE">Active Only</option>
          <option value="BUSY">Occupied / Bill Pending</option>
          <option value="DISABLED">Disabled Only</option>
        </select>
        {(floorFilter !== 'ALL' || areaFilter !== 'ALL' || statusFilter !== 'ALL') && (
          <button type="button" className="text-xs font-semibold text-brand hover:underline ml-auto" onClick={() => { setFloorFilter('ALL'); setAreaFilter('ALL'); setStatusFilter('ALL'); }}>
            Reset Filters
          </button>
        )}
      </div>

      {view === 'cards' ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {visible.map(t => {
            const url = tableUrl(t);
            const st = t.is_active ? t.state : 'DISABLED';
            return (
              <div key={t.id} className="card flex flex-col items-center text-center gap-2">
                <div className="w-full flex items-start justify-between gap-1">
                  <div className="text-left">
                    <div className="font-heading font-bold text-xl leading-tight">Table {t.number}</div>
                    <div className="flex flex-wrap gap-1 mt-0.5">
                      <span className="inline-block text-[11px] font-medium px-2 py-0.5 rounded bg-orange-50 text-brand">{t.floor || 'Ground Floor'}</span>
                      <span className="inline-block text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600">{t.area || 'Main Hall'}</span>
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATE_STYLE[st]}`}>{st.replace('_', ' ')}</span>
                </div>
                {qrImgs[t.id] ? (
                  <button type="button" onClick={() => setPreview(t)} className="p-2 rounded-xl border bg-white hover:shadow transition" title="Click to enlarge QR">
                    <img src={qrImgs[t.id]} alt={`QR Table ${t.number}`} className="w-40 h-40" />
                  </button>
                ) : (
                  <div className="w-44 h-44 rounded-xl bg-slate-100 grid place-items-center text-xs text-slate-400">Generating QR…</div>
                )}
                <div className="grid grid-cols-2 gap-1.5 w-full mt-1">
                  <a href={url} target="_blank" rel="noreferrer" className="btn btn-primary !py-2 !min-h-[38px] text-xs">Open Menu</a>
                  <button className="btn btn-ghost !py-2 !min-h-[38px] text-xs" onClick={() => downloadQrCard(t)}><IconDownload className="w-3.5 h-3.5" /> PNG Card</button>
                  <button className="btn btn-ghost !py-1.5 !min-h-[36px] text-xs" onClick={() => { navigator.clipboard?.writeText(url); toast('QR link copied'); }}>Copy Link</button>
                  <button className="btn btn-ghost !py-1.5 !min-h-[36px] text-xs" onClick={() => setEditTable({ id: t.id, number: t.number, floor: t.floor || 'Ground Floor', area: t.area || 'Main Hall' })}>Edit Floor/Area</button>
                </div>
                <div className="flex gap-1.5 w-full text-xs pt-1 border-t">
                  <button className="btn btn-ghost flex-1 !py-1.5 !min-h-[34px] text-xs" onClick={() => confirm('Old printed QR will stop working. Generate a new QR token?') && wrap(() => api(`/api/owner/tables/${t.id}/regenerate-token`, { method: 'POST' }), 'New QR token generated', load)()}><IconRefresh className="w-3.5 h-3.5" /> New QR</button>
                  <button className="btn btn-ghost flex-1 !py-1.5 !min-h-[34px] text-xs" onClick={wrap(() => api(`/api/owner/tables/${t.id}`, { method: 'PATCH', body: { is_active: !t.is_active } }), 'Updated', load)}>{t.is_active ? 'Disable' : 'Enable'}</button>
                  <button className="btn btn-ghost !py-1.5 !min-h-[34px] text-xs text-pend" title="Delete table" onClick={() => confirm(`Delete Table ${t.number}?`) && wrap(() => api(`/api/owner/tables/${t.id}`, { method: 'DELETE' }), 'Deleted', load)()}><IconTrash className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            );
          })}
          {tables && !visible.length && <div className="card sm:col-span-2 lg:col-span-4 text-center py-10 text-slate-500">No tables in this floor/area yet.</div>}
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full zebra">
            <thead><tr><th className="th">Table</th><th className="th">Floor</th><th className="th">Area</th><th className="th">State</th><th className="th">QR Link</th><th /></tr></thead>
            <tbody>
              {visible.map(t => {
                const url = tableUrl(t);
                return (
                  <tr key={t.id}>
                    <td className="td font-semibold">Table {t.number}</td>
                    <td className="td">{t.floor || 'Ground Floor'}</td>
                    <td className="td">{t.area || 'Main Hall'}</td>
                    <td className="td">{t.is_active ? t.state : 'DISABLED'}</td>
                    <td className="td text-xs max-w-xs truncate"><a className="text-brand underline" href={url} target="_blank" rel="noreferrer">{url}</a></td>
                    <td className="td whitespace-nowrap space-x-1">
                      <button className="btn btn-ghost !py-1" onClick={() => setPreview(t)}>View QR</button>
                      <button className="btn btn-ghost !py-1" onClick={() => setEditTable({ id: t.id, number: t.number, floor: t.floor || 'Ground Floor', area: t.area || 'Main Hall' })}>Edit</button>
                      <button className="btn btn-ghost !py-1" onClick={() => downloadQrCard(t)}>PNG</button>
                      <button className="btn btn-ghost !py-1" onClick={() => { navigator.clipboard?.writeText(url); toast('Link copied'); }}>Copy</button>
                      <button className="btn btn-ghost !py-1 text-pend" onClick={() => confirm('Delete table?') && wrap(() => api(`/api/owner/tables/${t.id}`, { method: 'DELETE' }), 'Deleted', load)()}>Delete</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {preview && (
        <Modal title={`Table ${preview.number} · ${preview.floor || 'Ground Floor'} · ${preview.area || 'Main Hall'}`} onClose={() => setPreview(null)}>
          <div className="text-center space-y-3">
            <div className="text-sm font-semibold text-brand">{hotel?.name}</div>
            {qrImgs[preview.id] && <img src={qrImgs[preview.id]} alt={`QR Table ${preview.number}`} className="mx-auto w-64 h-64 border rounded-2xl p-2" />}
            <div className="text-xs text-slate-500 break-all bg-slate-50 p-2 rounded-lg">{tableUrl(preview)}</div>
            <div className="flex gap-2">
              <a href={tableUrl(preview)} target="_blank" rel="noreferrer" className="btn btn-primary flex-1">Open Guest Page</a>
              <button className="btn btn-ghost flex-1" onClick={() => downloadQrCard(preview)}>Download PNG</button>
            </div>
          </div>
        </Modal>
      )}

      {editTable && (
        <Modal title={`Edit Table ${editTable.number}`} onClose={() => setEditTable(null)}>
          <Field label="Table Number"><input className="input" value={editTable.number} onChange={e => setEditTable({ ...editTable, number: e.target.value })} /></Field>
          <Field label="Floor">
            <input className="input" list="hotel-floors" value={editTable.floor || ''} onChange={e => setEditTable({ ...editTable, floor: e.target.value })} />
            <datalist id="hotel-floors">{DEFAULT_FLOORS.map(fl => <option key={fl} value={fl} />)}</datalist>
          </Field>
          <Field label="Area / Section">
            <input className="input" list="hotel-areas" value={editTable.area} onChange={e => setEditTable({ ...editTable, area: e.target.value })} />
            <datalist id="hotel-areas">{DEFAULT_AREAS.map(a => <option key={a} value={a} />)}</datalist>
          </Field>
          <button className="btn btn-primary w-full" onClick={wrap(() => api(`/api/owner/tables/${editTable.id}`, { method: 'PATCH', body: { number: editTable.number, floor: editTable.floor, area: editTable.area } }), 'Table updated', () => { setEditTable(null); load(); })}>Save Changes</button>
        </Modal>
      )}

      {newFloor && (
        <Modal title="Add New Floor & Create Tables" onClose={() => setNewFloor(null)}>
          <p className="text-xs text-slate-500 mb-3">Create a new hotel floor and automatically generate ready-to-print table QR codes for it.</p>
          <Field label="Floor Name (choose or type custom)">
            <input className="input" list="new-floor-list" placeholder="e.g. 2nd Floor, 3rd Floor, Rooftop" value={newFloor.floorName} onChange={e => setNewFloor({ ...newFloor, floorName: e.target.value })} />
            <datalist id="new-floor-list">{DEFAULT_FLOORS.map(fl => <option key={fl} value={fl} />)}</datalist>
          </Field>
          <Field label="Area / Hall on this Floor">
            <input className="input" list="new-floor-area" placeholder="e.g. AC Hall, Bar Lounge, Terrace" value={newFloor.areaName} onChange={e => setNewFloor({ ...newFloor, areaName: e.target.value })} />
            <datalist id="new-floor-area">{DEFAULT_AREAS.map(a => <option key={a} value={a} />)}</datalist>
          </Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Prefix (optional)"><input className="input" placeholder="e.g. F2-" value={newFloor.prefix} onChange={e => setNewFloor({ ...newFloor, prefix: e.target.value })} /></Field>
            <Field label="Start Table #"><input className="input" type="number" min="1" value={newFloor.start} onChange={e => setNewFloor({ ...newFloor, start: +e.target.value })} /></Field>
            <Field label="Tables Count"><input className="input" type="number" min="1" max="30" value={newFloor.count} onChange={e => setNewFloor({ ...newFloor, count: +e.target.value })} /></Field>
          </div>
          <div className="text-xs text-slate-500 bg-slate-50 p-2.5 rounded-xl mb-3">
            Will create <b>{Math.max(1, Math.min(30, +newFloor.count || 1))}</b> tables on <b>{newFloor.floorName || 'Ground Floor'} · {newFloor.areaName || 'Main Hall'}</b>
          </div>
          <button
            className="btn btn-primary w-full"
            disabled={!newFloor.floorName.trim()}
            onClick={wrap(async () => {
              const s = Math.max(1, Math.floor(+newFloor.start || 1));
              const c = Math.max(1, Math.min(30, Math.floor(+newFloor.count || 1)));
              const numbers = Array.from({ length: c }, (_, i) => `${newFloor.prefix.trim()}${s + i}`);
              await api('/api/owner/tables', { method: 'POST', body: { numbers, floor: newFloor.floorName.trim(), area: newFloor.areaName.trim() || 'Main Hall' } });
              setFloorFilter(newFloor.floorName.trim());
            }, `Floor "${newFloor.floorName.trim()}" created with tables & QR codes`, () => { setNewFloor(null); load(); })}
          >
            Create Floor &amp; Generate QRs
          </button>
        </Modal>
      )}
    </div>
  );
}

const ROLE_PRESETS = {
  CASHIER: { floor_view: true, take_orders: true, billing_payments: true, manage_tables_qr: true, manage_menu: false, manage_staff: false, view_reports: true, void_reopen_transfer: false, kitchen_access: false, bar_access: false, settings_access: false },
  MANAGER: { floor_view: true, take_orders: true, billing_payments: true, manage_tables_qr: true, manage_menu: true, manage_staff: true, view_reports: true, void_reopen_transfer: true, kitchen_access: true, bar_access: true, settings_access: false },
  WAITER: { floor_view: true, take_orders: true, billing_payments: false, manage_tables_qr: false, manage_menu: false, manage_staff: false, view_reports: false, void_reopen_transfer: false, kitchen_access: true, bar_access: true, settings_access: false },
  KITCHEN: { floor_view: false, take_orders: false, billing_payments: false, manage_tables_qr: false, manage_menu: false, manage_staff: false, view_reports: false, void_reopen_transfer: false, kitchen_access: true, bar_access: false, settings_access: false },
  BAR: { floor_view: false, take_orders: false, billing_payments: false, manage_tables_qr: false, manage_menu: false, manage_staff: false, view_reports: false, void_reopen_transfer: false, kitchen_access: false, bar_access: true, settings_access: false },
};

export function StaffAdmin({ hotelOverride }) {
  const [users, load] = useApi('/api/owner/users');
  const [permSchema] = useApi('/api/owner/permissions-schema');
  const authHotel = useAuth(s => s.hotel);
  const hotel = hotelOverride || authHotel;
  const sub = useAuth(s => s.subscription);
  const [f, setF] = useState({ name: '', email: '', password: '', pin: '', role: 'MANAGER', permissions: { ...ROLE_PRESETS.MANAGER } });
  const [editPerms, setEditPerms] = useState(null);
  const [staffSearch, setStaffSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [activeFilter, setActiveFilter] = useState('ALL');
  const activeStaff = (users || []).filter(u => u.is_active && u.role !== 'OWNER').length;
  const filteredUsers = (users || []).filter(u => {
    if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
    if (activeFilter === 'ACTIVE' && !u.is_active) return false;
    if (activeFilter === 'DISABLED' && u.is_active) return false;
    if (staffSearch && !u.name.toLowerCase().includes(staffSearch.toLowerCase()) && !u.email.toLowerCase().includes(staffSearch.toLowerCase())) return false;
    return true;
  });

  const setRole = role => setF(prev => ({ ...prev, role, permissions: { ...(ROLE_PRESETS[role] || {}) } }));

  return (
    <div className="grid lg:grid-cols-2 gap-4">
      <div className="card">
        <h3 className="font-heading font-semibold mb-1">Add Staff &amp; Assign Role Permissions</h3>
        <p className="text-xs text-slate-500 mb-3">
          {sub?.limits?.maxStaff ? `Active staff: ${activeStaff} / ${sub.limits.maxStaff} (${sub.plan} plan). ` : ''}
          Staff with a PIN can sign in fast using Restaurant ID: <b>{hotel?.slug}</b>
        </p>
        <Field label="Name"><input className="input" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Email"><input className="input" type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Password (8+ chars)"><input className="input" type="password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /></Field>
          <Field label="PIN (4-6 digits, optional)"><input className="input" inputMode="numeric" maxLength={6} value={f.pin} onChange={e => setF({ ...f, pin: e.target.value })} /></Field>
        </div>
        <Field label="Role">
          <select className="input" value={f.role} onChange={e => setRole(e.target.value)}>
            <option value="MANAGER">MANAGER (Captain / Floor &amp; Staff Manager)</option>
            <option value="CASHIER">CASHIER (Counter Boss / Billing, Tables, Reports)</option>
            <option value="WAITER">WAITER (Orders &amp; Waiter Calls)</option>
            <option value="KITCHEN">KITCHEN (Kitchen Food KOT Screen)</option>
            <option value="BAR">BAR (Bar Counter Drinks &amp; Alcohol KOT)</option>
          </select>
        </Field>
        {permSchema && (
          <div className="rounded-xl bg-slate-50 p-3 mb-3">
            <div className="text-xs font-semibold text-slate-600 mb-2">Role Permissions (Customize for this user)</div>
            <div className="grid sm:grid-cols-2 gap-1.5 text-xs">
              {permSchema.map(p => (
                <label key={p.key} className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={!!f.permissions?.[p.key]} onChange={e => setF({ ...f, permissions: { ...f.permissions, [p.key]: e.target.checked } })} />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
          </div>
        )}
        <button className="btn btn-primary w-full" onClick={wrap(() => api('/api/owner/users', { method: 'POST', body: { ...f, pin: f.pin || undefined } }), 'Staff added', () => { setF({ name: '', email: '', password: '', pin: '', role: 'MANAGER', permissions: { ...ROLE_PRESETS.MANAGER } }); load(); })}>Add Staff Member</button>
      </div>

      <div className="card overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="font-heading font-semibold">Team &amp; Permissions ({filteredUsers.length})</h3>
          <div className="flex flex-wrap gap-2">
            <input className="input !w-36 !min-h-[36px] !py-1 text-xs" placeholder="Search staff…" value={staffSearch} onChange={e => setStaffSearch(e.target.value)} />
            <select className="input !w-32 !min-h-[36px] !py-1 text-xs" value={roleFilter} onChange={e => setRoleFilter(e.target.value)}>
              <option value="ALL">All Roles</option>
              <option value="OWNER">Owner</option>
              <option value="MANAGER">Manager</option>
              <option value="CASHIER">Cashier</option>
              <option value="WAITER">Waiter</option>
              <option value="KITCHEN">Kitchen</option>
              <option value="BAR">Bar Counter</option>
            </select>
            <select className="input !w-28 !min-h-[36px] !py-1 text-xs" value={activeFilter} onChange={e => setActiveFilter(e.target.value)}>
              <option value="ALL">All Status</option>
              <option value="ACTIVE">Active</option>
              <option value="DISABLED">Disabled</option>
            </select>
          </div>
        </div>
        <table className="w-full zebra">
          <thead><tr><th className="th">Name</th><th className="th">Role</th><th className="th">PIN</th><th /></tr></thead>
          <tbody>
            {filteredUsers.map(u => (
              <tr key={u.id}>
                <td className="td">{u.name}<div className="text-xs text-slate-400">{u.email}</div></td>
                <td className="td"><span className="px-2 py-0.5 rounded bg-slate-100 text-xs font-medium">{u.role}</span></td>
                <td className="td">{u.has_pin ? '••••' : '—'}</td>
                <td className="td whitespace-nowrap space-x-1">
                  {u.role !== 'OWNER' && <>
                    <button className="btn btn-primary !py-1 !min-h-[34px] text-xs" onClick={() => setEditPerms({ id: u.id, name: u.name, role: u.role, permissions: { ...(u.permissions || ROLE_PRESETS[u.role] || {}) } })}>Permissions</button>
                    <button className="btn btn-ghost !py-1 !min-h-[34px] text-xs" onClick={() => { const pin = prompt('New PIN (4-6 digits)'); pin && wrap(() => api(`/api/owner/users/${u.id}`, { method: 'PATCH', body: { pin } }), 'PIN updated', load)(); }}>PIN</button>
                    <button className="btn btn-ghost !py-1 !min-h-[34px] text-xs" onClick={() => { const password = prompt('New password (min 8 chars)'); password && wrap(() => api(`/api/owner/users/${u.id}`, { method: 'PATCH', body: { password } }), 'Password updated', load)(); }}>Pass</button>
                    <button className="btn btn-ghost !py-1 !min-h-[34px] text-xs" onClick={wrap(() => api(`/api/owner/users/${u.id}`, { method: 'PATCH', body: { is_active: !u.is_active } }), 'Updated', load)}>{u.is_active ? 'Disable' : 'Enable'}</button>
                  </>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editPerms && (
        <Modal title={`Permissions · ${editPerms.name} (${editPerms.role})`} onClose={() => setEditPerms(null)}>
          <Field label="Role">
            <select className="input" value={editPerms.role} onChange={e => setEditPerms({ ...editPerms, role: e.target.value, permissions: { ...(ROLE_PRESETS[e.target.value] || {}) } })}>
              {['MANAGER', 'CASHIER', 'WAITER', 'KITCHEN', 'BAR'].map(r => <option key={r}>{r}</option>)}
            </select>
          </Field>
          <div className="space-y-2 mb-4">
            {(permSchema || []).map(p => (
              <label key={p.key} className="flex items-center gap-2 text-sm py-1 border-b border-slate-100 cursor-pointer">
                <input type="checkbox" checked={!!editPerms.permissions?.[p.key]} onChange={e => setEditPerms({ ...editPerms, permissions: { ...editPerms.permissions, [p.key]: e.target.checked } })} />
                <span>{p.label}</span>
              </label>
            ))}
          </div>
          <button className="btn btn-primary w-full" onClick={wrap(() => api(`/api/owner/users/${editPerms.id}`, { method: 'PATCH', body: { role: editPerms.role, permissions: editPerms.permissions } }), 'Permissions updated', () => { setEditPerms(null); load(); })}>Save Permissions</button>
        </Modal>
      )}
    </div>
  );
}

export function BankAdmin() {
  const [s, load] = useApi('/api/owner/settings');
  const role = useAuth(x => x.user.role);
  const [bank, setBank] = useState({ upi_id: '', upi_name: '', bank_account_name: '', bank_name: '', bank_account_number: '', bank_ifsc: '' });
  const [g, setG] = useState({ provider: 'NONE', key_id: '', key_secret: '', webhook_secret: '' });
  const [sampleQr, setSampleQr] = useState('');
  const dis = !['OWNER', 'SUPER_ADMIN'].includes(role);
  const api0 = BASE || location.origin.replace(/:\d+$/, ':4000');

  useEffect(() => {
    if (!s) return;
    setBank({
      upi_id: s.upi_id || '',
      upi_name: s.upi_name || s.name || '',
      bank_account_name: s.bank_account_name || s.name || '',
      bank_name: s.bank_name || '',
      bank_account_number: s.bank_account_number || '',
      bank_ifsc: s.bank_ifsc || '',
    });
    setG(prev => ({ ...prev, provider: s.gateway_provider || 'NONE', key_id: s.gateway_key_id || '' }));
  }, [s]);

  useEffect(() => {
    if (!bank.upi_id.trim()) { setSampleQr(''); return; }
    const uri = `upi://pay?${new URLSearchParams({ pa: bank.upi_id.trim(), pn: bank.upi_name.trim() || s?.name || 'Hotel', am: '100.00', cu: 'INR', tn: 'Sample Bill QR' }).toString()}`;
    QRCode.toDataURL(uri, { width: 220, margin: 1 }).then(setSampleQr).catch(() => setSampleQr(''));
  }, [bank.upi_id, bank.upi_name, s?.name]);

  if (!s) return null;

  return (
    <div className="space-y-4">
      <div className="card bg-gradient-to-r from-emerald-50 to-teal-50 border-emerald-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-heading font-bold text-lg text-emerald-950 inline-flex items-center gap-2"><IconBank className="w-5 h-5 text-emerald-700" /> Hotel Bank Account &amp; Direct Online Payments</h2>
            <p className="text-xs text-emerald-800 mt-0.5">
              All customer UPI scans (PhonePe / Google Pay / Paytm) and bill QRs settle <b>directly into your hotel&apos;s linked bank account</b> with zero middleman holding.
            </p>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-white border border-emerald-200 text-xs font-semibold text-emerald-800">
            {bank.upi_id ? `Active UPI: ${bank.upi_id}` : 'UPI ID not linked yet'}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-3 pt-3 border-t border-emerald-200/70 text-xs">
          <div className={`rounded-xl px-3 py-2 border ${bank.bank_account_number && bank.bank_ifsc ? 'bg-white border-emerald-300 text-emerald-900' : 'bg-white/70 border-slate-200 text-slate-500'}`}>
            <b>1. Bank Account:</b> {bank.bank_account_number && bank.bank_ifsc ? `✓ ${bank.bank_name || 'Linked'} (••••${bank.bank_account_number.slice(-4)})` : 'Pending (A/C + IFSC)'}
          </div>
          <div className={`rounded-xl px-3 py-2 border ${bank.upi_id ? 'bg-white border-emerald-300 text-emerald-900' : 'bg-white/70 border-slate-200 text-slate-500'}`}>
            <b>2. Direct UPI VPA:</b> {bank.upi_id ? `✓ ${bank.upi_id}` : 'Pending (e.g. hotel@okaxis)'}
          </div>
          <div className={`rounded-xl px-3 py-2 border ${bank.upi_id ? 'bg-white border-emerald-300 text-emerald-900' : 'bg-white/70 border-slate-200 text-slate-500'}`}>
            <b>3. Cashier Verification:</b> {bank.upi_id ? '✓ Guest UPI claims notify Counter' : 'Waiting for Step 2'}
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="card space-y-2">
          <h3 className="font-heading font-semibold">1. Bank Account &amp; Direct UPI Details</h3>
          {dis && <p className="text-xs text-amber-700 bg-amber-50 p-2 rounded-lg">Read-only view: Only the Hotel Owner or Super Admin can change bank details.</p>}
          <div className="grid sm:grid-cols-2 gap-2">
            <Field label="Account Holder / Business Name"><input className="input" disabled={dis} placeholder="e.g. Demo Hotel Pvt Ltd" value={bank.bank_account_name} onChange={e => setBank({ ...bank, bank_account_name: e.target.value })} /></Field>
            <Field label="Bank Name"><input className="input" disabled={dis} placeholder="e.g. HDFC Bank, SBI, ICICI" value={bank.bank_name} onChange={e => setBank({ ...bank, bank_name: e.target.value })} /></Field>
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            <Field label="Bank Account Number (9-18 digits)"><input className="input font-mono" inputMode="numeric" disabled={dis} placeholder="e.g. 50200019283746" value={bank.bank_account_number} onChange={e => setBank({ ...bank, bank_account_number: e.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="IFSC Code (11 chars)"><input className="input uppercase font-mono" maxLength={11} disabled={dis} placeholder="e.g. HDFC0001234" value={bank.bank_ifsc} onChange={e => setBank({ ...bank, bank_ifsc: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} /></Field>
          </div>

          <div className="rounded-xl bg-slate-50 border p-3 space-y-2 mt-2">
            <div className="text-xs font-semibold text-slate-700">Instant UPI VPA (Generates Exact-Amount QR on Every Customer Bill &amp; PDF)</div>
            <div className="grid sm:grid-cols-2 gap-2">
              <Field label="Hotel UPI ID (VPA)"><input className="input !bg-white" disabled={dis} placeholder="e.g. hotelname@okaxis" value={bank.upi_id} onChange={e => setBank({ ...bank, upi_id: e.target.value })} /></Field>
              <Field label="Payee Name on PhonePe / GPay"><input className="input !bg-white" disabled={dis} placeholder="Hotel Name" value={bank.upi_name} onChange={e => setBank({ ...bank, upi_name: e.target.value })} /></Field>
            </div>
          </div>

          {!dis && (
            <button
              className="btn btn-primary w-full mt-2"
              onClick={wrap(() => api('/api/owner/bank', { method: 'PUT', body: bank }), 'Bank & UPI details saved', load)}
            >
              Save Bank &amp; UPI Account Details
            </button>
          )}
        </div>

        <div className="space-y-4">
          <div className="card">
            <h3 className="font-heading font-semibold mb-1">2. Live Customer Bill QR Preview</h3>
            <p className="text-xs text-slate-500 mb-3">When a customer opens their Bill tab or receives a printed bill PDF, they get this exact-amount QR + one-tap PhonePe / Google Pay buttons.</p>
            {sampleQr ? (
              <div className="flex items-center gap-4 bg-slate-50 rounded-xl p-3 border">
                <img src={sampleQr} alt="Sample UPI QR" className="w-28 h-28 bg-white p-1.5 rounded-xl border shrink-0" />
                <div className="text-xs space-y-1 min-w-0">
                  <div className="font-semibold text-sm text-ink truncate">{bank.upi_name || s.name}</div>
                  <div className="text-emerald-700 font-medium break-all">UPI: {bank.upi_id}</div>
                  {bank.bank_name && <div className="text-slate-600">{bank.bank_name}{bank.bank_account_number ? ` · ••••${bank.bank_account_number.slice(-4)}` : ''}</div>}
                  <div className="text-slate-400">Sample ₹100 test QR (actual customer QR uses exact bill total)</div>
                </div>
              </div>
            ) : (
              <div className="text-xs text-amber-700 bg-amber-50 rounded-xl p-3">Enter your Hotel UPI ID on the left to enable scannable PhonePe / Google Pay / Paytm bill QR codes.</div>
            )}
          </div>

          <div className="card space-y-2">
            <h3 className="font-heading font-semibold">3. Automated Card / Razorpay Gateway (Optional)</h3>
            <p className="text-xs text-slate-500">Status: <b>{s.gateway_provider || 'Direct UPI QR only'}</b>{s.has_secret ? ' · keys encrypted' : ''}. Plan: {s.access?.plan}.</p>
            <Field label="Provider">
              <select className="input" disabled={dis} value={g.provider} onChange={e => setG({ ...g, provider: e.target.value })}>
                <option value="RAZORPAY">Razorpay (Direct settlement to hotel bank)</option>
                <option value="MOCK">Mock (demo/testing only)</option>
                <option value="NONE">Direct Hotel UPI QR + Cash only</option>
              </select>
            </Field>
            {g.provider === 'RAZORPAY' && <>
              <Field label="Key ID"><input className="input" disabled={dis} value={g.key_id} onChange={e => setG({ ...g, key_id: e.target.value })} /></Field>
              <Field label="Key secret (stored encrypted)"><input className="input" type="password" disabled={dis} value={g.key_secret} onChange={e => setG({ ...g, key_secret: e.target.value })} /></Field>
              <Field label="Webhook secret"><input className="input" type="password" disabled={dis} value={g.webhook_secret} onChange={e => setG({ ...g, webhook_secret: e.target.value })} /></Field>
            </>}
            {!dis && (
              <button className="btn btn-ghost w-full" onClick={wrap(() => api('/api/owner/gateway', { method: 'PUT', body: { provider: g.provider, key_id: g.key_id || undefined, key_secret: g.key_secret || undefined, webhook_secret: g.webhook_secret || undefined } }), 'Gateway saved', () => { setG({ ...g, key_secret: '', webhook_secret: '' }); load(); })}>Save Gateway Keys</button>
            )}
            <div className="text-[11px] bg-slate-50 rounded-xl p-2.5 break-all text-slate-500"><b>Webhook URL:</b> {api0}/api/webhooks/razorpay/{s.webhook_key}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SettingsAdmin() {
  const [s, load] = useApi('/api/owner/settings');
  const role = useAuth(x => x.user.role);
  const setSession = useAuth(x => x.setSession);
  const [g, setG] = useState({ provider: 'RAZORPAY', key_id: '', key_secret: '', webhook_secret: '', upi_id: '', upi_name: '' });
  const [f, setF] = useState(null);
  useEffect(() => {
    if (s) {
      setF({ ...s, is_open: !!s.is_open, has_bar: !!s.has_bar });
      setG(prev => ({ ...prev, provider: s.gateway_provider || 'NONE', key_id: s.gateway_key_id || '', upi_id: s.upi_id || '', upi_name: s.upi_name || s.name || '' }));
    }
  }, [s]);
  if (!f) return null;
  const set = k => e => setF({ ...f, [k]: e.target.type === 'number' ? +e.target.value : e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const dis = !['OWNER', 'SUPER_ADMIN'].includes(role);
  const api0 = BASE || location.origin.replace(/:\d+$/, ':4000');

  return (
    <div className="grid lg:grid-cols-2 gap-4">
      <div className="card">
        <h3 className="font-heading font-semibold mb-2">Restaurant &amp; bill settings</h3>
        {dis && <p className="text-xs text-slate-500 mb-2">Only the owner can change these.</p>}
        <Field label="Name"><input className="input" disabled={dis} value={f.name} onChange={set('name')} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="GSTIN"><input className="input" disabled={dis} value={f.gstin || ''} onChange={set('gstin')} /></Field>
          <Field label="Phone"><input className="input" disabled={dis} value={f.phone || ''} onChange={set('phone')} /></Field>
        </div>
        <Field label="Address"><input className="input" disabled={dis} value={f.address || ''} onChange={set('address')} /></Field>
        <Field label="Google Review Link (Optional — shown after customer payment)">
          <input className="input" disabled={dis} placeholder="https://g.page/r/.../review (leave blank for Google Maps search fallback)" value={f.google_review_url || ''} onChange={set('google_review_url')} />
        </Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="GST %"><input className="input" type="number" disabled={dis} value={f.tax_percent} onChange={set('tax_percent')} /></Field>
          <Field label="Service %"><input className="input" type="number" disabled={dis} value={f.service_charge_percent} onChange={set('service_charge_percent')} /></Field>
          <Field label="Staff discount limit %"><input className="input" type="number" disabled={dis} value={f.discount_limit_percent} onChange={set('discount_limit_percent')} /></Field>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Pending alert (min)"><input className="input" type="number" disabled={dis} value={f.pending_alert_minutes} onChange={set('pending_alert_minutes')} /></Field>
          <Field label="Bill prefix"><input className="input" disabled={dis} value={f.bill_prefix} onChange={set('bill_prefix')} /></Field>
          <Field label="Brand color"><input className="input !p-1" type="color" disabled={dis} value={f.brand_color} onChange={set('brand_color')} /></Field>
        </div>
        <ImagePicker label="Hotel Logo (Optional)" value={f.logo_url || ''} onChange={url => setF({ ...f, logo_url: url })} disabled={dis} />
        <label className="flex items-center gap-2 text-sm mb-2"><input type="checkbox" disabled={dis} checked={f.is_open} onChange={set('is_open')} /> Open for new orders</label>
        <label className="flex items-center gap-2 text-sm mb-3"><input type="checkbox" disabled={dis} checked={f.has_bar} onChange={set('has_bar')} /> Has Bar / Drinks station (enables Bar KOT routing)</label>
        <button
          className="btn btn-primary w-full"
          disabled={dis}
          onClick={wrap(async () => {
            await api('/api/owner/settings', { method: 'PUT', body: { name: f.name, gstin: f.gstin || null, address: f.address || null, phone: f.phone || null, tax_percent: f.tax_percent, service_charge_percent: f.service_charge_percent, discount_limit_percent: f.discount_limit_percent, pending_alert_minutes: f.pending_alert_minutes, brand_color: f.brand_color, logo_url: f.logo_url || '', bill_prefix: f.bill_prefix, is_open: f.is_open, has_bar: f.has_bar, upi_id: g.upi_id || null, upi_name: g.upi_name || null, google_review_url: f.google_review_url || '' } });
            if (role !== 'SUPER_ADMIN') {
              const me = await api('/api/auth/me');
              setSession(me);
            }
          }, 'Saved', load)}
        >
          Save settings
        </button>
      </div>

      <div className="space-y-4">
        <div className="card">
          <h3 className="font-heading font-semibold mb-1">Direct Bank Settlement (Hotel UPI &amp; Payment Gateway)</h3>
          <p className="text-xs text-slate-500 mb-3">
            Online customer payments go <b>directly to your hotel&apos;s bank account</b> (0% middleman holding). Configure your UPI ID for instant PhonePe / Google Pay / Paytm QR on every table bill, plus optional Razorpay keys.
          </p>
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 mb-3 space-y-2">
            <div className="text-xs font-semibold text-emerald-900">Direct Hotel UPI / Merchant VPA (Shows Exact-Amount QR on every Table Bill &amp; PDF)</div>
            <div className="grid sm:grid-cols-2 gap-2">
              <Field label="Hotel UPI ID (VPA)"><input className="input !bg-white" disabled={dis} placeholder="e.g. yourhotel@okaxis" value={g.upi_id} onChange={e => setG({ ...g, upi_id: e.target.value })} /></Field>
              <Field label="Bank / Account Payee Name"><input className="input !bg-white" disabled={dis} placeholder="Hotel Account Name" value={g.upi_name} onChange={e => setG({ ...g, upi_name: e.target.value })} /></Field>
            </div>
          </div>

          <p className="text-xs text-slate-500 mb-2">Gateway status: <b>{s.gateway_provider || 'not configured'}</b>{s.has_secret ? ' · keys saved (encrypted)' : ''}. Plan: {s.access?.plan} ({s.access?.limits?.onlinePayments ? 'online gateway included' : 'UPI QR active; gateway requires Pro+'}).</p>
          <Field label="Automated Checkout Gateway (Optional)">
            <select className="input" disabled={dis} value={g.provider} onChange={e => setG({ ...g, provider: e.target.value })}>
              <option value="RAZORPAY">Razorpay (Direct settlement to hotel bank)</option>
              <option value="MOCK">Mock (demo/testing only)</option>
              <option value="NONE">Direct Hotel UPI QR + Cash only</option>
            </select>
          </Field>
          {g.provider === 'RAZORPAY' && <>
            <Field label="Key ID"><input className="input" disabled={dis} value={g.key_id} onChange={e => setG({ ...g, key_id: e.target.value })} /></Field>
            <Field label="Key secret (stored encrypted, never shown again)"><input className="input" type="password" disabled={dis} value={g.key_secret} onChange={e => setG({ ...g, key_secret: e.target.value })} /></Field>
            <Field label="Webhook secret (same value you set in Razorpay dashboard)"><input className="input" type="password" disabled={dis} value={g.webhook_secret} onChange={e => setG({ ...g, webhook_secret: e.target.value })} /></Field>
          </>}
          <button className="btn btn-primary w-full" disabled={dis} onClick={wrap(() => api('/api/owner/gateway', { method: 'PUT', body: { provider: g.provider, key_id: g.key_id || undefined, key_secret: g.key_secret || undefined, webhook_secret: g.webhook_secret || undefined, upi_id: g.upi_id || null, upi_name: g.upi_name || null } }), 'UPI & Gateway saved', () => { setG({ ...g, key_secret: '', webhook_secret: '' }); load(); })}>Save UPI &amp; Payment Settings</button>
          <div className="mt-3 text-xs bg-slate-50 rounded-xl p-3 break-all"><b>Razorpay webhook URL:</b><br />{api0}/api/webhooks/razorpay/{s.webhook_key}<br />Events: <i>payment.captured</i>, <i>payment_link.paid</i></div>
        </div>
        <div className="card text-sm">
          <h3 className="font-heading font-semibold mb-1">Subscription</h3>
          Plan <b>{s.access?.plan}</b> · status <b>{s.access?.status}</b> · {s.access?.daysLeft} day(s) left<br />
          Limits: {s.access?.limits?.maxTables} tables, {s.access?.limits?.maxStaff} staff
        </div>
      </div>
    </div>
  );
}

const REPORTS = [['summary', 'Sales Summary'], ['payment-modes', 'Payment Modes (Cash/Online)'], ['items', 'Top Selling Items'], ['items?order=asc', 'Bottom Items'], ['categories', 'Category Sales'], ['peak-hours', 'Peak Hours'], ['tables', 'Table Revenue & Turnover'], ['staff', 'Staff Orders & Collections'], ['discounts-cancellations', 'Discounts & Cancellations'], ['feedback', 'Guest Feedback']];
const REP_COL_LABELS = {
  period: 'Period', bills: 'Paid Bills', revenue: 'Revenue', avg_bill: 'Avg Bill', discounts: 'Discounts', tax: 'GST / Tax',
  mode: 'Payment Mode', confirmation: 'Confirmation', payments: 'Payments', amount: 'Amount',
  item: 'Item Name', qty: 'Qty Sold', sales: 'Total Sales', category: 'Category', hour: 'Hour of Day',
  table: 'Table', sessions: 'Sessions', avg_turnover_min: 'Avg Stay (min)',
  staff: 'Staff Member', role: 'Role', orders_taken: 'Orders Taken', payments_taken: 'Payments Taken', amount_collected: 'Amount Collected',
  type: 'Type', ref: 'Reference', reason: 'Reason', at: 'Date & Time', rating: 'Rating', comment: 'Guest Comment', created_at: 'Submitted At',
};
const REP_MONEY = new Set(['revenue', 'avg_bill', 'discounts', 'tax', 'amount', 'sales', 'amount_collected']);
const REP_SUM = new Set(['bills', 'revenue', 'discounts', 'tax', 'payments', 'amount', 'qty', 'sales', 'sessions', 'orders_taken', 'payments_taken', 'amount_collected']);
const fmtRepCell = (c, v) => {
  if (v == null || v === '') return '—';
  if (c === 'hour' && !Number.isNaN(Number(v))) {
    const h = Number(v);
    return `${String(h % 12 === 0 ? 12 : h % 12).padStart(2, '0')}:00 ${h >= 12 ? 'PM' : 'AM'}`;
  }
  if ((c === 'at' || c === 'created_at') && !Number.isNaN(Date.parse(v))) {
    return new Date(v).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  if (c === 'rating') return `★ ${v}/5`;
  if (REP_MONEY.has(c) && !Number.isNaN(Number(v))) return money(v);
  return String(v);
};

export function Reports() {
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10));
  const [to, setTo] = useState(today);
  const [preset, setPreset] = useState('30d');
  const [rep, setRep] = useState('summary');
  const [group, setGroup] = useState('day');
  const [data, setData] = useState(null);
  const [cl, setCl] = useState(null);
  const [counted, setCounted] = useState('');

  const applyPreset = p => {
    setPreset(p);
    const d = new Date();
    const iso = x => x.toISOString().slice(0, 10);
    if (p === 'today') { setFrom(iso(d)); setTo(iso(d)); setGroup('day'); }
    else if (p === 'yesterday') { const y = new Date(d - 864e5); setFrom(iso(y)); setTo(iso(y)); setGroup('day'); }
    else if (p === 'week') { const w = new Date(d - 6 * 864e5); setFrom(iso(w)); setTo(iso(d)); setGroup('week'); }
    else if (p === 'month') { const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)); setFrom(iso(m)); setTo(iso(d)); setGroup('month'); }
    else { setFrom(iso(new Date(d - 29 * 864e5))); setTo(iso(d)); setGroup('day'); }
  };

  const qs = (extra = '') => `${rep.includes('?') ? rep + '&' : rep + '?'}from=${from}&to=${to}&group=${group}${extra}`;
  const load = useCallback(() => api('/api/reports/' + qs()).then(setData).catch(e => toast(errMsg(e), 'error')), [rep, from, to, group]);
  useEffect(() => { load(); }, [load]);
  const loadCl = () => api(`/api/reports/closing?date=${to}`).then(setCl).catch(() => {});
  useEffect(() => { loadCl(); }, [to]);
  const cols = data?.rows?.[0] ? Object.keys(data.rows[0]) : [];
  const repTitle = REPORTS.find(([k]) => k === rep)?.[1] || 'Report';
  const showFooter = (data?.rows?.length || 0) > 0 && cols.some(c => REP_SUM.has(c));

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {[['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'This Week'], ['month', 'This Month'], ['30d', 'Last 30 Days']].map(([k, l]) => (
            <button key={k} type="button" onClick={() => applyPreset(k)} className={`btn !py-1.5 !min-h-[36px] text-xs ${preset === k ? 'btn-primary' : 'btn-ghost'}`}>{l}</button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 items-end">
          <Field label="Report Type"><select className="input" value={rep} onChange={e => setRep(e.target.value)}>{REPORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          {rep === 'summary' && <Field label="Group By"><select className="input" value={group} onChange={e => setGroup(e.target.value)}><option value="day">Day</option><option value="week">Week</option><option value="month">Month</option></select></Field>}
          <Field label="From"><input className="input" type="date" value={from} onChange={e => { setPreset('custom'); setFrom(e.target.value); }} /></Field>
          <Field label="To"><input className="input" type="date" value={to} onChange={e => { setPreset('custom'); setTo(e.target.value); }} /></Field>
          <div className="flex flex-wrap gap-2 ml-auto">
            <button className="btn btn-ghost !min-h-[38px] text-xs" onClick={() => openFile('/api/reports/' + qs('&format=xlsx'), { download: `${rep.split('?')[0]}.xlsx` })}><IconDownload className="w-3.5 h-3.5" /> Excel (.xlsx)</button>
            <button className="btn btn-ghost !min-h-[38px] text-xs" onClick={() => openFile('/api/reports/' + qs('&format=csv'), { download: `${rep.split('?')[0]}.csv` })}><IconDownload className="w-3.5 h-3.5" /> CSV</button>
            <button className="btn btn-primary !min-h-[38px] text-xs" onClick={() => openFile('/api/reports/' + qs('&format=pdf'))}><IconPrint className="w-3.5 h-3.5" /> PDF Report</button>
          </div>
        </div>
      </div>

      {data?.totals && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="card"><div className="text-xs text-slate-500">Total Revenue</div><div className="font-heading text-2xl font-bold text-ink">{money(data.totals.revenue)}</div></div>
          <div className="card"><div className="text-xs text-slate-500">Paid Bills</div><div className="font-heading text-2xl font-bold text-ink">{data.totals.bills}</div></div>
          <div className="card"><div className="text-xs text-slate-500">Average Bill</div><div className="font-heading text-2xl font-bold text-ink">{money(data.totals.bills ? data.totals.revenue / data.totals.bills : 0)}</div></div>
        </div>
      )}

      <div className="card !p-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-100 bg-slate-50/70">
          <div>
            <h3 className="font-heading font-semibold text-sm text-ink">{repTitle}</h3>
            <p className="text-xs text-slate-500">{from} to {to}</p>
          </div>
          <span className="pill bg-white border border-slate-200 text-slate-600">{data?.rows?.length ?? 0} record(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full zebra text-sm">
            <thead>
              <tr className="bg-slate-800 text-white">
                {cols.map(c => (
                  <th key={c} className={`px-3 py-2.5 text-xs font-semibold uppercase tracking-wide whitespace-nowrap ${REP_MONEY.has(c) ? 'text-right' : 'text-left'}`}>
                    {REP_COL_LABELS[c] || c.replace(/_/g, ' ')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data?.rows?.map((r, i) => (
                <tr key={i}>
                  {cols.map(c => (
                    <td key={c} className={`td whitespace-nowrap ${REP_MONEY.has(c) ? 'text-right font-semibold tabular-nums' : ''} ${c === 'rating' ? 'text-amber-600 font-semibold' : ''}`}>
                      {fmtRepCell(c, r[c])}
                    </td>
                  ))}
                </tr>
              ))}
              {data && !data.rows.length && <tr><td colSpan={Math.max(1, cols.length)} className="td text-center py-8 text-slate-400">No data found in this date range</td></tr>}
            </tbody>
            {showFooter && (
              <tfoot>
                <tr className="bg-orange-50/80 border-t-2 border-orange-200 font-bold text-ink">
                  {cols.map((c, idx) => (
                    <td key={c} className={`px-3 py-2.5 text-xs whitespace-nowrap ${REP_MONEY.has(c) ? 'text-right tabular-nums text-brand' : ''}`}>
                      {idx === 0 ? 'TOTAL' : REP_SUM.has(c) ? (
                        REP_MONEY.has(c)
                          ? money(data.rows.reduce((a, r) => a + Number(r[c] || 0), 0))
                          : Math.round(data.rows.reduce((a, r) => a + Number(r[c] || 0), 0) * 100) / 100
                      ) : ''}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {cl && (
        <div className="card max-w-xl">
          <h3 className="font-heading font-semibold mb-2">Daily closing · {cl.date}</h3>
          <div className="grid grid-cols-2 gap-1 text-sm mb-3">
            <span>System cash</span><b>{money(cl.systemCash)}</b>
            <span>Online</span><b>{money(cl.online)}</b>
            <span>Card</span><b>{money(cl.card)}</b>
            <span>Bills / discounts</span><b>{cl.bills} / {money(cl.discounts)}</b>
            <span>Cancelled items</span><b>{cl.cancellations}</b>
            {cl.closing && <><span>Last counted</span><b>{money(cl.closing.counted_cash)} (diff {money(cl.closing.difference)})</b></>}
          </div>
          <div className="flex gap-2">
            <input className="input" type="number" placeholder="Counted cash in drawer" value={counted} onChange={e => setCounted(e.target.value)} />
            <button className="btn btn-primary" disabled={counted === ''} onClick={wrap(async () => { const r = await api('/api/reports/closing', { method: 'POST', body: { date: to, counted_cash: +counted } }); toast(`Difference: ${money(r.difference)}`); }, null, loadCl)}>Close day</button>
          </div>
        </div>
      )}
    </div>
  );
}
