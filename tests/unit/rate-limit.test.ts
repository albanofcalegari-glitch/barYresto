import { describe, it, expect } from "vitest";
import { rateLimit, RateLimitError, getClientIp } from "@/lib/rate-limit";

describe("rateLimit", () => {
  it("allows requests within the limit", () => {
    const key = `test-allow-${Date.now()}`;
    expect(() => rateLimit(key, { windowMs: 60_000, max: 3 })).not.toThrow();
    expect(() => rateLimit(key, { windowMs: 60_000, max: 3 })).not.toThrow();
    expect(() => rateLimit(key, { windowMs: 60_000, max: 3 })).not.toThrow();
  });

  it("blocks requests exceeding the limit", () => {
    const key = `test-block-${Date.now()}`;
    for (let i = 0; i < 5; i++) {
      rateLimit(key, { windowMs: 60_000, max: 5 });
    }
    expect(() => rateLimit(key, { windowMs: 60_000, max: 5 })).toThrow(RateLimitError);
  });

  it("throws RateLimitError with retryAfterMs", () => {
    const key = `test-retry-${Date.now()}`;
    for (let i = 0; i < 2; i++) {
      rateLimit(key, { windowMs: 60_000, max: 2 });
    }
    try {
      rateLimit(key, { windowMs: 60_000, max: 2 });
      expect.unreachable("Should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(RateLimitError);
      expect((e as RateLimitError).retryAfterMs).toBeGreaterThan(0);
      expect((e as RateLimitError).retryAfterMs).toBeLessThanOrEqual(60_000);
    }
  });

  it("uses separate windows per key", () => {
    const keyA = `test-separate-a-${Date.now()}`;
    const keyB = `test-separate-b-${Date.now()}`;
    for (let i = 0; i < 3; i++) {
      rateLimit(keyA, { windowMs: 60_000, max: 3 });
    }
    expect(() => rateLimit(keyA, { windowMs: 60_000, max: 3 })).toThrow(RateLimitError);
    expect(() => rateLimit(keyB, { windowMs: 60_000, max: 3 })).not.toThrow();
  });
});

describe("getClientIp", () => {
  it("extracts IP from x-real-ip header", () => {
    const h = new Headers({ "x-real-ip": "192.168.1.1" });
    expect(getClientIp(h)).toBe("192.168.1.1");
  });

  it("extracts first IP from x-forwarded-for chain", () => {
    const h = new Headers({ "x-forwarded-for": "10.0.0.1, 10.0.0.2, 10.0.0.3" });
    expect(getClientIp(h)).toBe("10.0.0.1");
  });

  it("prefers x-real-ip over x-forwarded-for", () => {
    const h = new Headers({
      "x-real-ip": "1.2.3.4",
      "x-forwarded-for": "5.6.7.8",
    });
    expect(getClientIp(h)).toBe("1.2.3.4");
  });

  it("returns 'unknown' when no IP headers present", () => {
    const h = new Headers({});
    expect(getClientIp(h)).toBe("unknown");
  });
});
