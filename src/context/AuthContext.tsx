import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import {
  User as FirebaseUser,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  sendPasswordResetEmail,
  sendEmailVerification
} from 'firebase/auth';
import { auth, BOOTSTRAP_ADMIN_EMAIL, DEFAULT_AIRPORT_ID } from '../lib/firebase';
import { UserRole, Permission, AllowlistUserEntry } from '../types/security';
import { clearOperationalLocalCache, getAllowlistProfileByEmail } from '../services/firestoreService';
import { recordAuditEvent } from '../services/auditService';

export interface AuthUser {
  id: string;
  username?: string;
  email: string;
  fullName: string;
  nip?: string;
  jabatan?: string;
  pleton?: string;
  role: UserRole;
  assignedAirports: string[];
  permissions: Permission[];
  mustChangePassword: boolean;
  mfaEnrolled: boolean;
  isMfaMandatory: boolean;
  isTestAccount: boolean;
  authMethod: 'firebase';
}

export interface AuthContextType {
  currentUser: AuthUser | null;
  user: AuthUser | null;
  sessionToken: string | null;
  isAuthLoading: boolean;
  isAuthenticated: boolean;
  isSuperAdmin: boolean;
  isAirportAdmin: boolean;
  isSupervisor: boolean;
  isPetugas: boolean;
  isAdmin: boolean;
  activeSuperAdmins: number;
  activeSuperAdminCount: number;
  superAdminWarning: string | null;
  pendingVerificationEmail: string | null;
  authBannerMessage: string | null;
  clearAuthBanner: () => void;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  reloadEmailVerification: () => Promise<boolean>;
  logout: (reason?: string) => Promise<void>;
  hasPerm: (permission: Permission) => boolean;
  hasPermission: (permission: Permission) => boolean;
  isScopedToAirport: (airportId: string) => boolean;
  refreshCurrentUser: () => Promise<void>;
  refreshUser: () => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
}

const ROLE_PERMISSIONS_CLIENT: Record<UserRole, Permission[]> = {
  SuperAdmin: [
    'Users.View', 'Users.Manage', 'Roles.Manage', 'SuperAdmin.Promote', 'SuperAdmin.Approve',
    'Airports.Manage', 'RiskRules.View', 'RiskRules.Edit',
    'Strikes.View', 'Strikes.Create', 'Strikes.Edit', 'Strikes.Delete',
    'Occurrences.View', 'Occurrences.Create', 'Occurrences.Edit', 'Occurrences.Delete',
    'Patrols.View', 'Patrols.Create', 'Patrols.Edit', 'Patrols.Delete',
    'Corrections.Request', 'Corrections.Approve', 'Corrections.Reject',
    'AuditLogs.View', 'AuditLogs.Verify'
  ],
  AirportAdmin: [
    'Users.View', 'Users.Manage', 'Roles.Manage',
    'Airports.Manage', 'RiskRules.View', 'RiskRules.Edit',
    'Strikes.View', 'Strikes.Create', 'Strikes.Edit', 'Strikes.Delete',
    'Occurrences.View', 'Occurrences.Create', 'Occurrences.Edit', 'Occurrences.Delete',
    'Patrols.View', 'Patrols.Create', 'Patrols.Edit', 'Patrols.Delete',
    'Corrections.Request', 'Corrections.Approve', 'Corrections.Reject',
    'AuditLogs.View'
  ],
  DataReviewer: [
    'RiskRules.View',
    'Strikes.View', 'Strikes.Edit',
    'Occurrences.View', 'Occurrences.Edit',
    'Patrols.View', 'Patrols.Edit',
    'Corrections.Request', 'Corrections.Approve', 'Corrections.Reject'
  ],
  WildlifeOfficer: [
    'RiskRules.View',
    'Strikes.View', 'Strikes.Create', 'Strikes.Edit',
    'Occurrences.View', 'Occurrences.Create', 'Occurrences.Edit',
    'Patrols.View', 'Patrols.Create', 'Patrols.Edit',
    'Corrections.Request'
  ],
  Viewer: [
    'RiskRules.View',
    'Strikes.View',
    'Occurrences.View',
    'Patrols.View'
  ]
};

const IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes automatic session timeout

function inferTestAccountFlag(emailLower: string, allowlistFlag?: boolean): boolean {
  if (allowlistFlag) return true;
  return (
    emailLower.startsWith('uji.') ||
    emailLower.startsWith('test.') ||
    emailLower.includes('+uji@') ||
    emailLower.includes('.uji@')
  );
}

