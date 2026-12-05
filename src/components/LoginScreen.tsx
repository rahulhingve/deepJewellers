import React, { useState } from 'react';
import { AlertCircle, Eye, EyeOff, Loader2, Lock, ShieldCheck, User } from 'lucide-react';
import { APP_VERSION } from '@/lib/platform';
import { isCloudConfigured } from '@/lib/sync/supabaseSync';
import { useAppStore } from '@/store/useAppStore';
import djHeroDark from '@/assets/dj-hero-dark.jpg';

export const LoginScreen: React.FC = () => {
  const uiLang = useAppStore((s) => s.uiLang);
  const setUiLang = useAppStore((s) => s.setUiLang);
  const signIn = useAppStore((s) => s.signIn);
  const notify = useAppStore((s) => s.notify);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const isHi = uiLang === 'hi';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!identifier.trim() || !password) {
      setErrorMsg(isHi ? 'दुकान आईडी / ईमेल और पासवर्ड दर्ज करें।' : 'Enter your Shop ID / Email and password.');
      return;
    }
    if (!navigator.onLine) {
      setErrorMsg(
        isHi
          ? 'पहली बार लॉगिन के लिए इंटरनेट कनेक्शन आवश्यक है।'
          : 'Internet connection is required to sign in.'
      );
      return;
    }

    setBusy(true);
    try {
      const profile = await signIn(identifier.trim(), password);
      notify(
        isHi
          ? `स्वागत है, ${profile.displayName}`
          : `Signed in as ${profile.displayName}`,
        'success'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#13110F] text-[#F7F1E3] flex flex-col justify-between overflow-y-auto px-4 py-5 sm:py-8">
      {/* Top Bar: Language Toggle */}
      <div className="w-full max-w-md mx-auto flex items-center justify-between">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#C5A456]/90 tracking-wide">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>{isHi ? 'सुरक्षित बिलिंग पोर्टल' : 'Authorized Billing Access'}</span>
        </div>

        <div className="flex rounded-lg border border-[#3B3224] p-0.5 bg-[#1D1915] text-xs">
          <button
            type="button"
            onClick={() => setUiLang('en')}
            className={`px-2.5 py-1 rounded-md font-medium transition ${
              uiLang === 'en' ? 'bg-[#B38728] text-[#13110F]' : 'text-[#BFB49D] hover:text-white'
            }`}
          >
            EN
          </button>
          <button
            type="button"
            onClick={() => setUiLang('hi')}
            className={`px-2.5 py-1 rounded-md font-medium transition ${
              uiLang === 'hi' ? 'bg-[#B38728] text-[#13110F]' : 'text-[#BFB49D] hover:text-white'
            }`}
          >
            हिं
          </button>
        </div>
      </div>

      {/* Main Centered Luxury Login Card */}
      <div className="w-full max-w-md mx-auto my-auto py-4">
        <div className="rounded-2xl border border-[#3C311E] bg-[#1A1612] shadow-[0_24px_60px_rgba(0,0,0,0.55)] overflow-hidden">
          {/* Dark-Gold Brand Showcase */}
          <div className="bg-[#0F0D0B] border-b border-[#342A19] px-6 pt-5 pb-4 flex flex-col items-center">
            <img
              src={djHeroDark}
              alt="Deep Jewellers"
              className="w-full max-w-[270px] h-auto max-h-40 object-contain rounded-lg"
            />
            <p className="text-[11px] text-[#B9A782] tracking-wider uppercase mt-1">
              Ramgarh, Sonbhadra (U.P.)
            </p>
          </div>

          <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
            <div className="space-y-0.5">
              <h1 className="text-base font-semibold text-[#FAF4E4]">
                {isHi ? 'दुकान लॉगिन' : 'Sign In'}
              </h1>
              <p className="text-xs text-[#A59881]">
                {isHi
                  ? 'दुकान आईडी (जैसे deepjewellers) या एडमिन ईमेल से लॉगिन करें।'
                  : 'Enter your static Shop ID (e.g. deepjewellers) or Admin Email.'}
              </p>
            </div>

            {!isCloudConfigured() && (
              <div className="p-3 rounded-lg bg-amber-950/60 border border-amber-700/60 text-xs text-amber-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Cloud configuration missing in this build.</span>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-lg bg-red-950/70 border border-red-700/70 text-xs text-red-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="space-y-3">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#D6C8AC]">
                  {isHi ? 'दुकान आईडी या ईमेल' : 'Shop ID or Email'}
                </span>
                <div className="relative">
                  <User className="w-4 h-4 text-[#9B8B6C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    required
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="deepjewellers"
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#120F0D] border border-[#3E3321] focus:border-[#C59B38] focus:outline-none text-sm text-[#FAF4E4] placeholder:text-[#665C4B]"
                  />
                </div>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#D6C8AC]">
                  {isHi ? 'पासवर्ड' : 'Password'}
                </span>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#9B8B6C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full h-11 pl-10 pr-11 rounded-xl bg-[#120F0D] border border-[#3E3321] focus:border-[#C59B38] focus:outline-none text-sm text-[#FAF4E4] placeholder:text-[#665C4B]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#9B8B6C] hover:text-[#E5C97B]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>
            </div>

            <button
              type="submit"
              disabled={busy || !isCloudConfigured()}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-[#A67C23] via-[#C99F3D] to-[#A67C23] hover:brightness-110 disabled:opacity-50 text-[#14110E] font-semibold text-sm flex items-center justify-center gap-2 transition shadow-md"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isHi ? 'जाँच हो रही है...' : 'Signing In...'}</span>
                </>
              ) : (
                <span>{isHi ? 'लॉगिन करें' : 'Sign In'}</span>
              )}
            </button>

            <p className="text-[11px] text-[#8E806A] text-center leading-relaxed pt-1">
              {isHi
                ? 'केवल अधिकृत खातों के लिए। पासवर्ड भूलने पर एडमिन से संपर्क करें।'
                : 'Authorized accounts only. Contact Super Admin for login ID or password reset.'}
            </p>
          </form>
        </div>
      </div>

      {/* Footer Version */}
      <div className="w-full max-w-md mx-auto text-center text-[11px] text-[#6E6352]">
        M/s. Deep Jewellers • v{APP_VERSION}
      </div>
    </div>
  );
};
