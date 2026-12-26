import fs from 'fs';
import path from 'path';
import { Request, Response, NextFunction } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { DecodedIdToken, getAuth } from 'firebase-admin/auth';
import { Permission, UserAccount, UserRole, UserSession } from '../../src/types/security';
import { hasPermission } from './permissionMap';
import { securityDb } from './securityDb';

export interface AuthenticatedRequest extends Request {
  user?: UserAccount;
  sessionToken?: string;
  userSession?: UserSession;
  authMethod?: 'firebase' | 'legacy';
  authFailureReason?: string;
  authFailureCode?: string;
  authFailureStatus?: 401 | 403;
  isTestAccount?: boolean;
}

export const BOOTSTRAP_ADMIN_EMAIL = 'riowijayanto1991@gmail.com';
const VALID_ROLES: UserRole[] = [
  'SuperAdmin',
  'AirportAdmin',
  'DataReviewer',
  'WildlifeOfficer',
  'Viewer'
];

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseAppletConfig(): { projectId: string; databaseId: string } {
  let fileCfg: FirebaseAppletConfig = {};
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      fileCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as FirebaseAppletConfig;
    }
  } catch (err) {
    console.warn('Notice reading firebase-applet-config.json on server:', err);
  }

  return {
    projectId: process.env.FIREBASE_PROJECT_ID || fileCfg.projectId || 'gen-lang-client-0851698766',
    databaseId:
      process.env.FIRESTORE_DATABASE_ID ||
      fileCfg.firestoreDatabaseId ||
      'ai-studio-sistempelaporanw-a03a34dc-5bf0-4354-9968-3a917c84fafc'
  };
}

const firebaseCfg = loadFirebaseAppletConfig();

function getFirebaseAdminAuth() {
  const adminApp = getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseCfg.projectId });
  return getAuth(adminApp);
}

// Short-lived cache for Firestore REST allowlist lookups (keyed by uid:email)
interface AllowlistCacheEntry {
  expiresAt: number;
  user: UserAccount | null;
  isTestAccount: boolean;
  reason?: string;
}

const allowlistCache = new Map<string, AllowlistCacheEntry>();
const ALLOWLIST_CACHE_TTL_MS = 30 * 1000;

export function invalidateAllowlistCache(email?: string): void {
  if (!email) {
    allowlistCache.clear();
    return;
  }
  const clean = email.toLowerCase().trim();
  for (const key of allowlistCache.keys()) {
    if (key.endsWith(`:${clean}`)) {
      allowlistCache.delete(key);
    }
  }
}

function parseFirestoreAllowlistFields(fields: Record<string, any> | undefined, fallbackEmail: string) {
  if (!fields) return null;
  const roleRaw = fields.role?.stringValue || 'WildlifeOfficer';
  const role: UserRole = VALID_ROLES.includes(roleRaw as UserRole)
    ? (roleRaw as UserRole)
    : 'WildlifeOfficer';
  const isActive = fields.isActive?.booleanValue === true;
  const isTestAccount = fields.isTestAccount?.booleanValue === true;
  const fullName = fields.fullName?.stringValue || fallbackEmail.split('@')[0];
  const nip = fields.nip?.stringValue || undefined;
  const pleton = fields.pleton?.stringValue || undefined;
  const jabatan = fields.jabatan?.stringValue || undefined;
  const email = (fields.email?.stringValue || fallbackEmail).toLowerCase().trim();

  const arrayValues = fields.assignedAirports?.arrayValue?.values;
  const assignedAirports = Array.isArray(arrayValues)
    ? arrayValues.map((v: any) => String(v?.stringValue || '').toUpperCase()).filter(Boolean)
    : [];

  return {
    email,
    role,
    isActive,
    isTestAccount,
    fullName,
    nip,
    pleton,
    jabatan,
    assignedAirports: assignedAirports.length > 0 ? assignedAirports : role === 'SuperAdmin' ? ['*'] : ['WIII']
  };
}

async function fetchAllowlistEntryFromFirestore(
  emailLower: string,
  idToken: string
): Promise<ReturnType<typeof parseFirestoreAllowlistFields> | 'NOT_FOUND' | 'ERROR'> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseCfg.projectId
  )}/databases/${encodeURIComponent(firebaseCfg.databaseId)}/documents/user_allowlist/${encodeURIComponent(
    emailLower
  )}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json'
      },
      signal: controller.signal
    });

    if (resp.status === 404 || resp.status === 403) {
      return 'NOT_FOUND';
    }
    if (!resp.ok) {
      console.warn(`Allowlist REST lookup returned HTTP ${resp.status} for ${emailLower}`);
      return 'ERROR';
    }
    const json = (await resp.json()) as { fields?: Record<string, any> };
    return parseFirestoreAllowlistFields(json.fields, emailLower);
  } catch (err) {
    console.warn('Allowlist REST lookup error:', err);
    return 'ERROR';
  } finally {
    clearTimeout(timer);
  }
}

