import { KeyRound, Loader2, ShieldCheck, UserPlus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { navigateSpa } from '@/config/siteInfo';
import {
  bootstrapShopAccount,
  listShopAccounts,
  saveSessionUser,
  verifyShopLogin,
} from '@/lib/authApi';
import type { ShopUser } from '@/types/inventory';

interface AuthGateProps {
  onAuthenticated: (user: ShopUser) => void;
}

export function AuthGate({ onAuthenticated }: AuthGateProps) {
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<ShopUser[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Bootstrap form
  const [setupName, setSetupName] = useState('');
  const [setupUsername, setSetupUsername] = useState('admin');
  const [setupPin, setSetupPin] = useState('');

  // Login form
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    listShopAccounts()
      .then((list) => {
        if (!active) return;
        setAccounts(list);
        const firstActiveAdmin = list.find((u) => u.active && u.role === 'admin');
        if (firstActiveAdmin) {
          setLoginUsername(firstActiveAdmin.username);
        }
        setErrorMsg(null);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : 'Could not load shop accounts.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleBootstrap = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const created = await bootstrapShopAccount({
        username: setupUsername,
        displayName: setupName,
        passcode: setupPin,
      });
      saveSessionUser(created);
      onAuthenticated(created);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create Admin account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const verified = await verifyShopLogin({
        username: loginUsername,
        passcode: loginPin,
      });
      if (verified.role !== 'admin') {
        throw new Error('Only Admin accounts can access the scanner and management site.');
      }
      saveSessionUser(verified);
      onAuthenticated(verified);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-md py-12">
        <div className="card flex items-center justify-center gap-2 py-10">
          <Loader2 size={20} className="spin-icon" />
          <span className="muted-text text-sm">Loading shop access…</span>
        </div>
      </div>
    );
  }

  if (accounts.length === 0) {
    return (
      <div className="mx-auto max-w-md py-6">
        <form onSubmit={(e) => void handleBootstrap(e)} className="card space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck size={20} className="text-accent" />
            <div>
              <h2 className="section-title">Set Up Shop Admin Account</h2>
              <p className="muted-text text-xs">
                Create the owner Admin PIN first. You can add Staff accounts in Settings.
              </p>
            </div>
          </div>

          <label className="field-group">
            <span>Owner / Admin Name *</span>
            <input
              type="text"
              className="input touch-input"
              required
              minLength={2}
              placeholder="e.g., Taha"
              value={setupName}
              onChange={(e) => setSetupName(e.target.value)}
            />
          </label>

          <label className="field-group">
            <span>Username *</span>
            <input
              type="text"
              className="input touch-input"
              required
              minLength={2}
              value={setupUsername}
              onChange={(e) => setSetupUsername(e.target.value)}
            />
          </label>

          <label className="field-group">
            <span>PIN / Passcode (min 4 chars) *</span>
            <input
              type="password"
              inputMode="numeric"
              className="input touch-input"
              required
              minLength={4}
              placeholder="••••"
              value={setupPin}
              onChange={(e) => setSetupPin(e.target.value)}
            />
          </label>

          {errorMsg ? (
            <div role="alert" className="alert alert-error">
              {errorMsg}
            </div>
          ) : null}

          <button type="submit" className="btn btn-primary touch-btn w-full" disabled={submitting}>
            <UserPlus size={16} />
            <span>{submitting ? 'Creating Admin…' : 'Create Admin & Enter Shop'}</span>
          </button>

          <p className="muted-text text-center text-xs">
            By continuing, you agree to our{' '}
            <a
              href="/privacy"
              className="underline"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/privacy');
              }}
            >
              Privacy Policy
            </a>{' '}
            and{' '}
            <a
              href="/terms"
              className="underline"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/terms');
              }}
            >
              Terms &amp; Conditions
            </a>
            .
          </p>
        </form>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md py-6">
      <form onSubmit={(e) => void handleLogin(e)} className="card space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound size={20} className="text-accent" />
          <div>
            <h2 className="section-title">Admin Portal Sign In</h2>
            <p className="muted-text text-xs">
              Admin access only. Sign in with your store Admin PIN to use the scanner and management site.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {accounts
            .filter((a) => a.active && a.role === 'admin')
            .map((acc) => (
              <button
                key={acc.id}
                type="button"
                className={`chip touch-btn ${loginUsername === acc.username ? 'chip-active' : ''}`}
                onClick={() => setLoginUsername(acc.username)}
              >
                {acc.display_name} ({acc.role})
              </button>
            ))}
        </div>

        <label className="field-group">
          <span>Username</span>
          <input
            type="text"
            className="input touch-input"
            required
            value={loginUsername}
            onChange={(e) => setLoginUsername(e.target.value)}
          />
        </label>

        <label className="field-group">
          <span>PIN / Passcode</span>
          <input
            type="password"
            inputMode="numeric"
            className="input touch-input"
            required
            placeholder="Enter PIN"
            value={loginPin}
            onChange={(e) => setLoginPin(e.target.value)}
          />
        </label>

        {errorMsg ? (
          <div role="alert" className="alert alert-error">
            {errorMsg}
          </div>
        ) : null}

        <button type="submit" className="btn btn-primary touch-btn w-full" disabled={submitting}>
          <span>{submitting ? 'Signing in…' : 'Sign In'}</span>
        </button>

        <p className="muted-text text-center text-xs">
          Protected under our{' '}
          <a
            href="/privacy"
            className="underline"
            onClick={(e) => {
              e.preventDefault();
              navigateSpa('/privacy');
            }}
          >
            Privacy Policy
          </a>{' '}
          and{' '}
          <a
            href="/terms"
            className="underline"
            onClick={(e) => {
              e.preventDefault();
              navigateSpa('/terms');
            }}
          >
            Terms &amp; Conditions
          </a>
          .
        </p>
      </form>
    </div>
  );
}
