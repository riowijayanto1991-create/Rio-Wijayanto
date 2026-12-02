import React, { useState } from 'react';
import { 
  ShieldAlert, 
  Lock, 
  Mail, 
  KeyRound, 
  Eye, 
  EyeOff, 
  AlertCircle, 
  CheckCircle2, 
  Plane, 
  Compass,
  ArrowRight,
  HelpCircle,
  Building2
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types/security';

export const LoginPage: React.FC = () => {
  const { login, verifyMfa, loginAsDemoUser } = useAuth();

  const [step, setStep] = useState<'credentials' | 'mfa'>('credentials');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [isRecoveryCode, setIsRecoveryCode] = useState(false);
  const [mfaTicket, setMfaTicket] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false);

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Harap masukkan username/NIK dan kata sandi Anda.');
      return;
    }
    setLoading(true);

    try {
      const res = await login(email.trim(), password);
      if (res.requiresMfa) {
        setMfaTicket(res.mfaToken || '');
        setStep('mfa');
      }
    } catch (err: any) {
      setError(err.message || 'Gagal masuk. Periksa kembali username/NIK dan kata sandi Anda.');
    } finally {
      setLoading(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!mfaCode.trim()) {
      setError('Harap masukkan kode verifikasi MFA.');
      return;
    }
    setLoading(true);

    try {
      if (isRecoveryCode) {
        await verifyMfa(mfaTicket, undefined, mfaCode.trim());
      } else {
        await verifyMfa(mfaTicket, mfaCode.trim(), undefined);
      }
    } catch (err: any) {
      setError(err.message || 'Kode otentikasi salah atau telah kadaluwarsa.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async (role: UserRole) => {
    setLoading(true);
    setError(null);
    try {
      await loginAsDemoUser(role);
    } catch (err: any) {
      setError(err.message || 'Gagal masuk sebagai akun demo.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-sky-950 to-slate-950 flex flex-col justify-between p-4 sm:p-6 lg:p-8 font-sans text-slate-100 selection:bg-sky-500 selection:text-white">
      {/* Top Brand Bar */}
      <div className="max-w-7xl mx-auto w-full flex items-center justify-between py-4 border-b border-sky-800/40">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-600 to-amber-500 flex items-center justify-center shadow-lg shadow-sky-900/50">
            <Plane className="w-5 h-5 text-white transform -rotate-45" />
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-amber-400 font-bold">PT Angkasa Pura Indonesia • CGK Airside</div>
            <div className="text-sm font-bold text-white tracking-wide">Soekarno-Hatta International Airport (CGK / WIII)</div>
          </div>
        </div>
        <div className="hidden sm:flex items-center space-x-2 text-xs text-sky-300 font-mono bg-sky-900/40 px-3 py-1.5 rounded-lg border border-sky-700/50">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
          <span>WHU Operational System • Wildlife Hazard Management</span>
        </div>
      </div>

      {/* Main Login Card Container */}
      <div className="max-w-md w-full mx-auto my-auto py-8">
        <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-sky-500/20 overflow-hidden text-slate-900 dark:text-slate-100 transition-all duration-300">
          
          {/* Card Header Banner */}
          <div className="bg-gradient-to-r from-sky-900 via-sky-800 to-slate-900 p-6 text-white text-center relative">
            <div className="absolute top-3 right-3">
              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-500 text-slate-950 uppercase tracking-wider shadow-sm">
                Secure Portal
              </span>
            </div>
            <div className="w-14 h-14 bg-sky-500/20 border border-sky-400/30 rounded-2xl mx-auto flex items-center justify-center mb-3 shadow-inner">
              <Lock className="w-7 h-7 text-sky-400" />
            </div>
            <h1 className="text-lg font-bold tracking-tight text-white">WHU Operational System</h1>
            <p className="text-xs text-sky-200/80 mt-1">Wildlife Hazard Management • CGK Airside</p>
            <p className="text-[10px] text-amber-300/90 font-semibold uppercase tracking-wider mt-1">PT Angkasa Pura Indonesia</p>
          </div>

          {/* Form Content */}
          <div className="p-6 sm:p-8">
            {error && (
              <div className="mb-5 p-3.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-xl text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2.5 animate-in fade-in">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            {step === 'credentials' ? (
              <form onSubmit={handleCredentialsSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wider">
                    Username, NIP, atau Email Resmi
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="cth: 20243777 / adminwhu"
                      required
                      autoFocus
                      autoComplete="username"
                      className="w-full pl-10 pr-3.5 py-2.5 border border-slate-300 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500 transition"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                      Kata Sandi
                    </label>
                    <button
                      type="button"
                      onClick={() => setForgotPasswordOpen(true)}
                      className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                    >
                      Lupa kata sandi?
                    </button>
                  </div>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••"
                      required
                      className="w-full pl-10 pr-10 py-2.5 border border-slate-300 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500 transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3.5 top-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 bg-gradient-to-r from-sky-600 to-sky-700 hover:from-sky-500 hover:to-sky-600 text-white font-bold rounded-xl text-sm shadow-lg shadow-sky-600/30 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {loading ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                        <span>Memproses Autentikasi...</span>
                      </>
                    ) : (
                      <>
                        <span>Masuk ke Sistem</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleMfaSubmit} className="space-y-4">
                <div className="p-3 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900 rounded-xl text-xs text-sky-800 dark:text-sky-200">
                  <p className="font-bold mb-0.5">Verifikasi Multi-Factor (MFA)</p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Masukkan 6 digit kode dari aplikasi Authenticator Anda atau gunakan kode pemulihan.
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                      {isRecoveryCode ? 'Kode Pemulihan' : 'Kode TOTP Authenticator'}
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsRecoveryCode(!isRecoveryCode)}
                      className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                    >
                      {isRecoveryCode ? 'Gunakan Kode TOTP' : 'Gunakan Kode Pemulihan'}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder={isRecoveryCode ? 'Masukkan kode pemulihan...' : '123456'}
                    required
                    autoFocus
                    maxLength={isRecoveryCode ? 36 : 6}
                    className="w-full px-3.5 py-2.5 border border-slate-300 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-base font-mono tracking-widest text-center text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500 transition"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold rounded-xl text-sm shadow-lg shadow-amber-500/20 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {loading ? (
                      <>
                        <span className="w-4 h-4 border-2 border-slate-950/30 border-t-slate-950 rounded-full animate-spin"></span>
                        <span>Verifikasi...</span>
                      </>
                    ) : (
                      <span>Verifikasi & Masuk</span>
                    )}
                  </button>
                </div>
              </form>
            )}

            {/* Quick Demo Access Bar */}
            <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 text-center mb-3">
                Akses Cepat Pengujian Peran (Demo Roles):
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleDemoLogin('SuperAdmin')}
                  disabled={loading}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold transition border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  Super Admin
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoLogin('WildlifeOfficer')}
                  disabled={loading}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold transition border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  Wildlife Officer
                </button>
              </div>
            </div>

            {/* Notice about account creation */}
            <div className="mt-5 text-center">
              <p className="text-[11px] text-slate-400 dark:text-slate-500 leading-relaxed">
                Registrasi publik dinonaktifkan. Pembuatan dan pengelolaan akun dilakukan oleh Super Admin melalui direktori sistem keamanan.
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

      {/* Forgot Password Modal */}
      {forgotPasswordOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-sm p-6 text-slate-900 dark:text-slate-100">
            <h3 className="font-bold text-base mb-2">Pemulihan Kata Sandi</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mb-4 leading-relaxed">
              Sesuai standar keamanan sistem keselamatan penerbangan, pemulihan kata sandi (Password Reset) hanya dapat diproses melalui Administrator / Super Admin keamanan PT Angkasa Pura Indonesia.
            </p>
            <div className="p-3 bg-sky-50 dark:bg-sky-950/40 rounded-xl text-xs text-sky-800 dark:text-sky-300 mb-4">
              Silakan hubungi Unit IT / Security Operation Center Bandara Soekarno-Hatta.
            </div>
            <button
              onClick={() => setForgotPasswordOpen(false)}
              className="w-full py-2.5 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-xl text-xs transition cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
