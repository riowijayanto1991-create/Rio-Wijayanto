import { auth, DEFAULT_AIRPORT_ID } from '../lib/firebase';
import { getDeviceStoredLanguage, translateErrorCodeStatic } from '../i18n/translator';

export class ApiRequestError extends Error {
  status: number;
  code: string;
  errorParams?: Record<string, string | number>;

  constructor(
    message: string,
    status = 0,
    code = 'API_ERROR',
    errorParams?: Record<string, string | number>
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.errorParams = errorParams;
  }
}

export function isJsonApiResponse(res: Response): boolean {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return ct.includes('application/json');
}

export async function getFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export async function parseApiErrorMessage(res: Response, fallbackCode = 'API_SERVER_ERROR'): Promise<{
  code: string;
  params?: Record<string, string | number>;
  message: string;
}> {
  const lang = getDeviceStoredLanguage();
  let errorCode = fallbackCode;
  let errorParams: Record<string, string | number> | undefined;
  let rawMessage = '';
  try {
    const parsed = await res.clone().json();
    if (parsed?.errorCode) errorCode = String(parsed.errorCode);
    if (parsed?.errorParams && typeof parsed.errorParams === 'object') {
      errorParams = parsed.errorParams as Record<string, string | number>;
    }
    if (parsed?.message) rawMessage = String(parsed.message);
    else if (parsed?.error) rawMessage = String(parsed.error);
  } catch {
    // fallback below
  }
  const translated = translateErrorCodeStatic(
    lang,
    errorCode,
    rawMessage || undefined,
    errorParams || { code: res.status }
  );
  return { code: errorCode, params: errorParams, message: translated };
}

export async function authFetch(
  url: string,
  options: RequestInit & { airportId?: string; skipAuthErrorEvent?: boolean } = {}
): Promise<Response> {
  const lang = getDeviceStoredLanguage();
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new ApiRequestError(
      translateErrorCodeStatic(lang, 'API_OFFLINE'),
      0,
      'API_OFFLINE'
    );
  }

  let token = await getFirebaseIdToken(false);
  if (!token && !auth.currentUser) {
    if (!options.skipAuthErrorEvent && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('whu:auth-required'));
    }
    throw new ApiRequestError(
      translateErrorCodeStatic(lang, 'AUTH_NOT_AUTHENTICATED'),
      401,
      'AUTH_NOT_AUTHENTICATED'
    );
  }

  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!headers.has('X-Airport-Id')) {
    headers.set('X-Airport-Id', options.airportId || DEFAULT_AIRPORT_ID);
  }

  const doFetch = async (hdrs: Headers) => {
    const useInternalAbort = !options.signal && typeof AbortController !== 'undefined';
    const controller = useInternalAbort ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 15000) : undefined;
    try {
      return await fetch(url, {
        ...options,
        headers: hdrs,
        signal: options.signal || controller?.signal
      });
    } catch {
      throw new ApiRequestError(
        translateErrorCodeStatic(lang, 'API_NETWORK_ERROR'),
        0,
        'API_NETWORK_ERROR'
      );
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };

  let res = await doFetch(headers);

  // Retry once with refreshed Firebase ID token if token expired
  if (res.status === 401 && auth.currentUser) {
    const refreshed = await getFirebaseIdToken(true);
    if (refreshed && refreshed !== token) {
      token = refreshed;
      headers.set('Authorization', `Bearer ${refreshed}`);
      res = await doFetch(headers);
    }
  }

  if (res.status === 401) {
    const parsedErr = await parseApiErrorMessage(res, 'AUTH_SESSION_EXPIRED');
    if (!options.skipAuthErrorEvent && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('whu:session-expired', {
          detail: { message: parsedErr.message, errorCode: parsedErr.code, errorParams: parsedErr.params }
        })
      );
    }
    throw new ApiRequestError(parsedErr.message, 401, parsedErr.code, parsedErr.params);
  }

  if (res.status === 403) {
    const parsedErr = await parseApiErrorMessage(res, 'AUTH_FORBIDDEN');
    throw new ApiRequestError(parsedErr.message, 403, parsedErr.code, parsedErr.params);
  }

  if (res.status === 429) {
    const parsedErr = await parseApiErrorMessage(res, 'API_RATE_LIMIT');
    throw new ApiRequestError(parsedErr.message, 429, parsedErr.code, parsedErr.params);
  }

  return res;
}
