// Socket.io rooms: hotel:<id> (staff) and table:<id> (guests). Events are emitted only AFTER db commit.
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
let io = null;
export function initRealtime(httpServer) {
  io = new Server(httpServer, { cors: { origin: config.corsOrigins, credentials: true } });
  io.use((socket, next) => {
    const { token, guestToken } = socket.handshake.auth || {};
    try {
      if (token) {
        const p = jwt.verify(token, config.jwtSecret);
        if (p.typ !== 'access' || !p.hotelId) throw new Error('bad');
        socket.data = { kind: 'staff', hotelId: p.hotelId };
        socket.join(`hotel:${p.hotelId}`);
      } else if (guestToken) {
        const p = jwt.verify(guestToken, config.jwtSecret);
        if (p.typ !== 'guest') throw new Error('bad');
        socket.data = { kind: 'guest', hotelId: p.hotelId, tableId: p.tableId };
        socket.join(`table:${p.tableId}`); // table room (not session) so a new session after payment keeps working
      } else return next(new Error('unauthorized'));
      next();
    } catch { next(new Error('unauthorized')); }
  });
  return io;
}
// ev: { hotelId, tableId?, event, payload }
export function flush(events) {
  if (!io) return;
  for (const e of events) {
    io.to(`hotel:${e.hotelId}`).emit(e.event, e.payload);
    if (e.tableId) io.to(`table:${e.tableId}`).emit(e.event, e.payload);
  }
}
