import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cityError, type CityResult } from '@/lib/api';
import { getCitySnapshot } from '@/lib/github';
import { createDemoSnapshot } from '@/lib/mock/demo';
import { GET } from './route';

vi.mock('@/lib/github', () => ({ getCitySnapshot: vi.fn() }));

const lookUp = vi.mocked(getCitySnapshot);
const PER_MINUTE = 20;
const PER_HOUR = 100;

const freshCity = async (): Promise<CityResult> => ({
  ok: true,
  snapshot: { ...createDemoSnapshot(), fetchedAt: new Date().toISOString() },
});

function visit(address: string, username = 'octocat'): Promise<Response> {
  const request = new Request(`http://localhost/api/city/${username}`, { headers: { 'x-forwarded-for': address } });
  return GET(request, { params: Promise.resolve({ username }) });
}

/** The statuses of `count` visits in a row. */
async function visits(count: number, address: string, username?: string): Promise<number[]> {
  const statuses: number[] = [];
  for (let i = 0; i < count; i++) statuses.push((await visit(address, username)).status);
  return statuses;
}

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-31T12:00:00Z') });
  lookUp.mockReset();
  lookUp.mockImplementation(freshCity);
});

afterEach(() => {
  vi.useRealTimers();
});

// Counts are kept between tests, as on a real server, so every test is a different visitor.
describe('GET /api/city/[username]', () => {
  it('turns away a visitor who looks up too many new cities, without asking GitHub', async () => {
    expect(await visits(PER_MINUTE, '203.0.113.1')).toEqual(Array(PER_MINUTE).fill(200));
    lookUp.mockClear();

    const response = await visit('203.0.113.1');
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('60');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      error: { code: 'too_many_requests', message: expect.any(String), resetAt: '2026-12-31T12:01:00.000Z' },
    });
    expect(lookUp).not.toHaveBeenCalled();
    expect((await visit('203.0.113.2')).status).toBe(200);
  });

  it('lets them back in when the minute is over, up to an hourly total', async () => {
    for (let done = 0; done < PER_HOUR; done += PER_MINUTE) {
      expect(await visits(PER_MINUTE, '203.0.113.3')).toEqual(Array(PER_MINUTE).fill(200));
      vi.advanceTimersByTime(60_000);
    }
    const response = await visit('203.0.113.3');
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('3300');
    vi.advanceTimersByTime(3_300_000);
    expect((await visit('203.0.113.3')).status).toBe(200);
  });

  it('does not count cities that were already in the cache', async () => {
    lookUp.mockResolvedValue({ ok: true, snapshot: { ...createDemoSnapshot(), fetchedAt: '2026-12-31T11:59:59.000Z' } });
    expect(await visits(PER_HOUR * 2, '203.0.113.4')).toEqual(Array(PER_HOUR * 2).fill(200));
  });

  it('counts names that turn out not to exist, since GitHub was asked', async () => {
    lookUp.mockResolvedValue(cityError('not_found', 'No such user'));
    expect(await visits(PER_MINUTE + 1, '203.0.113.5', 'nobody')).toEqual([...Array(PER_MINUTE).fill(404), 429]);
  });

  it('does not count requests that never reach GitHub', async () => {
    expect(await visits(PER_HOUR * 2, '203.0.113.6', 'not_valid')).toEqual(Array(PER_HOUR * 2).fill(400));
    lookUp.mockResolvedValue(cityError('not_configured', 'No token'));
    expect(await visits(PER_HOUR * 2, '203.0.113.6')).toEqual(Array(PER_HOUR * 2).fill(503));
  });
});