async function resolveFirebaseAllowlistUser(
  decoded: DecodedIdToken,
  idToken: string
): Promise<{ user: UserAccount | null; isTestAccount: boolean; reason?: string }> {
  const emailLower = (decoded.email || '').toLowerCase().trim();
  if (!emailLower) {
    return {
      user: null,
      isTestAccount: false,
      reason: 'Akun tidak memiliki alamat email yang valid.'
    };
  }

  if (decoded.email_verified !== true) {
    return {
      user: null,
      isTestAccount: false,
      reason: 'Email Anda belum terverifikasi. Silakan verifikasi email terlebih dahulu sebelum masuk.'
    };
  }

  const cacheKey = `${decoded.uid}:${emailLower}`;
  const cached = allowlistCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { user: cached.user, isTestAccount: cached.isTestAccount, reason: cached.reason };
  }

  const nowIso = new Date().toISOString();

  // Bootstrapped Primary SuperAdmin safeguard (never locked out)
  if (emailLower === BOOTSTRAP_ADMIN_EMAIL) {
    const adminAccount: UserAccount = {
      id: decoded.uid,
      email: emailLower,
      username: emailLower.split('@')[0],
      fullName: (decoded.name as string) || 'Rio Wijayanto (Administrator Utama)',
      nip: '20243777',
      jabatan: 'SYSTEM SUPER ADMINISTRATOR',
      pleton: 'Manajemen WHU',
      role: 'SuperAdmin',
      assignedAirports: ['*'],
      isActive: true,
      mustChangePassword: false,
      mfaEnrolled: false,
      securityStamp: String(decoded.auth_time || decoded.iat || 'fb'),
      passwordHash: '',
      passwordSalt: '',
      failedLoginAttempts: 0,
      lockoutUntil: null,
      createdAt: nowIso,
      lastLoginAt: nowIso,
      lastPasswordChangedAt: nowIso
    };
    allowlistCache.set(cacheKey, {
      expiresAt: Date.now() + ALLOWLIST_CACHE_TTL_MS,
      user: adminAccount,
      isTestAccount: false
    });
    return { user: adminAccount, isTestAccount: false };
  }

  const entry = await fetchAllowlistEntryFromFirestore(emailLower, idToken);
  if (entry === 'NOT_FOUND' || !entry) {
    const reason =
      'Akun Anda belum terdaftar dalam daftar izin (allowlist) Administrator WHU. Hubungi Administrator untuk mendaftarkan email Anda.';
    allowlistCache.set(cacheKey, {
      expiresAt: Date.now() + 10_000,
      user: null,
      isTestAccount: false,
      reason
    });
    return { user: null, isTestAccount: false, reason };
  }

  if (entry === 'ERROR') {
    return {
      user: null,
      isTestAccount: false,
      reason: 'Gagal memverifikasi daftar izin pengguna. Periksa koneksi jaringan Anda dan coba lagi.'
    };
  }

  if (!entry.isActive) {
    const reason =
      'Akun Anda sedang dinonaktifkan oleh Administrator WHU. Hubungi Administrator untuk mengaktifkan kembali.';
    allowlistCache.set(cacheKey, {
      expiresAt: Date.now() + 15_000,
      user: null,
      isTestAccount: entry.isTestAccount,
      reason
    });
    return { user: null, isTestAccount: entry.isTestAccount, reason };
  }

  const resolvedUser: UserAccount = {
    id: decoded.uid,
    email: entry.email,
    username: entry.nip || entry.email.split('@')[0],
    fullName: entry.fullName || (decoded.name as string) || entry.email,
    nip: entry.nip,
    jabatan: entry.jabatan,
    pleton: entry.pleton,
    role: entry.role,
    assignedAirports: entry.assignedAirports,
    isActive: true,
    mustChangePassword: false,
    mfaEnrolled: false,
    securityStamp: String(decoded.auth_time || decoded.iat || 'fb'),
    passwordHash: '',
    passwordSalt: '',
    failedLoginAttempts: 0,
    lockoutUntil: null,
    createdAt: nowIso,
    lastLoginAt: nowIso,
    lastPasswordChangedAt: nowIso
  };

  allowlistCache.set(cacheKey, {
    expiresAt: Date.now() + ALLOWLIST_CACHE_TTL_MS,
    user: resolvedUser,
    isTestAccount: entry.isTestAccount
  });

  return { user: resolvedUser, isTestAccount: entry.isTestAccount };
}

