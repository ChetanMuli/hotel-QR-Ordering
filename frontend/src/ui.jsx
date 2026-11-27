import React, { useEffect } from 'react';
import { useToast } from './store.js';
export const Toasts = () => { const items = useToast(s => s.items); return (
  <div className="fixed top-3 left-0 right-0 z-[100] flex flex-col items-center gap-2 px-3 pointer-events-none">
    {items.map(t => <div key={t.id} className={`pointer-events-auto max-w-md w-full rounded-xl px-4 py-3 text-sm font-medium shadow-card text-white ${t.kind === 'error' ? 'bg-pend' : t.kind === 'ok' ? 'bg-free' : 'bg-ink'}`}>{t.text}</div>)}
  </div>); };
export function Modal({ title, onClose, children, wide }) {
  useEffect(() => { const h = e => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div className={`bg-white w-full ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'} max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl p-5`} onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3"><h3 className="font-heading font-semibold text-lg">{title}</h3><button className="text-2xl leading-none px-2" onClick={onClose} aria-label="Close">×</button></div>
        {children}
      </div>
    </div>);
}
export const VegDot = ({ veg }) => <span className={`inline-block w-4 h-4 border-2 rounded-sm p-[2px] ${veg ? 'border-green-600' : 'border-red-600'}`}><span className={`block w-full h-full rounded-full ${veg ? 'bg-green-600' : 'bg-red-600'}`} /></span>;
export const STATE_STYLE = { AVAILABLE: 'bg-free text-white', OCCUPIED: 'bg-occ text-white', BILL_PENDING: 'bg-pend text-white', DISABLED: 'bg-slate-300 text-slate-600', PAID: 'bg-paid text-white' };
export const Field = ({ label, children }) => <label className="block mb-3"><span className="label">{label}</span>{children}</label>;
export const mins = d => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 60000));
