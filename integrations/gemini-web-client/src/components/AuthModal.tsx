import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  MailCheck,
  X,
} from 'lucide-react';
import { API_BASE_URL, isFirebaseConfigured } from '../lib/config';
import {
  refreshWebSession,
  sendPasswordReset,
  sendVerificationEmail,
  signInWithEmail,
  signOutWebSession,
  signUpWithEmail,
  type WebAuthSession,
} from '../lib/firebaseAuth';

type AuthMode = 'signin' | 'signup' | 'reset';

const MIN_SIGNUP_AGE = 13;

const MONTHS = [
  { value: '01', short: 'Jan', label: 'January' },
  { value: '02', short: 'Feb', label: 'February' },
  { value: '03', short: 'Mar', label: 'March' },
  { value: '04', short: 'Apr', label: 'April' },
  { value: '05', short: 'May', label: 'May' },
  { value: '06', short: 'Jun', label: 'June' },
  { value: '07', short: 'Jul', label: 'July' },
  { value: '08', short: 'Aug', label: 'August' },
  { value: '09', short: 'Sep', label: 'September' },
  { value: '10', short: 'Oct', label: 'October' },
  { value: '11', short: 'Nov', label: 'November' },
  { value: '12', short: 'Dec', label: 'December' },
] as const;

function daysInMonth(month: number, year: number): number {
  if (!month || month < 1 || month > 12) return 31;
  const safeYear = year && year >= 1900 ? year : 2000;
  return new Date(safeYear, month, 0).getDate();
}

function calculateAge(year: number, month: number, day: number): number | null {
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  const today = new Date();
  let age = today.getFullYear() - year;
  const beforeBirthday =
    today.getMonth() < month - 1 ||
    (today.getMonth() === month - 1 && today.getDate() < day);
  if (beforeBirthday) age -= 1;
  return age;
}

type AuthModalProps = {
  actionLabel?: string | null;
  session: WebAuthSession | null;
  onSessionChange: (session: WebAuthSession | null) => void;
  onOpenProfile?: (username: string) => void;
  onClose: () => void;
};

