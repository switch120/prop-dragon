import { HttpException } from '@nestjs/common';
import { createHash } from 'node:crypto';

const endpoint = 'https://api.openverse.org/v1/';
const pageSize = 20;
const maxPage = 12;
const maxBytes = 1024 * 1024;
const authError = 'Openverse authentication failed. Check the server credentials.';
const invalidData = 'Openverse returned an unreadable response. Try again later.';

interface Recording {
  id: number;
  creator: string;
  title: string;
  seconds: number;
  url: string;
  license: 'CC0';
  indexed: string;
  openverseId: string;
  preview?: string;
}

type Json = Record<string, unknown>;

function object(value: unknown): value is Json {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function printable(value: unknown): value is string {
  return typeof value === 'string' && !/[\p{C}\p{Zl}\p{Zp}]/u.test(value);
}

function flagged(value:unknown) {
  // Unflagged API records can contain an empty list, false or no field.
  return value != null && value !== false && !(Array.isArray(value) && !value.length);
}

// Rebuild the source link. Only an exact, matching CDN path can become a preview.
function recording(row: unknown, indexed: string): Recording | undefined {
  if (!object(row) || row.provider !== 'freesound' || row.source !== 'freesound'
      || row.license !== 'cc0' || row.license_version !== '1.0' || row.mature !== false
      || flagged(row.unstable__sensitivity) || flagged(row.sensitive)) return;
  const { id, title, creator, duration, foreign_landing_url: landing, url } = row;
  if (!printable(id) || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)
      || !printable(title) || !title.trim() || title.trim().length > 500
      || !printable(creator) || !creator.trim() || creator.length > 150
      || creator === '.' || creator === '..' || /[/\\]/.test(creator)
      || typeof duration !== 'number' || !(duration > 0 && duration <= 86_400_000)
      || !printable(landing) || !printable(url)) return;
  const source = /^https:\/\/freesound\.org\/people\/([^/?#]+)\/sounds\/([1-9][0-9]{0,9})\/?$/.exec(landing);
  const preview = /^https:\/\/cdn\.freesound\.org\/previews\/([0-9]{1,7})\/([1-9][0-9]{0,9})_[0-9]{1,10}-hq\.mp3$/.exec(url);
  if (!source || !preview || source[2] !== preview[2]
      || preview[1] !== String(Math.floor(Number(source[2]) / 1000))) return;
  try {
    if (decodeURIComponent(source[1]) !== creator) return;
  } catch {
    return;
  }
  return {
    id: Number(source[2]), creator, title: title.trim(), seconds: duration / 1000,
    url: 'https://freesound.org/people/' + encodeURIComponent(creator) + '/sounds/' + source[2] + '/',
    license: 'CC0', indexed, openverseId: id,
    ...(process.env.GAM_FREESOUND_PREVIEWS === 'approved' ? { preview: url } : {}),
  };
}

async function request(params: URLSearchParams, token?: string) {
  const login = params.has('grant_type');
  const url = endpoint + (login ? 'auth_tokens/token/' : 'audio/?' + params.toString());
  let response: Response;
  try {
    response = await fetch(url, {
      method: login ? 'POST' : 'GET',
      headers: {
        Accept: 'application/json', 'Cache-Control': 'no-cache', 'User-Agent': 'Godot-Asset-Manager/1.0',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: login ? params : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new HttpException('Cannot reach Openverse. Check your connection and try again.', 502);
  }
  if (response.status !== 200) {
    await response.body?.cancel().catch(() => {});
    if (response.status === 429) throw new HttpException('Openverse search limit reached. Try again later.', 429);
    if (response.status === 401 && token) return null;
    throw new HttpException(login ? authError : 'Openverse search is unavailable. Try again later.', 502);
  }

  // Count decompressed bytes too, including responses without a Content-Length.
  const reader = response.body?.getReader();
  if (!reader) throw new HttpException(invalidData, 502);
  const chunks: Uint8Array[] = [];
  let length = 0;
  let data: unknown;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new HttpException('Openverse returned too much data. Try a narrower search.', 502);
      }
      chunks.push(chunk.value);
    }
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch (error) {
    if (error instanceof HttpException) throw error;
    throw new HttpException(invalidData, 502);
  }
  if (!object(data)) throw new HttpException(invalidData, 502);
  const scope = token ? 'oauth2_client_credentials_sustained' : 'anon_search';
  const quota = response.headers.get('X-RateLimit-Available-' + scope) ?? '';
  return { data, remaining: /^[0-9]{1,8}$/.test(quota) ? Number(quota) : null };
}

type Credentials = { client_id: string; client_secret: string };

function credentials(): Credentials | undefined {
  const { OPENVERSE_CLIENT_ID: id, OPENVERSE_CLIENT_SECRET: secret } = process.env;
  if (!id && !secret) return;
  if (!id || !secret || ![id, secret].every(s => s.trim() && /^[ -~]+$/.test(s))) {
    throw new HttpException('Configure both Openverse server credentials or leave both empty.', 503);
  }
  return { client_id: id, client_secret: secret };
}

async function issueToken(auth: Credentials) {
  const started = performance.now();
  const params = new URLSearchParams({ grant_type: 'client_credentials', ...auth });
  const result = await request(params);
  const { access_token: value, token_type: type, expires_in: seconds } = result?.data ?? {};
  if (typeof value !== 'string' || !/^[A-Za-z0-9._~+/-]{1,4096}={0,2}$/.test(value)
      || typeof type !== 'string' || type.toLowerCase() !== 'bearer'
      || typeof seconds !== 'number' || !Number.isInteger(seconds) || seconds <= 0 || seconds >= 2 ** 31) {
    throw new HttpException(authError, 502);
  }
  return { value, expires: started + (seconds - 60) * 1000 };
}

// Share one token request across tabs. Never keep the client secret in the cache.
let cached: { key: string; pending: ReturnType<typeof issueToken>; expires: number } | undefined;

async function access(auth: Credentials) {
  const key = createHash('sha256').update(auth.client_id).update('\0').update(auth.client_secret).digest('hex');
  if (!cached || cached.key !== key || cached.expires <= performance.now()) {
    cached = { key, pending: issueToken(auth), expires: Infinity };
  }
  const entry = cached;
  try {
    const token = await entry.pending;
    entry.expires = token.expires;
    return { entry, value: token.value };
  } catch (error) {
    if (cached === entry) cached = undefined;
    throw error;
  }
}

export async function searchOpenverse(query: string, page: number) {
  if (!printable(query) || !query.trim() || query.trim().length > 100) {
    throw new HttpException('Enter 1 to 100 characters of sound search terms.', 400);
  }
  if (!Number.isInteger(page) || page < 1 || page > maxPage) {
    throw new HttpException('Choose a search page from 1 to 12.', 400);
  }
  const params = new URLSearchParams({
    q: query.trim().replace(/\s+/g, ' '), source: 'freesound', license: 'cc0',
    mature: 'false', page: String(page), page_size: String(pageSize),
  });
  const auth = credentials();
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = auth && await access(auth);
    const response = await request(params, token?.value);
    if (!response) {
      if (token?.entry === cached) cached = undefined;
      continue; // Only an authenticated 401 gets one refresh. Never downgrade.
    }
    const { data, remaining } = response;
    if (!Array.isArray(data.results)) throw new HttpException(invalidData, 502);
    const indexed = new Date().toISOString().slice(0, 10);
    const results = new Map<number, Recording>();
    for (const row of data.results.slice(0, pageSize)) {
      const item = recording(row, indexed);
      if (item && !results.has(item.id)) results.set(item.id, item);
    }
    const count = data.page_count;
    const more = typeof count === 'number' && Number.isInteger(count) && page < Math.min(count, maxPage);
    return { results: Array.from(results.values()), more, remaining, authenticated: !!token };
  }
  throw new HttpException(authError, 502);
}