function mapFirebaseErrorMessage(err: any): string {
  const code = String(err?.code || '');
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email atau kata sandi salah. Pastikan akun Anda sudah terdaftar oleh Administrator.';
    case 'auth/invalid-email':
      return 'Format alamat email tidak valid.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan login gagal. Silakan tunggu beberapa menit lalu coba lagi.';
    case 'auth/popup-closed-by-user':
      return 'Jendela login Google ditutup sebelum proses selesai.';
    case 'auth/popup-blocked':
      return 'Popup login diblokir oleh browser. Izinkan popup untuk situs ini lalu coba lagi.';
    case 'auth/network-request-failed':
      return 'Tidak ada koneksi internet. Periksa sinyal Anda lalu coba lagi.';
    case 'auth/user-disabled':
      return 'Akun ini telah dinonaktifkan. Hubungi Administrator WHU.';
    case 'auth/unauthorized-domain':
      return `Domain ${typeof window !== 'undefined' ? window.location.hostname : 'ini'} belum ditambahkan ke Authorized Domains di Firebase Console (Authentication -> Settings).`;
    case 'auth/operation-not-allowed':
      return 'Metode login Email/Kata Sandi belum diaktifkan di Firebase Console (Authentication -> Sign-in method).';
    default:
      return err?.message || 'Gagal melakukan autentikasi. Silakan coba lagi.';
  }
}

const LOGIN_ALIAS_STORAGE_KEY = 'whu_login_aliases_v1';

function normalizeAliasKey(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

export function saveLocalLoginAliases(
  entries: Array<{ email: string; nip?: string; fullName?: string; username?: string; isActive?: boolean }>
): void {
  try {
    const existingRaw = localStorage.getItem(LOGIN_ALIAS_STORAGE_KEY);
    const map: Record<string, string> = existingRaw ? JSON.parse(existingRaw) : {};
    for (const item of entries) {
      if (!item || !item.email || !item.email.includes('@')) continue;
      if (item.isActive === false) continue;
      const email = item.email.trim().toLowerCase();
      const localPart = email.split('@')[0];
      if (localPart) map[localPart] = email;
      if (item.username) map[normalizeAliasKey(item.username)] = email;
      if (item.nip) map[normalizeAliasKey(item.nip)] = email;
      if (item.fullName) {
        const cleanName = item.fullName.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        if (cleanName.length >= 3) map[cleanName] = email;
      }
    }
    localStorage.setItem(LOGIN_ALIAS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function lookupLocalLoginAlias(identifier: string): string | null {
  const key = normalizeAliasKey(identifier);
  if (!key) return null;
  if (key.includes('@')) return key;
  try {
    const raw = localStorage.getItem(LOGIN_ALIAS_STORAGE_KEY);
    if (raw) {
      const map = JSON.parse(raw) as Record<string, string>;
      if (map[key]) return map[key];
      const cleanName = key.replace(/[^a-z0-9]+/g, ' ').trim();
      if (cleanName && map[cleanName]) return map[cleanName];
    }
  } catch {
    // ignore
  }
  // Built-in fallback for Bootstrap Admin NIK / username
  if (key === '20243777' || key === 'riowijayanto1991' || key === 'rio wijayanto') {
    return BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
  }
  return null;
}

async function resolveIdentifierToEmail(rawInput: string): Promise<string> {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    throw new Error('Harap masukkan NIK, username, atau email terdaftar Anda.');
  }
  if (trimmed.includes('@')) {
    return trimmed.toLowerCase();
  }

  try {
    const res = await fetch('/api/auth/resolve-identifier', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: trimmed })
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.email) {
        return String(data.email).trim().toLowerCase();
      }
    }
  } catch {
    // Offline or server unreachable — fall through to local device alias cache
  }

  const localMatch = lookupLocalLoginAlias(trimmed);
  if (localMatch) {
    return localMatch;
  }

  throw new Error(
    'NIK atau username belum ditemukan. Untuk login pertama kali di perangkat baru, masuk dengan alamat Email terdaftar Anda atau minta Admin menyinkronkan daftar pengguna.'
  );
}

