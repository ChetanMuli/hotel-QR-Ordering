import React, { useEffect } from 'react';
import { useToast } from './store.js';

export const Toasts = () => {
  const items = useToast(s => s.items);
  return (
    <div className="fixed top-3 left-0 right-0 z-[100] flex flex-col items-center gap-2 px-3 pointer-events-none">
      {items.map(t => (
        <div
          key={t.id}
          className={`pointer-events-auto max-w-md w-full rounded-xl px-4 py-3 text-sm font-medium shadow-float border flex items-center gap-2 ${
            t.kind === 'error'
              ? 'bg-red-600 border-red-700 text-white'
              : t.kind === 'ok'
              ? 'bg-emerald-600 border-emerald-700 text-white'
              : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          <span>{t.kind === 'error' ? '⚠️' : t.kind === 'ok' ? '✓' : 'ℹ️'}</span>
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
};

let modalLocks = 0;

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const h = e => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    modalLocks++;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', h);
      modalLocks = Math.max(0, modalLocks - 1);
      if (modalLocks === 0) document.body.style.overflow = prevOverflow || '';
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div
        className={`bg-white w-full ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'} max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl p-5 shadow-float border border-slate-200`}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
          <h3 className="font-heading font-semibold text-lg text-ink">{title}</h3>
          <button
            className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-500 hover:text-ink grid place-items-center text-xl leading-none"
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const VegDot = ({ veg }) => (
  <span
    className={`inline-flex items-center justify-center w-4 h-4 border-[1.5px] rounded-[4px] shrink-0 ${
      veg ? 'border-emerald-600' : 'border-red-600'
    }`}
    title={veg ? 'Vegetarian' : 'Non-Vegetarian'}
  >
    <span className={`w-2 h-2 rounded-full ${veg ? 'bg-emerald-600' : 'bg-red-600'}`} />
  </span>
);

// Modern light-first POS status styles (clean tint + colored border/dot instead of heavy blocks)
export const STATE_STYLE = {
  AVAILABLE: 'bg-emerald-50/90 text-emerald-900 border border-emerald-200',
  OCCUPIED: 'bg-orange-50/90 text-orange-950 border border-orange-300',
  BILL_PENDING: 'bg-red-50/90 text-red-950 border border-red-300',
  DISABLED: 'bg-slate-100 text-slate-400 border border-slate-200',
  PAID: 'bg-slate-100 text-slate-700 border border-slate-200',
};

export const Field = ({ label, children }) => (
  <label className="block mb-3">
    <span className="label">{label}</span>
    {children}
  </label>
);

export const mins = d => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 60000));

export function floorRank(name) {
  const s = String(name || 'Ground Floor').toLowerCase().trim();
  if (s.includes('basement') || s === 'b1' || s === 'b2') return -10;
  if (s.includes('ground') || s === 'g' || s === 'gf') return 0;
  const m = s.match(/(\d+)/);
  if (m) return parseInt(m[1], 10);
  if (s.includes('rooftop') || s.includes('terrace') || s.includes('sky')) return 900;
  return 500;
}

export function sortFloors(list) {
  return [...list].sort((a, b) => {
    const ra = floorRank(a), rb = floorRank(b);
    return ra !== rb ? ra - rb : String(a).localeCompare(String(b));
  });
}
