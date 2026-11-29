import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { api, openFile, money, errMsg } from '../api.js';
import { useSocket } from '../socket.js';
import { Modal, VegDot } from '../ui.jsx';
import { IconUtensils, IconWine, IconSearch, IconBag, IconBell, IconCard, IconReceipt, IconSparkles, IconPrint } from '../Icons.jsx';

const L = {
  en: { search: 'Search item…', all: 'All', veg: 'Veg', nonveg: 'Non-veg', bar: 'Bar & Drinks', best: 'Bestsellers', add: 'Add', home: 'Home', menu: 'Menu', orders: 'Orders', cart: 'Cart', bill: 'Pay Bill', due: 'Amount Due', viewBill: 'View Bill', payNow: 'Pay Online', payCash: 'Pay Cash', payCard: 'Pay by Card', cashDone: 'Cash payment requested! Staff will collect at your table or counter.', cardDone: 'Card payment requested! Waiter will bring the swipe machine to your table.', place: 'Place Order', empty: 'Your cart is empty', requestBill: 'Request Bill', callWaiter: 'Call Waiter', subtotal: 'Subtotal', discount: 'Discount', tax: 'Tax', service: 'Service charge', tip: 'Tip', total: 'Total', paid: 'Paid', balance: 'Balance Due', soldOut: 'Out of stock', thanks: 'Thank you!', rate: 'Rate your experience', locked: 'Bill generated. New orders are locked — please ask staff to reopen the bill to add more.', received: 'Received', preparing: 'Preparing', ready: 'Ready', served: 'Served', note: 'Special instructions (less spicy, no onion…)', cancelled: 'Cancelled', table: 'Table', noOrders: 'No Orders Placed Yet', noBill: 'No Bill Generated Yet', downloadBill: 'Download bill (PDF)', whatsapp: 'Share on WhatsApp', submit: 'Submit', viewCart: 'View Cart', items: 'items', customizable: 'Half / Full & Add-ons', startOrdering: 'Start Ordering', orderNow: 'Order Now' },
  mr: { search: 'पदार्थ शोधा…', all: 'सर्व', veg: 'शाकाहारी', nonveg: 'मांसाहारी', bar: 'बार व पेये', best: 'बेस्टसेलर', add: 'जोडा', home: 'होम', menu: 'मेनू', orders: 'ऑर्डर्स', cart: 'कार्ट', bill: 'बिल भरा', due: 'देय रक्कम', viewBill: 'बिल पहा', payNow: 'ऑनलाईन भरा', payCash: 'रोख (Cash)', payCard: 'कार्ड (Card)', cashDone: 'रोख पेमेंटची विनंती पाठवली! स्टाफ लवकरच येईल.', cardDone: 'कार्ड पेमेंटची विनंती पाठवली! वेटर स्वाईप मशीन घेऊन येईल.', place: 'ऑर्डर द्या', empty: 'कार्ट रिकामे आहे', requestBill: 'बिल मागवा', callWaiter: 'वेटरला बोलवा', subtotal: 'उपबेरीज', discount: 'सूट', tax: 'कर', service: 'सेवा शुल्क', tip: 'टिप', total: 'एकूण', paid: 'भरले', balance: 'बाकी रक्कम', soldOut: 'संपले', thanks: 'धन्यवाद!', rate: 'आपला अनुभव सांगा', locked: 'बिल तयार झाले आहे. आणखी ऑर्डर देण्यासाठी स्टाफला बिल पुन्हा उघडायला सांगा.', received: 'मिळाले', preparing: 'तयार होत आहे', ready: 'तयार', served: 'वाढले', note: 'विशेष सूचना (कमी तिखट, इ.)', cancelled: 'रद्द', table: 'टेबल', noOrders: 'अजून ऑर्डर नाही', noBill: 'अजून बिल तयार नाही', downloadBill: 'बिल डाउनलोड (PDF)', whatsapp: 'WhatsApp वर पाठवा', submit: 'पाठवा', viewCart: 'कार्ट पहा', items: 'वस्तू', customizable: 'हाफ / फुल व पर्याय', startOrdering: 'ऑर्डर सुरू करा', orderNow: 'ऑर्डर करा' },
  hi: { search: 'व्यंजन खोजें…', all: 'सभी', veg: 'शाकाहारी', nonveg: 'मांसाहारी', bar: 'बार और पेय', best: 'बेस्टसेलर', add: 'जोड़ें', home: 'होम', menu: 'मेन्यू', orders: 'ऑर्डर', cart: 'कार्ट', bill: 'बिल भरें', due: 'देय राशि', viewBill: 'बिल देखें', payNow: 'ऑनलाइन भुगतान', payCash: 'नकद (Cash)', payCard: 'कार्ड (Card)', cashDone: 'कैश भुगतान का अनुरोध भेजा गया! स्टाफ जल्द आएगा।', cardDone: 'कार्ड भुगतान का अनुरोध भेजा गया! वेटर स्वाइप मशीन लेकर आएगा।', place: 'ऑर्डर दें', empty: 'कार्ट खाली है', requestBill: 'बिल मंगाएं', callWaiter: 'वेटर बुलाएं', subtotal: 'उप-योग', discount: 'छूट', tax: 'कर', service: 'सेवा शुल्क', tip: 'टिप', total: 'कुल', paid: 'भुगतान', balance: 'बाकी राशि', soldOut: 'समाप्त', thanks: 'धन्यवाद!', rate: 'अपना अनुभव बताएं', locked: 'बिल बन चुका है। और ऑर्डर के लिए स्टाफ से बिल दोबारा खुलवाएं।', received: 'प्राप्त', preparing: 'बन रहा है', ready: 'तैयार', served: 'परोसा गया', note: 'विशेष निर्देश (कम तीखा, आदि)', cancelled: 'रद्द', table: 'टेबल', noOrders: 'अभी कोई ऑर्डर नहीं', noBill: 'अभी कोई बिल नहीं बना है', downloadBill: 'बिल डाउनलोड (PDF)', whatsapp: 'WhatsApp पर भेजें', submit: 'भेजें', viewCart: 'कार्ट देखें', items: 'आइटम', customizable: 'हाफ / फुल और विकल्प', startOrdering: 'ऑर्डर शुरू करें', orderNow: 'ऑर्डर करें' },
};

const STEPS = ['NEW', 'PREPARING', 'READY', 'SERVED'];
const STATUS = { NEW: 'received', PREPARING: 'preparing', READY: 'ready', SERVED: 'served', CANCELLED: 'cancelled' };
const STATUS_CLR = { NEW: 'bg-blue-50 text-blue-700 border-blue-200', PREPARING: 'bg-amber-50 text-amber-700 border-amber-200', READY: 'bg-emerald-50 text-emerald-700 border-emerald-200', SERVED: 'bg-slate-100 text-slate-600 border-slate-200', CANCELLED: 'bg-red-50 text-red-600 border-red-200 line-through' };

function readSaved(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') || {}; } catch { return {}; }
}

const variantRank = name => {
  const n = String(name || '').toLowerCase();
  const ml = n.match(/(\d+)\s*ml/);
  if (ml) return Number(ml[1]);
  if (n.includes('half')) return 1001;
  if (n.includes('full')) return 1002;
  if (n.includes('pint')) return 1003;
  if (n.includes('glass')) return 1004;
  if (n.includes('bottle')) return 2000;
  if (n.includes('tower')) return 3000;
  return 5000;
};
const sortVariants = list => [...(list || [])].sort((a, b) => variantRank(a.name) - variantRank(b.name) || a.price_delta - b.price_delta);

const CatIcon = ({ cat, className = 'w-6 h-6 text-slate-700' }) => {
  const n = (cat?.name || '').toLowerCase();
  if (cat?.station === 'BAR' || n.includes('bar') || n.includes('drink') || n.includes('beer') || n.includes('mocktail') || n.includes('alcohol')) return <IconWine className={className} />;
  if (n.includes('starter') || n.includes('dessert') || n.includes('special')) return <IconSparkles className={className} />;
  return <IconUtensils className={className} />;
};

