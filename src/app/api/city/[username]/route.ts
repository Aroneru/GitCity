import { ERROR_STATUS, cityError, type CityResult } from '@/lib/api';
import { getCitySnapshot } from '@/lib/github';
import { createRateLimiter, visitorOf } from '@/lib/rate-limit';
import { isValidUsername } from '@/lib/username';

const MINUTE = 60_000;

/**
 * New cities one visitor may look up. Everyone shares the server's hourly
 * GitHub allowance, so no single visitor should be able to use it up.
 */
const lookups = createRateLimiter([
  { max: 20, windowMs: MINUTE },
  { max: 100, windowMs: 60 * MINUTE },
]);

/**
 * GET /api/city/[username]: the owner's city snapshot as JSON. The GitHub
 * token never leaves the server; successes are also cached by the CDN.
 */
export async function GET(request: Request, ctx: RouteContext<'/api/city/[username]'>) {
  const { username } = await ctx.params;
  if (!isValidUsername(username)) return respond(cityError('invalid_username', 'That is not a valid GitHub username.'));

  const now = Date.now();
  const attempt = lookups.attempt(visitorOf(request.headers), now);
  if (!attempt.allowed) {
    const resetAt = new Date(attempt.resetAt).toISOString();
    return respond(cityError('too_many_requests', 'Too many new cities in a short time.', resetAt), {
      'Retry-After': String(Math.ceil((attempt.resetAt - now) / 1000)),
    });
  }

  const result = await getCitySnapshot(username.toLowerCase());
  if (!askedGitHub(result, now)) attempt.undo();
  return respond(result);
}

/** Whether a result cost a request to GitHub, rather than coming from the cache. */
function askedGitHub(result: CityResult, since: number): boolean {
  return result.ok ? Date.parse(result.snapshot.fetchedAt) >= since : result.error.code !== 'not_configured';
}

function respond(result: CityResult, headers: Record<string, string> = {}): Response {
  if (result.ok) {
    return Response.json(result.snapshot, {
      headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400', ...headers },
    });
  }
  return Response.json(
    { error: result.error },
    {
      status: ERROR_STATUS[result.error.code],
      // A missing user can be cached briefly; failures must never stick.
      headers: { 'Cache-Control': result.error.code === 'not_found' ? 'public, s-maxage=300' : 'no-store', ...headers },
    },
  );
}
