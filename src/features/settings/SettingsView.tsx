import { Camera, Database, Download, Moon, Shield, Smartphone, Sun, UserPlus, Volume2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { navigateSpa } from '@/config/siteInfo';
import { strings } from '@/i18n/strings';
import { adminCreateShopUser, adminUpdateShopUser, listShopAccounts } from '@/lib/authApi';
import { exportAllShopData } from '@/lib/inventoryApi';
import { downloadBlob } from '@/lib/storage';
import type { AppSettings, CameraFacing, ExportFormat } from '@/types/barcode';
import type { ShopUser, UserRole } from '@/types/inventory';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdate: (next: AppSettings) => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  scanCount: number;
  generatedCount: number;
  currentUser?: ShopUser | null;
}

export function SettingsView({
  settings,
  onUpdate,
  canInstallPwa,
  onInstallPwa,
  scanCount,
  generatedCount,
  currentUser,
}: SettingsViewProps) {
  const [accounts, setAccounts] = useState<ShopUser[]>([]);
  const [adminPin, setAdminPin] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPin, setNewPin] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('staff');
  const [userMsg, setUserMsg] = useState<string | null>(null);
  const [userErr, setUserErr] = useState<string | null>(null);
  const [savingUser, setSavingUser] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [manageTarget, setManageTarget] = useState<ShopUser | null>(null);
  const [resetPinVal, setResetPinVal] = useState('');
  const [manageAdminPin, setManageAdminPin] = useState('');

  useEffect(() => {
    if (currentUser?.role !== 'admin') return;
    let active = true;
    listShopAccounts()
      .then((list) => {
        if (active) setAccounts(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [currentUser?.role]);

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser || currentUser.role !== 'admin') return;
    setUserErr(null);
    setUserMsg(null);
    setSavingUser(true);
    try {
      const created = await adminCreateShopUser({
        adminUsername: currentUser.username,
        adminPasscode: adminPin,
        newUsername,
        newDisplayName,
        newPasscode: newPin,
        newRole,
      });
      setAccounts((prev) => [...prev, created]);
      setNewUsername('');
      setNewDisplayName('');
      setNewPin('');
      setAdminPin('');
      setUserMsg(`Created ${created.role} account "${created.display_name}".`);
    } catch (err) {
      setUserErr(err instanceof Error ? err.message : 'Could not create user.');
    } finally {
      setSavingUser(false);
    }
  };

  const handleManageUser = async (e: FormEvent, nextActive?: boolean) => {
    e.preventDefault();
    if (!currentUser || currentUser.role !== 'admin' || !manageTarget) return;
    setUserErr(null);
    setUserMsg(null);
    setSavingUser(true);
    try {
      const updated = await adminUpdateShopUser({
        adminUsername: currentUser.username,
        adminPasscode: manageAdminPin,
        targetUserId: manageTarget.id,
        active: nextActive,
        newPasscode: resetPinVal.trim() ? resetPinVal : undefined,
      });
      setAccounts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setUserMsg(`Updated "${updated.display_name}" (${updated.active ? 'active' : 'disabled'}).`);
      setManageTarget(null);
      setResetPinVal('');
      setManageAdminPin('');
    } catch (err) {
      setUserErr(err instanceof Error ? err.message : 'Could not update account.');
    } finally {
      setSavingUser(false);
    }
  };

  const handleBackup = async () => {
    setBackingUp(true);
    setUserErr(null);
    try {
      const json = await exportAllShopData();
      downloadBlob(
        `shop-backup-${new Date().toISOString().slice(0, 10)}.json`,
        new Blob([json], { type: 'application/json;charset=utf-8' }),
      );
      setUserMsg('Exported complete database backup.');
    } catch (err) {
      setUserErr(err instanceof Error ? err.message : 'Backup export failed.');
    } finally {
      setBackingUp(false);
    }
  };
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="card space-y-5">
        <div>
          <h2 className="section-title">{strings.settings.title}</h2>
          <p className="muted-text text-xs">{strings.settings.subtitle}</p>
        </div>

        <div className="setting-row">
          <div>
            <div className="font-medium text-sm">{strings.settings.themeLabel}</div>
            <div className="muted-text text-xs">Switch between high-contrast Light and Dark modes</div>
          </div>
          <div className="segmented" role="group" aria-label={strings.settings.themeLabel}>
            <button
              type="button"
              className={settings.theme === 'light' ? 'segmented-btn active' : 'segmented-btn'}
              onClick={() => onUpdate({ ...settings, theme: 'light' })}
            >
              <Sun size={14} aria-hidden="true" />
              <span>{strings.common.light}</span>
            </button>
            <button
              type="button"
              className={settings.theme === 'dark' ? 'segmented-btn active' : 'segmented-btn'}
              onClick={() => onUpdate({ ...settings, theme: 'dark' })}
            >
              <Moon size={14} aria-hidden="true" />
              <span>{strings.common.dark}</span>
            </button>
          </div>
        </div>

        <div className="divider" />

        <label className="setting-row cursor-pointer">
          <div className="flex items-center gap-2.5">
            <Volume2 size={17} aria-hidden="true" />
            <div>
              <div className="font-medium text-sm">{strings.settings.soundLabel}</div>
              <div className="muted-text text-xs">Play short chime on decoded code</div>
            </div>
          </div>
          <input
            type="checkbox"
            className="toggle-checkbox"
            checked={settings.soundEnabled}
            onChange={(e) => onUpdate({ ...settings, soundEnabled: e.target.checked })}
          />
        </label>

        <label className="setting-row cursor-pointer">
          <div className="flex items-center gap-2.5">
            <Smartphone size={17} aria-hidden="true" />
            <div>
              <div className="font-medium text-sm">{strings.settings.vibrationLabel}</div>
              <div className="muted-text text-xs">Haptic pulse on mobile devices when supported</div>
            </div>
          </div>
          <input
            type="checkbox"
            className="toggle-checkbox"
            checked={settings.vibrationEnabled}
            onChange={(e) => onUpdate({ ...settings, vibrationEnabled: e.target.checked })}
          />
        </label>

        <div className="divider" />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="field-group">
            <span className="flex items-center gap-1.5">
              <Camera size={14} aria-hidden="true" />
              <span>{strings.settings.defaultCameraLabel}</span>
            </span>
            <select
              className="input"
              value={settings.defaultCamera}
              onChange={(e) =>
                onUpdate({ ...settings, defaultCamera: e.target.value as CameraFacing })
              }
            >
              <option value="environment">{strings.settings.backCamera}</option>
              <option value="user">{strings.settings.frontCamera}</option>
            </select>
          </label>

          <label className="field-group">
            <span>{strings.settings.defaultExportLabel}</span>
            <select
              className="input"
              value={settings.defaultExportFormat}
              onChange={(e) =>
                onUpdate({ ...settings, defaultExportFormat: e.target.value as ExportFormat })
              }
            >
              <option value="png">PNG</option>
              <option value="svg">SVG</option>
              <option value="pdf">PDF</option>
            </select>
          </label>
        </div>
      </div>

      {currentUser?.role === 'admin' ? (
        <>
          <div className="card space-y-4">
            <div className="flex items-center gap-2">
              <Shield size={17} className="text-accent" aria-hidden="true" />
              <div>
                <h3 className="section-title text-sm">Shop Accounts (Admin & Staff)</h3>
                <p className="muted-text text-xs">
                  Staff can scan and bill only; Admin has full access to reports, stock adjustments, and settings.
                </p>
              </div>
            </div>

            {accounts.length > 0 ? (
              <ul className="space-y-1.5">
                {accounts.map((acc) => (
                  <li key={acc.id} className="bill-list-row flex-wrap text-xs">
                    <span>
                      <strong>{acc.display_name}</strong> (@{acc.username}){' '}
                      {!acc.active ? <span className="badge badge-error">Disabled</span> : null}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className={`badge ${acc.role === 'admin' ? 'badge-accent' : ''}`}>
                        {acc.role.toUpperCase()}
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setManageTarget(acc);
                          setResetPinVal('');
                          setManageAdminPin('');
                        }}
                      >
                        Manage
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}

            {manageTarget ? (
              <form
                onSubmit={(e) => void handleManageUser(e)}
                className="space-y-2 rounded-md border border-subtle p-3"
              >
                <div className="flex items-center justify-between">
                  <strong className="text-xs">
                    Manage {manageTarget.display_name} (@{manageTarget.username})
                  </strong>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setManageTarget(null)}
                  >
                    Close
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    className="input"
                    minLength={4}
                    placeholder="New PIN (optional, min 4 chars)"
                    value={resetPinVal}
                    onChange={(e) => setResetPinVal(e.target.value)}
                  />
                  <input
                    type="password"
                    inputMode="numeric"
                    className="input"
                    required
                    placeholder="Your Admin PIN *"
                    value={manageAdminPin}
                    onChange={(e) => setManageAdminPin(e.target.value)}
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="submit" className="btn btn-primary btn-sm" disabled={savingUser}>
                    Save PIN
                  </button>
                  {manageTarget.id !== currentUser.id ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={savingUser || !manageAdminPin}
                      onClick={(e) => void handleManageUser(e, !manageTarget.active)}
                    >
                      {manageTarget.active ? 'Disable account' : 'Enable account'}
                    </button>
                  ) : null}
                </div>
              </form>
            ) : null}

            <form onSubmit={(e) => void handleCreateUser(e)} className="space-y-3 border-t pt-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  className="input touch-input"
                  required
                  minLength={2}
                  placeholder="New display name"
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                />
                <input
                  type="text"
                  className="input touch-input"
                  required
                  minLength={2}
                  placeholder="New username (e.g. staff1)"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                />
                <input
                  type="password"
                  inputMode="numeric"
                  className="input touch-input"
                  required
                  minLength={4}
                  placeholder="New PIN (min 4 chars)"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                />
                <select
                  className="input touch-input"
                  aria-label="New user role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                >
                  <option value="staff">Staff (Scan & Bill only)</option>
                  <option value="admin">Admin (Full access)</option>
                </select>
              </div>

              <input
                type="password"
                inputMode="numeric"
                className="input touch-input"
                required
                placeholder="Confirm with your Admin PIN"
                value={adminPin}
                onChange={(e) => setAdminPin(e.target.value)}
              />

              {userMsg ? (
                <div role="status" aria-live="polite" className="alert alert-info text-xs">
                  {userMsg}
                </div>
              ) : null}
              {userErr ? (
                <div role="alert" className="alert alert-error text-xs">
                  {userErr}
                </div>
              ) : null}

              <button type="submit" className="btn btn-primary touch-btn" disabled={savingUser}>
                <UserPlus size={15} aria-hidden="true" />
                <span>{savingUser ? 'Creating…' : 'Add Staff / Admin Account'}</span>
              </button>

              <p className="muted-text text-xs">
                Staff accounts follow our{' '}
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

          <div className="card space-y-3">
            <h3 className="section-title text-sm">Database Backup</h3>
            <p className="muted-text text-xs">
              Download a full JSON snapshot of products, bills, credit notes, stock ledger, and audit logs.
            </p>
            <button
              type="button"
              className="btn btn-secondary touch-btn"
              disabled={backingUp}
              onClick={() => void handleBackup()}
            >
              <Database size={15} aria-hidden="true" />
              <span>{backingUp ? 'Exporting backup…' : 'Export all data (JSON)'}</span>
            </button>
          </div>
        </>
      ) : null}

      <div className="card space-y-3">
        <h3 className="section-title text-sm">{strings.settings.pwaStatusLabel}</h3>
        <p className="muted-text text-xs">
          100% browser-side processing: {scanCount} saved scans and {generatedCount} generated
          codes stored locally.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="badge badge-success">{strings.common.offlineReady}</span>
          {canInstallPwa ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={onInstallPwa}>
              <Download size={14} aria-hidden="true" />
              <span>{strings.common.installApp}</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
