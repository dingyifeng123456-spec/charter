/**
 * Stop accepting new connections and wait for in-flight requests to finish,
 * bounded by `timeoutMs` (default 60s). Idle keep-alive connections are
 * closed at once so they cannot hold the drain open; if the bound expires,
 * remaining connections are forced closed. Resolves true when the server
 * drained cleanly, false when it had to be forced. A deploy restart uses
 * this so a paid tick already running finishes settlement and booking
 * instead of being cut off by process exit.
 */
type Drainable = {
  close: (callback?: (err?: Error) => void) => unknown;
  closeIdleConnections?: () => void;
  closeAllConnections?: () => void;
};

/** One drain per server: a second signal re-entering shutdown gets the same wait, not a second close. */
const draining = new WeakMap<Drainable, Promise<boolean>>();

export function drainServer(server: Drainable, timeoutMs = 60_000): Promise<boolean> {
  const existing = draining.get(server);
  if (existing) return existing;
  const drain = new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (drained: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(drained);
    };
    const timer = setTimeout(() => {
      try {
        server.closeAllConnections?.();
      } catch {
        // Forcing is best-effort; shutdown proceeds either way.
      }
      finish(false);
    }, timeoutMs);
    timer.unref?.();
    try {
      server.close((err) => finish(!err));
    } catch {
      finish(false);
      return;
    }
    try {
      server.closeIdleConnections?.();
    } catch {
      // Idle close is an optimisation; the bound still applies.
    }
  });
  draining.set(server, drain);
  return drain;
}