function isSameAuthUser(a: AuthUser | null, b: AuthUser | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.email === b.email &&
    a.fullName === b.fullName &&
    a.nip === b.nip &&
    a.jabatan === b.jabatan &&
    a.pleton === b.pleton &&
    a.role === b.role &&
    a.isTestAccount === b.isTestAccount &&
    a.assignedAirports.join(',') === b.assignedAirports.join(',')
  );
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);
  const [authBannerMessage, setAuthBannerMessage] = useState<string | null>(null);
  const [activeSuperAdmins, setActiveSuperAdmins] = useState<number>(1);
  const [superAdminWarning, setSuperAdminWarning] = useState<string | null>(null);

  const currentUserRef = useRef<AuthUser | null>(null);
  const sessionTokenRef = useRef<string | null>(null);
  const initialAuthResolvedRef = useRef<boolean>(false);
  const lastActivityRef = useRef<number>(Date.now());
  const loggedLoginUidRef = useRef<string | null>(null);
  const syncedMetaUidRef = useRef<string | null>(null);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  useEffect(() => {
    sessionTokenRef.current = sessionToken;
  }, [sessionToken]);

  const clearAuthBanner = useCallback(() => setAuthBannerMessage(null), []);

  const performFullSignOut = useCallback(async (bannerMsg?: string, auditAction?: string) => {
    const prevUser = currentUserRef.current;
    if (auditAction && auth.currentUser) {
      await recordAuditEvent({
        action: auditAction,
        entityType: 'SESSION',
        entityId: auth.currentUser.uid,
        actorRole: prevUser?.role || 'UNKNOWN',
        details: bannerMsg || 'User signed out',
        result: 'SUCCESS'
      });
    }
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    clearOperationalLocalCache();
    loggedLoginUidRef.current = null;
    syncedMetaUidRef.current = null;
    currentUserRef.current = null;
    sessionTokenRef.current = null;
    setCurrentUser(null);
    setSessionToken(null);
    setPendingVerificationEmail(null);
    if (bannerMsg) {
      setAuthBannerMessage(bannerMsg);
    }
  }, []);

  const resolveAllowlistedUser = useCallback(async (fbUser: FirebaseUser): Promise<AuthUser | null> => {
    const emailLower = (fbUser.email || '').trim().toLowerCase();
    if (!emailLower) {
      await performFullSignOut('Akun tidak memiliki alamat email yang valid.');
      return null;
    }

    if (!fbUser.emailVerified) {
      setPendingVerificationEmail(emailLower);
      currentUserRef.current = null;
      sessionTokenRef.current = null;
      setCurrentUser(null);
      setSessionToken(null);
      return null;
    }

    setPendingVerificationEmail(null);

    const isBootstrapAdmin = emailLower === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
    let allowEntry: AllowlistUserEntry | null = null;

    try {
      allowEntry = await getAllowlistProfileByEmail(emailLower);
    } catch (err: any) {
      if (!isBootstrapAdmin) {
        const errMsg = String(err?.message || '').toLowerCase();
        if (errMsg.includes('offline') || errMsg.includes('unavailable')) {
          throw new Error('Tidak ada sinyal untuk memverifikasi izin akun Anda.');
        }
        await performFullSignOut(
          'Akses ditolak. Akun Anda tidak terdaftar pada daftar izin Administrator WHU.'
        );
        return null;
      }
    }

    if (!isBootstrapAdmin && (!allowEntry || !allowEntry.isActive)) {
      await performFullSignOut(
        allowEntry && !allowEntry.isActive
          ? 'Akun Anda sedang dinonaktifkan oleh Administrator WHU.'
          : 'Akses ditolak. Email Anda belum didaftarkan oleh Administrator WHU (pendaftaran mandiri dinonaktifkan).'
      );
      return null;
    }

    const effectiveRole: UserRole = isBootstrapAdmin
      ? 'SuperAdmin'
      : allowEntry!.role;

    const assignedAirports = isBootstrapAdmin
      ? ['*']
      : (allowEntry?.assignedAirports?.length ? allowEntry.assignedAirports : [DEFAULT_AIRPORT_ID]);

    const resolved: AuthUser = {
      id: fbUser.uid,
      username: emailLower.split('@')[0],
      email: emailLower,
      fullName: allowEntry?.fullName || fbUser.displayName || (isBootstrapAdmin ? 'Super Administrator WHU' : emailLower),
      nip: allowEntry?.nip || (isBootstrapAdmin ? '20243777' : undefined),
      jabatan: allowEntry?.jabatan || (isBootstrapAdmin ? 'Administrator Utama Sistem WHU' : undefined),
      pleton: allowEntry?.pleton,
      role: effectiveRole,
      assignedAirports,
      permissions: ROLE_PERMISSIONS_CLIENT[effectiveRole] || ROLE_PERMISSIONS_CLIENT.WildlifeOfficer,
      mustChangePassword: false,
      mfaEnrolled: false,
      isMfaMandatory: false,
      isTestAccount: inferTestAccountFlag(emailLower, allowEntry?.isTestAccount),
      authMethod: 'firebase'
    };

    const idToken = await fbUser.getIdToken(false);
    if (sessionTokenRef.current !== idToken) {
      sessionTokenRef.current = idToken;
      setSessionToken(idToken);
    }
    if (!isSameAuthUser(currentUserRef.current, resolved)) {
      currentUserRef.current = resolved;
      setCurrentUser(resolved);
    }
    lastActivityRef.current = Date.now();

    // Persist own NIK/username -> email alias locally for future quick login on this device
    saveLocalLoginAliases([
      {
        email: resolved.email,
        fullName: resolved.fullName,
        nip: resolved.nip,
        username: resolved.username,
        isActive: true
      }
    ]);

    const sessionKey = `${fbUser.uid}:${effectiveRole}`;
    if (loggedLoginUidRef.current !== sessionKey) {
      loggedLoginUidRef.current = sessionKey;
      await recordAuditEvent({
        action: 'LOGIN_SUCCESS',
        entityType: 'SESSION',
        entityId: fbUser.uid,
        actorRole: effectiveRole,
        details: `Login terverifikasi sebagai ${resolved.role}${resolved.isTestAccount ? ' [AKUN UJI]' : ''}`,
        result: 'SUCCESS'
      });
    }

    // Fetch system security summary & register self login alias once per session
    if (syncedMetaUidRef.current !== sessionKey) {
      syncedMetaUidRef.current = sessionKey;
      try {
        const res = await fetch('/api/auth/me', {
          headers: {
            Authorization: `Bearer ${idToken}`,
            'X-Airport-Id': DEFAULT_AIRPORT_ID
          }
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.systemSecurity) {
            setActiveSuperAdmins(data.systemSecurity.activeSuperAdmins ?? 1);
            setSuperAdminWarning(data.systemSecurity.superAdminWarning ?? null);
          }
        }
        await fetch('/api/auth/sync-login-aliases', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
            'X-Airport-Id': DEFAULT_AIRPORT_ID
          },
          body: JSON.stringify({})
        }).catch(() => {});
      } catch {
        // Ignore offline warning
      }
    }

    return resolved;
  }, [performFullSignOut]);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      if (!initialAuthResolvedRef.current) {
        setIsAuthLoading(true);
      }
      try {
        if (!fbUser) {
          clearOperationalLocalCache();
          loggedLoginUidRef.current = null;
          syncedMetaUidRef.current = null;
          currentUserRef.current = null;
          sessionTokenRef.current = null;
          setCurrentUser(null);
          setSessionToken(null);
          setPendingVerificationEmail(null);
        } else {
          await resolveAllowlistedUser(fbUser);
        }
      } catch (err: any) {
        setAuthBannerMessage(err?.message || 'Gagal memverifikasi sesi pengguna.');
        currentUserRef.current = null;
        sessionTokenRef.current = null;
        setCurrentUser(null);
        setSessionToken(null);
      } finally {
        if (active) {
          initialAuthResolvedRef.current = true;
          setIsAuthLoading(false);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [resolveAllowlistedUser]);

  // Listen for session-expired events from apiClient
  useEffect(() => {
    const handleExpired = (e: Event) => {
      const custom = e as CustomEvent<{ message?: string }>;
      void performFullSignOut(
        custom.detail?.message || 'Sesi Anda telah kedaluwarsa. Silakan masuk kembali.',
        'SESSION_EXPIRED'
      );
    };
    window.addEventListener('whu:session-expired', handleExpired);
    return () => window.removeEventListener('whu:session-expired', handleExpired);
  }, [performFullSignOut]);

  // Idle auto-logout (30 minutes) + periodic allowlist revocation check (60s)
  useEffect(() => {
    const activeUid = currentUser?.id;
    if (!activeUid) return;

    const markActivity = () => {
      const now = Date.now();
      if (now - lastActivityRef.current > 10000) {
        lastActivityRef.current = now;
      }
    };

    const events = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, markActivity, { passive: true }));

    const interval = window.setInterval(async () => {
      if (Date.now() - lastActivityRef.current > IDLE_TIMEOUT_MS) {
        await performFullSignOut(
          'Sesi berakhir otomatis karena tidak ada aktivitas selama 30 menit. Silakan login kembali.',
          'SESSION_IDLE_TIMEOUT'
        );
        return;
      }
      if (auth.currentUser && navigator.onLine) {
        try {
          await resolveAllowlistedUser(auth.currentUser);
        } catch {
          // ignore transient network glitches
        }
      }
    }, 60000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActivity));
      window.clearInterval(interval);
    };
  }, [currentUser?.id, performFullSignOut, resolveAllowlistedUser]);

  const signInWithEmail = async (identifierOrEmail: string, password: string) => {
    setAuthBannerMessage(null);
    let resolvedEmail: string;
    try {
      resolvedEmail = await resolveIdentifierToEmail(identifierOrEmail);
    } catch (resolveErr: any) {
      throw new Error(resolveErr?.message || 'NIK, username, atau email tidak dikenali.');
    }

    try {
      const cred = await signInWithEmailAndPassword(auth, resolvedEmail, password);
      if (!cred.user.emailVerified) {
        setPendingVerificationEmail((cred.user.email || resolvedEmail).toLowerCase());
        throw new Error('Email Anda belum diverifikasi. Periksa kotak masuk email Anda atau kirim ulang tautan verifikasi.');
      }
      await resolveAllowlistedUser(cred.user);
    } catch (err: any) {
      throw new Error(mapFirebaseErrorMessage(err));
    }
  };

  const signInWithGoogle = async () => {
    setAuthBannerMessage(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      await resolveAllowlistedUser(cred.user);
    } catch (err: any) {
      throw new Error(mapFirebaseErrorMessage(err));
    }
  };

  const sendPasswordReset = async (identifierOrEmail: string) => {
    let resolvedEmail: string;
    try {
      resolvedEmail = await resolveIdentifierToEmail(identifierOrEmail);
    } catch (resolveErr: any) {
      throw new Error(resolveErr?.message || 'NIK, username, atau email tidak ditemukan.');
    }
    try {
      await sendPasswordResetEmail(auth, resolvedEmail);
    } catch (err: any) {
      throw new Error(mapFirebaseErrorMessage(err));
    }
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) {
      throw new Error('Silakan masuk terlebih dahulu sebelum mengirim ulang email verifikasi.');
    }
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (err: any) {
      throw new Error(mapFirebaseErrorMessage(err));
    }
  };

  const reloadEmailVerification = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    if (auth.currentUser.emailVerified) {
      await resolveAllowlistedUser(auth.currentUser);
      return true;
    }
    return false;
  };

  const logout = async (reason?: string) => {
    await performFullSignOut(reason, 'LOGOUT');
  };

  const refreshCurrentUser = async () => {
    if (auth.currentUser) {
      await resolveAllowlistedUser(auth.currentUser);
    }
  };

  const getIdToken = async (forceRefresh = false) => {
    if (!auth.currentUser) return null;
    try {
      const token = await auth.currentUser.getIdToken(forceRefresh);
      if (sessionTokenRef.current !== token) {
        sessionTokenRef.current = token;
        setSessionToken(token);
      }
      return token;
    } catch {
      return null;
    }
  };

  const hasPerm = (permission: Permission): boolean => {
    if (!currentUser) return false;
    if (currentUser.role === 'SuperAdmin') return true;
    return currentUser.permissions?.includes(permission) || false;
  };

  const isScopedToAirport = (airportId: string): boolean => {
    if (!currentUser) return false;
    if (currentUser.role === 'SuperAdmin' || currentUser.assignedAirports.includes('*')) return true;
    return currentUser.assignedAirports.includes(airportId.toUpperCase());
  };

  const isSuperAdmin = currentUser?.role === 'SuperAdmin';
  const isAirportAdmin = currentUser?.role === 'AirportAdmin';
  const isSupervisor = currentUser?.role === 'DataReviewer';
  const isPetugas = currentUser?.role === 'WildlifeOfficer';
  const isAdmin = isSuperAdmin || isAirportAdmin;

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        user: currentUser,
        sessionToken,
        isAuthLoading,
        isAuthenticated: !!currentUser,
        isSuperAdmin,
        isAirportAdmin,
        isSupervisor,
        isPetugas,
        isAdmin,
        activeSuperAdmins,
        activeSuperAdminCount: activeSuperAdmins,
        superAdminWarning,
        pendingVerificationEmail,
        authBannerMessage,
        clearAuthBanner,
        signInWithEmail,
        signInWithGoogle,
        sendPasswordReset,
        resendVerificationEmail,
        reloadEmailVerification,
        logout,
        hasPerm,
        hasPermission: hasPerm,
        isScopedToAirport,
        refreshCurrentUser,
        refreshUser: refreshCurrentUser,
        getIdToken
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
};
