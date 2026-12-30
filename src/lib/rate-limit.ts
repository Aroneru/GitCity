/**
 * Limits on how often one visitor may do something. Counts are kept in
 * memory, so each server instance has its own: enough to stop one visitor
 * from using up a shared allowance, but not an exact total across servers.
 */

export interface Limit {
  max: number;
  windowMs: number;
}

export type Attempt =
  /** `undo` gives the attempt back, for when it turned out to cost nothing. */
  | { allowed: true; undo: () => void }
  /** `resetAt` is when there is room again (epoch milliseconds). */
  | { allowed: false; resetAt: number };

export interface RateLimiter {
  attempt(visitor: string, now?: number): Attempt;
}

export function createRateLimiter(limits: readonly Limit[], maxVisitors = 10_000): RateLimiter {
  const longest = Math.max(...limits.map((limit) => limit.windowMs));
  /** When each visitor's recent attempts were, oldest first. Visitors are in order of their last one. */
  const history = new Map<string, number[]>();

  return {
    attempt(visitor, now = Date.now()) {
      const times = (history.get(visitor) ?? []).filter((time) => time > now - longest);
      // A full window has room again once the oldest attempt that fills it is over.
      const resetAt = Math.max(...limits.map(({ max, windowMs }) => (times.length < max ? 0 : times[times.length - max] + windowMs)));
      if (resetAt > now) return { allowed: false, resetAt };

      times.push(now);
      history.delete(visitor);
      history.set(visitor, times);
      for (const [idlest, attempts] of history) {
        const over = attempts.every((time) => time <= now - longest);
        if (!over && history.size <= maxVisitors) break;
        history.delete(idlest);
      }

      return {
        allowed: true,
        undo: () => {
          const attempts = history.get(visitor) ?? [];
          const index = attempts.lastIndexOf(now);
          if (index >= 0) attempts.splice(index, 1);
        },
      };
    },
  };
}

/**
 * Who is asking, judged by network address. Visitors can put anything in
 * `x-forwarded-for`, but the last address is added by the host's own proxy.
 */
export function visitorOf(headers: Headers): string {
  const address = headers.get('x-forwarded-for')?.split(',').at(-1)?.trim().toLowerCase();
  if (!address) return 'unknown';
  if (address.includes('.')) return address.replace(/^::ffff:/, '');
  return address.includes(':') ? ipv6Network(address) : address;
}

/** The first half of an IPv6 address. The second half is the visitor's to change at will. */
function ipv6Network(address: string): string {
  const [start, end] = address.split('::').map((part) => part.split(':').filter(Boolean));
  const zeros = end ? Math.max(0, 8 - start.length - end.length) : 0;
  const groups = [...start, ...Array<string>(zeros).fill('0'), ...(end ?? [])];
  return groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':');
}
