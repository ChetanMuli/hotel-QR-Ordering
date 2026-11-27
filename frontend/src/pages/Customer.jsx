import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { api, openFile, money, errMsg } from '../api.js';
import { useSocket } from '../socket.js';
import { Modal, VegDot } from '../ui.jsx';

const L = {
  en: { search: 'Search dishes, drinks…', all: 'All', veg: 'Veg', nonveg: 'Non-veg', bar: 'Bar & Drinks', best: 'Bestsellers', add: 'ADD', menu: 'Menu', orders: 'Orders', cart: 'Cart', bill: 'Bill', due: 'Amount Due', viewBill: 'View Bill', payNow: 'Pay Online', payCash: 'Pay Cash', cashDone: 'Cash payment requested! Staff will collect at your table or counter.', place: 'Place Order', empty: 'Your cart is empty', requestBill: 'Request Bill', callWaiter: 'Call Waiter', subtotal: 'Subtotal', discount: 'Discount', tax: 'Tax', service: 'Service charge', tip: 'Tip', total: 'Total', paid: 'Paid', balance: 'Balance Due', soldOut: 'Out of stock', thanks: 'Thank you!', rate: 'Rate your experience', locked: 'Bill generated. New orders are locked — please ask staff to reopen the bill to add more.', received: 'Received', preparing: 'Preparing', ready: 'Ready', served: 'Served', note: 'Special instructions (less spicy, no onion…)', cancelled: 'Cancelled', table: 'Table', noOrders: 'No orders placed yet', downloadBill: 'Download bill (PDF)', whatsapp: 'Share on WhatsApp', submit: 'Submit', viewCart: 'View Cart', items: 'items', customizable: 'Half / Full & Add-ons' },
  mr: { search: 'पदार्थ किंवा पेय शोधा…', all: 'सर्व', veg: 'शाकाहारी', nonveg: 'मांसाहारी', bar: 'बार आणि पेये', best: 'बेस्टसेलर', add: 'जोडा', menu: 'मेनू', orders: 'ऑर्डर्स', cart: 'कार्ट', bill: 'बिल', due: 'देय रक्कम', viewBill: 'बिल पहा', payNow: 'ऑनलाईन भरा', payCash: 'रोख (Cash) द्या', cashDone: 'रोख पेमेंटची विनंती पाठवली! स्टाफ लवकरच येईल.', place: 'ऑर्डर द्या', empty: 'कार्ट रिकामे आहे', requestBill: 'बिल मागवा', callWaiter: 'वेटरला बोलवा', subtotal: 'उपबेरीज', discount: 'सूट', tax: 'कर', service: 'सेवा शुल्क', tip: 'टिप', total: 'एकूण', paid: 'भरले', balance: 'बाकी रक्कम', soldOut: 'संपले', thanks: 'धन्यवाद!', rate: 'आपला अनुभव सांगा', locked: 'बिल तयार झाले आहे. आणखी ऑर्डर देण्यासाठी स्टाफला बिल पुन्हा उघडायला सांगा.', received: 'मिळाले', preparing: 'तयार होत आहे', ready: 'तयार', served: 'वाढले', note: 'विशेष सूचना (कमी तिखट, इ.)', cancelled: 'रद्द', table: 'टेबल', noOrders: 'अजून ऑर्डर नाही', downloadBill: 'बिल डाउनलोड (PDF)', whatsapp: 'WhatsApp वर पाठवा', submit: 'पाठवा', viewCart: 'कार्ट पहा', items: 'वस्तू', customizable: 'हाफ / फुल व पर्याय' },
  hi: { search: 'व्यंजन या पेय खोजें…', all: 'सभी', veg: 'शाकाहारी', nonveg: 'मांसाहारी', bar: 'बार और पेय', best: 'बेस्टसेलर', add: 'जोड़ें', menu: 'मेन्यू', orders: 'ऑर्डर', cart: 'कार्ट', bill: 'बिल', due: 'देय राशि', viewBill: 'बिल देखें', payNow: 'ऑनलाइन भुगतान', payCash: 'नकद (Cash) दें', cashDone: 'कैश भुगतान का अनुरोध भेजा गया! स्टाफ जल्द ही आएगा।', place: 'ऑर्डर दें', empty: 'कार्ट खाली है', requestBill: 'बिल मंगाएं', callWaiter: 'वेटर बुलाएं', subtotal: 'उप-योग', discount: 'छूट', tax: 'कर', service: 'सेवा शुल्क', tip: 'टिप', total: 'कुल', paid: 'भुगतान', balance: 'बाकी राशि', soldOut: 'समाप्त', thanks: 'धन्यवाद!', rate: 'अपना अनुभव बताएं', locked: 'बिल बन चुका है। और ऑर्डर के लिए स्टाफ से बिल दोबारा खुलवाएं।', received: 'प्राप्त', preparing: 'बन रहा है', ready: 'तैयार', served: 'परोसा गया', note: 'विशेष निर्देश (कम तीखा, आदि)', cancelled: 'रद्द', table: 'टेबल', noOrders: 'अभी कोई ऑर्डर नहीं', downloadBill: 'बिल डाउनलोड (PDF)', whatsapp: 'WhatsApp पर भेजें', submit: 'भेजें', viewCart: 'कार्ट देखें', items: 'आइटम', customizable: 'हाफ / फुल और विकल्प' },
};

const STEPS = ['NEW', 'PREPARING', 'READY', 'SERVED'];
const STATUS = { NEW: 'received', PREPARING: 'preparing', READY: 'ready', SERVED: 'served', CANCELLED: 'cancelled' };
const STATUS_CLR = { NEW: 'bg-blue-100 text-blue-700', PREPARING: 'bg-amber-100 text-amber-700', READY: 'bg-green-100 text-green-700', SERVED: 'bg-slate-100 text-slate-600', CANCELLED: 'bg-red-100 text-red-600 line-through' };

function readSaved(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') || {}; } catch { return {}; }
}

