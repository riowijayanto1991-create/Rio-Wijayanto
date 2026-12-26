import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldCheck,
  Users,
  Lock,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Clock,
  RefreshCw,
  Search,
  X,
  Hash,
  Activity,
  Layers,
  UserPlus,
  Trash2,
  Sparkles,
  FlaskConical,
  KeyRound
} from 'lucide-react';
import { createUserWithEmailAndPassword, getAuth, sendEmailVerification, signOut } from 'firebase/auth';
import { useAuth, saveLocalLoginAliases } from '../context/AuthContext';
import { UserRole, AuditLogEntry, ChainVerificationResult, AllowlistUserEntry } from '../types/security';
import { ZoneConfigAdminPanel } from './ZoneConfigAdminPanel';
import { KkopAdminPanel } from './KkopAdminPanel';
import { ZoneConfigDocument } from '../types/zoneConfig';
import {
  getLocalZoneConfig,
  subscribeToZoneConfig,
  subscribeToAllowlistUsers,
  saveAllowlistUserToFirestore,
  deleteAllowlistUserFromFirestore,
  subscribeToFirestoreAuditLogs
} from '../services/firestoreService';
import { BOOTSTRAP_ADMIN_EMAIL, getSecondaryProvisionerApp } from '../lib/firebase';
import { authFetch } from '../utils/apiClient';
import { recordAuditEvent } from '../services/auditService';
import { fetchGeminiQuota, GeminiQuotaStatus } from '../utils/geminiAiService';
import { getActiveRosterPersonnel, RosterPersonnel } from '../utils/dutyRosterService';

interface SecurityAdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'users' | 'twoperson' | 'audit' | 'system' | 'zones' | 'kkop';
}

const ROLE_LABELS_ID: Record<UserRole, string> = {
  SuperAdmin: 'Administrator Utama',
  AirportAdmin: 'Administrator',
  DataReviewer: 'Supervisor / Danpleton',
  WildlifeOfficer: 'Petugas WHU',
  Viewer: 'Viewer (Baca)'
};

