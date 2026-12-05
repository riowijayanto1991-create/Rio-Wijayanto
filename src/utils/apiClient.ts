import { auth, DEFAULT_AIRPORT_ID } from '../lib/firebase';

export class ApiRequestError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 0, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }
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

export async function authFetch(
  url: string,
  options: RequestInit & { airportId?: string; skipAuthErrorEvent?: boolean } = {}
): Promise<Response> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new ApiRequestError(
      'Tidak ada koneksi internet. Periksa jaringan Anda lalu coba lagi.',
      0,
      'OFFLINE'
    );
  }

  let token = await getFirebaseIdToken(false);
  if (!token && !auth.currentUser) {
    if (!options.skipAuthErrorEvent && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('whu:auth-required'));
    }
    throw new ApiRequestError(
      'Anda belum masuk ke sistem. Silakan login terlebih dahulu.',
      401,
      'NOT_AUTHENTICATED'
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
    try {
      return await fetch(url, {
        ...options,
        headers: hdrs
      });
    } catch {
      throw new ApiRequestError(
        'Gagal terhubung ke server WHU. Pastikan koneksi internet aktif.',
        0,
        'NETWORK_ERROR'
      );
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
    let serverMsg = 'Sesi Anda telah habis atau tidak valid. Silakan login kembali.';
    try {
      const parsed = await res.clone().json();
      if (parsed?.error) serverMsg = String(parsed.error);
    } catch {
      // keep default Indonesian message
    }
    if (!options.skipAuthErrorEvent && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('whu:session-expired', { detail: { message: serverMsg } })
      );
    }
    throw new ApiRequestError(serverMsg, 401, 'SESSION_EXPIRED');
  }

  if (res.status === 403) {
    let serverMsg = 'Akses ditolak. Peran akun Anda tidak memiliki izin untuk tindakan ini.';
    try {
      const parsed = await res.clone().json();
      if (parsed?.error) serverMsg = String(parsed.error);
    } catch {
      // keep default
    }
    throw new ApiRequestError(serverMsg, 403, 'FORBIDDEN');
  }

  if (res.status === 429) {
    let serverMsg = 'Batas pemakaian layanan AI telah tercapai. Silakan tunggu beberapa saat.';
    try {
      const parsed = await res.clone().json();
      if (parsed?.error) serverMsg = String(parsed.error);
    } catch {
      // keep default
    }
    throw new ApiRequestError(serverMsg, 429, 'RATE_LIMIT_EXCEEDED');
  }

  return res;
}
