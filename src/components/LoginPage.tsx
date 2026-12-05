import React, { useState } from 'react';
import {
  Lock,
  Mail,
  KeyRound,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  Plane,
  ArrowRight,
  RefreshCw,
  ShieldCheck,
  X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BOOTSTRAP_ADMIN_EMAIL } from '../lib/firebase';

export const LoginPage: React.FC = () => {
  const {
    signInWithEmail,
    signInWithGoogle,
    sendPasswordReset,
    resendVerificationEmail,
    reloadEmailVerification,
    pendingVerificationEmail,
    authBannerMessage,
    clearAuthBanner,
    logout
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    clearAuthBanner();

    if (!email.trim() || !password) {
      setError('Harap masukkan NIK / username / email terdaftar dan kata sandi pribadi Anda.');
      return;
    }

    setLoading(true);
    try {
      await signInWithEmail(email.trim(), password);
    } catch (err: any) {
      setError(err.message || 'Gagal masuk. Periksa kembali NIK / username / email dan kata sandi Anda.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setInfoMessage(null);
    clearAuthBanner();
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setError(err.message || 'Gagal masuk menggunakan akun Google.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    if (!resetEmail.trim()) {
      setError('Masukkan NIK, username, atau email terdaftar untuk mengatur ulang kata sandi.');
      return;
    }
    setResetLoading(true);
    try {
      await sendPasswordReset(resetEmail.trim());
      setForgotPasswordOpen(false);
      setInfoMessage(`Tautan atur ulang kata sandi telah dikirim ke email terdaftar untuk "${resetEmail.trim()}".`);
    } catch (err: any) {
      setError(err.message || 'Gagal mengirim tautan pemulihan kata sandi.');
    } finally {
      setResetLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setError(null);
    setInfoMessage(null);
    setLoading(true);
    try {
      await resendVerificationEmail();
      setInfoMessage('Email verifikasi berhasil dikirim ulang. Periksa folder Inbox atau Spam Anda.');
    } catch (err: any) {
      setError(err.message || 'Gagal mengirim ulang email verifikasi.');
    } finally {
      setLoading(false);
    }
  };

  const handleCheckVerification = async () => {
    setError(null);
    setInfoMessage(null);
    setLoading(true);
    try {
      const ok = await reloadEmailVerification();
      if (!ok) {
        setError('Status email masih belum terverifikasi. Klik tautan di email Anda terlebih dahulu.');
      }
    } catch (err: any) {
      setError(err.message || 'Gagal memeriksa status verifikasi email.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-sky-950 to-slate-950 flex flex-col justify-between p-4 sm:p-6 lg:p-8 font-sans text-slate-100 selection:bg-sky-500 selection:text-white">
      {/* Top Brand Bar */}
      <div className="max-w-7xl mx-auto w-full flex items-center justify-between py-3 sm:py-4 border-b border-sky-800/40 gap-3">
        <div className="flex items-center space-x-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-600 to-amber-500 flex items-center justify-center shadow-lg shadow-sky-900/50 shrink-0">
            <Plane className="w-5 h-5 text-white transform -rotate-45" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-wider text-amber-400 font-bold truncate">
              PT Angkasa Pura Indonesia • CGK Airside
            </div>
            <div className="text-sm font-bold text-white tracking-wide truncate">
              Soekarno-Hatta International Airport (CGK / WIII)
            </div>
          </div>
        </div>
        <div className="hidden sm:flex items-center space-x-2 text-xs text-sky-300 font-mono bg-sky-900/40 px-3 py-1.5 rounded-lg border border-sky-700/50 shrink-0">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
          <span>WHU Operational System • Akses Terkunci</span>
        </div>
      </div>

      {/* Main Login Card */}
      <div className="max-w-md w-full mx-auto my-auto py-6 sm:py-8">
        <div className="bg-white rounded-3xl shadow-2xl border border-sky-500/20 overflow-hidden text-slate-900">
          {/* Header Banner */}
          <div className="bg-gradient-to-r from-sky-900 via-sky-800 to-slate-900 p-6 text-white text-center relative">
            <div className="absolute top-3 right-3">
              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-500 text-slate-950 uppercase tracking-wider shadow-sm">
                Allowlist Aktif
              </span>
            </div>
            <div className="w-14 h-14 bg-sky-500/20 border border-sky-400/30 rounded-2xl mx-auto flex items-center justify-center mb-3 shadow-inner">
              <Lock className="w-7 h-7 text-sky-400" />
            </div>
            <h1 className="text-lg font-bold tracking-tight text-white">WHU Operational System</h1>
            <p className="text-xs text-sky-200/90 mt-1">Wildlife Hazard Management • CGK Airside</p>
            <p className="text-[11px] text-amber-300 font-semibold uppercase tracking-wider mt-1">
              PT Angkasa Pura Indonesia
            </p>
          </div>

          <div className="p-5 sm:p-7 space-y-4">
            {(authBannerMessage || error) && (
              <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-800 flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-600" />
                <span className="leading-relaxed">{error || authBannerMessage}</span>
              </div>
            )}

            {infoMessage && (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-800 flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-600" />
                <span className="leading-relaxed">{infoMessage}</span>
              </div>
            )}

            {pendingVerificationEmail ? (
              <div className="space-y-4">
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-900 space-y-1.5">
                  <p className="font-bold">Verifikasi Email Diperlukan</p>
                  <p className="text-xs leading-relaxed">
                    Akun <strong>{pendingVerificationEmail}</strong> belum terverifikasi. Klik tautan verifikasi pada email Anda sebelum masuk ke sistem WHU.
                  </p>
                </div>
                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleCheckVerification}
                    className="w-full min-h-[44px] py-2.5 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-xl text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                    <span>Saya Sudah Verifikasi (Lanjutkan)</span>
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleResendVerification}
                    className="w-full min-h-[44px] py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold rounded-xl text-sm cursor-pointer disabled:opacity-50"
                  >
                    Kirim Ulang Email Verifikasi
                  </button>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="w-full min-h-[44px] py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Gunakan Akun Lain
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={loading}
                  className="w-full min-h-[48px] py-3 px-4 bg-white hover:bg-slate-50 text-slate-800 font-bold rounded-xl text-base border-2 border-slate-300 shadow-xs transition flex items-center justify-center gap-3 cursor-pointer disabled:opacity-50"
                >
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                    <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                  </svg>
                  <span>Masuk dengan Google (SSO)</span>
                </button>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-slate-200" />
                  <span className="shrink-0 mx-3 text-xs font-semibold text-slate-400 uppercase">
                    Atau NIK / Username &amp; Sandi
                  </span>
                  <div className="flex-grow border-t border-slate-200" />
                </div>

                <form onSubmit={handleCredentialsSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                      NIK / Username / Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                      <input
                        type="text"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="NIK (20242880), username, atau email"
                        required
                        autoComplete="username"
                        className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 border border-slate-300 rounded-xl bg-slate-50 text-base text-slate-900 outline-none focus:ring-2 focus:ring-sky-500 transition"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                        Kata Sandi Pribadi
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setResetEmail(email);
                          setForgotPasswordOpen(true);
                        }}
                        className="text-xs text-sky-600 hover:underline font-semibold cursor-pointer py-1"
                      >
                        Lupa / Atur Kata Sandi?
                      </button>
                    </div>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••••••"
                        required
                        autoComplete="current-password"
                        className="w-full min-h-[44px] pl-10 pr-11 py-2.5 border border-slate-300 rounded-xl bg-slate-50 text-base text-slate-900 outline-none focus:ring-2 focus:ring-sky-500 transition"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-2 top-1.5 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer"
                        aria-label="Tampilkan atau sembunyikan kata sandi"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[48px] py-3 bg-gradient-to-r from-sky-600 to-sky-700 hover:from-sky-500 hover:to-sky-600 text-white font-bold rounded-xl text-base shadow-lg shadow-sky-600/25 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {loading ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Memverifikasi...</span>
                      </>
                    ) : (
                      <>
                        <span>Masuk ke Sistem</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>
              </>
            )}

            {/* Policy & First-Admin Bootstrap Info */}
            <div className="pt-3 border-t border-slate-200 space-y-2 text-xs text-slate-600">
              <div className="flex items-start gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <ShieldCheck className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong>Pendaftaran Bebas Dinonaktifkan:</strong> Hanya email yang telah didaftarkan oleh Administrator WHU pada daftar izin (allowlist) yang dapat mengakses data operasional.
                </p>
              </div>
              <p className="text-[11px] text-slate-500 text-center">
                Administrator Pertama: <span className="font-mono font-semibold text-slate-700">{BOOTSTRAP_ADMIN_EMAIL}</span>
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="max-w-7xl mx-auto w-full text-center py-4 text-xs text-slate-400 border-t border-sky-800/30 flex flex-col sm:flex-row items-center justify-between gap-2">
        <span>© 2026 PT Angkasa Pura Indonesia • WHU Operational System</span>
        <span>Wildlife Hazard Unit • CGK Airside (Soekarno-Hatta International Airport)</span>
      </div>

      {/* Password Reset Modal */}
      {forgotPasswordOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm p-6 text-slate-900">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-base">Atur Ulang Kata Sandi</h3>
              <button
                type="button"
                onClick={() => setForgotPasswordOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 mb-4 leading-relaxed">
              Masukkan NIK, username, atau alamat email yang sudah didaftarkan Administrator. Tautan atur ulang kata sandi pribadi akan dikirim ke email tersebut.
            </p>
            <form onSubmit={handlePasswordResetSubmit} className="space-y-3">
              <input
                type="text"
                required
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="NIK (20242880), username, atau email"
                className="w-full min-h-[44px] px-3.5 py-2 border border-slate-300 rounded-xl text-base text-slate-900 outline-none focus:ring-2 focus:ring-sky-500"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setForgotPasswordOpen(false)}
                  className="flex-1 min-h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-sm cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={resetLoading}
                  className="flex-1 min-h-[44px] bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-xl text-sm cursor-pointer disabled:opacity-50"
                >
                  {resetLoading ? 'Mengirim...' : 'Kirim Tautan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