export const SecurityAdminModal: React.FC<SecurityAdminModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'users'
}) => {
  const { currentUser, isSuperAdmin, isAdmin, hasPermission, activeSuperAdmins } = useAuth();

  const [activeTab, setActiveTab] = useState<'users' | 'audit' | 'system' | 'zones' | 'kkop'>(
    initialTab === 'twoperson' ? 'users' : initialTab
  );
  const [zoneConfig, setZoneConfig] = useState<ZoneConfigDocument>(() => getLocalZoneConfig());

  // Allowlist users from Firestore
  const [allowlistUsers, setAllowlistUsers] = useState<AllowlistUserEntry[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [userActionMsg, setUserActionMsg] = useState<string | null>(null);

  // Create/Edit user modal state
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [createEmail, setCreateEmail] = useState('');
  const [createFullName, setCreateFullName] = useState('');
  const [createNip, setCreateNip] = useState('');
  const [createJabatan, setCreateJabatan] = useState('Petugas WHU');
  const [createPleton, setCreatePleton] = useState('Pleton Alpha');
  const [createRole, setCreateRole] = useState<UserRole>('WildlifeOfficer');
  const [createAirports, setCreateAirports] = useState<string>('WIII');
  const [createInitialPassword, setCreateInitialPassword] = useState('');
  const [createIsTestAccount, setCreateIsTestAccount] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Audit Log state (merged Firestore + Server SHA-256 ledger)
  const [firestoreLogs, setFirestoreLogs] = useState<AuditLogEntry[]>([]);
  const [serverLogs, setServerLogs] = useState<AuditLogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [auditActionFilter, setAuditActionFilter] = useState('');
  const [chainResult, setChainResult] = useState<ChainVerificationResult | null>(null);
  const [verifyingChain, setVerifyingChain] = useState(false);

  // Gemini Quota
  const [geminiQuota, setGeminiQuota] = useState<GeminiQuotaStatus | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab === 'twoperson' ? 'users' : initialTab);
    const unsubZones = subscribeToZoneConfig(
      (cfg) => setZoneConfig(cfg),
      undefined,
      hasPermission('Users.Manage') || isAdmin
    );
    return () => unsubZones();
  }, [isOpen, initialTab, isAdmin]);

  // Subscribe to Firestore Allowlist when modal opens on users tab
  useEffect(() => {
    if (!isOpen || !isAdmin) return;
    setLoadingUsers(true);
    const unsub = subscribeToAllowlistUsers(
      (list) => {
        setAllowlistUsers(list);
        setLoadingUsers(false);
        saveLocalLoginAliases(list);
        void authFetch('/api/auth/sync-login-aliases', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ entries: list }),
          skipAuthErrorEvent: true
        }).catch(() => {});
      },
      (err) => {
        setLoadingUsers(false);
        setUserActionMsg(`Error: Gagal memuat daftar izin pengguna (${err.message})`);
      }
    );
    return () => unsub();
  }, [isOpen, isAdmin]);

  // Subscribe to Firestore Audit Logs & Server SHA-256 Audit Logs when audit tab opens
  const fetchServerAuditLogs = async () => {
    setLoadingLogs(true);
    try {
      let url = '/api/audit-logs?limit=150';
      if (auditActionFilter.trim()) {
        url += `&action=${encodeURIComponent(auditActionFilter.trim())}`;
      }
      const res = await authFetch(url, { skipAuthErrorEvent: true });
      if (res.ok && (res.headers.get('content-type') || '').toLowerCase().includes('application/json')) {
        const data = await res.json();
        setServerLogs(data.logs || []);
      }
    } catch {
      // Offline / non-blocking — Firestore logs remain visible
    } finally {
      setLoadingLogs(false);
    }
  };

  const handleVerifyChain = async () => {
    setVerifyingChain(true);
    try {
      const res = await authFetch('/api/audit-logs/verify-chain', { skipAuthErrorEvent: true });
      if (res.ok && (res.headers.get('content-type') || '').toLowerCase().includes('application/json')) {
        const data: ChainVerificationResult = await res.json();
        setChainResult(data);
      }
    } catch {
      setChainResult({
        isValid: false,
        totalEntries: 0,
        verifiedEntries: 0,
        tamperedEntryId: null,
        tamperedIndex: null,
        message: 'Server verifikasi rantai tidak terjangkau saat ini (periksa koneksi internet).',
        verifiedAt: new Date().toISOString()
      });
    } finally {
      setVerifyingChain(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    if (activeTab === 'audit') {
      const unsubLogs = subscribeToFirestoreAuditLogs((items) => setFirestoreLogs(items));
      fetchServerAuditLogs();
      handleVerifyChain();
      return () => unsubLogs();
    }
    if (activeTab === 'system') {
      fetchGeminiQuota().then(setGeminiQuota).catch(() => {});
    }
  }, [isOpen, activeTab]);

  const combinedAuditLogs = useMemo(() => {
    const map = new Map<string, AuditLogEntry>();
    for (const item of serverLogs) map.set(item.id, item);
    for (const item of firestoreLogs) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    const q = auditActionFilter.trim().toLowerCase();
    return Array.from(map.values())
      .filter((item) => {
        if (!q) return true;
        return `${item.action} ${item.actorEmail} ${item.entityType} ${item.entityId}`.toLowerCase().includes(q);
      })
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 150);
  }, [firestoreLogs, serverLogs, auditActionFilter]);

  if (!isOpen) return null;

  const isBootstrapAccount = (email: string) =>
    email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

  const isSelfAccount = (email: string) =>
    email.trim().toLowerCase() === (currentUser?.email || '').trim().toLowerCase();

  const handleCreateUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateLoading(true);
    setCreateError(null);

    const normalizedEmail = createEmail.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      setCreateError('Masukkan alamat email resmi yang valid.');
      setCreateLoading(false);
      return;
    }

    if (createInitialPassword && createInitialPassword.length < 8) {
      setCreateError('Kata sandi awal minimal 8 karakter.');
      setCreateLoading(false);
      return;
    }

    if (createRole === 'SuperAdmin' && !isSuperAdmin) {
      setCreateError('Hanya Administrator Utama (SuperAdmin) yang dapat menetapkan peran SuperAdmin.');
      setCreateLoading(false);
      return;
    }

    try {
      const airports = createAirports
        .split(',')
        .map((a) => a.trim().toUpperCase())
        .filter(Boolean);

      const entry: AllowlistUserEntry = {
        email: normalizedEmail,
        fullName: createFullName.trim() || normalizedEmail,
        role: createRole,
        nip: createNip.trim() || undefined,
        jabatan: createJabatan.trim() || ROLE_LABELS_ID[createRole],
        pleton: createPleton.trim() || undefined,
        assignedAirports: airports.length > 0 ? airports : ['WIII'],
        isActive: true,
        isTestAccount: createIsTestAccount,
        createdAt: new Date().toISOString(),
        createdBy: currentUser?.email || 'Administrator',
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.email || 'Administrator'
      };

      await saveAllowlistUserToFirestore(entry);
      saveLocalLoginAliases([entry]);
      void authFetch('/api/auth/sync-login-aliases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entries: [...allowlistUsers.filter((u) => u.email !== entry.email), entry] }),
        skipAuthErrorEvent: true
      }).catch(() => {});

      let authProvisionMsg = '';
      if (createInitialPassword.trim().length >= 8) {
        try {
          const secApp = getSecondaryProvisionerApp();
          const secAuth = getAuth(secApp);
          const cred = await createUserWithEmailAndPassword(secAuth, normalizedEmail, createInitialPassword.trim());
          await sendEmailVerification(cred.user).catch(() => {});
          await signOut(secAuth).catch(() => {});
          authProvisionMsg = ' Akun login Firebase Email/Password juga berhasil dibuat & email verifikasi dikirim.';
        } catch (authErr: any) {
          const code = String(authErr?.code || '');
          if (code === 'auth/email-already-in-use') {
            authProvisionMsg = ' Email sudah terdaftar di Firebase Auth (daftar izin allowlist diperbarui).';
          } else {
            authProvisionMsg = ` Daftar izin disimpan, namun pembuatan sandi Firebase gagal (${code || authErr?.message}). Pengguna tetap dapat login via Google jika memakai akun Google.`;
          }
        }
      }

      await recordAuditEvent({
        action: 'ALLOWLIST_USER_UPSERT',
        entityType: 'AllowlistUser',
        entityId: normalizedEmail,
        actorRole: currentUser?.role,
        details: `Menambahkan/memperbarui ${normalizedEmail} dengan peran ${createRole}${createIsTestAccount ? ' [AKUN UJI]' : ''}`
      });

      setUserActionMsg(`Pengguna ${entry.fullName} (${normalizedEmail}) berhasil didaftarkan ke Allowlist.${authProvisionMsg}`);
      setShowCreateUser(false);
      setCreateEmail('');
      setCreateFullName('');
      setCreateNip('');
      setCreateInitialPassword('');
      setCreateIsTestAccount(false);
    } catch (err: any) {
      setCreateError(err?.message || 'Gagal menyimpan pengguna ke daftar izin.');
    } finally {
      setCreateLoading(false);
    }
  };

  const handleChangeUserRole = async (target: AllowlistUserEntry, newRole: UserRole) => {
    if (isSelfAccount(target.email)) {
      setUserActionMsg('Error: Anda tidak dapat mengubah peran akun Anda sendiri.');
      return;
    }
    if (isBootstrapAccount(target.email)) {
      setUserActionMsg('Error: Akun Administrator Utama awal dilindungi dan tidak dapat diubah perannya dari panel ini.');
      return;
    }
    if (newRole === 'SuperAdmin' && !isSuperAdmin) {
      setUserActionMsg('Error: Hanya SuperAdmin yang dapat menetapkan peran SuperAdmin.');
      return;
    }

    try {
      await saveAllowlistUserToFirestore({
        ...target,
        role: newRole,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.email || 'Administrator'
      });
      await recordAuditEvent({
        action: 'ALLOWLIST_ROLE_CHANGE',
        entityType: 'AllowlistUser',
        entityId: target.email,
        actorRole: currentUser?.role,
        details: `Peran ${target.email} diubah: ${target.role} -> ${newRole}`
      });
      setUserActionMsg(`Peran ${target.fullName} diperbarui menjadi ${ROLE_LABELS_ID[newRole]} (${newRole}).`);
    } catch (err: any) {
      setUserActionMsg(`Error: ${err?.message || 'Gagal mengubah peran'}`);
    }
  };

  const handleToggleUserStatus = async (target: AllowlistUserEntry) => {
    if (isSelfAccount(target.email)) {
      setUserActionMsg('Error: Anda tidak dapat menonaktifkan akun Anda sendiri.');
      return;
    }
    if (isBootstrapAccount(target.email)) {
      setUserActionMsg('Error: Akun Administrator Utama awal tidak dapat dinonaktifkan.');
      return;
    }

    try {
      const nextActive = !target.isActive;
      await saveAllowlistUserToFirestore({
        ...target,
        isActive: nextActive,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.email || 'Administrator'
      });
      await recordAuditEvent({
        action: 'ALLOWLIST_STATUS_TOGGLE',
        entityType: 'AllowlistUser',
        entityId: target.email,
        actorRole: currentUser?.role,
        details: `Status akun ${target.email} -> ${nextActive ? 'AKTIF' : 'NONAKTIF'}`
      });
      setUserActionMsg(`Status akun ${target.fullName} diubah menjadi ${nextActive ? 'Aktif' : 'Nonaktif'}.`);
    } catch (err: any) {
      setUserActionMsg(`Error: ${err?.message || 'Gagal mengubah status akun'}`);
    }
  };

  const handleToggleTestFlag = async (target: AllowlistUserEntry) => {
    if (isBootstrapAccount(target.email)) return;
    try {
      const nextTest = !target.isTestAccount;
      await saveAllowlistUserToFirestore({
        ...target,
        isTestAccount: nextTest,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.email || 'Administrator'
      });
      await recordAuditEvent({
        action: 'ALLOWLIST_TEST_FLAG',
        entityType: 'AllowlistUser',
        entityId: target.email,
        actorRole: currentUser?.role,
        details: `Penanda akun uji ${target.email} -> ${nextTest ? 'AKUN UJI' : 'PRODUKSI'}`
      });
      setUserActionMsg(`Akun ${target.fullName} ditandai sebagai ${nextTest ? 'AKUN UJI' : 'AKUN PRODUKSI'}.`);
    } catch (err: any) {
      setUserActionMsg(`Error: ${err?.message || 'Gagal mengubah penanda akun uji'}`);
    }
  };

  const handleDeleteUser = async (target: AllowlistUserEntry) => {
    if (isSelfAccount(target.email) || isBootstrapAccount(target.email)) {
      setUserActionMsg('Error: Akun ini tidak dapat dihapus dari daftar izin.');
      return;
    }
    try {
      await deleteAllowlistUserFromFirestore(target.email);
      await recordAuditEvent({
        action: 'ALLOWLIST_USER_DELETE',
        entityType: 'AllowlistUser',
        entityId: target.email,
        actorRole: currentUser?.role,
        details: `Menghapus ${target.email} dari daftar izin allowlist`
      });
      setUserActionMsg(`Pengguna ${target.email} telah dihapus dari daftar izin akses.`);
    } catch (err: any) {
      setUserActionMsg(`Error: ${err?.message || 'Gagal menghapus pengguna'}`);
    }
  };

  const filteredUsers = allowlistUsers.filter((u) => {
    const searchable = `${u.fullName || ''} ${u.email || ''} ${u.nip || ''} ${u.pleton || ''}`.toLowerCase();
    const matchSearch = searchable.includes(userSearch.toLowerCase());
    const matchRole = roleFilter === 'ALL' || u.role === roleFilter;
    return matchSearch && matchRole;
  });

  return (
    <div className="fixed inset-0 z-60 bg-black/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-5xl w-full border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[94vh] overflow-hidden animate-in fade-in zoom-in-95">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30 shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-extrabold text-sm sm:text-lg text-white truncate">
                  Pusat Keamanan, RBAC &amp; Audit Log
                </h3>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                  ALLOWLIST ZERO-TRUST
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5 truncate">
                Daftar Izin Akun Firebase, Kontrol Peran Server-Side, &amp; Log Audit Operasional.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
            title="Tutup panel"
            aria-label="Tutup panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="px-3 sm:px-6 pt-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex flex-wrap gap-1.5 text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`min-h-[44px] px-3 py-2 rounded-t-xl transition border-b-2 flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'users'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white dark:bg-slate-800 shadow-2xs'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Daftar Izin Pengguna ({allowlistUsers.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`min-h-[44px] px-3 py-2 rounded-t-xl transition border-b-2 flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'audit'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white dark:bg-slate-800 shadow-2xs'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Audit Log ({combinedAuditLogs.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('system')}
            className={`min-h-[44px] px-3 py-2 rounded-t-xl transition border-b-2 flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'system'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white dark:bg-slate-800 shadow-2xs'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Activity className="w-4 h-4" />
            <span>Keamanan, AI &amp; Admin Pertama</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('zones')}
            className={`min-h-[44px] px-3 py-2 rounded-t-xl transition border-b-2 flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'zones'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white dark:bg-slate-800 shadow-2xs'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Konfigurasi Zona WOR</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('kkop')}
            className={`min-h-[44px] px-3 py-2 rounded-t-xl transition border-b-2 flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'kkop'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white dark:bg-slate-800 shadow-2xs'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Data &amp; GeoJSON KKOP</span>
          </button>
        </div>

        {/* Tab Body */}
        <div className="p-3.5 sm:p-6 overflow-y-auto flex-1 space-y-4">
          {/* TAB 1: ALLOWLIST USERS & ROLES */}
          {activeTab === 'users' && (
            <div className="space-y-4">
              <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 text-xs text-sky-900 dark:text-sky-100 flex items-start gap-2.5">
                <KeyRound className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Pendaftaran Bebas Dinonaktifkan (Strict Allowlist)</p>
                  <p className="text-[11px] text-sky-800/90 dark:text-sky-200/80 mt-0.5">
                    Hanya email yang terdaftar &amp; berstatus <strong>Aktif</strong> di tabel ini (plus akun Administrator Utama awal <span className="font-mono font-bold">{BOOTSTRAP_ADMIN_EMAIL}</span>) yang dapat mengakses sistem. Pengguna tidak dapat mengubah perannya sendiri (dikunci di Firestore Security Rules).
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Cari nama, email, NIP, pleton..."
                      className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-base sm:text-xs bg-white dark:bg-slate-800"
                    />
                  </div>

                  <select
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value)}
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-base sm:text-xs bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                  >
                    <option value="ALL">Semua Peran</option>
                    <option value="SuperAdmin">Administrator Utama</option>
                    <option value="AirportAdmin">Administrator</option>
                    <option value="DataReviewer">Supervisor / Danpleton</option>
                    <option value="WildlifeOfficer">Petugas WHU</option>
                    <option value="Viewer">Viewer</option>
                  </select>
                </div>

                {hasPermission('Users.Manage') && (
                  <button
                    type="button"
                    onClick={() => {
                      setCreateError(null);
                      setShowCreateUser(true);
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Daftarkan Akun Baru</span>
                  </button>
                )}
              </div>

              {userActionMsg && (
                <div
                  className={`p-3 rounded-xl text-xs border flex items-center justify-between gap-2 ${
                    userActionMsg.startsWith('Error:')
                      ? 'bg-rose-50 border-rose-200 text-rose-700'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  }`}
                >
                  <span>{userActionMsg}</span>
                  <button
                    type="button"
                    onClick={() => setUserActionMsg(null)}
                    className="text-xs font-bold px-2 py-1 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* Users Table */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-2xs">
                <table className="w-full text-left text-xs divide-y divide-slate-200 dark:divide-slate-800 min-w-[680px]">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3">Personel &amp; Email</th>
                      <th className="py-2.5 px-3">Peran Akses</th>
                      <th className="py-2.5 px-3">Unit / Bandara</th>
                      <th className="py-2.5 px-3">Jenis &amp; Status</th>
                      <th className="py-2.5 px-3 text-right">Kontrol Admin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 bg-white dark:bg-slate-900">
                    {loadingUsers ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400">
                          Memuat daftar izin dari Firestore...
                        </td>
                      </tr>
                    ) : filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400">
                          Belum ada akun terdaftar pada daftar izin sesuai filter ini. Klik "Daftarkan Akun Baru" untuk menambahkan petugas atau supervisor.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((u) => {
                        const isSelf = isSelfAccount(u.email);
                        const isBoot = isBootstrapAccount(u.email);
                        const protectedUser = isSelf || isBoot;

                        return (
                          <tr key={u.email} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-3">
                              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                                <span>{u.fullName}</span>
                                {u.nip && (
                                  <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                    NIP {u.nip}
                                  </span>
                                )}
                                {isSelf && (
                                  <span className="px-1.5 py-0.2 rounded text-[9.5px] font-mono bg-blue-100 text-blue-800">
                                    Anda
                                  </span>
                                )}
                                {isBoot && (
                                  <span className="px-1.5 py-0.2 rounded text-[9.5px] font-mono bg-purple-100 text-purple-800">
                                    Bootstrap
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-sky-700 dark:text-sky-400 font-mono mt-0.5">
                                {u.email}
                              </div>
                            </td>

                            <td className="py-2.5 px-3">
                              <select
                                value={u.role}
                                disabled={protectedUser || (u.role === 'SuperAdmin' && !isSuperAdmin)}
                                onChange={(e) => handleChangeUserRole(u, e.target.value as UserRole)}
                                className="min-h-[36px] px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold disabled:opacity-60"
                              >
                                <option value="WildlifeOfficer">Petugas WHU</option>
                                <option value="DataReviewer">Supervisor / Danpleton</option>
                                <option value="AirportAdmin">Administrator</option>
                                {isSuperAdmin && <option value="SuperAdmin">Administrator Utama</option>}
                                <option value="Viewer">Viewer</option>
                              </select>
                            </td>

                            <td className="py-2.5 px-3">
                              <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 font-semibold">
                                {(u.assignedAirports || ['WIII']).join(', ')}
                              </div>
                              {u.pleton && (
                                <div className="text-[10px] text-slate-500">{u.pleton}</div>
                              )}
                            </td>

                            <td className="py-2.5 px-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                    u.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                                  }`}
                                >
                                  {u.isActive ? 'Aktif' : 'Nonaktif'}
                                </span>
                                {u.isTestAccount && (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 flex items-center gap-1">
                                    <FlaskConical className="w-3 h-3" />
                                    AKUN UJI
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-2.5 px-3 text-right">
                              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                {!protectedUser && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleTestFlag(u)}
                                      className="px-2 py-1.5 rounded border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[10px] font-bold cursor-pointer"
                                      title="Tandai / batalkan sebagai Akun Uji"
                                    >
                                      {u.isTestAccount ? 'Set Produksi' : 'Set Uji'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleUserStatus(u)}
                                      className={`px-2 py-1.5 rounded text-[10px] font-bold border cursor-pointer ${
                                        u.isActive
                                          ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
                                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                                      }`}
                                    >
                                      {u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteUser(u)}
                                      className="p-1.5 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                                      title="Hapus dari daftar izin"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                                {protectedUser && (
                                  <span className="text-[10px] text-slate-400 italic">Dilindungi</span>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: AUDIT LOG */}
          {activeTab === 'audit' && (
            <div className="space-y-4">
              <div
                className={`p-4 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                  chainResult?.isValid
                    ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-950 dark:text-emerald-100'
                    : 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-100'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-xl ${chainResult?.isValid ? 'bg-emerald-600 text-white' : 'bg-amber-600 text-white'}`}>
                    <Hash className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm flex items-center gap-2 flex-wrap">
                      <span>Log Audit Sistem &amp; Integritas SHA-256</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                          chainResult?.isValid ? 'bg-emerald-200 text-emerald-800' : 'bg-amber-200 text-amber-900'
                        }`}
                      >
                        {chainResult?.isValid ? 'VERIFIED INTACT' : 'CHECK PENDING'}
                      </span>
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      {chainResult?.message || 'Mencatat siapa, kapan, dan tindakan penting di Firestore & server ledger.'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    fetchServerAuditLogs();
                    handleVerifyChain();
                  }}
                  disabled={verifyingChain || loadingLogs}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${verifyingChain || loadingLogs ? 'animate-spin' : ''}`} />
                  <span>Segarkan &amp; Verifikasi</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="text"
                  value={auditActionFilter}
                  onChange={(e) => setAuditActionFilter(e.target.value)}
                  placeholder="Filter aksi, email, atau dokumen..."
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-base sm:text-xs bg-white dark:bg-slate-800 w-full sm:w-72"
                />
                <span className="text-[11px] text-slate-400 font-mono">
                  Menampilkan {combinedAuditLogs.length} Entri Terbaru
                </span>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-2xs">
                <table className="w-full text-left text-xs divide-y divide-slate-200 dark:divide-slate-800 min-w-[640px]">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    <tr>
                      <th className="py-2 px-3">Waktu</th>
                      <th className="py-2 px-3">Aktor</th>
                      <th className="py-2 px-3">Tindakan</th>
                      <th className="py-2 px-3">Entitas</th>
                      <th className="py-2 px-3">Hasil</th>
                      <th className="py-2 px-3">Hash / Jejak</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-mono text-[11px] bg-white dark:bg-slate-900">
                    {combinedAuditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {new Date(log.timestamp).toLocaleString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </td>
                        <td className="py-2 px-3 font-sans">
                          <div className="font-bold text-slate-900 dark:text-white text-xs">{log.actorEmail}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{log.actorIp}</div>
                        </td>
                        <td className="py-2 px-3 font-bold text-slate-800 dark:text-slate-200">{log.action}</td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                          {log.entityType} ({log.entityId})
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              log.result === 'SUCCESS'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {log.result}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-[10px] text-slate-400 font-mono">
                          {log.rowHash ? `${log.rowHash.slice(0, 12)}...` : 'FIRESTORE'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: SECURITY POLICIES, AI QUOTA & BOOTSTRAP ADMIN GUIDE */}
          {activeTab === 'system' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-purple-200 dark:border-purple-900/60 bg-purple-50/70 dark:bg-purple-950/20 space-y-2">
                <div className="flex items-center gap-2 font-bold text-purple-950 dark:text-purple-100 text-sm">
                  <ShieldCheck className="w-4 h-4 text-purple-600" />
                  <span>Pemulihan &amp; Aktivasi Administrator Pertama (Anti-Lockout)</span>
                </div>
                <ol className="text-xs text-purple-900/90 dark:text-purple-200/90 space-y-1 list-decimal list-inside leading-relaxed">
                  <li>
                    Email <span className="font-mono font-bold">{BOOTSTRAP_ADMIN_EMAIL}</span> ditetapkan sebagai Administrator Utama awal baik di aplikasi maupun di <span className="font-mono">firestore.rules</span> sehingga sistem tidak pernah terkunci meski koleksi daftar izin masih kosong.
                  </li>
                  <li>
                    Pastikan metode login <strong>Email/Password</strong> dan/atau <strong>Google</strong> sudah aktif di Firebase Authentication Console, dan akun tersebut sudah memiliki kata sandi atau login Google terverifikasi.
                  </li>
                  <li>
                    Setelah masuk, Administrator Utama wajib mendaftarkan akun <strong>Petugas WHU</strong>, <strong>Supervisor/Danpleton</strong>, serta minimal satu <strong>Administrator cadangan</strong> pada tab Daftar Izin Pengguna ({activeSuperAdmins} SuperAdmin terdeteksi saat ini).
                  </li>
                </ol>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 space-y-2">
                  <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-sm">
                    <Clock className="w-4 h-4 text-amber-600" />
                    <span>Kebijakan Sesi &amp; Pembatasan Akses</span>
                  </div>
                  <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1 list-disc list-inside">
                    <li>Timeout sesi diam (idle) otomatis setelah <strong>30 menit</strong> tanpa aktivitas.</li>
                    <li>Masa berlaku maksimal sesi <strong>12 jam</strong>; setelahnya wajib login ulang.</li>
                    <li>Semua koleksi operasional menolak baca/tulis anonim di <span className="font-mono">firestore.rules</span>.</li>
                    <li>Petugas hanya membaca &amp; mengedit laporan miliknya sendiri; pengubahan peran sendiri diblokir di server &amp; aturan database.</li>
                  </ul>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 space-y-2">
                  <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-sm">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                    <span>Keamanan Proxy Gemini AI &amp; Kuota Per Pengguna</span>
                  </div>
                  <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1 list-disc list-inside">
                    <li>Kunci API Gemini disimpan eksklusif di server (<span className="font-mono">/api/gemini/*</span>), tidak pernah dikirim ke browser.</li>
                    <li>Setiap permintaan AI mewajibkan token Firebase valid &amp; melewati pembatasan laju per akun.</li>
                    {geminiQuota ? (
                      <li className="font-mono text-indigo-700 dark:text-indigo-300 font-semibold">
                        Sisa kuota akun Anda: {geminiQuota.remainingHourly}/{geminiQuota.hourlyLimit} per jam • {geminiQuota.remainingDaily}/{geminiQuota.dailyLimit} per hari.
                      </li>
                    ) : (
                      <li>Batas standar: 20 permintaan/jam dan 80 permintaan/hari per pengguna.</li>
                    )}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: ZONES */}
          {activeTab === 'zones' && (
            <ZoneConfigAdminPanel
              zoneConfig={zoneConfig}
              updatedByName={currentUser?.fullName || currentUser?.email || 'Administrator WHU'}
              onSaved={(saved) => setZoneConfig(saved)}
            />
          )}

          {/* TAB 5: KKOP */}
          {activeTab === 'kkop' && (
            <KkopAdminPanel
              canManage={hasPermission('Users.Manage')}
              updatedByName={currentUser?.fullName || currentUser?.email || 'Administrator WHU'}
            />
          )}
        </div>

        {/* Footer */}
        <div className="p-3.5 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
          <div className="text-[11px] text-slate-500 font-mono truncate">
            Bandara Soekarno-Hatta (WIII) • Firebase Zero-Trust RBAC
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 text-white font-bold cursor-pointer hover:bg-slate-800"
          >
            Tutup
          </button>
        </div>
      </div>

      {/* SUB-MODAL: Daftarkan Pengguna Allowlist */}
      {showCreateUser && (
        <div className="fixed inset-0 z-70 bg-black/60 flex items-center justify-center p-3 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-5 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-3.5 text-xs">
            <div className="flex items-center justify-between border-b pb-2">
              <h4 className="font-bold text-sm text-slate-900 dark:text-white">Daftarkan Akun ke Allowlist</h4>
              <button
                type="button"
                onClick={() => setShowCreateUser(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            {createError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateUserSubmit} className="space-y-3">
              {/* 1-Klik Isi Otomatis dari Roster Personel Terdaftar */}
              <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 space-y-1.5">
                <label className="block font-bold text-sky-900 dark:text-sky-200">
                  Isi Otomatis dari Data Petugas Terdaftar (Opsional)
                </label>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const nik = e.target.value;
                    if (!nik) return;
                    const roster = getActiveRosterPersonnel();
                    const allMembers: RosterPersonnel[] = [
                      ...roster.ALPHA,
                      ...roster.BRAVO,
                      ...roster.CHARLIE,
                      ...roster.DELTA
                    ];
                    const picked = allMembers.find((m) => m.nik === nik);
                    if (picked) {
                      setCreateFullName(picked.nama);
                      setCreateNip(picked.nik);
                      setCreatePleton(picked.pleton);
                      setCreateJabatan('Petugas WHU');
                      setCreateRole('WildlifeOfficer');
                    }
                  }}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-800 text-base sm:text-xs font-medium"
                >
                  <option value="">-- Pilih Petugas Roster (Alpha / Bravo / Charlie / Delta) --</option>
                  {(() => {
                    const roster = getActiveRosterPersonnel();
                    const allMembers: RosterPersonnel[] = [
                      ...roster.ALPHA,
                      ...roster.BRAVO,
                      ...roster.CHARLIE,
                      ...roster.DELTA
                    ];
                    return allMembers.map((m) => (
                      <option key={`${m.pletonCode}-${m.nik}`} value={m.nik}>
                        {m.nama} — NIK {m.nik} ({m.pleton})
                      </option>
                    ));
                  })()}
                </select>
                <p className="text-[10px] text-sky-700 dark:text-sky-300">
                  Setelah NIK terisi, petugas dapat masuk memakai <strong>NIK</strong>, <strong>Username</strong>, atau <strong>Email</strong> dengan kata sandi pribadi mereka.
                </p>
              </div>

              <div>
                <label className="block font-semibold mb-1">Email Dinas / Akun Google Resmi</label>
                <input
                  type="email"
                  required
                  value={createEmail}
                  onChange={(e) => setCreateEmail(e.target.value)}
                  placeholder="cth: petugas.whu@injourneyairports.id"
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-base sm:text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold mb-1">Nama Lengkap</label>
                  <input
                    type="text"
                    required
                    value={createFullName}
                    onChange={(e) => setCreateFullName(e.target.value)}
                    placeholder="cth: NURJAYA"
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-base sm:text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">NIP / NIK</label>
                  <input
                    type="text"
                    value={createNip}
                    onChange={(e) => setCreateNip(e.target.value)}
                    placeholder="cth: 20249999"
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-base sm:text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold mb-1">Pleton</label>
                  <input
                    type="text"
                    value={createPleton}
                    onChange={(e) => setCreatePleton(e.target.value)}
                    placeholder="Pleton Alpha"
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-base sm:text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Jabatan</label>
                  <input
                    type="text"
                    value={createJabatan}
                    onChange={(e) => setCreateJabatan(e.target.value)}
                    placeholder="Petugas WHU"
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-base sm:text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Peran (Role)</label>
                <select
                  value={createRole}
                  onChange={(e) => setCreateRole(e.target.value as UserRole)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-base sm:text-xs"
                >
                  <option value="WildlifeOfficer">Petugas WHU (Input &amp; Lihat Laporan Sendiri)</option>
                  <option value="DataReviewer">Supervisor / Danpleton (Lihat Unit &amp; Mengesahkan)</option>
                  <option value="AirportAdmin">Administrator (Konfigurasi &amp; Kelola Pengguna)</option>
                  {isSuperAdmin && <option value="SuperAdmin">Administrator Utama (SuperAdmin)</option>}
                  <option value="Viewer">Viewer (Baca Saja / Auditor)</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold mb-1">
                  Kata Sandi Awal Email/Password (Opsional, Min. 8 Karakter)
                </label>
                <input
                  type="password"
                  value={createInitialPassword}
                  onChange={(e) => setCreateInitialPassword(e.target.value)}
                  placeholder="Kosongkan jika pengguna masuk via Google"
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-base sm:text-xs"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Jika diisi, sistem otomatis membuat kredensial Email/Password &amp; mengirim tautan verifikasi tanpa mengeluarkan sesi Anda.
                </p>
              </div>

              <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createIsTestAccount}
                  onChange={(e) => setCreateIsTestAccount(e.target.checked)}
                  className="w-4 h-4 accent-amber-600"
                />
                <div>
                  <span className="font-bold text-amber-900 dark:text-amber-200 block">
                    Tandai sebagai Akun Uji (Test Account)
                  </span>
                  <span className="text-[10px] text-amber-700 dark:text-amber-300">
                    Laporan yang dibuat akun ini otomatis ditandai [DATA UJI] &amp; dipisahkan dari metrik produksi.
                  </span>
                </div>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setShowCreateUser(false)}
                  className="min-h-[44px] px-4 py-2 rounded-lg border text-slate-600 hover:bg-slate-100"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={createLoading}
                  className="min-h-[44px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
                >
                  {createLoading ? 'Menyimpan...' : 'Simpan ke Allowlist'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
