import { Lock, X } from 'lucide-react';
import { API_BASE_URL, isFirebaseConfigured } from '../lib/config';

type AuthModalProps = {
  actionLabel?: string | null;
  onClose: () => void;
};

export function AuthModal({ actionLabel, onClose }: AuthModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[380px] bg-[var(--elevated)] rounded-xl border border-[var(--border)] p-6 space-y-4 relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3.5 right-3.5 p-1 rounded-full hover:bg-[var(--surface-alt)] text-[var(--text-muted)] cursor-pointer"
        >
          <X size={18} />
        </button>

        <div className="flex flex-col items-center text-center gap-2 pt-1">
          <div className="w-12 h-12 rounded-full esogram-gradient-bg flex items-center justify-center text-white">
            <Lock size={20} />
          </div>
          <h2 className="text-lg font-semibold text-[var(--text)] font-brand">
            Esogram Account
          </h2>
          <p className="text-sm text-[var(--text-muted)] leading-relaxed">
            {actionLabel
              ? `Signing in with Firebase Auth is required to ${actionLabel}.`
              : 'Browse public posts, stories, reels, and profiles freely. Sign in to like, save, comment, or follow.'}
          </p>
        </div>

        {!isFirebaseConfigured && (
          <div className="rounded-lg bg-[var(--surface-alt)] border border-[var(--border)] p-3 text-xs text-[var(--text-muted)] leading-relaxed">
            This web app is connected directly to{' '}
            <span className="font-mono text-[var(--text)] break-all">{API_BASE_URL}</span>. To
            enable account sign-in, add your Firebase web config variables (
            <span className="font-mono">VITE_FIREBASE_*</span>) from{' '}
            <span className="font-mono">.env.example</span> as environment secrets.
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2 rounded-lg text-sm font-semibold bg-[var(--accent)] text-white hover:opacity-90 cursor-pointer"
        >
          Continue browsing
        </button>
      </div>
    </div>
  );
}
