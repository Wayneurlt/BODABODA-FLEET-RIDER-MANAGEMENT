import { ApiError } from '../utils/api-error';
import { saveBlob } from '../utils/download';

type Query = Record<string, string | number | boolean | null | undefined | string[]>;
interface RequestOpts {
  headers?: Record<string, string>;
  query?: Query;
}

function cleanQuery(q?: Query) {
  if (!q) return undefined;
  const out: Record<string, string | number | boolean | string[]> = {};
  for (const [k, v] of Object.entries(q)) {
    if (v === undefined || v === null || v === '') continue;
    out[k] = v;
  }
  return out;
}

/**
 * Typed REST client for /api/v1. Adds the bearer token and tenant header, retries once
 * after refreshing an expired access token, and throws ApiError on failure.
 */
export function useApi() {
  const auth = useAuthStore();
  const config = useRuntimeConfig();

  function headers(extra?: Record<string, string>) {
    const h: Record<string, string> = { ...extra };
    if (auth.accessToken) h.Authorization = `Bearer ${auth.accessToken}`;
    if (auth.currentOrgId && auth.appKind === 'owner') h['X-Organization-Id'] = auth.currentOrgId;
    return h;
  }

  async function request<T>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown, opts: RequestOpts & { responseType?: 'json' | 'blob' } = {}): Promise<T> {
    const run = () =>
      $fetch<T>(path, {
        baseURL: config.public.apiBase as string,
        method,
        body: body === undefined ? undefined : (body as Record<string, unknown>),
        query: cleanQuery(opts.query),
        headers: headers(opts.headers),
        credentials: 'include',
        responseType: opts.responseType as 'json',
      });
    try {
      return await run();
    } catch (err) {
      const e = ApiError.from(err);
      // Also after an offline start (no token yet): the first call once online checks the session.
      if (e.status === 401 && (auth.accessToken !== null || auth.unreachable)) {
        if (await auth.refresh()) {
          try {
            return await run();
          } catch (err2) {
            throw ApiError.from(err2);
          }
        }
        auth.clear();
        if (import.meta.client) await navigateTo(`/login?redirect=${encodeURIComponent(useRoute().fullPath)}`);
      }
      throw e;
    }
  }

  return {
    get: <T>(path: string, query?: Query) => request<T>('GET', path, undefined, { query }),
    post: <T>(path: string, body?: unknown, opts?: RequestOpts) => request<T>('POST', path, body ?? {}, opts),
    patch: <T>(path: string, body?: unknown, opts?: RequestOpts) => request<T>('PATCH', path, body ?? {}, opts),
    put: <T>(path: string, body?: unknown, opts?: RequestOpts) => request<T>('PUT', path, body ?? {}, opts),
    del: <T>(path: string, opts?: RequestOpts) => request<T>('DELETE', path, undefined, opts),
    /** Fetch a binary response (CSV/PDF) and save it. */
    async download(path: string, query: Query | undefined, filename: string) {
      const blob = await request<Blob>('GET', path, undefined, { query, responseType: 'blob' });
      saveBlob(blob, filename);
    },
    /** Upload a file with multipart/form-data. */
    upload: <T>(path: string, form: FormData) => request<T>('POST', path, form),
  };
}
