/**
 * The id of this window of the game (one per page load). It is sent with every request: the server lets one window at a time
 * play an account, and tells the others to take over (see the server's activeWindow.ts).
 */
export const CLIENT_ID = crypto.randomUUID();

// A window that closes gives up its place at once (a beacon survives the page being closed); otherwise it would stay
// reserved for a short while after a reload
if (typeof window !== 'undefined')
  window.addEventListener('pagehide', () => {
    try {
      navigator.sendBeacon(
        '/api/session/release',
        new Blob([JSON.stringify({ clientId: CLIENT_ID })], { type: 'application/json' }),
      );
    } catch {
      /* the claim expires by itself */
    }
  });