// In-memory rate limiting map: ip:path -> { count, resetTime }
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();

export function rateLimit(maxRequests = 10, windowMs = 60 * 1000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown-ip';
    const key = `${ip}:${req.path}`;
    const now = Date.now();

    const record = rateLimitMap.get(key);
    if (!record || now > record.resetTime) {
      rateLimitMap.set(key, { count: 1, resetTime: now + windowMs });
      return next();
    }

    if (record.count >= maxRequests) {
      securityDb.appendAuditLog({
        actorUserId: 'RATE_LIMIT_EXCEEDED',
        actorEmail: 'unknown',
        actorIp: ip,
        userAgent: req.headers['user-agent'] || 'unknown',
        action: 'RATE_LIMIT_BLOCKED',
        entityType: 'Endpoint',
        entityId: req.path,
        airportId: 'GLOBAL',
        result: 'DENIED'
      });
      return res.status(429).json({
        errorCode: 'API_RATE_LIMIT',
        error: 'Terlalu banyak percobaan. Silakan coba lagi dalam beberapa menit.',
        retryAfterSeconds: Math.ceil((record.resetTime - now) / 1000)
      });
    }

    record.count++;
    next();
  };
}

// ==========================================
// PER-USER AI QUOTA TRACKING & ENFORCEMENT
// ==========================================
interface AiUsageBucket {
  hourlyCount: number;
  hourlyResetAt: number;
  dailyCount: number;
  dailyResetAt: number;
}

const aiQuotaMap = new Map<string, AiUsageBucket>();
export const AI_HOURLY_LIMIT = Math.max(1, Number(process.env.AI_HOURLY_LIMIT || 15));
export const AI_DAILY_LIMIT = Math.max(1, Number(process.env.AI_DAILY_LIMIT || 50));

function getOrResetBucket(userId: string): AiUsageBucket {
  const now = Date.now();
  let bucket = aiQuotaMap.get(userId);
  if (!bucket) {
    bucket = {
      hourlyCount: 0,
      hourlyResetAt: now + 60 * 60 * 1000,
      dailyCount: 0,
      dailyResetAt: now + 24 * 60 * 60 * 1000
    };
    aiQuotaMap.set(userId, bucket);
    return bucket;
  }
  if (now >= bucket.hourlyResetAt) {
    bucket.hourlyCount = 0;
    bucket.hourlyResetAt = now + 60 * 60 * 1000;
  }
  if (now >= bucket.dailyResetAt) {
    bucket.dailyCount = 0;
    bucket.dailyResetAt = now + 24 * 60 * 60 * 1000;
  }
  return bucket;
}

export function getAiQuotaStatus(userId: string) {
  const bucket = getOrResetBucket(userId);
  return {
    usedHourly: bucket.hourlyCount,
    hourlyLimit: AI_HOURLY_LIMIT,
    remainingHourly: Math.max(0, AI_HOURLY_LIMIT - bucket.hourlyCount),
    usedDaily: bucket.dailyCount,
    dailyLimit: AI_DAILY_LIMIT,
    remainingDaily: Math.max(0, AI_DAILY_LIMIT - bucket.dailyCount),
    hourlyResetAt: new Date(bucket.hourlyResetAt).toISOString(),
    dailyResetAt: new Date(bucket.dailyResetAt).toISOString()
  };
}

