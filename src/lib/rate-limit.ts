const MAX_KEYS = 10_000;
const store = new Map<string, { count: number; resetAt: number }>();

setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of store) {
    if (entry.resetAt <= now) store.delete(key);
  }
}, 60_000);

export class RateLimitError extends Error {
  constructor(public retryAfterMs: number) {
    super("Demasiados intentos. Intenta de nuevo en unos minutos.");
    this.name = "RateLimitError";
  }
}

export function rateLimit(
  key: string,
  opts: { windowMs: number; max: number },
): void {
  if (store.size >= MAX_KEYS) {
    const now = Date.now();
    for (const [k, entry] of store) {
      if (entry.resetAt <= now) store.delete(k);
    }
    if (store.size >= MAX_KEYS) {
      throw new RateLimitError(60_000);
    }
  }

  const now = Date.now();
  const entry = store.get(key);

  if (!entry || entry.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + opts.windowMs });
    return;
  }

  entry.count++;
  if (entry.count > opts.max) {
    throw new RateLimitError(entry.resetAt - now);
  }
}

export function getClientIp(headers: Headers): string {
  const xReal = headers.get("x-real-ip");
  if (xReal) return xReal.split(",")[0].trim();
  const xForwarded = headers.get("x-forwarded-for");
  if (xForwarded) return xForwarded.split(",")[0].trim();
  return "unknown";
}
