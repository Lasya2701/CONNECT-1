import React, { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Lock, Mail, Moon, ShieldCheck, Sun } from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api';
import {
  formatFirebaseAuthError,
  loginWithEmailPassword,
  registerWithEmailPassword,
  sendPasswordRecoveryEmail,
  signInWithGooglePopup,
  syncFirebaseUserProfile,
} from '../lib/firebase';
import { INTEREST_OPTIONS, type UserProfile } from '../types/connect';

interface AuthScreenProps {
  onAuthenticated: (user: UserProfile, token: string | null) => void;
  darkMode: boolean;
  onToggleTheme: () => void;
}

type AuthMode = 'login' | 'register' | 'reset';

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onAuthenticated,
  darkMode,
  onToggleTheme,
}) => {
  const [mode, setMode] = useState<AuthMode>('login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError('');
    setInfo('');
  };

  const toggleInterest = (interest: string) => {
    setSelectedInterests((prev) =>
      prev.includes(interest) ? prev.filter((item) => item !== interest) : [...prev, interest]
    );
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const idToken = await loginWithEmailPassword(email.trim(), password);
      const res = await apiRequest<{ user: UserProfile; token: string }>('/api/auth/firebase', {
        method: 'POST',
        body: { idToken },
      });
      setAuthToken(res.token);
      await syncFirebaseUserProfile(res.user).catch(() => {});
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');

    if (!/^[a-z0-9_.]{3,32}$/.test(username.trim().toLowerCase())) {
      setError('Username must be 3–32 characters using lowercase letters, numbers, _, or .');
      return;
    }

    setLoading(true);
    try {
      const idToken = await registerWithEmailPassword(
        email.trim(),
        password,
        displayName.trim()
      );
      const res = await apiRequest<{ user: UserProfile; token: string }>('/api/auth/firebase', {
        method: 'POST',
        body: {
          idToken,
          username: username.trim().toLowerCase(),
          displayName: displayName.trim(),
          bio: bio.trim(),
          interests: selectedInterests,
        },
      });
      setAuthToken(res.token);
      await syncFirebaseUserProfile(res.user).catch(() => {});
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      await sendPasswordRecoveryEmail(email.trim());
      setInfo(
        `Password reset instructions have been sent to ${email.trim()} via Firebase Authentication.`
      );
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setInfo('');
    setGoogleLoading(true);
    try {
      const idToken = await signInWithGooglePopup();
      const res = await apiRequest<{ user: UserProfile; token: string }>('/api/auth/firebase', {
        method: 'POST',
        body: { idToken },
      });
      setAuthToken(res.token);
      await syncFirebaseUserProfile(res.user).catch(() => {});
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-[#F4F3EF] dark:bg-[#101D35] text-[#172033] dark:text-[#F5F8FB]">
      {/* Left Auth Workspace */}
      <div className="flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-16 overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#101D35] dark:bg-[#CFE5F7] flex items-center justify-center text-white dark:text-[#101D35] font-display font-extrabold text-sm">
              C
            </div>
            <span className="font-display text-lg font-extrabold tracking-tight text-[#101D35] dark:text-[#F5F8FB]">
              CONNECT
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            className="w-10 h-10 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] flex items-center justify-center text-[#172033] dark:text-[#CFE5F7] hover:bg-[#EAF4FC] dark:hover:bg-[#263F65] transition-colors"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="w-full max-w-md mx-auto my-8 space-y-6">
          <div className="space-y-2">
            <h1 className="font-display text-3xl font-extrabold tracking-tight text-balance text-[#101D35] dark:text-[#F5F8FB]">
              {mode === 'login'
                ? 'Welcome back to CONNECT'
                : mode === 'register'
                ? 'Create your CONNECT profile'
                : 'Reset your password'}
            </h1>
            <p className="text-sm text-[#737C8B] dark:text-[#A8B9D2]">
              {mode === 'login'
                ? 'Private messaging exclusively with mutually accepted connections.'
                : mode === 'register'
                ? 'Create an account with Firebase Authentication and select your interests.'
                : 'Enter your email address to receive a Firebase password reset link.'}
            </p>
          </div>

          {/* Segmented Switcher */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#EAF4FC] dark:bg-[#172A43] border border-[#CFE5F7] dark:border-[#263F65]">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-[#101D35] text-white dark:bg-[#CFE5F7] dark:text-[#101D35] shadow-xs'
                  : 'text-[#263F65] dark:text-[#A8B9D2] hover:text-[#101D35] dark:hover:text-white'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-[#101D35] text-white dark:bg-[#CFE5F7] dark:text-[#101D35] shadow-xs'
                  : 'text-[#263F65] dark:text-[#A8B9D2] hover:text-[#101D35] dark:hover:text-white'
              }`}
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => switchMode('reset')}
              className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'reset'
                  ? 'bg-[#101D35] text-white dark:bg-[#CFE5F7] dark:text-[#101D35] shadow-xs'
                  : 'text-[#263F65] dark:text-[#A8B9D2] hover:text-[#101D35] dark:hover:text-white'
              }`}
            >
              Recovery
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-[#C45D61]/40 bg-[#C45D61]/10 px-4 py-3 text-sm text-[#C45D61]">
              {error}
            </div>
          )}

          {info && (
            <div className="rounded-xl border border-[#CFE5F7] dark:border-[#263F65] bg-[#EAF4FC] dark:bg-[#172A43] px-4 py-3 text-sm text-[#101D35] dark:text-[#CFE5F7] flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-[#37866A]" />
              <span>{info}</span>
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#172033] dark:text-[#CFE5F7]">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#737C8B] dark:text-[#A8B9D2] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@gmail.com"
                    className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] text-sm focus:outline-none focus:border-[#263F65] dark:focus:border-[#CFE5F7]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#172033] dark:text-[#CFE5F7]">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#737C8B] dark:text-[#A8B9D2] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full h-11 pl-10 pr-11 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] text-sm focus:outline-none focus:border-[#263F65] dark:focus:border-[#CFE5F7]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label="Toggle password visibility"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#737C8B] dark:text-[#A8B9D2] hover:text-[#172033] dark:hover:text-white p-1"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] disabled:opacity-50 text-white dark:text-[#101D35] text-sm font-semibold transition-colors"
              >
                {loading ? 'Signing in...' : 'Sign in'}
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#172033] dark:text-[#CFE5F7]">
                    Unique username
                  </label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) =>
                      setUsername(
                        e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 32)
                      )
                    }
                    placeholder="alex_mercer"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] text-sm focus:outline-none focus:border-[#263F65] dark:focus:border-[#CFE5F7]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#172033] dark:text-[#CFE5F7]">
                    Display name
                  </label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Alex Mercer"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] text-sm focus:outline-none focus:border-[#263F65] dark:focus:border-[#CFE5F7]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#172033] dark:text-[#CFE5F7]">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#737C8B] dark:text-[#A8B9D2] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@gmail.com"
                    className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] text-sm focus:outline-none focus:border-[#263F65] dark:focus:border-[#CFE5F7]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#172033] dark:text-[#CFE5F7]">
                  Password (min 6 characters)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#737C8B] dark:text-[#A8B9D2] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a strong password"
                    className="w-full h-11 pl-10 pr-11 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] text-sm focus:outline-none focus:border-[#263F65] dark:focus:border-[#CFE5F7]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label="Toggle password visibility"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#737C8B] dark:text-[#A8B9D2] hover:text-[#172033] dark:hover:text-white p-1"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#172033] dark:text-[#CFE5F7]">
                  Short bio (optional)
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Product designer & photographer"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] text-sm focus:outline-none focus:border-[#263F65] dark:focus:border-[#CFE5F7]"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#172033] dark:text-[#CFE5F7]">
                  Select your interests
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {INTEREST_OPTIONS.map((interest) => {
                    const active = selectedInterests.includes(interest);
                    return (
                      <button
                        key={interest}
                        type="button"
                        onClick={() => toggleInterest(interest)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          active
                            ? 'bg-[#101D35] border-[#101D35] text-white dark:bg-[#CFE5F7] dark:border-[#CFE5F7] dark:text-[#101D35]'
                            : 'bg-white dark:bg-[#172A43] border-[#E4E6EA] dark:border-[#263F65] text-[#737C8B] dark:text-[#A8B9D2] hover:border-[#A8B9D2]'
                        }`}
                      >
                        {interest}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] disabled:opacity-50 text-white dark:text-[#101D35] text-sm font-semibold transition-colors"
              >
                {loading ? 'Creating account...' : 'Create account'}
              </button>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#172033] dark:text-[#CFE5F7]">
                  Registered email address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#737C8B] dark:text-[#A8B9D2] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@gmail.com"
                    className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] text-sm focus:outline-none focus:border-[#263F65] dark:focus:border-[#CFE5F7]"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] disabled:opacity-50 text-white dark:text-[#101D35] text-sm font-semibold transition-colors"
              >
                {loading ? 'Sending reset link...' : 'Send password reset email'}
              </button>
            </form>
          )}

          <div className="relative py-1">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[#E4E6EA] dark:border-[#263F65]" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-[#F4F3EF] dark:bg-[#101D35] px-3 text-[#737C8B] dark:text-[#A8B9D2]">
                or
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={googleLoading}
            onClick={handleGoogleSignIn}
            className="w-full h-11 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] hover:bg-[#EAF4FC] dark:hover:bg-[#263F65] text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            {googleLoading ? 'Connecting Google...' : 'Continue with Google'}
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#737C8B] dark:text-[#A8B9D2]">
          <ShieldCheck className="w-4 h-4 text-[#37866A] shrink-0" />
          <span>Zero stranger messaging · Mutual acceptance required before chat or calls</span>
        </div>
      </div>

      {/* Right Editorial Showcase */}
      <div className="hidden lg:block relative overflow-hidden bg-[#101D35]">
        <img
          src="/src/assets/images/connect_auth_showcase_1795943661306.jpg"
          alt="Sunlit architectural space"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#101D35]/95 via-[#101D35]/50 to-[#101D35]/20" />
        <div className="relative h-full flex flex-col justify-end p-12 text-white max-w-xl">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#CFE5F7] mb-3">
            Connection-First Messaging
          </p>
          <h2 className="font-display text-3xl font-extrabold leading-tight text-balance mb-4">
            Discover thoughtfully. Connect mutually. Customize every conversation.
          </h2>
          <p className="text-sm text-[#DDF1FA]/90 leading-relaxed">
            Private real-time messaging, curated interest discovery, 24-hour connection stories, group spaces, and per-conversation chat themes and wallpapers.
          </p>
        </div>
      </div>
    </div>
  );
};
