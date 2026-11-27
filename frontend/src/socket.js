import { useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { BASE } from './api.js';
// Connects with staff JWT or guest token. onEvent(name, payload) is called for realtime events; onReconnect should refetch state.
const EVENTS = ['order.created', 'order.status_changed', 'bill.generated', 'bill.updated', 'payment.succeeded', 'session.closed', 'table.state_changed', 'waiter.called', 'menu.changed', 'notification'];
export function useSocket(auth, onEvent, onReconnect) {
  const cb = useRef({ onEvent, onReconnect }); cb.current = { onEvent, onReconnect };
  const key = auth?.token || auth?.guestToken;
  useEffect(() => {
    if (!key) return;
    const s = io(BASE || undefined, { auth, transports: ['websocket', 'polling'] });
    let first = true;
    s.on('connect', () => { if (!first) cb.current.onReconnect?.(); first = false; });
    EVENTS.forEach(e => s.on(e, p => cb.current.onEvent?.(e, p)));
    return () => s.disconnect();
    // eslint-disable-next-line
  }, [key]);
}
// Short beep without audio files (needs a prior user gesture to enable)
let ctx;
export function beep(times = 2) {
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < times; i++) { const o = ctx.createOscillator(), g = ctx.createGain(); o.connect(g); g.connect(ctx.destination); o.frequency.value = 880; g.gain.value = 0.2; o.start(ctx.currentTime + i * 0.3); o.stop(ctx.currentTime + i * 0.3 + 0.18); }
  } catch { /* ignore */ }
}