export default function Customer() {
  const { slug, token } = useParams();
  const storageKey = `hotelqr-guest-${slug}-${token}`;
  const initial = useMemo(() => readSaved(storageKey), [storageKey]);

  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [lang, setLang] = useState(localStorage.getItem('lang') || 'en');
  const t = L[lang] || L.en;
  const [tab, setTab] = useState(initial.tab || 'menu');
  const [cart, setCart] = useState(Array.isArray(initial.cart) ? initial.cart : []);
  const [orderNotes, setOrderNotes] = useState(initial.orderNotes || '');
  const [cashRequested, setCashRequested] = useState(!!initial.cashRequested);
  const [tip, setTip] = useState(Number(initial.tip || 0));
  const [splitBy, setSplitBy] = useState(1);

  const [pick, setPick] = useState(null);
  const [menuJump, setMenuJump] = useState(false);
  const [q, setQ] = useState('');
  const [vf, setVf] = useState('all'); // all | veg | nonveg | bar | best
  const [cat, setCat] = useState(null);
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [thanks, setThanks] = useState(null);
  const [mockPay, setMockPay] = useState(null);
  const [upiQr, setUpiQr] = useState('');
  const [upiRef, setUpiRef] = useState('');
  const [upiNotified, setUpiNotified] = useState(false);
  const lastSess = useRef(null);
  const gt = data?.guestToken;
  const flash = m => { setToast(m); setTimeout(() => setToast(''), 3500); };

  // Persist cart, tab, notes, tip, and cashRequested across refreshes
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ cart, orderNotes, tab, cashRequested, tip }));
    } catch { /* ignore quota errors */ }
  }, [storageKey, cart, orderNotes, tab, cashRequested, tip]);

  const load = useCallback(async () => {
    try {
      const d = await api(`/api/public/scan/${slug}/${token}`);
      setData(d);
      if (d.session) {
        lastSess.current = { sessionId: d.session.sessionId, billId: d.session.billId, total: d.session.total, billNumber: d.session.billNumber };
      } else {
        setCashRequested(false);
        setTip(0);
      }
      document.documentElement.style.setProperty('--brand', d.hotel.brandColor || '#EA580C');
      document.title = `${d.hotel.name} · Table ${d.table.number}`;
    } catch (e) { setErr(errMsg(e)); }
  }, [slug, token]);
  useEffect(() => { load(); }, [load]);

  useSocket(gt ? { guestToken: gt } : null, (ev, p) => {
    if (ev === 'payment.succeeded' || ev === 'session.closed') {
      const s = lastSess.current;
      if (p.voided) {
        setCashRequested(false);
        setTip(0);
        setTab('menu');
        flash('Table session cleared by staff');
      } else if (s && (p.sessionId === s.sessionId || p.billId)) {
        setThanks({ ...s, billId: p.billId || s.billId, sessionId: p.sessionId || s.sessionId });
        setCashRequested(false);
        setTip(0);
        setTab('menu');
      }
    }
    load();
  }, load);

  useEffect(() => {
    if (!gt || !data?.session?.billGenerated || !data.onlinePayments) return;
    const id = setInterval(() => api('/api/guest/pay/sync', { method: 'POST', token: gt }).then(r => r.synced && load()).catch(() => {}), 10000);
    return () => clearInterval(id);
  }, [gt, data?.session?.billGenerated, data?.onlinePayments, load]);

  const name = o => (lang === 'mr' && o.name_mr) || (lang === 'hi' && o.name_hi) || o.name;
  const cartCount = cart.reduce((a, c) => a + c.qty, 0);
  const cartTotal = cart.reduce((a, c) => a + c.qty * c.unit, 0);
  const sess = data?.session;
  const orderCount = sess?.orders?.length || 0;

  const bestsellers = useMemo(() => (data?.menu || []).flatMap(c => c.items.filter(i => i.is_bestseller && i.is_available).map(i => ({ ...i, station: c.station }))), [data]);

  const items = useMemo(() => (data?.menu || [])
    .filter(c => (!cat || c.id === cat) && (vf !== 'bar' || c.station === 'BAR'))
    .map(c => ({
      ...c,
      items: c.items.filter(i =>
        (vf === 'all' || vf === 'bar' || (vf === 'best' && i.is_bestseller) || (vf === 'veg' && !!i.is_veg) || (vf === 'nonveg' && !i.is_veg)) &&
        (!q || [i.name, i.name_mr, i.name_hi, i.description].some(n => n?.toLowerCase().includes(q.toLowerCase())))
      ),
    }))
    .filter(c => c.items.length), [data, q, vf, cat]);

  const visibleCats = useMemo(() => (data?.menu || [])
    .filter(c => vf !== 'bar' || c.station === 'BAR')
    .map(c => ({
      ...c,
      matchCount: c.items.filter(i =>
        (vf === 'all' || vf === 'bar' || (vf === 'best' && i.is_bestseller) || (vf === 'veg' && !!i.is_veg) || (vf === 'nonveg' && !i.is_veg)) &&
        (!q || [i.name, i.name_mr, i.name_hi, i.description].some(n => n?.toLowerCase().includes(q.toLowerCase())))
      ).length,
    }))
    .filter(c => c.matchCount > 0), [data, vf, q]);

  const itemQtyInCart = id => cart.filter(c => c.item.id === id).reduce((s, c) => s + c.qty, 0);

  const addToCart = (item, opts, qty, notes) => {
    const unit = item.price + opts.reduce((a, o) => a + o.price_delta, 0);
    const optKey = opts.map(o => o.id).sort((a, b) => a - b).join(',');
    setCart(c => {
      const idx = c.findIndex(x => x.item.id === item.id && x.optKey === optKey && (x.notes || '') === (notes || ''));
      if (idx >= 0) return c.map((x, i) => i === idx ? { ...x, qty: x.qty + qty } : x);
      return [...c, { key: Math.random(), item, opts, optKey, qty, notes, unit }];
    });
    setPick(null);
    flash(`${name(item)} added ✓`);
  };

  const handleCardPlus = item => {
    if (item.options?.length > 0) setPick(item);
    else addToCart(item, [], 1, '');
  };

  const handleCardMinus = item => {
    setCart(c => {
      const idx = [...c].reverse().findIndex(x => x.item.id === item.id);
      if (idx < 0) return c;
      const realIdx = c.length - 1 - idx;
      return c.map((x, i) => i === realIdx ? { ...x, qty: x.qty - 1 } : x).filter(x => x.qty > 0);
    });
  };

  const reorderMenuItem = orderItem => {
    const allItems = (data?.menu || []).flatMap(c => c.items);
    const found = allItems.find(i => i.name === orderItem.name);
    if (!found || !found.is_available) { flash(t.soldOut); return; }
    const opts = (orderItem.options || []).map(o => found.options?.find(x => x.id === o.id)).filter(Boolean);
    addToCart(found, opts, 1, orderItem.notes || '');
  };

  const placeOrder = async () => {
    setBusy(true);
    try {
      await api('/api/guest/orders', {
        method: 'POST',
        token: gt,
        body: {
          items: cart.map(c => ({ menuItemId: c.item.id, qty: c.qty, optionIds: c.opts.map(o => o.id), notes: c.notes || undefined })),
          notes: orderNotes || undefined,
        },
      });
      setCart([]);
      setOrderNotes('');
      setTab('orders');
      flash('Order sent to kitchen ✓');
      await load();
    } catch (e) { flash(errMsg(e)); load(); } finally { setBusy(false); }
  };

  const act = async (path, okMsg, body) => {
    setBusy(true);
    try {
      await api(path, { method: 'POST', token: gt, body });
      if (okMsg) flash(okMsg);
      await load();
    } catch (e) { flash(errMsg(e)); } finally { setBusy(false); }
  };

  const requestCashPay = async () => {
    setBusy(true);
    try {
      await api('/api/guest/pay-cash', { method: 'POST', token: gt, body: { tip } });
      setCashRequested(true);
      flash(t.cashDone);
      await load();
    } catch (e) { flash(errMsg(e)); } finally { setBusy(false); }
  };

  const notifyUpiPaid = async () => {
    setBusy(true);
    try {
      await api('/api/guest/upi-notify', { method: 'POST', token: gt, body: { tip, reference: upiRef.trim() || undefined } });
      setUpiNotified(true);
      flash('UPI payment alert sent to cashier ✓');
      await load();
    } catch (e) { flash(errMsg(e)); } finally { setBusy(false); }
  };

  const pay = async () => {
    setBusy(true);
    try {
      const p = await api('/api/guest/pay', { method: 'POST', token: gt });
      if (p.keyId === 'mock') { setMockPay(p); return; }
      await new Promise((res, rej) => {
        if (window.Razorpay) return res();
        const s = document.createElement('script');
        s.src = 'https://checkout.razorpay.com/v1/checkout.js';
        s.onload = res; s.onerror = rej;
        document.body.appendChild(s);
      });
      new window.Razorpay({
        key: p.keyId, order_id: p.providerOrderId, name: p.hotelName, description: `Bill ${p.billNumber}`,
        theme: { color: data.hotel.brandColor },
        handler: () => {
          let n = 0;
          const id = setInterval(async () => {
            n++;
            try { await api('/api/guest/pay/sync', { method: 'POST', token: gt }); } catch { /* ignore */ }
            await load();
            if (n > 20) clearInterval(id);
          }, 3000);
          flash('Payment received, confirming…');
        },
      }).open();
    } catch (e) { flash(errMsg(e)); } finally { setBusy(false); }
  };

  const billDisplayTotal = sess ? (sess.billGenerated ? sess.amountDue : +(sess.amountDue + tip).toFixed(2)) : 0;
  const liveUpiParams = useMemo(() => {
    if (!data?.hotel?.upiId || billDisplayTotal <= 0) return null;
    const amt = Number(billDisplayTotal).toFixed(2);
    const pn = data.hotel.upiName || data.hotel.name || 'Hotel';
    const tn = `${data.hotel.name} Table ${data.table.number}`;
    const q = new URLSearchParams({ pa: data.hotel.upiId, pn, am: amt, cu: 'INR', tn });
    if (sess?.billNumber) q.set('tr', sess.billNumber);
    return q.toString();
  }, [data?.hotel?.upiId, data?.hotel?.upiName, data?.hotel?.name, data?.table?.number, billDisplayTotal, sess?.billNumber]);

  const upiPayUri = liveUpiParams ? `upi://pay?${liveUpiParams}` : (sess?.upiUri || '');
  useEffect(() => {
    if (!upiPayUri) { setUpiQr(''); return; }
    let ok = true;
    QRCode.toDataURL(upiPayUri, { width: 280, margin: 1, color: { dark: '#0F172A', light: '#FFFFFF' } })
      .then(url => { if (ok) setUpiQr(url); })
      .catch(() => { if (ok) setUpiQr(''); });
    return () => { ok = false; };
  }, [upiPayUri]);

  if (err) return <div className="min-h-screen grid place-items-center p-6 text-center"><div><div className="text-5xl mb-3">🍽️</div><p className="font-medium">{err}</p></div></div>;
  if (!data) return <div className="min-h-screen grid place-items-center text-slate-400">Loading menu…</div>;
  if (thanks) return <Thanks t={t} data={data} thanks={thanks} gt={gt} onNew={() => { setThanks(null); setTab('menu'); lastSess.current = null; load(); }} />;

  return (
    <div className="min-h-screen pb-36 max-w-xl mx-auto bg-soft">
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-100 px-4 py-3 flex items-center gap-3">
        {data.hotel.logoUrl
          ? <img src={data.hotel.logoUrl} alt="" className="w-10 h-10 rounded-xl object-cover" />
          : <div className="w-10 h-10 rounded-xl bg-brand text-white grid place-items-center font-bold">{data.hotel.name[0]}</div>}
        <div className="flex-1 min-w-0">
          <div className="font-heading font-semibold truncate">{data.hotel.name}</div>
          <div className="flex items-center gap-1.5 text-xs text-slate-500 flex-wrap">
            <span className="font-medium text-ink">{t.table} {data.table.number}</span>
            {data.table.floor && <span className="px-1.5 py-0.5 rounded bg-orange-50 text-brand text-[10px] font-medium">{data.table.floor}</span>}
            {data.table.area && <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">{data.table.area}</span>}
          </div>
        </div>
        {data.hotel.multiLanguage && (
          <select className="text-sm border border-slate-200 rounded-lg px-2 py-1.5 bg-white" value={lang} onChange={e => { setLang(e.target.value); localStorage.setItem('lang', e.target.value); }}>
            <option value="en">EN</option>
            <option value="mr">मराठी</option>
            <option value="hi">हिन्दी</option>
          </select>
        )}
      </header>

      {sess && sess.amountDue > 0 && (
        <div className="m-3 rounded-2xl bg-gradient-to-br from-brand to-orange-600 text-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs opacity-90">{t.due} · Shared Table Bill</div>
              <div className="font-heading text-3xl font-bold">{money(sess.amountDue)}</div>
            </div>
            <div className="text-right text-xs opacity-90">
              <div>{orderCount} order(s)</div>
              <div>{sess.billGenerated ? 'Bill Ready' : 'Live Session'}</div>
            </div>
          </div>
          <div className="flex gap-2 mt-3">
            <button className="btn bg-white text-ink flex-1 !min-h-[40px]" onClick={() => setTab('bill')}>{t.viewBill}</button>
            <button className="btn bg-white/20 text-white border border-white/30 !min-h-[40px]" onClick={() => setTab('orders')}>{t.orders}</button>
            {sess.billGenerated && data.onlinePayments && <button className="btn bg-ink text-white flex-1 !min-h-[40px]" onClick={pay} disabled={busy}>{t.payNow}</button>}
          </div>
        </div>
      )}

      {!data.orderingEnabled && <div className="mx-3 mt-3 rounded-xl bg-amber-100 text-amber-800 p-3 text-sm">{data.orderingMessage}</div>}

      <nav className="grid grid-cols-4 gap-1.5 px-3 py-2 sticky top-[65px] z-10 bg-soft/95 backdrop-blur">
        {[
          ['menu', t.menu],
          ['orders', `${t.orders}${orderCount ? ` (${orderCount})` : ''}`],
          ['cart', `${t.cart}${cartCount ? ` (${cartCount})` : ''}`],
          ['bill', t.bill],
        ].map(([k, l]) => (
          <button key={k} className={`btn !px-2 !py-2 !min-h-[40px] text-xs sm:text-sm ${tab === k ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </nav>

      {tab === 'menu' && (
        <div className="px-3">
          <div className="flex gap-2 mb-2.5">
            <div className="relative flex-1">
              <input className="input !pr-9" placeholder={t.search} value={q} onChange={e => setQ(e.target.value)} />
              {q && <button type="button" onClick={() => setQ('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-ink font-bold text-lg">×</button>}
            </div>
            <button type="button" onClick={() => setMenuJump(true)} className="btn btn-ghost !px-3 text-xs shrink-0">📖 Menu</button>
          </div>

          <div className="flex items-center gap-2 mb-2.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => { setVf(vf === 'veg' ? 'all' : 'veg'); setCat(null); }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${vf === 'veg' ? 'bg-green-600 text-white border-green-600 shadow-sm' : 'bg-white border-slate-200 text-ink'}`}
            >
              <span className={`w-2.5 h-2.5 rounded-full ${vf === 'veg' ? 'bg-white' : 'bg-green-600'}`} />
              {t.veg}
            </button>
            <button
              type="button"
              onClick={() => { setVf(vf === 'nonveg' ? 'all' : 'nonveg'); setCat(null); }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${vf === 'nonveg' ? 'bg-red-600 text-white border-red-600 shadow-sm' : 'bg-white border-slate-200 text-ink'}`}
            >
              <span className={`w-2.5 h-2.5 rounded-full ${vf === 'nonveg' ? 'bg-white' : 'bg-red-600'}`} />
              {t.nonveg}
            </button>
            <button
              type="button"
              onClick={() => { setVf(vf === 'best' ? 'all' : 'best'); setCat(null); }}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${vf === 'best' ? 'bg-amber-500 text-white border-amber-500 shadow-sm' : 'bg-white border-slate-200 text-ink'}`}
            >
              ⭐ {t.best}
            </button>
            {data.hotel.hasBar && (
              <button
                type="button"
                onClick={() => { setVf(vf === 'bar' ? 'all' : 'bar'); setCat(null); }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${vf === 'bar' ? 'bg-purple-600 text-white border-purple-600 shadow-sm' : 'bg-white border-slate-200 text-ink'}`}
              >
                🍸 {t.bar}
              </button>
            )}
            {(vf !== 'all' || cat || q) && (
              <button type="button" onClick={() => { setQ(''); setVf('all'); setCat(null); }} className="px-2.5 py-1.5 rounded-full text-xs font-semibold text-brand whitespace-nowrap">
                Clear
              </button>
            )}
          </div>

          <div className="flex gap-1.5 mb-3 overflow-x-auto pb-1 border-b border-slate-200/70">
            <button onClick={() => setCat(null)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${!cat ? 'bg-ink text-white' : 'text-slate-600 hover:bg-white'}`}>
              {t.all} ({visibleCats.reduce((s, c) => s + c.matchCount, 0)})
            </button>
            {visibleCats.map(c => (
              <button key={c.id} onClick={() => setCat(cat === c.id ? null : c.id)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${cat === c.id ? 'bg-brand text-white' : 'text-slate-600 hover:bg-white'}`}>
                {c.station === 'BAR' ? '🍸 ' : ''}{name(c)} ({c.matchCount})
              </button>
            ))}
          </div>

          {!items.length && (
            <div className="card text-center py-8 my-3 space-y-2">
              <p className="text-sm text-slate-500">No items match the current filter.</p>
              <button className="btn btn-primary !py-2" onClick={() => { setQ(''); setVf('all'); setCat(null); }}>Reset Filters</button>
            </div>
          )}

          {!q && !cat && vf === 'all' && bestsellers.length > 0 && (
            <div className="mb-4">
              <div className="font-heading font-semibold text-sm mb-2 flex items-center gap-1.5">⭐ Chef&apos;s Specials &amp; Bestsellers</div>
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {bestsellers.map(b => {
                  const qty = itemQtyInCart(b.id);
                  return (
                    <div key={b.id} className="card !p-2.5 min-w-[165px] max-w-[165px] shrink-0 flex flex-col justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <VegDot veg={b.is_veg} />
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">⭐ Popular</span>
                        </div>
                        <div className="font-semibold text-sm mt-1 line-clamp-1">{name(b)}</div>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold">{money(b.price)}</span>
                        {qty > 0 ? (
                          <div className="inline-flex items-center rounded-lg bg-brand text-white text-xs">
                            <button type="button" disabled={!data.orderingEnabled || sess?.locked} onClick={() => handleCardMinus(b)} className="px-2 py-1 font-bold">−</button>
                            <span className="px-1 font-bold">{qty}</span>
                            <button type="button" disabled={!data.orderingEnabled || sess?.locked} onClick={() => handleCardPlus(b)} className="px-2 py-1 font-bold">+</button>
                          </div>
                        ) : (
                          <button type="button" disabled={!data.orderingEnabled || sess?.locked} onClick={() => handleCardPlus(b)} className="btn btn-primary !py-1 !px-2.5 !min-h-[28px] text-xs">{t.add}</button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {items.map(c => (
            <section key={c.id} className="mb-5">
              <div className="flex items-center gap-2 mb-2">
                <h2 className="font-heading font-semibold text-lg">{name(c)}</h2>
                {c.station === 'BAR' && <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">BAR</span>}
              </div>
              <div className="space-y-3">
                {c.items.map(i => {
                  const qty = itemQtyInCart(i.id);
                  const hasOpts = i.options?.length > 0;
                  const variants = i.options?.filter(o => o.type === 'VARIANT') || [];
                  const minPrice = variants.length ? Math.min(...variants.map(v => i.price + v.price_delta)) : i.price;
                  return (
                    <div key={i.id} className={`card flex gap-3 ${!i.is_available ? 'opacity-50' : ''}`}>
                      {i.image_url
                        ? <img loading="lazy" src={i.image_url} alt="" className="w-24 h-24 rounded-xl object-cover bg-slate-100 shrink-0" />
                        : <div className="w-24 h-24 rounded-xl bg-orange-50 grid place-items-center text-3xl shrink-0">{c.station === 'BAR' ? '🍹' : '🍛'}</div>}
                      <div className="flex-1 min-w-0 flex flex-col">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <VegDot veg={i.is_veg} />
                          <span className="font-semibold text-sm sm:text-base">{name(i)}</span>
                          {!!i.is_bestseller && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">⭐ Bestseller</span>}
                          {i.spice_level && <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-red-50 text-red-700">🌶 {i.spice_level}</span>}
                        </div>
                        {i.description && <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">{i.description}</p>}
                        {hasOpts && <span className="text-[11px] text-slate-400 mt-0.5">{variants.length ? variants.map(v => v.name).join(' / ') : t.customizable}</span>}
                        <div className="mt-auto flex items-center justify-between pt-2">
                          <span className="font-bold text-ink">{variants.length ? `From ${money(minPrice)}` : money(i.price)}</span>
                          {!i.is_available ? (
                            <span className="text-xs text-pend font-semibold">{t.soldOut}</span>
                          ) : qty > 0 ? (
                            <div className="inline-flex items-center rounded-xl bg-brand text-white shadow-sm overflow-hidden">
                              <button type="button" disabled={!data.orderingEnabled || sess?.locked} onClick={() => handleCardMinus(i)} className="px-3.5 py-2 font-bold text-base hover:bg-black/10">−</button>
                              <span className="px-2 font-bold text-sm min-w-[24px] text-center">{qty}</span>
                              <button type="button" disabled={!data.orderingEnabled || sess?.locked} onClick={() => handleCardPlus(i)} className="px-3.5 py-2 font-bold text-base hover:bg-black/10">+</button>
                            </div>
                          ) : (
                            <button type="button" className="btn btn-primary !py-1.5 !px-5 !min-h-[38px]" disabled={!data.orderingEnabled || sess?.locked} onClick={() => hasOpts ? setPick(i) : addToCart(i, [], 1, '')}>
                              {t.add}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {tab === 'orders' && (
        <div className="px-3 space-y-3">
          {!sess?.orders?.length ? (
            <div className="card text-center py-10 space-y-3">
              <div className="text-4xl">🛎️</div>
              <p className="text-slate-500">{t.noOrders}</p>
              <button className="btn btn-primary" onClick={() => setTab('menu')}>{t.menu}</button>
            </div>
          ) : (
            sess.orders.slice().reverse().map(o => (
              <div key={o.id} className="card space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500 border-b border-slate-100 pb-2">
                  <span className="font-semibold text-ink">Order #{o.id} · {o.source === 'STAFF' ? 'By Staff' : 'Self Order'}</span>
                  <span>{new Date(o.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                {o.items.map(i => {
                  const stepIdx = STEPS.indexOf(i.status);
                  return (
                    <div key={i.id} className="space-y-1.5 pb-2 border-b border-slate-50 last:border-0 last:pb-0">
                      <div className="flex items-start justify-between gap-2 text-sm">
                        <div className="flex-1">
                          <div className="font-medium">
                            {i.qty} × {i.name}
                            {i.options?.length > 0 && <span className="text-xs text-slate-400"> ({i.options.map(x => x.name).join(', ')})</span>}
                          </div>
                          {i.notes && <div className="text-xs text-amber-700">“{i.notes}”</div>}
                        </div>
                        <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${STATUS_CLR[i.status]}`}>{t[STATUS[i.status]]}</span>
                        <span className="font-semibold w-14 text-right">{money(i.lineTotal)}</span>
                        {i.status === 'NEW' && !sess.locked && (
                          <button className="text-pend text-xs font-semibold px-1.5 py-0.5 rounded bg-red-50" onClick={() => act(`/api/guest/order-items/${i.id}/cancel`, 'Item cancelled')}>Cancel</button>
                        )}
                        {i.status !== 'CANCELLED' && !sess.locked && data.orderingEnabled && (
                          <button className="text-brand text-xs font-semibold px-1.5 py-0.5 rounded bg-orange-50" onClick={() => reorderMenuItem(i)}>+1</button>
                        )}
                      </div>
                      {i.status !== 'CANCELLED' && (
                        <div className="grid grid-cols-4 gap-1 pt-1">
                          {STEPS.map((st, idx) => (
                            <div key={st} className="text-center">
                              <div className={`h-1.5 rounded-full ${idx <= stepIdx ? (st === 'READY' || st === 'SERVED' ? 'bg-free' : 'bg-brand') : 'bg-slate-200'}`} />
                              <div className={`text-[10px] mt-0.5 ${idx <= stepIdx ? 'text-ink font-medium' : 'text-slate-400'}`}>{t[STATUS[st]]}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'cart' && (
        <div className="px-3">
          {!cart.length ? (
            <div className="card text-center py-10 space-y-3">
              <div className="text-4xl">🛒</div>
              <p className="text-slate-500">{t.empty}</p>
              <button className="btn btn-primary" onClick={() => setTab('menu')}>{t.menu}</button>
            </div>
          ) : (
            <>
              <div className="card divide-y">
                {cart.map(c => (
                  <div key={c.key} className="py-2.5 flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm">{name(c.item)}</div>
                      {c.opts.length > 0 && <div className="text-xs text-slate-500">{c.opts.map(o => o.name).join(', ')}</div>}
                      {c.notes && <div className="text-xs text-slate-400">“{c.notes}”</div>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button className="btn btn-ghost !px-3 !min-h-[36px]" onClick={() => setCart(x => x.map(y => y.key === c.key ? { ...y, qty: y.qty - 1 } : y).filter(y => y.qty > 0))}>−</button>
                      <span className="w-5 text-center text-sm font-semibold">{c.qty}</span>
                      <button className="btn btn-ghost !px-3 !min-h-[36px]" onClick={() => setCart(x => x.map(y => y.key === c.key ? { ...y, qty: y.qty + 1 } : y))}>+</button>
                    </div>
                    <div className="w-16 text-right font-semibold text-sm">{money(c.qty * c.unit)}</div>
                  </div>
                ))}
              </div>
              <div className="card mt-3">
                <input className="input" placeholder={t.note} maxLength={300} value={orderNotes} onChange={e => setOrderNotes(e.target.value)} />
              </div>
              {sess?.locked && <p className="text-sm text-pend mt-3">{t.locked}</p>}
              <button className="btn btn-primary w-full mt-4" disabled={busy || sess?.locked || !data.orderingEnabled} onClick={placeOrder}>
                {t.place} · {money(cartTotal)}
              </button>
            </>
          )}
        </div>
      )}

      {tab === 'bill' && (
        <div className="px-3 space-y-3">
          {!sess ? (
            <div className="card text-center py-10 space-y-3">
              <div className="text-4xl">🧾</div>
              <p className="text-slate-500">{t.noOrders}</p>
              <button className="btn btn-primary" onClick={() => setTab('menu')}>{t.menu}</button>
            </div>
          ) : (
            <>
              <div className="card">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-heading font-semibold text-sm">{sess.billNumber ? `Bill ${sess.billNumber}` : 'Running Bill Estimate'}</h3>
                  <button className="text-xs text-brand font-semibold" onClick={() => setTab('orders')}>Track Order Status →</button>
                </div>
                <div className="divide-y divide-slate-100">
                  {sess.orders.flatMap(o => o.items).filter(i => i.status !== 'CANCELLED').map(i => (
                    <div key={i.id} className="flex justify-between py-1.5 text-sm">
                      <span>{i.qty} × {i.name}{i.options?.length ? <span className="text-xs text-slate-400"> ({i.options.map(x => x.name).join(', ')})</span> : null}</span>
                      <span className="font-medium">{money(i.lineTotal)}</span>
                    </div>
                  ))}
                </div>
              </div>

              {!sess.billGenerated && (
                <div className="card">
                  <div className="text-xs font-semibold text-slate-500 mb-2">Add Tip for Staff (Optional)</div>
                  <div className="flex gap-2">
                    {[0, 20, 50, 100].map(v => (
                      <button key={v} type="button" onClick={() => setTip(v)} className={`btn flex-1 !py-1.5 !min-h-[36px] text-xs ${tip === v ? 'btn-primary' : 'btn-ghost'}`}>
                        {v === 0 ? 'No Tip' : `+${money(v)}`}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="card text-sm space-y-1">
                <Row l={t.subtotal} v={money(sess.subtotal)} />
                {sess.discount > 0 && <Row l={t.discount} v={'−' + money(sess.discount)} />}
                {sess.serviceCharge > 0 && <Row l={t.service} v={money(sess.serviceCharge)} />}
                <Row l={`${t.tax} (${data.hotel.taxPercent}%)`} v={money(sess.tax)} />
                {(sess.tip > 0 || (!sess.billGenerated && tip > 0)) && <Row l={t.tip} v={money(sess.billGenerated ? sess.tip : tip)} />}
                <div className="border-t pt-1.5 mt-1.5">
                  <Row l={t.total} v={money(sess.billGenerated ? sess.total : +(sess.total + tip).toFixed(2))} bold />
                  {sess.paid > 0 && <Row l={t.paid} v={money(sess.paid)} />}
                  <Row l={t.balance} v={money(billDisplayTotal)} bold />
                </div>
                {!sess.billGenerated && <p className="text-xs text-slate-400 pt-1">* {data.hotel.taxPercent}% GST included in estimate</p>}
              </div>

              <div className="card">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-500">Split Bill Calculator</span>
                  {splitBy > 1 && <span className="text-sm font-bold text-brand">{money(billDisplayTotal / splitBy)} / person</span>}
                </div>
                <div className="flex gap-1.5">
                  {[1, 2, 3, 4, 5, 6].map(n => (
                    <button key={n} type="button" onClick={() => setSplitBy(n)} className={`btn flex-1 !py-1.5 !min-h-[34px] text-xs ${splitBy === n ? 'btn-primary' : 'btn-ghost'}`}>
                      {n === 1 ? 'Full' : `÷${n}`}
                    </button>
                  ))}
                </div>
              </div>

              {sess.locked && <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">{t.locked}</p>}
              {cashRequested && (
                <div className="rounded-xl bg-green-50 border border-green-200 text-green-800 p-3 text-sm font-medium">
                  ✓ {t.cashDone}
                </div>
              )}
              {upiNotified && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 p-3 text-sm font-medium">
                  ✓ UPI payment notification sent to cashier! Staff will verify &amp; settle your bill.
                </div>
              )}

              {billDisplayTotal > 0 && upiPayUri && (
                <div className="card space-y-3 border-emerald-200 bg-gradient-to-b from-emerald-50/60 to-white">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-emerald-800 uppercase tracking-wide">Instant UPI Pay · Exact Amount</div>
                      <div className="text-xs text-slate-600">Goes directly to <b>{data.hotel.upiName || data.hotel.name}</b> ({data.hotel.upiId})</div>
                    </div>
                    <div className="font-heading text-xl font-bold text-emerald-700">{money(billDisplayTotal)}</div>
                  </div>

                  {upiQr && (
                    <div className="flex flex-col items-center bg-white rounded-2xl border p-3 shadow-sm">
                      <img src={upiQr} alt="Bill UPI QR" className="w-44 h-44" />
                      <div className="text-[11px] text-slate-500 mt-1">Scan with PhonePe, GPay, Paytm or BHIM · Exact ₹{Number(billDisplayTotal).toFixed(2)}</div>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    <a
                      href={`phonepe://pay?${liveUpiParams}`}
                      className="btn !min-h-[42px] text-xs font-semibold text-white bg-[#5f259f] hover:opacity-95 text-center"
                    >
                      PhonePe
                    </a>
                    <a
                      href={`tez://upi/pay?${liveUpiParams}`}
                      className="btn !min-h-[42px] text-xs font-semibold text-white bg-[#1a73e8] hover:opacity-95 text-center"
                    >
                      Google Pay
                    </a>
                    <a
                      href={upiPayUri}
                      className="btn !min-h-[42px] text-xs font-semibold text-white bg-emerald-600 hover:opacity-95 text-center"
                    >
                      Paytm / UPI
                    </a>
                  </div>

                  <div className="flex gap-2 items-center pt-1 border-t border-emerald-100">
                    <input
                      className="input !min-h-[38px] text-xs flex-1 !bg-white"
                      placeholder="Optional UTR / Last 4 digits"
                      value={upiRef}
                      onChange={e => setUpiRef(e.target.value)}
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={notifyUpiPaid}
                      className="btn btn-green !min-h-[38px] !py-1.5 !px-3 text-xs whitespace-nowrap"
                    >
                      ✓ I Paid via UPI
                    </button>
                  </div>
                </div>
              )}

              <div className="card space-y-2">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Other Payment Options</div>
                <div className="grid grid-cols-2 gap-2">
                  {data.onlinePayments && (
                    <button
                      className="btn btn-green col-span-1"
                      disabled={busy}
                      onClick={async () => {
                        if (!sess.billGenerated) {
                          setBusy(true);
                          try { await api('/api/guest/request-bill', { method: 'POST', token: gt, body: { tip } }); await load(); }
                          catch (e) { flash(errMsg(e)); setBusy(false); return; }
                          setBusy(false);
                        }
                        pay();
                      }}
                    >
                      💳 {t.payNow}
                    </button>
                  )}
                  <button
                    className={`btn btn-primary ${data.onlinePayments ? 'col-span-1' : 'col-span-2'}`}
                    disabled={busy}
                    onClick={requestCashPay}
                  >
                    💵 {t.payCash}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {!sess.billGenerated && <button className="btn btn-ghost" disabled={busy} onClick={() => act('/api/guest/request-bill', 'Bill requested ✓', { tip })}>{t.requestBill}</button>}
                  <button className={`btn btn-ghost ${sess.billGenerated ? 'col-span-2' : ''}`} disabled={busy} onClick={() => act('/api/guest/call-waiter', 'Waiter notified ✓')}>🔔 {t.callWaiter}</button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'menu' && cartCount > 0 && (
        <button onClick={() => setTab('cart')} className="fixed bottom-4 left-4 right-4 max-w-xl mx-auto z-30 btn btn-primary !py-3.5 justify-between shadow-xl">
          <span>{cartCount} {t.items}</span>
          <span>{t.viewCart} · {money(cartTotal)} →</span>
        </button>
      )}
      {toast && <div className="fixed bottom-24 left-0 right-0 z-40 flex justify-center px-4 pointer-events-none"><div className="bg-ink text-white rounded-xl px-4 py-2.5 text-sm shadow-xl">{toast}</div></div>}
      {pick && <ItemModal item={pick} t={t} name={name} onClose={() => setPick(null)} onAdd={addToCart} />}
      {menuJump && (
        <Modal title="Browse Menu Categories" onClose={() => setMenuJump(false)}>
          <div className="space-y-2">
            <button
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-sm font-medium ${!cat ? 'border-brand bg-orange-50 text-brand' : 'border-slate-200'}`}
              onClick={() => { setCat(null); setVf('all'); setMenuJump(false); }}
            >
              <span>All Categories</span>
              <span className="text-xs text-slate-500">{(data.menu || []).reduce((s, c) => s + c.items.length, 0)} items</span>
            </button>
            {(data.menu || []).map(c => (
              <button
                key={c.id}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-sm font-medium ${cat === c.id ? 'border-brand bg-orange-50 text-brand' : 'border-slate-200'}`}
                onClick={() => { setCat(c.id); if (vf === 'bar' && c.station !== 'BAR') setVf('all'); setMenuJump(false); }}
              >
                <span>{c.station === 'BAR' ? '🍸 ' : '🍽️ '}{name(c)}</span>
                <span className="text-xs text-slate-500">{c.items.length} items</span>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {mockPay && (
        <Modal title="Online Payment (Demo Gateway)" onClose={() => setMockPay(null)}>
          <div className="space-y-3 text-center">
            <div className="text-sm text-slate-500">{mockPay.hotelName} · Bill {mockPay.billNumber}</div>
            <div className="font-heading text-3xl font-bold text-ink">{money(mockPay.amount)}</div>
            <p className="text-xs text-slate-500">Demo mode simulates a Razorpay UPI/Card payment and confirms via server webhook.</p>
            <button
              className="btn btn-green w-full"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api('/api/dev/mock-pay', { method: 'POST', body: { providerOrderId: mockPay.providerOrderId } });
                  setMockPay(null);
                  await load();
                } catch (e) { flash(errMsg(e)); } finally { setBusy(false); }
              }}
            >
              Simulate Successful Payment · {money(mockPay.amount)}
            </button>
            <button className="btn btn-ghost w-full" onClick={() => setMockPay(null)}>Cancel</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
const Row = ({ l, v, bold }) => <div className={`flex justify-between ${bold ? 'font-semibold text-base' : ''}`}><span>{l}</span><span>{v}</span></div>;

function ItemModal({ item, t, name, onClose, onAdd }) {
  const variants = item.options.filter(o => o.type === 'VARIANT'), addons = item.options.filter(o => o.type === 'ADDON');
  const [variant, setVariant] = useState(variants.length ? (variants.find(v => v.price_delta === 0) || variants[0]).id : null);
  const [adds, setAdds] = useState([]); const [qty, setQty] = useState(1); const [notes, setNotes] = useState('');
  const chosen = [...variants.filter(v => v.id === variant), ...addons.filter(a => adds.includes(a.id))];
  const unit = item.price + chosen.reduce((a, o) => a + o.price_delta, 0);
  return (
    <Modal title={name(item)} onClose={onClose}>
      {variants.length > 0 && (
        <div className="mb-3">
          <div className="text-xs font-semibold text-slate-500 mb-1">Choose Portion / Size</div>
          {variants.map(v => (
            <label key={v.id} className="flex items-center justify-between py-2 border-b cursor-pointer">
              <span><input type="radio" className="mr-2" checked={variant === v.id} onChange={() => setVariant(v.id)} />{v.name}</span>
              <span className="text-sm font-medium text-ink">{money(item.price + v.price_delta)}</span>
            </label>
          ))}
        </div>
      )}
      {addons.length > 0 && (
        <div className="mb-3">
          <div className="text-xs font-semibold text-slate-500 mb-1">Add-ons</div>
          {addons.map(a => (
            <label key={a.id} className="flex items-center justify-between py-2 border-b cursor-pointer">
              <span><input type="checkbox" className="mr-2" checked={adds.includes(a.id)} onChange={e => setAdds(x => e.target.checked ? [...x, a.id] : x.filter(i => i !== a.id))} />{a.name}</span>
              <span className="text-sm text-slate-500">+{money(a.price_delta)}</span>
            </label>
          ))}
        </div>
      )}
      <input className="input mb-3" placeholder={t.note} maxLength={200} value={notes} onChange={e => setNotes(e.target.value)} />
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <button className="btn btn-ghost !px-4" onClick={() => setQty(q => Math.max(1, q - 1))}>−</button>
          <span className="font-semibold w-6 text-center">{qty}</span>
          <button className="btn btn-ghost !px-4" onClick={() => setQty(q => q + 1)}>+</button>
        </div>
        <button className="btn btn-primary flex-1" onClick={() => onAdd(item, chosen, qty, notes)}>{t.add} · {money(unit * qty)}</button>
      </div>
    </Modal>
  );
}

function Thanks({ t, data, thanks, gt, onNew }) {
  const [rating, setRating] = useState(0); const [comment, setComment] = useState(''); const [sent, setSent] = useState(false);
  const submit = async () => { try { await api('/api/guest/feedback', { method: 'POST', token: gt, body: { sessionId: thanks.sessionId, rating, comment: comment || undefined } }); setSent(true); } catch { setSent(true); } };
  return (
    <div className="min-h-screen max-w-xl mx-auto p-6 text-center flex flex-col items-center justify-center gap-4">
      <div className="w-20 h-20 rounded-full bg-free text-white grid place-items-center text-4xl">✓</div>
      <h1 className="font-heading text-3xl font-bold">{t.thanks}</h1>
      <p className="text-slate-600">{data.hotel.name} · {money(thanks.total)}</p>
      {!sent ? (
        <div className="card w-full">
          <p className="font-medium mb-2">{t.rate}</p>
          <div className="flex justify-center gap-1 mb-3">{[1, 2, 3, 4, 5].map(n => <button key={n} onClick={() => setRating(n)} className={`text-4xl ${n <= rating ? 'text-amber-400' : 'text-slate-300'}`} aria-label={`${n} star`}>★</button>)}</div>
          <input className="input mb-3" placeholder="Comment (optional)" value={comment} onChange={e => setComment(e.target.value)} />
          <button className="btn btn-primary w-full" disabled={!rating} onClick={submit}>{t.submit}</button>
        </div>
      ) : <p className="text-free font-medium">★ {rating || ''}</p>}
      {thanks.billId && (
        <div className="w-full grid gap-2">
          <button className="btn btn-ghost" onClick={() => openFile(`/api/guest/bills/${thanks.billId}/pdf`, { token: gt })}>{t.downloadBill}</button>
          <a className="btn btn-ghost" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${data.hotel.name} - Bill ${thanks.billNumber || ''} - ${money(thanks.total)} paid. Thank you!`)}`}>{t.whatsapp}</a>
        </div>
      )}
      <button className="text-sm text-slate-500 underline mt-2" onClick={onNew}>{t.menu}</button>
    </div>
  );
}
