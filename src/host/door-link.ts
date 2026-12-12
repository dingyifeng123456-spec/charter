// The host's link to its door: who the door is (its payer address), and registering with it.

/** How often the host reads the door's address again. */
export const DOOR_READ_EVERY_MS = 10 * 60_000;
/** A registration the door did not accept is tried again after this long. */
export const REGISTER_RETRY_MS = 60_000;
/** Time limit on one GET /v1/door or POST /v1/hosts call, so an unresponsive door cannot hang boot or retries. */
export const DOOR_LINK_TIMEOUT_MS = 20_000;

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/**
 * The door's payer address, from `GET {doorUrl}/v1/door` field `payer`: the only caller the host answers.
 * Read by `refresh` and every DOOR_READ_EVERY_MS once started; a failed or malformed read keeps the last one.
 */
export function doorWatch(o: { doorUrl: string; fetch?: typeof fetch; timeoutMs?: number; log: (m: string) => void }): {
  door: () => `0x${string}` | undefined;
  refresh: () => Promise<void>;
  start: () => void;
  stop: () => void;
} {
  const f = o.fetch ?? fetch;
  const timeoutMs = o.timeoutMs ?? DOOR_LINK_TIMEOUT_MS;
  let door: `0x${string}` | undefined;
  let timer: NodeJS.Timeout | undefined;
  const refresh = async (): Promise<void> => {
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      const res = await f(`${o.doorUrl}/v1/door`, { headers: { accept: 'application/json' }, signal });
      const body = (await res.json().catch((e) => {
        if (signal.aborted) throw signal.reason ?? e;
        return null;
      })) as { payer?: unknown } | null;
      if (!res.ok || typeof body?.payer !== 'string' || !ADDRESS.test(body.payer)) {
        o.log(`door ${o.doorUrl} gave no payer address (status ${res.status}); keeping ${door ?? 'none'}`);
        return;
      }
      if (body.payer.toLowerCase() !== door?.toLowerCase()) o.log(`door payer is ${body.payer}`);
      door = body.payer as `0x${string}`;
    } catch (e) {
      o.log(`door ${o.doorUrl} unreachable: ${String(e instanceof Error ? e.message : e).slice(0, 160)}; keeping ${door ?? 'none'}`);
    }
  };
  return {
    door: () => door,
    refresh,
    start: () => {
      timer ??= setInterval(() => void refresh(), DOOR_READ_EVERY_MS);
      timer.unref();
    },
    stop: () => clearInterval(timer),
  };
}

/**
 * Registers the host with its door: `POST {doorUrl}/v1/hosts {url}`, tried again every REGISTER_RETRY_MS
 * until the door answers 202. `register()` tries at once (on boot, and when the offer changes), replacing a
 * retry that was waiting; it resolves true on a 202.
 */
const REFUSAL_READ_MAX = 4096;

/**
 * The door's refusal detail for the log: ` (bad_offer: <reason>)` when the answer body is the
 * door's JSON refusal, '' otherwise. The body is remote input, so only a bounded prefix is
 * read and each field is truncated and stripped of non-printable characters before logging.
 */
async function refusalDetail(res: Response): Promise<string> {
  try {
    const reader = res.body?.getReader();
    if (!reader) return '';
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (total < REFUSAL_READ_MAX) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
    }
    await reader.cancel().catch(() => {});
    const bytes = new Uint8Array(Math.min(total, REFUSAL_READ_MAX));
    let offset = 0;
    for (const chunk of chunks) {
      const part = chunk.subarray(0, bytes.length - offset);
      bytes.set(part, offset);
      offset += part.length;
      if (offset >= bytes.length) break;
    }
    const body = JSON.parse(new TextDecoder().decode(bytes)) as { error?: unknown; reason?: unknown };
    const clean = (v: unknown): string =>
      typeof v === 'string' ? [...v].map((c) => (c >= ' ' && c <= '~' ? c : ' ')).join('').trim().slice(0, 160) : '';
    const error = clean(body.error);
    const reason = clean(body.reason);
    if (error && reason) return ' (' + error + ': ' + reason + ')';
    if (error) return ' (' + error + ')';
    return reason ? ' (' + reason + ')' : '';
  } catch {
    return '';
  }
}

export function hostRegistrar(o: {
  doorUrl: string;
  hostUrl: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  log: (m: string) => void;
  /** Runs `fn` after `ms`; returns a cancel. Default setTimeout (unref'd). */
  schedule?: (fn: () => void, ms: number) => () => void;
}): { register: () => Promise<boolean>; stop: () => void } {
  const f = o.fetch ?? fetch;
  const timeoutMs = o.timeoutMs ?? DOOR_LINK_TIMEOUT_MS;
  const schedule =
    o.schedule ??
    ((fn: () => void, ms: number) => {
      const t = setTimeout(fn, ms);
      t.unref();
      return () => clearTimeout(t);
    });
  let cancel: (() => void) | undefined;
  let stopped = false;
  const register = async (): Promise<boolean> => {
    cancel?.();
    cancel = undefined;
    let status = 0;
    let detail = '';
    try {
      const res = await f(`${o.doorUrl}/v1/hosts`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: o.hostUrl }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      status = res.status;
      if (status === 202) await res.body?.cancel().catch(() => undefined);
      else detail = await refusalDetail(res);
    } catch (e) {
      o.log(`register with ${o.doorUrl} failed: ${String(e instanceof Error ? e.message : e).slice(0, 160)}`);
    }
    if (status === 202) return true;
    if (status !== 0) o.log(`register with ${o.doorUrl} answered ${status}${detail}; trying again in ${REGISTER_RETRY_MS / 1000} s`);
    if (!stopped) cancel = schedule(() => void register(), REGISTER_RETRY_MS);
    return false;
  };
  return {
    register,
    stop: () => {
      stopped = true;
      cancel?.();
    },
  };
}
