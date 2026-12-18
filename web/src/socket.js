import { io } from 'socket.io-client';

// Use HTTP long-polling only so the connection is stable through the Vite
// dev-server proxy.  The WebSocket upgrade path causes the proxy to drop
// connections when multiple browser contexts are open simultaneously (a common
// pattern in Playwright E2E tests), which prevents socket room membership from
// persisting across reconnects.  Polling is fast enough for local dev.
export const socket = io(import.meta.env.VITE_SOCKET_URL ?? '', {
  transports: ['polling'],
});

// Expose the socket on the window object in development so Playwright tests
// can call window.__hqSocket.disconnect() to simulate a clean player exit
// without waiting for the polling keep-alive timeout (~20 s).
if (import.meta.env.DEV) {
  window.__hqSocket = socket;
}
