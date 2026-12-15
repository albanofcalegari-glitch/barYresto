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