export function checkAiQuotaMiddleware(
  hourlyLimitOverride?: number,
  dailyLimitOverride?: number
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        errorCode: 'AUTH_NOT_AUTHENTICATED',
        error: 'Autentikasi Diperlukan',
        message: 'Silakan masuk terlebih dahulu untuk menggunakan fitur analisis AI.'
      });
    }

    const hLimit = hourlyLimitOverride ?? AI_HOURLY_LIMIT;
    const dLimit = dailyLimitOverride ?? AI_DAILY_LIMIT;
    const bucket = getOrResetBucket(req.user.id);
    const now = Date.now();

    if (bucket.hourlyCount >= hLimit) {
      const retrySec = Math.max(1, Math.ceil((bucket.hourlyResetAt - now) / 1000));
      const retryMin = Math.ceil(retrySec / 60);
      securityDb.appendAuditLog({
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        actorIp: req.ip || 'unknown',
        userAgent: req.headers['user-agent'] || 'unknown',
        action: 'AI_HOURLY_QUOTA_EXCEEDED',
        entityType: 'GeminiAPI',
        entityId: req.path,
        beforeValues: { hourlyCount: bucket.hourlyCount, hourlyLimit: hLimit },
        result: 'DENIED'
      });
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({
        errorCode: 'AI_HOURLY_QUOTA_EXCEEDED',
        errorParams: { limit: hLimit, minutes: retryMin },
        error: 'Batas Pemakaian AI Per Jam Tercapai',
        message: `Penggunaan AI Anda mencapai batas ${hLimit} permintaan/jam (${bucket.hourlyCount}/${hLimit}). Silakan coba lagi dalam ${retryMin} menit.`,
        retryAfterSeconds: retrySec,
        quota: getAiQuotaStatus(req.user.id)
      });
    }

    if (bucket.dailyCount >= dLimit) {
      const retrySec = Math.max(1, Math.ceil((bucket.dailyResetAt - now) / 1000));
      securityDb.appendAuditLog({
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        actorIp: req.ip || 'unknown',
        userAgent: req.headers['user-agent'] || 'unknown',
        action: 'AI_DAILY_QUOTA_EXCEEDED',
        entityType: 'GeminiAPI',
        entityId: req.path,
        beforeValues: { dailyCount: bucket.dailyCount, dailyLimit: dLimit },
        result: 'DENIED'
      });
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({
        errorCode: 'AI_DAILY_QUOTA_EXCEEDED',
        errorParams: { limit: dLimit },
        error: 'Kuota Harian AI Tercapai',
        message: `Batas pemakaian AI harian Anda (${dLimit} permintaan/hari) telah tercapai. Kuota akan direset otomatis besok.`,
        retryAfterSeconds: retrySec,
        quota: getAiQuotaStatus(req.user.id)
      });
    }

    bucket.hourlyCount += 1;
    bucket.dailyCount += 1;

    res.setHeader('X-AI-Quota-Remaining-Hourly', String(Math.max(0, hLimit - bucket.hourlyCount)));
    res.setHeader('X-AI-Quota-Remaining-Daily', String(Math.max(0, dLimit - bucket.dailyCount)));
    next();
  };
}

/**
 * Session & Token verification middleware.
 * Validates Firebase ID tokens (primary production mechanism) and resolves allowlist roles.
 */
export async function authenticate(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
) {
  let token = '';

  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7).trim();
  } else if (req.headers['x-session-token']) {
    token = String(req.headers['x-session-token']).trim();
  }

  if (!token) {
    return next(); // unauthenticated, proceed so requireAuth returns 401 on protected routes
  }

  // 1. Firebase ID Token (3-segment JWT)
  if (token.split('.').length === 3) {
    try {
      const decoded = await Promise.race([
        getFirebaseAdminAuth().verifyIdToken(token),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('AUTH_VERIFY_TIMEOUT')), 6000)
        )
      ]);
      const resolved = await resolveFirebaseAllowlistUser(decoded, token);
      if (!resolved.user) {
        req.authFailureStatus = 403;
        req.authFailureCode = 'AUTH_FORBIDDEN';
        req.authFailureReason = resolved.reason || 'Akses ditolak: akun tidak memiliki izin.';
        return next();
      }
      req.user = resolved.user;
      req.sessionToken = token;
      req.authMethod = 'firebase';
      req.isTestAccount = resolved.isTestAccount;
      return next();
    } catch (err: any) {
      const code = err?.code || '';
      req.authFailureStatus = 401;
      req.authFailureCode = 'AUTH_SESSION_EXPIRED';
      if (code === 'auth/id-token-expired') {
        req.authFailureReason = 'Sesi Anda telah kedaluwarsa. Silakan masuk kembali.';
      } else {
        req.authFailureReason = 'Token sesi tidak valid. Silakan masuk kembali.';
      }
      return next();
    }
  }

  // 2. Legacy in-process session tokens are only permitted when explicitly enabled for automated tests
  if (token.startsWith('sess-') && process.env.ALLOW_LEGACY_SESSION_AUTH === 'true') {
    const session = securityDb.getSession(token);
    if (!session) {
      return next();
    }
    const user = securityDb.getUserById(session.userId);
    if (!user || !user.isActive) {
      securityDb.deleteSession(token);
      return next();
    }
    if (user.securityStamp !== session.securityStamp) {
      securityDb.deleteSession(token);
      return next();
    }
    req.user = user;
    req.sessionToken = token;
    req.userSession = session;
    req.authMethod = 'legacy';
    return next();
  }

  req.authFailureStatus = 401;
  req.authFailureCode = 'AUTH_SESSION_EXPIRED';
  req.authFailureReason = 'Sesi Anda tidak valid atau telah berakhir. Silakan login kembali.';
  return next();
}