export default function Customer() {
  const { slug, token } = useParams();
  const storageKey = `hotelqr-guest-${slug}-${token}`;
  const initial = useMemo(() => readSaved(storageKey), [storageKey]);

  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [lang, setLang] = useState(localStorage.getItem('lang') || 'en');
  const t = L[lang] || L.en;
  const [tab, setTab] = useState(initial.tab || 'home');
  const [orderSubTab, setOrderSubTab] = useState('live');
  const [cart, setCart] = useState(Array.isArray(initial.cart) ? initial.cart : []);
  const [orderNotes, setOrderNotes] = useState(initial.orderNotes || '');
  const [cashRequested, setCashRequested] = useState(!!initial.cashRequested);
  const [cardRequested, setCardRequested] = useState(!!initial.cardRequested);
  const [nowTs, setNowTs] = useState(Date.now());
  const [tip, setTip] = useState(Number(initial.tip || 0));
  const [splitBy, setSplitBy] = useState(1);

  const [pick, setPick] = useState(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [collapsed, setCollapsed] = useState({});
  const [q, setQ] = useState('');
  const [vf, setVf] = useState('all'); // all | veg | nonveg | bar | best
  const [spicyOnly, setSpicyOnly] = useState(false);
  const [priceSort, setPriceSort] = useState('default'); // default | asc | desc
  const [cat, setCat] = useState(null);
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [thanks, setThanks] = useState(null);
  const [mockPay, setMockPay] = useState(null);
  const [upiQr, setUpiQr] = useState('');
  const [upiRef, setUpiRef] = useState('');
  const [upiNotified, setUpiNotified] = useState(false);
  const [bankTransferOpen, setBankTransferOpen] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [splashPct, setSplashPct] = useState(18);
  const lastSess = useRef(null);
  const hasDataRef = useRef(false);

  useEffect(() => {
    const t1 = setTimeout(() => setSplashPct(58), 260);
    const t2 = setTimeout(() => setSplashPct(92), 820);
    const t3 = setTimeout(() => setSplashPct(100), 1450);
    const id = setTimeout(() => setShowSplash(false), 1850);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); clearTimeout(id); };
  }, []);

  const flash = m => { setToast(m); setTimeout(() => setToast(''), 2800); };

  // Persist cart & guest tab state across reloads until bill is closed
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ tab, cart, orderNotes, cashRequested, cardRequested, tip }));
    } catch { /* ignore storage quota */ }
  }, [storageKey, tab, cart, orderNotes, cashRequested, cardRequested, tip]);

  useEffect(() => {
    if (tab !== 'orders') return;
    const id = setInterval(() => setNowTs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [tab]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [tab, orderSubTab, thanks]);

  const load = useCallback(async (isRetry = false) => {
    try {
      const d = await api(`/api/public/scan/${slug}/${token}`);
      hasDataRef.current = true;
      setErr('');
      setReconnecting(false);
      setData(d);
      const bc = (!d.hotel.brandColor || d.hotel.brandColor.toUpperCase() === '#EA580C') ? '#F97316' : d.hotel.brandColor;
      document.documentElement.style.setProperty('--brand', bc);
      if (d.session) {
        lastSess.current = d.session;
        if (!initial.tab && !cart.length) setTab(prev => prev === 'home' ? 'menu' : prev);
      } else if (lastSess.current) {
        setThanks(lastSess.current);
        lastSess.current = null;
        setCart([]);
        setOrderNotes('');
        setCashRequested(false);
        setCardRequested(false);
        setUpiNotified(false);
        setTip(0);
        localStorage.removeItem(storageKey);
      }
    } catch (e) {
      // Never wipe out an already-loaded menu on a transient network hiccup ("Failed to fetch")
      if (hasDataRef.current) {
        setReconnecting(true);
      } else if (!e.status && !isRetry) {
        setTimeout(() => load(true), 1200);
      } else {
        setErr(errMsg(e));
      }
    }
  }, [slug, token, storageKey]);

  useEffect(() => {
    load();
    const wake = () => { if (document.visibilityState !== 'hidden') load(); };
    window.addEventListener('online', wake);
    window.addEventListener('focus', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      window.removeEventListener('online', wake);
      window.removeEventListener('focus', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [load]);

  const gt = data?.guestToken;
  const sess = data?.session;
  const name = x => (lang === 'mr' && x.name_mr) || (lang === 'hi' && x.name_hi) || x.name;
  const cartTotal = cart.reduce((a, c) => a + c.qty * c.unit, 0);
  const cartCount = cart.reduce((a, c) => a + c.qty, 0);
  const orderCount = sess?.orders?.length || 0;

  useSocket(gt ? { guestToken: gt } : null, (ev, p) => {
    if (ev === 'session.closed' && !p.voided && lastSess.current) {
      setThanks(lastSess.current);
      lastSess.current = null;
      setCart([]);
      setCashRequested(false);
      setUpiNotified(false);
      setTip(0);
      localStorage.removeItem(storageKey);
      return;
    }
    if (ev === 'payment.rejected') {
      setUpiNotified(false);
      flash(p.reason ? `Payment notice: ${p.reason}` : 'Payment not received yet — please retry or pay Cash');
    }
    load();
  }, load);

  useEffect(() => {
    if (!gt) return;
    const id = setInterval(() => load(), 10000);
    return () => clearInterval(id);
  }, [gt, load]);

  const filterFn = useCallback(i => {
    const nm = ((i.name || '') + ' ' + (i.name_mr || '') + ' ' + (i.name_hi || '') + ' ' + (i.description || '')).toLowerCase();
    if (q && !nm.includes(q.toLowerCase())) return false;
    if (vf === 'veg' && !i.is_veg) return false;
    if (vf === 'nonveg' && i.is_veg) return false;
    if (vf === 'best' && !i.is_bestseller) return false;
    if (spicyOnly && !i.spice_level) return false;
    return true;
  }, [q, vf, spicyOnly]);

  const visibleCats = useMemo(() => (data?.menu || [])
    .filter(c => vf !== 'bar' || c.station === 'BAR')
    .map(c => ({ ...c, matchCount: c.items.filter(filterFn).length }))
    .filter(c => c.matchCount > 0), [data, vf, filterFn]);

  const items = useMemo(() => visibleCats
    .filter(c => !cat || c.id === cat)
    .map(c => {
      const filtered = c.items.filter(filterFn);
      if (priceSort === 'asc') filtered.sort((a, b) => a.price - b.price);
      else if (priceSort === 'desc') filtered.sort((a, b) => b.price - a.price);
      return { ...c, items: filtered };
    })
    .filter(c => c.items.length), [visibleCats, cat, filterFn, priceSort]);

  const itemQtyInCart = itemId => cart.filter(c => c.item.id === itemId).reduce((s, c) => s + c.qty, 0);

  const addToCart = (item, opts = [], qty = 1, notes = '') => {
    const key = item.id + ':' + opts.map(o => o.id).sort().join(',') + ':' + notes;
    const unit = item.price + opts.reduce((a, o) => a + o.price_delta, 0);
    setCart(c => {
      const ex = c.find(x => x.key === key);
      return ex ? c.map(x => x.key === key ? { ...x, qty: x.qty + qty } : x) : [...c, { key, item, opts, qty, notes, unit }];
    });
    setPick(null);
    flash('Added to cart ✓');
  };

  const handleCardPlus = item => {
    if (!data?.orderingEnabled || sess?.locked) return;
    const hasOpts = item.options?.length > 0;
    if (hasOpts) {
      // If already in cart, repeat the most recently added variant/customization (Swiggy/Zomato repeat behaviour)
      const idx = [...cart].reverse().findIndex(x => x.item.id === item.id);
      if (idx >= 0) {
        const realIdx = cart.length - 1 - idx;
        setCart(c => c.map((x, i) => i === realIdx ? { ...x, qty: x.qty + 1 } : x));
        return;
      }
      setPick(item);
      return;
    }
    addToCart(item, [], 1, '');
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

  const requestCardPay = async () => {
    setBusy(true);
    try {
      await api('/api/guest/pay-card', { method: 'POST', token: gt, body: { tip } });
      setCardRequested(true);
      flash(t.cardDone);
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

  // Hooks MUST stay above early returns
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

  if (showSplash && !err) {
    return (
      <div
        onClick={() => setShowSplash(false)}
        className="min-h-screen bg-gradient-to-b from-white via-[#F7FAFF] to-[#EBF3FE] text-slate-900 flex flex-col items-center justify-between relative overflow-hidden cursor-pointer select-none"
      >
        {/* Top corporate KairoEdge navy-blue accent bar */}
        <div className="w-full h-1.5 bg-gradient-to-r from-[#0F294A] via-[#1D4ED8] to-[#38BDF8]" />

        {/* Subtle geometric blue curves matching the KairoEdge brand ribbon */}
        <svg className="pointer-events-none absolute top-0 right-0 w-72 h-72 text-[#1D4ED8]/[0.05]" viewBox="0 0 240 240" fill="none">
          <circle cx="200" cy="40" r="95" stroke="currentColor" strokeWidth="26" />
          <circle cx="200" cy="40" r="145" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        <svg className="pointer-events-none absolute bottom-0 left-0 w-80 h-80 text-[#0284C7]/[0.05]" viewBox="0 0 260 260" fill="none">
          <circle cx="40" cy="220" r="105" stroke="currentColor" strokeWidth="24" />
          <circle cx="40" cy="220" r="155" stroke="currentColor" strokeWidth="1.5" />
        </svg>

        <div className="relative z-10 w-full max-w-xs my-auto px-4 text-center space-y-6">
          <div className="mx-auto w-32 h-32 rounded-full bg-white p-1.5 shadow-[0_12px_36px_rgba(15,41,74,0.12)] ring-1 ring-blue-100">
            <img
              src="/kairoedge-logo.jpg"
              alt="KairoEdge Technologies Pvt Ltd"
              className="w-full h-full rounded-full object-cover"
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] uppercase tracking-[0.24em] text-[#1D4ED8] font-semibold">Powered By</div>
            <h1 className="font-heading text-xl font-bold text-[#0F294A] leading-snug tracking-tight">
              KairoEdge Technologies Pvt Ltd
            </h1>
            {data?.hotel?.name && (
              <p className="text-xs text-slate-600 pt-1">
                Loading menu for <b className="text-[#0F294A]">{data.hotel.name}</b>
                {data?.table?.number ? <span className="text-slate-500"> · Table {data.table.number}</span> : null}
              </p>
            )}
          </div>

          {/* Clean, refined royal-blue progress track */}
          <div className="mx-auto w-48 space-y-1.5">
            <div className="w-full h-1.5 bg-blue-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#0F294A] via-[#1D4ED8] to-[#38BDF8] rounded-full transition-all duration-500 ease-out"
                style={{ width: `${splashPct}%` }}
              />
            </div>
            <div className="text-[11px] text-slate-400 font-medium">Opening digital dining experience…</div>
          </div>
        </div>

        <button type="button" onClick={() => setShowSplash(false)} className="relative z-10 pb-7 text-xs text-slate-500 hover:text-[#1D4ED8] font-medium">
          Tap anywhere to continue →
        </button>
      </div>
    );
  }

  if (err) {
    return (
      <div className="min-h-screen grid place-items-center p-6 bg-[#F4F6FA] text-center">
        <div className="card max-w-xs space-y-3 py-8">
          <IconUtensils className="w-10 h-10 text-brand mx-auto" />
          <p className="font-medium text-ink">{err === 'Failed to fetch' ? 'Connection interrupted. Check internet and tap Retry.' : err}</p>
          <button type="button" onClick={() => { setErr(''); load(); }} className="btn btn-primary px-6">
            Retry
          </button>
        </div>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="min-h-screen grid place-items-center bg-[#F4F6FA] text-slate-500 text-sm">
        Loading restaurant menu…
      </div>
    );
  }
  if (thanks) {
    return <Thanks t={t} data={data} thanks={thanks} gt={gt} onNew={() => { setThanks(null); setTab('menu'); lastSess.current = null; load(); }} />;
  }

  const activeFilterCount = (vf !== 'all' ? 1 : 0) + (spicyOnly ? 1 : 0) + (priceSort !== 'default' ? 1 : 0);
  const matchingCount = items.reduce((a, c) => a + c.items.length, 0);
  const totalMenuCount = (data?.menu || []).reduce((a, c) => a + c.items.filter(i => i.is_available).length, 0);

  return (
    <div className={`min-h-screen w-full overflow-x-hidden bg-[#F4F6FA] max-w-xl md:max-w-3xl lg:max-w-5xl mx-auto flex flex-col relative ${cartCount > 0 && (tab === 'menu' || tab === 'home') ? 'pb-40 md:pb-32' : 'pb-24'}`}>
      {/* HOME WELCOME TAB (Refined Daylight Hospitality Light Theme + Single Explore Menu CTA) */}
      {tab === 'home' ? (
        <div className="min-h-screen flex flex-col justify-between bg-gradient-to-br from-[#FFFBF5] via-[#F3F7FD] to-[#E9F1FC] text-ink relative overflow-hidden pb-24">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-gradient-to-b from-orange-100/45 via-sky-50/40 to-transparent" />
          <svg className="pointer-events-none absolute right-0 top-12 w-72 h-72 text-orange-500/[0.07]" viewBox="0 0 200 200" fill="none">
            <circle cx="140" cy="60" r="85" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="140" cy="60" r="60" stroke="currentColor" strokeWidth="1.2" strokeDasharray="4 4" />
            <circle cx="140" cy="60" r="35" stroke="currentColor" strokeWidth="1.2" />
          </svg>
          {/* Soft Daylight Hospitality Ambient Glows & Architectural Dot Texture */}
          <div
            className="pointer-events-none absolute -top-24 -right-20 w-80 h-80 rounded-full opacity-45 blur-3xl"
            style={{ background: 'radial-gradient(circle, rgba(249,115,22,0.18) 0%, transparent 72%)' }}
          />
          <div
            className="pointer-events-none absolute top-40 -left-24 w-80 h-80 rounded-full opacity-55 blur-3xl"
            style={{ background: 'radial-gradient(circle, rgba(59,130,246,0.14) 0%, transparent 72%)' }}
          />
          <svg className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.045]" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <pattern id="homeLightDots" width="24" height="24" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1.1" fill="#0F172A" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#homeLightDots)" />
          </svg>

          {/* Top Table Status & Language Selector */}
          <div className="relative z-10 px-4 sm:px-6 pt-4 flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-slate-200/90 shadow-sm text-xs font-semibold text-ink max-w-[70%] truncate">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <span className="truncate">{t.table} {data.table.number}{data.table.floor ? ` · ${data.table.floor}` : ''}</span>
            </div>
            {data.hotel.multiLanguage && (
              <select
                className="text-xs border border-slate-200 rounded-full px-3 py-1.5 bg-white text-ink font-semibold shadow-sm shrink-0"
                value={lang}
                onChange={e => { setLang(e.target.value); localStorage.setItem('lang', e.target.value); }}
              >
                <option value="en">EN</option>
                <option value="mr">मराठी</option>
                <option value="hi">हिन्दी</option>
              </select>
            )}
          </div>

          {/* Centered Elevated Light Welcome Card (ONLY Explore Menu Button) */}
          <div className="relative z-10 px-4 sm:px-6 my-auto py-6">
            <div className="max-w-md mx-auto rounded-[28px] bg-white border border-slate-200/80 shadow-[0_18px_48px_rgba(15,23,42,0.08)] overflow-hidden">
              <div className="h-1.5 bg-gradient-to-r from-brand via-orange-400 to-amber-400" />
              <div className="p-6 sm:p-8 text-center space-y-5">
                {data.hotel.logoUrl ? (
                  <img src={data.hotel.logoUrl} alt="" className="w-20 h-20 rounded-2xl object-cover mx-auto border border-slate-200 shadow-sm bg-white" />
                ) : (
                  <div className="w-20 h-20 rounded-2xl mx-auto bg-gradient-to-br from-orange-50 to-amber-50 border border-orange-200/80 text-brand grid place-items-center shadow-sm">
                    <IconUtensils className="w-9 h-9 text-brand" />
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-brand">Welcome to</div>
                  <h1 className="font-heading text-xl sm:text-2xl font-bold text-ink leading-tight">{data.hotel.name}</h1>
                  {data.hotel.address && <p className="text-xs text-slate-500">{data.hotel.address}</p>}
                </div>

                <div className="inline-flex flex-wrap items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-full bg-slate-50 border border-slate-200/80 text-xs font-semibold text-slate-700">
                  <span>{t.table} {data.table.number}</span>
                  {data.table.floor && <span>· {data.table.floor}</span>}
                  {data.table.area && <span>· {data.table.area}</span>}
                </div>

                {!data.orderingEnabled && data.orderingMessage && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2 text-xs font-medium">
                    {data.orderingMessage}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => { setCat(null); setVf('all'); setTab('menu'); }}
                  className="btn btn-primary w-full !py-3.5 !rounded-2xl shadow-md shadow-orange-500/20 text-sm sm:text-base font-heading font-semibold"
                >
                  <IconUtensils className="w-4 h-4" />
                  <span>Explore Menu ({totalMenuCount}) →</span>
                </button>
              </div>
            </div>
          </div>

          <div className="relative z-10 text-[11px] text-slate-500 flex items-center justify-center gap-1.5 pb-1">
            <img src="/kairoedge-logo.jpg" alt="" className="w-4 h-4 rounded-full object-cover border border-slate-300" />
            <span>Powered by <b className="text-slate-700">KairoEdge Technologies Pvt Ltd</b></span>
          </div>
        </div>
      ) : (
        <>
          {/* STICKY TOP HEADER */}
          <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-3.5 py-2.5 flex items-center gap-2.5 shadow-[0_1px_6px_rgba(15,23,42,0.03)]">
            {data.hotel.logoUrl ? (
              <img src={data.hotel.logoUrl} alt="" className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0" />
            ) : (
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-orange-500 to-red-700 text-white grid place-items-center font-bold text-sm shrink-0">
                {data.hotel.name[0]}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <div className="font-heading font-semibold text-sm leading-tight truncate text-ink">{data.hotel.name}</div>
              {data.table.floor && (
                <div className="text-[11px] text-slate-400 truncate">{data.table.floor}{data.table.area ? ` · ${data.table.area}` : ''}</div>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-orange-200/80 bg-orange-50/70 text-xs font-semibold text-ink">
                {t.table} {data.table.number}
              </span>
              {sess && sess.amountDue > 0 && (
                <button
                  type="button"
                  onClick={() => setTab('bill')}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-700"
                  title="Shared Table Bill"
                >
                  {money(sess.amountDue)}
                </button>
              )}
              {data.hotel.multiLanguage && (
                <select className="text-xs border border-slate-200 rounded-lg px-1.5 py-1 bg-white text-ink" value={lang} onChange={e => { setLang(e.target.value); localStorage.setItem('lang', e.target.value); }}>
                  <option value="en">EN</option>
                  <option value="mr">मर</option>
                  <option value="hi">हिं</option>
                </select>
              )}
            </div>
          </header>

          {reconnecting && (
            <div className="mx-3.5 mt-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 px-3 py-1.5 text-xs flex items-center justify-between">
              <span>Live sync paused — reconnecting…</span>
              <button type="button" onClick={() => load()} className="font-semibold underline">Refresh</button>
            </div>
          )}

          {!data.orderingEnabled && (
            <div className="mx-3.5 mt-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 p-3 text-xs font-medium">{data.orderingMessage}</div>
          )}

          {/* MENU TAB */}
          {tab === 'menu' && (
            <div className="px-3.5 pt-3 space-y-3">
              {/* Search + Filters */}
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <IconSearch className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    className="input !pl-10 !pr-8 !min-h-[42px] !bg-white shadow-sm"
                    placeholder={t.search}
                    value={q}
                    onChange={e => setQ(e.target.value)}
                  />
                  {q && <button type="button" onClick={() => setQ('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-ink font-bold text-lg">×</button>}
                </div>
                <button
                  type="button"
                  onClick={() => setFiltersOpen(f => !f)}
                  className={`px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition ${filtersOpen || activeFilterCount ? 'border-brand bg-orange-50 text-brand' : 'border-slate-200 bg-white text-slate-700'}`}
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M4 6h16M7 12h10M10 18h4" strokeLinecap="round" />
                  </svg>
                  <span>Filters</span>
                  {activeFilterCount > 0 && <span className="w-4 h-4 rounded-full bg-brand text-white text-[10px] grid place-items-center">{activeFilterCount}</span>}
                  <svg className={`w-3.5 h-3.5 transition-transform duration-200 ${filtersOpen ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>

              {filtersOpen && (
                <div className="rounded-2xl border border-slate-200 bg-white shadow-card p-3.5 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="font-heading font-semibold text-xs text-ink uppercase tracking-wider">Filter &amp; Sort Menu</span>
                    <button
                      type="button"
                      onClick={() => { setQ(''); setVf('all'); setSpicyOnly(false); setPriceSort('default'); setCat(null); }}
                      className="text-xs font-semibold text-brand hover:underline"
                    >
                      Reset All
                    </button>
                  </div>

                  <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide mb-1.5">Dietary</div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => { setVf('all'); }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${vf === 'all' ? 'bg-brand text-white border-brand shadow-sm' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'}`}
                        >
                          {t.all}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setVf(vf === 'veg' ? 'all' : 'veg'); }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${vf === 'veg' ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'}`}
                        >
                          <VegDot veg={true} />
                          <span>{t.veg}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => { setVf(vf === 'nonveg' ? 'all' : 'nonveg'); }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${vf === 'nonveg' ? 'bg-red-600 text-white border-red-600 shadow-sm' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'}`}
                        >
                          <VegDot veg={false} />
                          <span>{t.nonveg}</span>
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide mb-1.5">Highlights</div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => { setVf(vf === 'best' ? 'all' : 'best'); }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${vf === 'best' ? 'bg-brand text-white border-brand shadow-sm' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'}`}
                        >
                          ★ {t.best}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSpicyOnly(s => !s)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${spicyOnly ? 'bg-red-600 text-white border-red-600 shadow-sm' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'}`}
                        >
                          Spicy
                        </button>
                        {data.hotel.hasBar && (
                          <button
                            type="button"
                            onClick={() => { setVf(vf === 'bar' ? 'all' : 'bar'); }}
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${vf === 'bar' ? 'bg-brand text-white border-brand shadow-sm' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'}`}
                          >
                            {t.bar}
                          </button>
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide mb-1.5">Sort By Price</div>
                      <div className="flex flex-wrap gap-1.5">
                        {[['default', 'Default'], ['asc', 'Low → High'], ['desc', 'High → Low']].map(([k, lbl]) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setPriceSort(k)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${priceSort === k ? 'bg-slate-800 text-white border-slate-800' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'}`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-xs text-slate-500">{matchingCount} dish(es) available</span>
                    <button type="button" onClick={() => setFiltersOpen(false)} className="btn btn-primary !min-h-[34px] !py-1 !px-4 text-xs">
                      Apply
                    </button>
                  </div>
                </div>
              )}

              {/* Active Filter Chips Summary (ONLY for actual Filters, never Category tabs) */}
              {!filtersOpen && activeFilterCount > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {vf !== 'all' && (
                    <button type="button" onClick={() => setVf('all')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-50 border border-orange-200 text-brand text-xs font-semibold whitespace-nowrap">
                      {vf === 'veg' ? 'Pure Veg' : vf === 'nonveg' ? 'Non-Veg' : vf === 'best' ? 'Bestsellers' : 'Bar & Drinks'} ×
                    </button>
                  )}
                  {spicyOnly && (
                    <button type="button" onClick={() => setSpicyOnly(false)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-red-700 text-xs font-semibold whitespace-nowrap">
                      Spicy ×
                    </button>
                  )}
                  {priceSort !== 'default' && (
                    <button type="button" onClick={() => setPriceSort('default')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold whitespace-nowrap">
                      {priceSort === 'asc' ? 'Price: Low → High' : 'Price: High → Low'} ×
                    </button>
                  )}
                  <button type="button" onClick={() => { setQ(''); setVf('all'); setSpicyOnly(false); setPriceSort('default'); }} className="px-2 py-1 text-xs font-semibold text-slate-500 hover:text-brand whitespace-nowrap">
                    Clear all
                  </button>
                </div>
              )}

              {/* Horizontal Icon Category Tiles (No scrollbar & clean vector icons) */}
              <div className="flex gap-2.5 overflow-x-auto no-scrollbar pt-2 pb-1 px-0.5">
                <button
                  type="button"
                  onClick={() => setCat(null)}
                  className="flex flex-col items-center gap-1.5 shrink-0 w-[72px] pt-1"
                >
                  <div className={`relative w-14 h-14 rounded-2xl border grid place-items-center transition ${!cat ? 'border-brand bg-orange-50/60 shadow-sm text-brand' : 'border-slate-200 bg-white text-slate-600'}`}>
                    {!cat && <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-brand text-white text-[9px] font-bold grid place-items-center ring-2 ring-white shadow-sm">✓</span>}
                    <IconUtensils className="w-6 h-6" />
                  </div>
                  <span className={`text-[11px] leading-tight text-center line-clamp-2 ${!cat ? 'text-brand font-semibold' : 'text-slate-600 font-medium'}`}>
                    {t.all}
                  </span>
                </button>
                {visibleCats.map(c => {
                  const active = cat === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCat(active ? null : c.id)}
                      className="flex flex-col items-center gap-1.5 shrink-0 w-[72px] pt-1"
                    >
                      <div className={`relative w-14 h-14 rounded-2xl border grid place-items-center transition ${active ? 'border-brand bg-orange-50/60 shadow-sm text-brand' : 'border-slate-200 bg-white text-slate-600'}`}>
                        {active && <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-brand text-white text-[9px] font-bold grid place-items-center ring-2 ring-white shadow-sm">✓</span>}
                        <CatIcon cat={c} className={`w-6 h-6 ${active ? 'text-brand' : 'text-slate-600'}`} />
                      </div>
                      <span className={`text-[11px] leading-tight text-center line-clamp-2 ${active ? 'text-brand font-semibold' : 'text-slate-600 font-medium'}`}>
                        {name(c)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {!items.length && (
                <div className="card text-center py-12 space-y-2.5">
                  <IconUtensils className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm text-slate-500">No dishes match your search or filter.</p>
                  <button className="btn btn-primary !py-2" onClick={() => { setQ(''); setVf('all'); setSpicyOnly(false); setPriceSort('default'); setCat(null); }}>Reset Filters</button>
                </div>
              )}

              {/* Collapsible Category Accordions & Responsive Dish Grid */}
              <div className="space-y-3">
                {items.map(c => {
                  const isClosed = !!collapsed[c.id];
                  return (
                    <section key={c.id} className="card !p-3.5 md:!p-4">
                      <button
                        type="button"
                        onClick={() => setCollapsed(p => ({ ...p, [c.id]: !p[c.id] }))}
                        className="w-full flex items-center justify-between py-1 text-left group"
                      >
                        <div className="flex items-center gap-2">
                          <h2 className="font-heading font-semibold text-base text-ink">{name(c)} ({c.items.length})</h2>
                          {c.station === 'BAR' && <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">BAR</span>}
                        </div>
                        <span className="w-7 h-7 rounded-full bg-slate-100 group-hover:bg-slate-200/70 grid place-items-center text-slate-600 transition">
                          <svg className={`w-4 h-4 transition-transform duration-200 ${isClosed ? '' : 'rotate-180'}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                            <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </span>
                      </button>

                      {!isClosed && (
                        <div className="divide-y divide-slate-100 md:divide-y-0 md:grid md:grid-cols-2 md:gap-3.5 mt-2">
                          {c.items.map(i => {
                            const qty = itemQtyInCart(i.id);
                            const hasOpts = i.options?.length > 0;
                            const variants = sortVariants(i.options?.filter(o => o.type === 'VARIANT'));
                            const minPrice = variants.length ? Math.min(...variants.map(v => i.price + v.price_delta)) : i.price;
                            const isBarMl = variants.some(v => /\d+\s*ml/i.test(v.name));
                            const fallbackImg = c.station === 'BAR' ? '/dishes/default-bar.svg' : '/dishes/default-food.svg';
                            return (
                              <div key={i.id} className={`py-3.5 md:p-3.5 md:rounded-2xl md:border md:border-slate-200/80 md:bg-slate-50/40 flex items-center justify-between gap-2.5 sm:gap-3 ${!i.is_available ? 'opacity-50' : ''}`}>
                                <div className="flex-1 min-w-0 space-y-1.5">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <VegDot veg={i.is_veg} />
                                    {!!i.is_bestseller && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">★ Bestseller</span>}
                                    {i.spice_level && <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-red-50 text-red-600">{i.spice_level}</span>}
                                  </div>
                                  <div className="font-medium text-sm sm:text-[15px] text-ink leading-snug">{name(i)}</div>
                                  {isBarMl ? (
                                    <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                                      {variants.map(v => (
                                        <button
                                          key={v.id}
                                          type="button"
                                          disabled={!i.is_available || !data.orderingEnabled || sess?.locked}
                                          onClick={() => setPick({ item: i, variantId: v.id })}
                                          className="flex items-center justify-between gap-1 px-2 py-1 rounded-lg bg-slate-50 hover:bg-purple-50 border border-slate-200 hover:border-purple-300 text-[11px] font-medium text-ink transition disabled:opacity-50"
                                        >
                                          <span className="text-slate-500">{v.name}</span>
                                          <span className="font-bold text-ink">₹{Math.round(i.price + v.price_delta)}</span>
                                        </button>
                                      ))}
                                    </div>
                                  ) : (
                                    <div className="text-sm font-semibold text-ink">
                                      {variants.length ? `₹${Number(minPrice).toFixed(2)}` : `₹${Number(i.price).toFixed(2)}`}
                                      {hasOpts && <span className="text-[11px] font-normal text-slate-400 ml-1.5">{variants.length ? variants.map(v => v.name).join(' / ') : t.customizable}</span>}
                                    </div>
                                  )}
                                  {i.description && <p className="text-xs text-slate-500 line-clamp-2">{i.description}</p>}
                                </div>

                                <div className="relative shrink-0 pb-2.5">
                                  {i.image_url ? (
                                    <img
                                      loading="lazy"
                                      src={i.image_url}
                                      alt=""
                                      onError={e => { if (e.currentTarget.dataset.fb) return; e.currentTarget.dataset.fb = '1'; e.currentTarget.src = fallbackImg; }}
                                      className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover bg-[#FFF7ED] border border-orange-100/70"
                                    />
                                  ) : (
                                    <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-[#FFF7ED] border border-orange-100 grid place-items-center text-brand">
                                      <CatIcon cat={c} className="w-8 h-8 sm:w-9 sm:h-9 text-brand/70" />
                                    </div>
                                  )}
                                  {!i.is_available ? (
                                    <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-semibold text-red-600 whitespace-nowrap shadow-sm">
                                      {t.soldOut}
                                    </span>
                                  ) : qty > 0 ? (
                                    <div className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 inline-flex items-center rounded-xl bg-brand text-white shadow-md overflow-hidden border border-brand">
                                      <button type="button" disabled={!data.orderingEnabled || sess?.locked} onClick={() => handleCardMinus(i)} className="px-2.5 py-1 font-bold text-sm hover:bg-black/10">−</button>
                                      <span className="px-1.5 font-bold text-xs min-w-[20px] text-center">{qty}</span>
                                      <button type="button" disabled={!data.orderingEnabled || sess?.locked} onClick={() => handleCardPlus(i)} className="px-2.5 py-1 font-bold text-sm hover:bg-black/10">+</button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={!data.orderingEnabled || sess?.locked}
                                      onClick={() => handleCardPlus(i)}
                                      className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 bg-white border border-slate-300 hover:border-brand text-brand font-semibold text-xs px-4 py-1.5 rounded-xl shadow-sm whitespace-nowrap transition"
                                    >
                                      + {t.add}
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            </div>
          )}

          {/* ORDERS TAB (Dedicated Segmented Sections: Live Orders | Order History) */}
          {tab === 'orders' && (() => {
            const allOrdered = (sess?.orders || []).flatMap(o => o.items.map(i => ({ ...i, orderId: o.id, createdAt: o.createdAt, source: o.source })));
            const liveItems = allOrdered.filter(i => ['NEW', 'PREPARING', 'READY'].includes(i.status));
            const historyOrders = (sess?.orders || []).slice().reverse();
            const servedQty = allOrdered.filter(i => i.status === 'SERVED').reduce((a, i) => a + i.qty, 0);
            const liveQty = liveItems.reduce((a, i) => a + i.qty, 0);
            return (
              <div className="px-3.5 pt-4 space-y-3.5 flex-1">
                {!sess?.orders?.length ? (
                  <div className="card min-h-[58vh] flex flex-col items-center justify-center text-center px-4 space-y-3">
                    <svg className="w-36 h-36" viewBox="0 0 140 140" fill="none">
                      <rect x="34" y="24" width="72" height="92" rx="10" fill="#FFF" stroke="#1E293B" strokeWidth="2.5" />
                      <rect x="52" y="16" width="36" height="14" rx="5" fill="#F97316" stroke="#1E293B" strokeWidth="2.5" />
                      <path d="M48 52h44M48 68h36M48 84h28" stroke="#CBD5E1" strokeWidth="4" strokeLinecap="round" />
                    </svg>
                    <h2 className="font-heading font-semibold text-base text-ink">{t.noOrders}</h2>
                    <p className="text-xs text-slate-500 max-w-xs">Once you place an order from the menu, live kitchen status appears here.</p>
                    <button className="btn btn-primary px-6" onClick={() => setTab('menu')}>{t.startOrdering}</button>
                  </div>
                ) : (
                  <>
                    {/* Clean Segmented Switcher: Live Orders vs Separate Order History */}
                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white border border-slate-200 shadow-sm">
                      <button
                        type="button"
                        onClick={() => setOrderSubTab('live')}
                        className={`py-2.5 px-3 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
                          orderSubTab === 'live' ? 'bg-brand text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full ${orderSubTab === 'live' ? 'bg-white' : liveQty > 0 ? 'bg-brand animate-pulse' : 'bg-slate-300'}`} />
                        <span>Live Orders ({liveItems.length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOrderSubTab('history')}
                        className={`py-2.5 px-3 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
                          orderSubTab === 'history' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <span>Order History ({historyOrders.length})</span>
                      </button>
                    </div>

                    {/* Add More Items CTA Banner (always accessible when session is open, or notify waiter when locked) */}
                    {!sess.locked && data.orderingEnabled ? (
                      <div className="rounded-2xl bg-gradient-to-r from-orange-50 to-amber-50/70 border border-orange-200/80 p-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-ink">Want to add more dishes or drinks?</div>
                          <div className="text-[11px] text-slate-600">Orders add straight to this table&apos;s running bill.</div>
                        </div>
                        <button type="button" onClick={() => setTab('menu')} className="btn btn-primary !min-h-[36px] !py-1.5 !px-3.5 text-xs shrink-0">
                          + Add More
                        </button>
                      </div>
                    ) : sess.locked ? (
                      <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-amber-900">Bill Generated · Want to add more items?</div>
                          <div className="text-[11px] text-amber-800">Notify waiter to reopen the bill for additional items.</div>
                        </div>
                        <button type="button" onClick={() => act('/api/guest/call-waiter', 'Waiter notified to reopen bill ✓')} className="btn btn-ghost !min-h-[34px] !py-1 !px-3 text-xs bg-white shrink-0">
                          Ask Waiter
                        </button>
                      </div>
                    ) : null}

                    {/* Top Mini Summary Strip */}
                    <div className="grid grid-cols-3 gap-2">
                      <div className="card !p-2.5 text-center">
                        <div className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Cooking</div>
                        <div className="font-heading font-bold text-base text-brand">{liveQty}</div>
                      </div>
                      <div className="card !p-2.5 text-center">
                        <div className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Served</div>
                        <div className="font-heading font-bold text-base text-emerald-700">{servedQty}</div>
                      </div>
                      <div className="card !p-2.5 text-center">
                        <div className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Bill Est.</div>
                        <div className="font-heading font-bold text-base text-ink tabular-nums">{money(sess.amountDue)}</div>
                      </div>
                    </div>

                    {/* SUB-SECTION 1: LIVE KITCHEN ORDERS */}
                    {orderSubTab === 'live' && (
                      <div className="space-y-3">
                        {!liveItems.length ? (
                          <div className="card text-center py-8 space-y-3">
                            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 grid place-items-center mx-auto font-bold text-xl">✓</div>
                            <div>
                              <h3 className="font-heading font-semibold text-sm text-ink">All Ordered Dishes Are Served!</h3>
                              <p className="text-xs text-slate-500 mt-0.5">Nothing pending in the kitchen right now.</p>
                            </div>
                            <div className="flex flex-wrap justify-center gap-2">
                              <button type="button" onClick={() => setOrderSubTab('history')} className="btn btn-ghost !min-h-[38px] text-xs">
                                View Order History ({historyOrders.length})
                              </button>
                              {!sess.locked && data.orderingEnabled && (
                                <button type="button" onClick={() => setTab('menu')} className="btn btn-primary !min-h-[38px] text-xs">
                                  + Order More
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {liveItems.map(i => {
                              const stepIdx = STEPS.indexOf(i.status);
                              const prepAtMs = i.status === 'PREPARING' ? new Date(i.preparingAt || i.createdAt).getTime() : 0;
                              const prepSecsLeft = i.status === 'PREPARING' ? Math.max(0, 120 - Math.floor((nowTs - prepAtMs) / 1000)) : 0;
                              const mm = String(Math.floor(prepSecsLeft / 60));
                              const ss = String(prepSecsLeft % 60).padStart(2, '0');
                              return (
                                <div key={i.id} className="card !p-4 space-y-2.5">
                                  <div className="flex items-start justify-between gap-2 text-sm">
                                    <div className="flex-1 min-w-0">
                                      <div className="text-[11px] text-slate-400 font-medium">
                                        Order #{i.orderId} · {new Date(i.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                      </div>
                                      <div className="font-semibold text-base text-ink mt-0.5">
                                        {i.qty} × {i.name}
                                        {i.options?.length > 0 && <span className="text-xs font-normal text-slate-400"> ({i.options.map(x => x.name).join(', ')})</span>}
                                      </div>
                                      {i.notes && <div className="text-xs text-amber-700 mt-0.5">“{i.notes}”</div>}
                                    </div>
                                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                                      <span className={`text-[11px] px-2.5 py-0.5 rounded-full border font-semibold ${STATUS_CLR[i.status]}`}>{t[STATUS[i.status]]}</span>
                                      {!sess.locked && i.status === 'NEW' && (
                                        <button className="text-red-600 text-[11px] font-semibold px-2.5 py-0.5 rounded-lg bg-red-50 hover:bg-red-100" onClick={() => act(`/api/guest/order-items/${i.id}/cancel`, 'Item cancelled')}>Cancel</button>
                                      )}
                                      {!sess.locked && i.status === 'PREPARING' && prepSecsLeft > 0 && (
                                        <button className="text-red-600 text-[11px] font-semibold px-2.5 py-0.5 rounded-lg bg-red-50 border border-red-200 hover:bg-red-100 tabular-nums" onClick={() => act(`/api/guest/order-items/${i.id}/cancel`, 'Item cancelled')}>
                                          Cancel ({mm}:{ss})
                                        </button>
                                      )}
                                      {!sess.locked && i.status === 'PREPARING' && prepSecsLeft === 0 && (
                                        <span className="text-[10px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                                          2m locked · Ask Waiter
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="grid grid-cols-4 gap-1.5 pt-1">
                                    {STEPS.map((st, idx) => (
                                      <div key={st} className="text-center">
                                        <div className={`h-1.5 rounded-full ${idx <= stepIdx ? (st === 'READY' ? 'bg-emerald-500' : 'bg-brand') : 'bg-slate-200'}`} />
                                        <div className={`text-[10px] mt-1 ${idx <= stepIdx ? 'text-ink font-semibold' : 'text-slate-400'}`}>{t[STATUS[st]]}</div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* SUB-SECTION 2: SEPARATE ORDER HISTORY SECTION */}
                    {orderSubTab === 'history' && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {historyOrders.map(o => (
                            <div key={o.id} className="card !p-4 space-y-2.5">
                              <div className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
                                <span className="font-heading font-semibold text-ink">Order #{o.id} · {o.source === 'STAFF' ? 'By Staff' : 'Self Order'}</span>
                                <span className="text-slate-400">{new Date(o.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                              </div>
                              <div className="divide-y divide-slate-100">
                                {o.items.map(i => (
                                  <div key={i.id} className="py-2 flex items-center justify-between gap-2 text-sm">
                                    <div className="min-w-0 flex-1">
                                      <div className={`font-medium ${i.status === 'CANCELLED' ? 'line-through text-slate-400' : 'text-ink'}`}>
                                        {i.qty} × {i.name}
                                      </div>
                                      {i.options?.length > 0 && <div className="text-xs text-slate-400">{i.options.map(x => x.name).join(', ')}</div>}
                                    </div>
                                    <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold shrink-0 ${STATUS_CLR[i.status]}`}>{t[STATUS[i.status]]}</span>
                                    <span className={`font-semibold text-sm tabular-nums w-14 text-right shrink-0 ${i.status === 'CANCELLED' ? 'line-through text-slate-400' : 'text-ink'}`}>{money(i.lineTotal)}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Quick Bottom Actions */}
                    <div className="card bg-white border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-xs text-slate-500">Current Table Running Total (incl. GST)</div>
                        <div className="font-heading text-lg font-bold text-ink tabular-nums">{money(sess.amountDue)}</div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {!sess.locked && data.orderingEnabled && (
                          <button type="button" className="btn btn-ghost !min-h-[38px] text-xs" onClick={() => setTab('menu')}>
                            + Add More Dishes
                          </button>
                        )}
                        <button type="button" className="btn btn-primary !min-h-[38px] text-xs" onClick={() => setTab('bill')}>
                          Proceed to Pay Bill →
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })()}

          {/* CART TAB (Swiggy/Zomato unified - qty + stepper pill & crisp summary) */}
          {tab === 'cart' && (
            <div className="px-3.5 pt-4 space-y-3 flex-1">
              {!cart.length ? (
                <div className="card min-h-[55vh] flex flex-col items-center justify-center text-center px-4 space-y-3">
                  <IconBag className="w-12 h-12 text-slate-300" />
                  <h2 className="font-heading font-semibold text-base text-ink">{t.empty}</h2>
                  <p className="text-xs text-slate-500 max-w-xs">Browse the menu and tap + Add on your favourite dishes.</p>
                  <button className="btn btn-primary px-6" onClick={() => setTab('menu')}>{t.startOrdering}</button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  <div className="md:col-span-7 card !p-4 space-y-2">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                      <h2 className="font-heading font-semibold text-sm text-ink">Your Cart ({cartCount} {t.items})</h2>
                      <button type="button" onClick={() => setTab('menu')} className="text-xs font-semibold text-brand hover:underline">+ Add More Items</button>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {cart.map(c => (
                        <div key={c.key} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div className="flex-1 min-w-0 space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <VegDot veg={c.item.is_veg} />
                                <span className="font-medium text-sm text-ink truncate">{name(c.item)}</span>
                              </div>
                              <span className="sm:hidden font-semibold text-sm text-ink tabular-nums shrink-0">{money(c.qty * c.unit)}</span>
                            </div>
                            {c.opts.length > 0 && <div className="text-xs text-slate-500 pl-6">{c.opts.map(o => o.name).join(', ')}</div>}
                            {c.notes && <div className="text-xs text-amber-700 pl-6">“{c.notes}”</div>}
                          </div>
                          <div className="flex items-center justify-between sm:justify-end gap-3 pl-6 sm:pl-0">
                            {c.item.options?.length > 0 ? (
                              <button type="button" onClick={() => setPick(c.item)} className="sm:hidden text-[11px] font-semibold text-brand hover:underline">
                                + Customize
                              </button>
                            ) : <span className="sm:hidden" />}
                            {/* Crisp Swiggy/Zomato White & Emerald Stepper Pill */}
                            <div className="inline-flex items-center rounded-xl bg-white border border-slate-300 shadow-sm h-9 overflow-hidden shrink-0">
                              <button type="button" className="w-8 h-full font-bold text-base text-emerald-600 hover:bg-emerald-50 grid place-items-center" onClick={() => setCart(x => x.map(y => y.key === c.key ? { ...y, qty: y.qty - 1 } : y).filter(y => y.qty > 0))}>−</button>
                              <span className="w-7 text-center text-sm font-bold text-ink tabular-nums">{c.qty}</span>
                              <button type="button" className="w-8 h-full font-bold text-base text-emerald-600 hover:bg-emerald-50 grid place-items-center" onClick={() => setCart(x => x.map(y => y.key === c.key ? { ...y, qty: y.qty + 1 } : y))}>+</button>
                            </div>
                            <div className="hidden sm:block w-16 text-right font-semibold text-sm text-ink tabular-nums shrink-0">{money(c.qty * c.unit)}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="md:col-span-5 space-y-3">
                    <div className="card space-y-2.5">
                      <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Kitchen Instructions</div>
                      <input className="input" placeholder={t.note} maxLength={300} value={orderNotes} onChange={e => setOrderNotes(e.target.value)} />
                      <div className="pt-2 border-t border-slate-100 flex justify-between items-center text-sm">
                        <span className="text-slate-600">Items Total</span>
                        <span className="font-heading font-bold text-lg text-ink tabular-nums">{money(cartTotal)}</span>
                      </div>
                    </div>
                    {sess?.locked && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl p-3">{t.locked}</p>}
                    <button className="btn btn-primary w-full !py-3.5 shadow-md shadow-orange-500/20" disabled={busy || sess?.locked || !data.orderingEnabled} onClick={placeOrder}>
                      {t.place} · {money(cartTotal)} →
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* PAY BILL TAB */}
          {tab === 'bill' && (
            <div className="px-3.5 pt-4 space-y-3 flex-1">
              {!sess ? (
                <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-4 space-y-3">
                  {/* PetPooja style POS bill terminal illustration */}
                  <svg className="w-40 h-36" viewBox="0 0 160 140" fill="none">
                    <path d="M98 18l30 8-10 38-28-8 8-38z" fill="#F97316" stroke="#111827" strokeWidth="2.5" strokeLinejoin="round" />
                    <path d="M104 30h14M102 38h14" stroke="#FFF" strokeWidth="2" strokeLinecap="round" />
                    <rect x="52" y="54" width="66" height="54" rx="6" transform="rotate(14 52 54)" fill="#FFF" stroke="#111827" strokeWidth="2.5" />
                    <rect x="64" y="64" width="24" height="16" rx="2" transform="rotate(14 64 64)" fill="#F97316" stroke="#111827" strokeWidth="2" />
                    <path d="M22 68c16-8 32-8 44 0l12 8c5 3 4 10-2 11l-18 2c-8 1-16 0-24-4l-12-7z" fill="#FFF" stroke="#111827" strokeWidth="2.5" strokeLinejoin="round" />
                    <rect x="12" y="60" width="16" height="22" rx="3" transform="rotate(-15 12 60)" fill="#F97316" stroke="#111827" strokeWidth="2.5" />
                  </svg>
                  <h2 className="font-heading font-semibold text-base text-ink">{t.noBill}</h2>
                  <p className="text-xs text-slate-500 max-w-xs">Your bill will appear here once you place your order.</p>
                  <button className="btn btn-primary px-7 mt-1" onClick={() => setTab('menu')}>{t.startOrdering}</button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  <div className="space-y-3">
                  <div className="card !p-0 overflow-hidden border border-slate-200">
                    {/* Receipt Header */}
                    <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white px-4 py-3 flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[10px] uppercase tracking-[0.18em] text-orange-300 font-semibold">
                          {sess.billNumber ? 'Tax Invoice' : 'Running Bill Estimate'}
                        </div>
                        <div className="font-heading font-bold text-base leading-tight mt-0.5">{data.hotel.name}</div>
                        <div className="text-[11px] text-slate-300 mt-0.5">
                          Table {data.table.number}{data.table.floor ? ` · ${data.table.floor}` : ''}
                          {sess.billNumber ? ` · #${sess.billNumber}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!sess.locked && data.orderingEnabled && (
                          <button
                            type="button"
                            className="text-[11px] bg-brand hover:brightness-105 text-white px-2.5 py-1 rounded-lg font-semibold"
                            onClick={() => setTab('menu')}
                          >
                            + Add Items
                          </button>
                        )}
                        <button
                          type="button"
                          className="text-[11px] bg-white/10 hover:bg-white/20 text-white px-2.5 py-1 rounded-lg font-medium"
                          onClick={() => setTab('orders')}
                        >
                          Orders →
                        </button>
                      </div>
                    </div>

                    {/* Receipt Items Table */}
                    <div className="px-4 py-3">
                      <div className="grid grid-cols-12 text-[10px] font-semibold uppercase tracking-wider text-slate-400 pb-2 border-b border-dashed border-slate-200">
                        <div className="col-span-7">Item</div>
                        <div className="col-span-2 text-center">Qty</div>
                        <div className="col-span-3 text-right">Amount</div>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {sess.orders.flatMap(o => o.items).filter(i => i.status !== 'CANCELLED').map(i => (
                          <div key={i.id} className="grid grid-cols-12 items-start py-2 text-sm gap-1">
                            <div className="col-span-7 pr-1">
                              <div className="font-medium text-ink leading-snug">{i.name}</div>
                              {i.options?.length ? <div className="text-[11px] text-slate-400">{i.options.map(x => x.name).join(', ')}</div> : null}
                            </div>
                            <div className="col-span-2 text-center text-xs font-semibold text-slate-600 pt-0.5">{i.qty}</div>
                            <div className="col-span-3 text-right font-semibold text-ink tabular-nums">{money(i.lineTotal)}</div>
                          </div>
                        ))}
                      </div>

                      {/* Totals Summary inside the same receipt card */}
                      <div className="mt-2 pt-3 border-t border-dashed border-slate-300 text-sm space-y-1.5">
                        <Row l={t.subtotal} v={money(sess.subtotal)} />
                        {sess.discount > 0 && <Row l={t.discount} v={'−' + money(sess.discount)} />}
                        {sess.serviceCharge > 0 && <Row l={t.service} v={money(sess.serviceCharge)} />}
                        <Row l={`${t.tax} (${data.hotel.taxPercent}%)`} v={money(sess.tax)} />
                        {(sess.tip > 0 || (!sess.billGenerated && tip > 0)) && <Row l={t.tip} v={money(sess.billGenerated ? sess.tip : tip)} />}
                        <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2.5 mt-2 space-y-1">
                          <Row l={t.total} v={money(sess.billGenerated ? sess.total : +(sess.total + tip).toFixed(2))} bold />
                          {sess.paid > 0 && <Row l={t.paid} v={money(sess.paid)} />}
                          <div className="flex justify-between items-center pt-1 border-t border-slate-200 font-heading font-bold text-base text-brand">
                            <span>{t.balance}</span>
                            <span className="tabular-nums">{money(billDisplayTotal)}</span>
                          </div>
                        </div>
                        {!sess.billGenerated && <p className="text-[11px] text-slate-400 pt-0.5">* {data.hotel.taxPercent}% GST included in estimate</p>}
                      </div>
                      {sess.billId && (
                        <button
                          type="button"
                          onClick={() => openFile(`/api/guest/bills/${sess.billId}/pdf`, { token: gt })}
                          className="btn btn-ghost w-full mt-3 !min-h-[38px] text-xs"
                        >
                          <IconPrint className="w-3.5 h-3.5" />
                          <span>{t.downloadBill}</span>
                        </button>
                      )}
                    </div>

                    <div className="bg-slate-50 border-t border-slate-100 px-4 py-2 text-center text-[10px] text-slate-400 flex items-center justify-center gap-1.5">
                      <img src="/kairoedge-logo.jpg" alt="" className="w-3.5 h-3.5 rounded-full object-cover" />
                      <span>Powered by KairoEdge Technologies Pvt Ltd</span>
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
                  </div>

                  <div className="space-y-3">
                  {sess.locked && <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">{t.locked}</p>}
                  {cashRequested && (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 p-3 text-sm font-medium">
                      ✓ {t.cashDone}
                    </div>
                  )}
                  {cardRequested && (
                    <div className="rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 p-3 text-sm font-medium">
                      ✓ {t.cardDone}
                    </div>
                  )}
                  {(upiNotified || (sess.pendingUpiVerifications?.length > 0)) && (
                    <div className="rounded-xl bg-blue-50 border border-blue-200 text-blue-900 p-3 text-xs space-y-1">
                      <div className="font-semibold text-sm flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-blue-600 animate-ping" />
                        ⏳ Waiting for Cashier Verification
                      </div>
                      {sess.pendingUpiVerifications?.map(pv => (
                        <div key={pv.id} className="text-blue-800">
                          Claimed <b>{money(pv.amount)}</b> via UPI{pv.reference ? ` · Ref: ${pv.reference}` : ''}. Your bill closes automatically once cashier confirms.
                        </div>
                      ))}
                      {(!sess.pendingUpiVerifications?.length) && (
                        <div>UPI payment notification sent to cashier! Staff will verify &amp; settle your bill.</div>
                      )}
                    </div>
                  )}

                  {billDisplayTotal > 0 && upiPayUri && (
                    <div className="card space-y-3 border-emerald-200 bg-emerald-50/40">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-emerald-800 uppercase tracking-wide">Instant UPI Pay · Exact Amount</div>
                          <div className="text-xs text-slate-600">Direct to <b>{data.hotel.upiName || data.hotel.name}</b> ({data.hotel.upiId})</div>
                        </div>
                        <div className="font-heading text-xl font-bold text-emerald-700">{money(billDisplayTotal)}</div>
                      </div>

                      {upiQr && (
                        <div className="flex flex-col items-center bg-white rounded-2xl border p-3 shadow-sm">
                          <img src={upiQr} alt="Bill UPI QR" className="w-44 h-44" />
                          <div className="text-[11px] text-slate-500 mt-1">Scan with PhonePe, GPay, Paytm · Exact ₹{Number(billDisplayTotal).toFixed(2)}</div>
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                        <a href={`phonepe://pay?${liveUpiParams}`} className="btn !min-h-[42px] !px-1.5 text-[11px] sm:text-xs font-semibold text-white bg-[#5f259f] hover:opacity-95 text-center truncate">PhonePe</a>
                        <a href={`tez://upi/pay?${liveUpiParams}`} className="btn !min-h-[42px] !px-1.5 text-[11px] sm:text-xs font-semibold text-white bg-[#1a73e8] hover:opacity-95 text-center truncate">Google Pay</a>
                        <a href={upiPayUri} className="btn !min-h-[42px] !px-1.5 text-[11px] sm:text-xs font-semibold text-white bg-emerald-600 hover:opacity-95 text-center truncate">Paytm / UPI</a>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center pt-1 border-t border-emerald-100">
                        <input
                          className="input !min-h-[38px] text-xs flex-1 !bg-white"
                          placeholder="Enter UTR / Last 4 digits (optional)"
                          value={upiRef}
                          onChange={e => setUpiRef(e.target.value)}
                        />
                        <button type="button" disabled={busy} onClick={notifyUpiPaid} className="btn btn-green !min-h-[38px] !py-1.5 !px-3 text-xs whitespace-nowrap">
                          ✓ I Paid via UPI
                        </button>
                      </div>

                      {data.hotel.bankAccountNumber && data.hotel.bankIfsc && (
                        <div className="pt-1 border-t border-emerald-100">
                          <button type="button" onClick={() => setBankTransferOpen(b => !b)} className="text-xs font-semibold text-emerald-800 hover:underline">
                            {bankTransferOpen ? '▾ Hide Bank Transfer (IMPS / NEFT) Details' : '▸ Pay via Direct Bank Transfer (IMPS / NEFT)'}
                          </button>
                          {bankTransferOpen && (
                            <div className="mt-2 rounded-xl bg-white border border-emerald-200 p-2.5 text-xs space-y-1">
                              <div className="flex justify-between"><span className="text-slate-500">Account Name</span><b>{data.hotel.bankAccountName || data.hotel.name}</b></div>
                              {data.hotel.bankName && <div className="flex justify-between"><span className="text-slate-500">Bank</span><b>{data.hotel.bankName}</b></div>}
                              <div className="flex justify-between items-center">
                                <span className="text-slate-500">Account No.</span>
                                <button type="button" className="font-mono font-bold text-ink hover:text-brand" onClick={() => { navigator.clipboard?.writeText(data.hotel.bankAccountNumber); flash('Account number copied ✓'); }}>
                                  {data.hotel.bankAccountNumber} 📋
                                </button>
                              </div>
                              <div className="flex justify-between items-center">
                                <span className="text-slate-500">IFSC Code</span>
                                <button type="button" className="font-mono font-bold text-ink hover:text-brand" onClick={() => { navigator.clipboard?.writeText(data.hotel.bankIfsc); flash('IFSC copied ✓'); }}>
                                  {data.hotel.bankIfsc} 📋
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="card space-y-2">
                    <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Cash, Card &amp; Other Payment Options</div>
                    <div className="grid grid-cols-2 gap-2">
                      <button className="btn btn-primary" disabled={busy} onClick={requestCashPay}>
                        {t.payCash}
                      </button>
                      <button className="btn bg-indigo-600 hover:bg-indigo-700 text-white" disabled={busy} onClick={requestCardPay}>
                        <IconCard className="w-4 h-4" />
                        <span>{t.payCard}</span>
                      </button>
                      {data.onlinePayments && (
                        <button
                          className="btn btn-green col-span-2"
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
                          <IconCard className="w-4 h-4" />
                          <span>{t.payNow} (UPI / Card Gateway)</span>
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {!sess.billGenerated && <button className="btn btn-ghost" disabled={busy} onClick={() => act('/api/guest/request-bill', 'Bill requested ✓', { tip })}>{t.requestBill}</button>}
                      <button className={`btn btn-ghost ${sess.billGenerated ? 'col-span-2' : ''}`} disabled={busy} onClick={() => act('/api/guest/call-waiter', 'Waiter notified ✓')}>
                        <IconBell className="w-4 h-4" />
                        <span>{t.callWaiter}</span>
                      </button>
                    </div>
                  </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* FLOATING CART BAR (clean clearance above fixed bottom bar, zero overlap) */}
      {(tab === 'menu' || tab === 'home') && cartCount > 0 && (
        <div className="fixed bottom-[76px] sm:bottom-[86px] left-3 right-3 max-w-[548px] md:max-w-md md:left-auto md:right-6 md:bottom-24 mx-auto z-40">
          <button
            type="button"
            onClick={() => setTab('cart')}
            className="w-full rounded-2xl bg-brand text-white px-3.5 py-2.5 shadow-[0_8px_24px_rgba(249,115,22,0.34)] flex items-center justify-between gap-3 active:scale-[0.99] transition"
          >
            <div className="flex items-center gap-2.5 text-left">
              <div className="w-8 h-8 rounded-xl bg-white/20 grid place-items-center shrink-0">
                <IconBag className="w-4 h-4 text-white" />
              </div>
              <div>
                <div className="text-xs font-bold leading-tight">{cartCount} {cartCount === 1 ? 'Item' : t.items} · {money(cartTotal)}</div>
                <div className="text-[11px] text-white/85 leading-tight">Plus taxes · Ready to order</div>
              </div>
            </div>
            <span className="px-3.5 py-1.5 rounded-xl bg-white text-brand font-heading font-bold text-xs shadow-sm shrink-0">
              {t.viewCart} →
            </span>
          </button>
        </div>
      )}

      {/* FIXED 4-TAB BOTTOM NAVIGATION (Mobile + Tablet friendly) */}
      <nav className="fixed bottom-0 left-0 right-0 max-w-xl md:max-w-3xl lg:max-w-5xl mx-auto z-30 bg-white border-t border-slate-200 grid grid-cols-4 px-2 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] shadow-[0_-2px_10px_rgba(15,23,42,0.04)]">
        {[
          ['home', t.home, (active) => (
            <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.2 : 1.8}>
              <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5z" strokeLinejoin="round" />
            </svg>
          )],
          ['menu', t.menu, (active) => (
            <svg className="w-6 h-6" viewBox="0 0 24 24" fill={active ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8">
              <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
              <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
              <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
              <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
            </svg>
          )],
          ['orders', `${t.orders}${orderCount ? ` (${orderCount})` : ''}`, (active) => (
            <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.2 : 1.8}>
              <rect x="5" y="4" width="14" height="17" rx="2" />
              <path d="M9 4V2.5h6V4M8.5 10h7M8.5 14h5" strokeLinecap="round" />
            </svg>
          )],
          ['bill', t.bill, (active) => (
            <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.2 : 1.8}>
              <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z" strokeLinejoin="round" />
              <path d="M9 8h6M9 12h6M9 16h4" strokeLinecap="round" />
            </svg>
          )],
        ].map(([k, label, Icon]) => {
          const active = tab === k || (k === 'menu' && tab === 'cart');
          return (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`flex flex-col items-center justify-center gap-1 py-1 text-xs transition ${active ? 'text-brand font-semibold' : 'text-slate-500 font-medium hover:text-slate-700'}`}
            >
              {Icon(active)}
              <span className="truncate max-w-full">{label}</span>
            </button>
          );
        })}
      </nav>

      {toast && <div className="fixed top-2.5 left-0 right-0 z-50 flex justify-center px-4 pointer-events-none"><div className="bg-slate-900/95 text-white rounded-full px-4 py-1.5 text-xs font-semibold shadow-float backdrop-blur-sm">{toast}</div></div>}
      {pick && <ItemModal item={pick.item || pick} initialVariantId={pick.variantId} t={t} name={name} onClose={() => setPick(null)} onAdd={addToCart} />}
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

function ItemModal({ item, initialVariantId = null, t, name, onClose, onAdd }) {
  const variants = sortVariants(item.options.filter(o => o.type === 'VARIANT'));
  const addons = item.options.filter(o => o.type === 'ADDON');
  const isBarMl = variants.some(v => /\d+\s*ml/i.test(v.name));
  const [variant, setVariant] = useState(
    initialVariantId && variants.some(v => v.id === initialVariantId)
      ? initialVariantId
      : (variants.length ? (variants.find(v => v.price_delta === 0) || variants[0]).id : null)
  );
  const [adds, setAdds] = useState([]); const [qty, setQty] = useState(1); const [notes, setNotes] = useState('');
  const chosen = [...variants.filter(v => v.id === variant), ...addons.filter(a => adds.includes(a.id))];
  const unit = item.price + chosen.reduce((a, o) => a + o.price_delta, 0);
  return (
    <Modal title={name(item)} onClose={onClose}>
      {variants.length > 0 && (
        <div className="mb-3">
          <div className="text-xs font-semibold text-slate-500 mb-2">{isBarMl ? 'Select Peg / Measure' : 'Choose Portion / Size'}</div>
          <div className={isBarMl ? 'grid grid-cols-2 gap-2' : 'space-y-1'}>
            {variants.map(v => (
              <button
                key={v.id}
                type="button"
                onClick={() => setVariant(v.id)}
                className={isBarMl
                  ? `flex items-center justify-between px-3 py-2.5 rounded-xl border text-left transition ${variant === v.id ? 'bg-purple-50 border-purple-500 text-purple-950 ring-1 ring-purple-300' : 'bg-white border-slate-200 text-ink hover:bg-slate-50'}`
                  : 'w-full flex items-center justify-between py-2 border-b text-left cursor-pointer'}
              >
                <span className="flex items-center gap-2 text-sm font-medium">
                  <input type="radio" readOnly checked={variant === v.id} />
                  {v.name}
                </span>
                <span className="text-sm font-bold text-ink">{money(item.price + v.price_delta)}</span>
              </button>
            ))}
          </div>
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
  const googleUrl = data?.hotel?.googleReviewUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${data?.hotel?.name || ''} ${data?.hotel?.address || ''}`.trim())}`;

  return (
    <div className="min-h-screen max-w-xl mx-auto p-6 bg-white text-center flex flex-col items-center justify-center gap-4">
      <div className="w-20 h-20 rounded-full bg-emerald-600 text-white grid place-items-center text-4xl shadow-md">✓</div>
      <h1 className="font-heading text-3xl font-bold">{t.thanks}</h1>
      <p className="text-slate-600">{data.hotel.name} · {money(thanks.total)}</p>

      {!sent ? (
        <div className="card w-full space-y-3">
          <p className="font-medium">{t.rate}</p>
          <div className="flex justify-center gap-1.5">{[1, 2, 3, 4, 5].map(n => <button key={n} onClick={() => setRating(n)} className={`text-4xl transition ${n <= rating ? 'text-amber-400 scale-110' : 'text-slate-300'}`} aria-label={`${n} star`}>★</button>)}</div>
          <input className="input" placeholder="Comment (optional)" value={comment} onChange={e => setComment(e.target.value)} />
          <button className="btn btn-primary w-full" disabled={!rating} onClick={submit}>{t.submit}</button>
        </div>
      ) : (
        <div className="card w-full space-y-2 border-emerald-200 bg-emerald-50/40">
          <div className="text-emerald-700 font-semibold">★ Rated {rating}/5 — Thank you for your feedback!</div>
          {rating >= 4 ? (
            <div className="pt-2 space-y-2">
              <p className="text-xs text-slate-600">Loved dining with us? Help others discover <b>{data.hotel.name}</b> on Google!</p>
              <a
                href={googleUrl}
                target="_blank"
                rel="noreferrer"
                className="btn w-full bg-white border border-slate-300 text-ink hover:bg-slate-50 shadow-sm"
              >
                <span className="text-base">G</span>
                <span>⭐ Write a Google Review →</span>
              </a>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Your note has been shared directly with the Hotel Manager so we can serve you better next time.</p>
          )}
        </div>
      )}

      {!sent && (
        <a href={googleUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-brand hover:underline">
          ⭐ Review {data.hotel.name} on Google Maps →
        </a>
      )}

      {thanks.billId && (
        <div className="w-full grid gap-2">
          <button className="btn btn-ghost" onClick={() => openFile(`/api/guest/bills/${thanks.billId}/pdf`, { token: gt })}>{t.downloadBill}</button>
          <a className="btn btn-ghost" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${data.hotel.name} - Bill ${thanks.billNumber || ''} - ${money(thanks.total)} paid. Thank you!`)}`}>{t.whatsapp}</a>
        </div>
      )}
      <button className="text-sm text-slate-500 underline mt-1" onClick={onNew}>{t.menu}</button>
      <div className="text-[10px] text-slate-400 pt-2 flex items-center justify-center gap-1.5">
        <img src="/kairoedge-logo.jpg" alt="" className="w-4 h-4 rounded-full object-cover border border-slate-200" />
        <span>Powered by <b className="text-slate-600">KairoEdge Technologies Pvt Ltd</b></span>
      </div>
    </div>
  );
}