export function AuthModal({
  actionLabel,
  session,
  onSessionChange,
  onOpenProfile,
  onClose,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [surname, setSurname] = useState('');
  const [firstName, setFirstName] = useState('');
  const [dobDay, setDobDay] = useState('');
  const [dobMonth, setDobMonth] = useState('');
  const [dobYear, setDobYear] = useState('');
  const [email, setEmail] = useState(session?.email ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const currentYear = new Date().getFullYear();
  const maxDays = useMemo(
    () => daysInMonth(Number(dobMonth) || 0, Number(dobYear) || 0),
    [dobMonth, dobYear]
  );
  const years = useMemo(
    () => Array.from({ length: 121 }, (_, idx) => String(currentYear - idx)),
    [currentYear]
  );
  const selectedMonth = useMemo(
    () => MONTHS.find((m) => m.value === dobMonth),
    [dobMonth]
  );
  const dobComplete = Boolean(dobDay && dobMonth && dobYear);
  const dobAge = useMemo(() => {
    if (!dobComplete) return null;
    return calculateAge(Number(dobYear), Number(dobMonth), Number(dobDay));
  }, [dobComplete, dobDay, dobMonth, dobYear]);
  const dobError = useMemo(() => {
    if (!dobComplete) return null;
    if (dobAge === null) return 'Enter a real date.';
    if (dobAge < MIN_SIGNUP_AGE)
      return `You must be ${MIN_SIGNUP_AGE} or older to use Esogram.`;
    if (dobAge > 120) return 'Enter a real date of birth.';
    return null;
  }, [dobComplete, dobAge]);

  const resetMessages = () => {
    setError(null);
    setNotice(null);
  };

  const switchMode = (next: AuthMode) => {
    setMode(next);
    resetMessages();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !isFirebaseConfigured) return;
    resetMessages();

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode === 'reset') {
      setBusy(true);
      try {
        await sendPasswordReset(cleanEmail);
        setNotice('Password reset link sent. Check your inbox and spam folder.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not send reset email.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'signup') {
      if (!surname.trim()) {
        setError('Please enter your surname.');
        return;
      }
      if (!firstName.trim()) {
        setError('Please enter your name.');
        return;
      }
      if (!dobComplete) {
        setError('Please select your date of birth.');
        return;
      }
      if (dobError) {
        setError(dobError);
        return;
      }
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signin') {
        const next = await signInWithEmail(cleanEmail, password);
        onSessionChange(next);
        setPassword('');
        setNotice(
          next.emailVerified
            ? 'Signed in successfully.'
            : 'Signed in. Please verify your email address.'
        );
      } else {
        const fullName = `${firstName.trim()} ${surname.trim()}`;
        const next = await signUpWithEmail(cleanEmail, password, fullName);
        onSessionChange(next);
        setPassword('');
        setNotice('Account created. We sent a verification link to your email.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    if (!session || busy) return;
    resetMessages();
    setBusy(true);
    try {
      await sendVerificationEmail(session.idToken);
      setNotice('Verification email sent.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send verification email.');
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshSession = async () => {
    if (!session || busy) return;
    resetMessages();
    setBusy(true);
    try {
      const updated = await refreshWebSession(session);
      onSessionChange(updated);
      setNotice(
        updated.emailVerified
          ? 'Email verified!'
          : 'Email is not verified yet. Open the link in your inbox first.'
      );
    } catch (err) {
      onSessionChange(null);
      setError(err instanceof Error ? err.message : 'Session expired. Please sign in again.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = () => {
    signOutWebSession();
    onSessionChange(null);
    resetMessages();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Esogram account"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[390px] bg-[var(--elevated)] rounded-xl border border-[var(--border)] p-6 space-y-4 relative max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3.5 right-3.5 p-1.5 rounded-full hover:bg-[var(--surface-alt)] text-[var(--text-muted)] cursor-pointer"
        >
          <X size={18} />
        </button>

        <div className="flex flex-col items-center text-center gap-2 pt-1">
          <div className="w-12 h-12 rounded-full esogram-gradient-bg flex items-center justify-center text-white">
            {session ? <CheckCircle2 size={22} /> : <Lock size={20} />}
          </div>
          <h2 className="text-lg font-semibold text-[var(--text)] font-brand">
            {session
              ? session.username
                ? `@${session.username}`
                : session.displayName || 'Esogram Account'
              : mode === 'signin'
                ? 'Sign in to Esogram'
                : mode === 'signup'
                  ? 'Create an account'
                  : 'Reset password'}
          </h2>
          {!session && actionLabel ? (
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Sign in to {actionLabel}.
            </p>
          ) : null}
        </div>

        {session ? (
          <div className="space-y-3">
            <div className="rounded-lg bg-[var(--surface)] border border-[var(--border)] p-3.5 space-y-1.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)] text-xs">Email</span>
                <span className="text-[var(--text)] font-medium truncate">{session.email}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)] text-xs">Status</span>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-medium ${
                    session.emailVerified ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  <MailCheck size={13} />
                  {session.emailVerified ? 'Verified' : 'Pending verification'}
                </span>
              </div>
            </div>

            {!session.emailVerified && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={busy}
                  className="flex-1 py-2 rounded-lg text-xs font-semibold border border-[var(--border)] hover:bg-[var(--surface-alt)] text-[var(--text)] disabled:opacity-50 cursor-pointer"
                >
                  Resend email
                </button>
                <button
                  type="button"
                  onClick={handleRefreshSession}
                  disabled={busy}
                  className="flex-1 py-2 rounded-lg text-xs font-semibold bg-[var(--accent)] text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  I verified it
                </button>
              </div>
            )}

            {session.username && onOpenProfile && (
              <button
                type="button"
                onClick={() => {
                  onOpenProfile(session.username!);
                  onClose();
                }}
                className="w-full py-2 rounded-lg text-sm font-semibold border border-[var(--border)] hover:bg-[var(--surface-alt)] text-[var(--text)] cursor-pointer"
              >
                View my profile
              </button>
            )}

            {error && (
              <p className="text-xs text-[var(--danger)] bg-[var(--danger)]/10 rounded-lg px-3 py-2">
                {error}
              </p>
            )}
            {notice && (
              <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 rounded-lg px-3 py-2">
                {notice}
              </p>
            )}

            <button
              type="button"
              onClick={handleSignOut}
              disabled={busy}
              className="w-full py-2 rounded-lg text-sm font-semibold text-[var(--danger)] border border-[var(--border)] hover:bg-[var(--surface-alt)] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut size={15} />
              Sign out
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3" noValidate>
            {!isFirebaseConfigured && (
              <div className="rounded-lg bg-[var(--surface-alt)] border border-[var(--border)] p-3 text-xs text-[var(--text-muted)] leading-relaxed">
                Connected live to{' '}
                <span className="font-mono text-[var(--text)] break-all">{API_BASE_URL}</span>.
                Add <span className="font-mono">VITE_FIREBASE_*</span> keys from{' '}
                <span className="font-mono">.env.example</span> to enable live sign-in on this
                deployment.
              </div>
            )}

            {mode === 'signup' && (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label
                      htmlFor="auth-surname"
                      className="text-xs font-medium text-[var(--text-muted)]"
                    >
                      Surname
                    </label>
                    <input
                      id="auth-surname"
                      type="text"
                      autoComplete="family-name"
                      placeholder="Surname"
                      value={surname}
                      onChange={(e) => setSurname(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="auth-first-name"
                      className="text-xs font-medium text-[var(--text-muted)]"
                    >
                      Name
                    </label>
                    <input
                      id="auth-first-name"
                      type="text"
                      autoComplete="given-name"
                      placeholder="Name"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div
                    className={`rounded-xl border p-3 space-y-2.5 bg-[var(--surface)] transition-colors ${
                      dobError
                        ? 'border-[var(--danger)]'
                        : dobComplete
                          ? 'border-[var(--accent)]'
                          : 'border-[var(--border)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                            dobError
                              ? 'bg-[var(--danger)]/15 text-[var(--danger)]'
                              : 'bg-[var(--accent)]/15 text-[var(--accent)]'
                          }`}
                        >
                          <Calendar size={14} />
                        </span>
                        <span className="text-xs font-semibold text-[var(--text)]">
                          Date of birth
                        </span>
                      </div>
                      {dobComplete && selectedMonth ? (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            dobError
                              ? 'bg-[var(--danger)]/15 text-[var(--danger)]'
                              : 'bg-[var(--accent)]/15 text-[var(--accent)]'
                          }`}
                        >
                          {Number(dobDay)} {selectedMonth.short} {dobYear}
                          {dobAge !== null && !dobError ? ` · ${dobAge}y` : ''}
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-[var(--text-muted)]">
                          {MIN_SIGNUP_AGE}+ only
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-[0.9fr_1.5fr_1.1fr] gap-2">
                      <label className="relative rounded-lg border border-[var(--border)] bg-[var(--elevated)] px-2.5 py-1.5 flex flex-col gap-0.5 focus-within:border-[var(--accent)]">
                        <span className="text-[10px] font-bold tracking-wider uppercase text-[var(--text-muted)]">
                          Day
                        </span>
                        <select
                          aria-label="Birth day"
                          value={dobDay}
                          onChange={(e) => setDobDay(e.target.value)}
                          className="appearance-none bg-transparent text-sm font-semibold text-[var(--text)] pr-4 focus:outline-none cursor-pointer"
                        >
                          <option value="">DD</option>
                          {Array.from({ length: maxDays }, (_, idx) => {
                            const d = String(idx + 1).padStart(2, '0');
                            return (
                              <option key={d} value={d}>
                                {idx + 1}
                              </option>
                            );
                          })}
                        </select>
                        <ChevronDown
                          size={13}
                          className="pointer-events-none absolute right-2 bottom-2.5 text-[var(--text-muted)]"
                        />
                      </label>

                      <label className="relative rounded-lg border border-[var(--border)] bg-[var(--elevated)] px-2.5 py-1.5 flex flex-col gap-0.5 focus-within:border-[var(--accent)]">
                        <span className="text-[10px] font-bold tracking-wider uppercase text-[var(--text-muted)]">
                          Month
                        </span>
                        <select
                          aria-label="Birth month"
                          value={dobMonth}
                          onChange={(e) => {
                            const nextMonth = e.target.value;
                            setDobMonth(nextMonth);
                            const nextMax = daysInMonth(
                              Number(nextMonth) || 0,
                              Number(dobYear) || 0
                            );
                            if (Number(dobDay) > nextMax) {
                              setDobDay(String(nextMax).padStart(2, '0'));
                            }
                          }}
                          className="appearance-none bg-transparent text-sm font-semibold text-[var(--text)] pr-4 focus:outline-none cursor-pointer"
                        >
                          <option value="">Month</option>
                          {MONTHS.map((m) => (
                            <option key={m.value} value={m.value}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          size={13}
                          className="pointer-events-none absolute right-2 bottom-2.5 text-[var(--text-muted)]"
                        />
                      </label>

                      <label className="relative rounded-lg border border-[var(--border)] bg-[var(--elevated)] px-2.5 py-1.5 flex flex-col gap-0.5 focus-within:border-[var(--accent)]">
                        <span className="text-[10px] font-bold tracking-wider uppercase text-[var(--text-muted)]">
                          Year
                        </span>
                        <select
                          aria-label="Birth year"
                          value={dobYear}
                          onChange={(e) => {
                            const nextYear = e.target.value;
                            setDobYear(nextYear);
                            const nextMax = daysInMonth(
                              Number(dobMonth) || 0,
                              Number(nextYear) || 0
                            );
                            if (Number(dobDay) > nextMax) {
                              setDobDay(String(nextMax).padStart(2, '0'));
                            }
                          }}
                          className="appearance-none bg-transparent text-sm font-semibold text-[var(--text)] pr-4 focus:outline-none cursor-pointer"
                        >
                          <option value="">YYYY</option>
                          {years.map((y) => (
                            <option key={y} value={y}>
                              {y}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          size={13}
                          className="pointer-events-none absolute right-2 bottom-2.5 text-[var(--text-muted)]"
                        />
                      </label>
                    </div>
                  </div>
                  {dobError ? (
                    <p className="flex items-center gap-1.5 text-[11px] text-[var(--danger)] px-0.5">
                      <AlertCircle size={12} />
                      {dobError}
                    </p>
                  ) : (
                    <p className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] px-0.5">
                      <Lock size={11} />
                      Required. Only you can see this.
                    </p>
                  )}
                </div>
              </>
            )}

            <div className="space-y-1">
              <label
                htmlFor="auth-email"
                className="text-xs font-medium text-[var(--text-muted)]"
              >
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full h-10 px-3 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            {mode !== 'reset' && (
              <div className="space-y-1">
                <label
                  htmlFor="auth-password"
                  className="text-xs font-medium text-[var(--text-muted)]"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    placeholder="At least 6 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="w-full h-10 pl-3 pr-10 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="text-xs text-[var(--danger)] bg-[var(--danger)]/10 rounded-lg px-3 py-2"
              >
                {error}
              </p>
            )}
            {notice && (
              <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 rounded-lg px-3 py-2">
                {notice}
              </p>
            )}

            <button
              type="submit"
              disabled={busy || !isFirebaseConfigured}
              className="w-full h-10 rounded-lg text-sm font-semibold bg-[var(--accent)] text-white hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : null}
              {mode === 'signin'
                ? 'Log in'
                : mode === 'signup'
                  ? 'Sign up'
                  : 'Send reset link'}
            </button>

            <div className="flex items-center justify-between pt-1 text-xs">
              {mode === 'signin' ? (
                <>
                  <button
                    type="button"
                    onClick={() => switchMode('reset')}
                    className="text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    Forgot password?
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className="font-semibold text-[var(--accent)] hover:opacity-80 cursor-pointer"
                  >
                    Create account
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="font-semibold text-[var(--accent)] hover:opacity-80 cursor-pointer"
                >
                  Back to log in
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
            >
              Continue browsing
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
