import { describe, expect, it } from 'vitest';
import { createRateLimiter, visitorOf } from './rate-limit';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe('createRateLimiter', () => {
  it('lets a visitor through up to the limit, then says when to come back', () => {
    const limiter = createRateLimiter([{ max: 2, windowMs: MINUTE }]);
    expect(limiter.attempt('ann', 1000).allowed).toBe(true);
    expect(limiter.attempt('ann', 5000).allowed).toBe(true);
    // There is room again a minute after the first attempt.
    expect(limiter.attempt('ann', 9000)).toEqual({ allowed: false, resetAt: 61_000 });
    expect(limiter.attempt('ann', 60_999).allowed).toBe(false);
    expect(limiter.attempt('ann', 61_000).allowed).toBe(true);
  });

  it('counts each visitor separately', () => {
    const limiter = createRateLimiter([{ max: 1, windowMs: MINUTE }]);
    expect(limiter.attempt('ann', 0).allowed).toBe(true);
    expect(limiter.attempt('ben', 0).allowed).toBe(true);
    expect(limiter.attempt('ann', 1).allowed).toBe(false);
  });

  it('holds a visitor to every limit at once', () => {
    const limiter = createRateLimiter([
      { max: 2, windowMs: MINUTE },
      { max: 3, windowMs: HOUR },
    ]);
    limiter.attempt('ann', 0);
    limiter.attempt('ann', 1);
    expect(limiter.attempt('ann', 2)).toEqual({ allowed: false, resetAt: MINUTE });
    expect(limiter.attempt('ann', MINUTE + 1).allowed).toBe(true);
    expect(limiter.attempt('ann', 3 * MINUTE)).toEqual({ allowed: false, resetAt: HOUR });
  });

  it('does not make the wait longer for trying again too soon', () => {
    const limiter = createRateLimiter([{ max: 1, windowMs: MINUTE }]);
    limiter.attempt('ann', 0);
    for (let now = 1000; now < MINUTE; now += 1000) expect(limiter.attempt('ann', now)).toEqual({ allowed: false, resetAt: MINUTE });
    expect(limiter.attempt('ann', MINUTE).allowed).toBe(true);
  });

  it('gives an attempt back when it turns out to have cost nothing', () => {
    const limiter = createRateLimiter([{ max: 1, windowMs: MINUTE }]);
    for (let now = 0; now < 50; now++) {
      const attempt = limiter.attempt('ann', now);
      expect(attempt.allowed).toBe(true);
      if (attempt.allowed) attempt.undo();
    }
    expect(limiter.attempt('ann', 50).allowed).toBe(true);
    expect(limiter.attempt('ann', 51).allowed).toBe(false);
  });

  it('keeps track of a limited number of visitors, forgetting the longest idle first', () => {
    const limiter = createRateLimiter([{ max: 2, windowMs: MINUTE }], 2);
    limiter.attempt('ann', 0);
    limiter.attempt('ben', 1);
    limiter.attempt('ben', 2);
    limiter.attempt('ann', 3);
    limiter.attempt('cat', 4); // No room for three: Ben was here longest ago.
    expect(limiter.attempt('ann', 5).allowed).toBe(false);
    expect(limiter.attempt('ben', 6).allowed).toBe(true);
  });
});

describe('visitorOf', () => {
  const from = (forwarded: string) => visitorOf(new Headers({ 'x-forwarded-for': forwarded }));

  it('is the address the nearest proxy saw, not one the visitor made up', () => {
    expect(from('203.0.113.7')).toBe('203.0.113.7');
    expect(from('6.6.6.6, 203.0.113.7')).toBe('203.0.113.7');
  });

  it('treats an IPv6 network as one visitor, since a household gets billions of addresses', () => {
    const home = from('2001:db8:1:2:aaaa:bbbb:cccc:dddd');
    expect(from('2001:db8:1:2::1')).toBe(home);
    expect(from('2001:0DB8:0001:0002::9')).toBe(home);
    expect(from('2001:db8:1:3::1')).not.toBe(home);
    expect(from('2001:db8::1')).toBe(from('2001:db8:0:0:5:6:7:8'));
    expect(from('2001:db8::1')).not.toBe(from('::1'));
  });

  it('knows an IPv4 address in IPv6 clothing', () => {
    expect(from('::ffff:203.0.113.7')).toBe('203.0.113.7');
  });

  it('puts everyone without a readable address together', () => {
    const nobody = visitorOf(new Headers());
    expect(from('')).toBe(nobody);
    expect(from('1.2.3.4, ')).toBe(nobody);
    expect(() => from(':::::::::::::::::::')).not.toThrow();
  });
});
