import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const useAuth = create(persist((set) => ({
  accessToken: null, refreshToken: null, user: null, hotel: null, subscription: null, blocked: null,
  superHotelId: null,
  setSuperHotelId: superHotelId => set({ superHotelId }),
  setSession: s => set(prev => ({
    accessToken: s.accessToken ?? prev.accessToken,
    refreshToken: s.refreshToken ?? prev.refreshToken,
    user: s.user !== undefined ? s.user : prev.user,
    hotel: s.hotel !== undefined ? s.hotel : prev.hotel,
    subscription: s.subscription !== undefined ? s.subscription : prev.subscription,
    blocked: null,
  })),
  setBlocked: blocked => set({ blocked }),
  logout: () => set({ accessToken: null, refreshToken: null, user: null, hotel: null, subscription: null, blocked: null, superHotelId: null }),
}), { name: 'hotelqr-auth' }));

export const useToast = create(set => ({
  items: [],
  push: (text, kind = 'info') => {
    const id = Math.random();
    set(s => s.items.some(i => i.text === text && i.kind === kind) ? s : { items: [...s.items, { id, text, kind }] });
    setTimeout(() => set(s => ({ items: s.items.filter(i => i.id !== id) })), 4500);
  },
}));
