import { Download, Moon, Sun, Volume2, Smartphone, Camera } from 'lucide-react';
import { strings } from '@/i18n/strings';
import type { AppSettings, CameraFacing, ExportFormat } from '@/types/barcode';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdate: (next: AppSettings) => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  scanCount: number;
  generatedCount: number;
}

export function SettingsView({
  settings,
  onUpdate,
  canInstallPwa,
  onInstallPwa,
  scanCount,
  generatedCount,
}: SettingsViewProps) {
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

      <div className="card space-y-3">
        <h3 className="section-title text-sm">{strings.settings.pwaStatusLabel}</h3>
        <p className="muted-text text-xs">
          100% browser-side processing — {scanCount} saved scans and {generatedCount} generated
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