/**
 * Global fallback: Deny unauthenticated access
 */
export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    const status = req.authFailureStatus || 401;
    const errorCode = req.authFailureCode || (status === 403 ? 'AUTH_FORBIDDEN' : 'AUTH_NOT_AUTHENTICATED');
    return res.status(status).json({
      errorCode,
      error: status === 403 ? 'Akses Ditolak' : 'Autentikasi Diperlukan',
      message:
        req.authFailureReason ||
        'Sesi Anda tidak valid atau telah berakhir. Silakan login kembali.'
    });
  }
  next();
}

/**
 * Require user to hold one of the explicitly listed RBAC roles
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        errorCode: 'AUTH_NOT_AUTHENTICATED',
        error: 'Autentikasi Diperlukan',
        message: 'Silakan login terlebih dahulu.'
      });
    }
    if (!allowedRoles.includes(req.user.role)) {
      securityDb.appendAuditLog({
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        actorIp: req.ip || 'unknown',
        userAgent: req.headers['user-agent'] || 'unknown',
        action: 'ROLE_AUTHORIZATION_DENIED',
        entityType: 'Endpoint',
        entityId: req.path,
        beforeValues: { requiredRoles: allowedRoles, userRole: req.user.role },
        result: 'DENIED'
      });
      return res.status(403).json({
        errorCode: 'AUTH_ROLE_INSUFFICIENT',
        error: 'Akses Ditolak (403 Forbidden)',
        message: `Peran Anda tidak memiliki kewenangan untuk mengakses tindakan ini.`
      });
    }
    next();
  };
}

/**
 * Permission-based policy authorization middleware.
 * Example: requirePermission('Users.Manage')
 */
export function requirePermission(permission: Permission) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        errorCode: 'AUTH_NOT_AUTHENTICATED',
        error: 'Autentikasi Diperlukan',
        message: 'Silakan login terlebih dahulu.'
      });
    }

    if (!hasPermission(req.user.role, permission)) {
      securityDb.appendAuditLog({
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        actorIp: req.ip || 'unknown',
        userAgent: req.headers['user-agent'] || 'unknown',
        action: 'AUTHORIZATION_DENIED',
        entityType: 'Permission',
        entityId: permission,
        beforeValues: { requiredPermission: permission, userRole: req.user.role },
        result: 'DENIED'
      });

      return res.status(403).json({
        errorCode: 'AUTH_FORBIDDEN',
        error: 'Akses Ditolak (403 Forbidden)',
        message: `Peran Anda (${req.user.role}) tidak memiliki izin kebijakan '${permission}'. Hubungi Administrator bandara.`
      });
    }

    next();
  };
}

/**
 * Enforce airport scoping on the server in every query/action
 */
export function requireAirportScope(airportParamKey = 'airportId') {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        errorCode: 'AUTH_NOT_AUTHENTICATED',
        error: 'Autentikasi Diperlukan',
        message: 'Silakan login terlebih dahulu.'
      });
    }

    if (req.user.role === 'SuperAdmin' || req.user.assignedAirports.includes('*')) {
      return next();
    }

    const targetAirport = (
      req.params[airportParamKey] ||
      req.query[airportParamKey] ||
      req.body?.[airportParamKey] ||
      req.headers['x-airport-id'] ||
      'WIII'
    )
      .toString()
      .toUpperCase();

    const allowed = req.user.assignedAirports.map((a) => a.toUpperCase());

    if (!allowed.includes(targetAirport)) {
      securityDb.appendAuditLog({
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        actorIp: req.ip || 'unknown',
        userAgent: req.headers['user-agent'] || 'unknown',
        action: 'AIRPORT_SCOPE_VIOLATION_DENIED',
        entityType: 'Airport',
        entityId: targetAirport,
        airportId: targetAirport,
        beforeValues: { userAirports: req.user.assignedAirports, attemptedAirport: targetAirport },
        result: 'DENIED'
      });

      return res.status(403).json({
        errorCode: 'AIRPORT_SCOPE_DENIED',
        errorParams: { airportId: targetAirport },
        error: 'Akses Bandara Terbatas (403 Forbidden)',
        message: `Akun Anda hanya memiliki hak akses untuk bandara [${req.user.assignedAirports.join(', ')}]. Akses ke bandara ${targetAirport} ditolak.`
      });
    }

    next();
  };
}
