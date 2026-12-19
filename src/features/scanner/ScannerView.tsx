import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Flashlight,
  FlashlightOff,
  RefreshCw,
  Share2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { strings } from '@/i18n/strings';
import { playScanBeep, triggerScanVibration } from '@/lib/feedback';
import { parseScannedPayload } from '@/lib/smartParser';
import { downloadBlob } from '@/lib/storage';
import type { CameraFacing, ScanHistoryItem, SmartAction } from '@/types/barcode';

const SUPPORTED_SCAN_FORMATS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.DATA_MATRIX,
  Html5QrcodeSupportedFormats.AZTEC,
  Html5QrcodeSupportedFormats.PDF_417,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODABAR,
];

interface ScannerViewProps {
  defaultCamera: CameraFacing;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  onToggleSound: () => void;
  onScanRecorded: (item: ScanHistoryItem) => void;
}

export function ScannerView({
  defaultCamera,
  soundEnabled,
  vibrationEnabled,
  onToggleSound,
  onScanRecorded,
}: ScannerViewProps) {
  const readerElementId = `bs-reader-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const qrRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isScanning, setIsScanning] = useState(false);
  const [continuous, setContinuous] = useState(false);
  const [facingMode, setFacingMode] = useState<CameraFacing>(defaultCamera);
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [activeCameraIdx, setActiveCameraIdx] = useState(0);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [focusSupported, setFocusSupported] = useState(false);
  const [focusPoint, setFocusPoint] = useState<{ x: number; y: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [latestScan, setLatestScan] = useState<ScanHistoryItem | null>(null);
  const [sessionScans, setSessionScans] = useState<ScanHistoryItem[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});

  const continuousRef = useRef(continuous);
  const soundRef = useRef(soundEnabled);
  const vibrationRef = useRef(vibrationEnabled);
  useEffect(() => {
    continuousRef.current = continuous;
    soundRef.current = soundEnabled;
    vibrationRef.current = vibrationEnabled;
  }, [continuous, soundEnabled, vibrationEnabled]);

  const stopCamera = useCallback(async () => {
    const instance = qrRef.current;
    setTorchOn(false);
    setTorchSupported(false);
    setFocusSupported(false);
    setIsScanning(false);
    if (!instance) return;
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
      instance.clear();
    } catch {
      // Ignore cleanup race when tab closes or camera disconnected
    }
  }, []);

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && qrRef.current?.isScanning) {
        void stopCamera();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [stopCamera]);

  const handleDecoded = useCallback(
    (decodedText: string, formatName: string) => {
      const now = Date.now();
      if (
        continuousRef.current &&
        lastScanRef.current.text === decodedText &&
        now - lastScanRef.current.at < 1800
      ) {
        return;
      }
      lastScanRef.current = { text: decodedText, at: now };

      if (soundRef.current) playScanBeep();
      if (vibrationRef.current) triggerScanVibration(80);

      const parsed = parseScannedPayload(decodedText, formatName);
      const entry: ScanHistoryItem = {
        id: crypto.randomUUID(),
        rawText: decodedText,
        format: formatName || 'UNKNOWN',
        kind: parsed.kind,
        timestamp: new Date().toISOString(),
        pinned: false,
      };
      setLatestScan(entry);
      setSessionScans((prev) => [entry, ...prev].slice(0, 25));
      onScanRecorded(entry);

      if (!continuousRef.current) {
        void stopCamera();
      }
    },
    [onScanRecorded, stopCamera],
  );

  const inspectCapabilities = useCallback(() => {
    const instance = qrRef.current;
    if (!instance) return;
    try {
      const caps = instance.getRunningTrackCapabilities() as MediaTrackCapabilities & {
        torch?: boolean;
        focusMode?: string[];
      };
      setTorchSupported(Boolean(caps?.torch));
      setFocusSupported(Array.isArray(caps?.focusMode) && caps.focusMode.length > 0);
    } catch {
      setTorchSupported(false);
      setFocusSupported(false);
    }
  }, []);

  const startCamera = useCallback(
    async (overrideFacing?: CameraFacing, overrideDeviceId?: string) => {
      setErrorMsg(null);
      setStatusNotice(null);

      if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
        setErrorMsg(strings.scanner.cameraSecureHint);
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setErrorMsg('This browser does not support camera access. Use image upload below instead.');
        return;
      }

      await stopCamera();

      try {
        const instance = new Html5Qrcode(readerElementId, {
          formatsToSupport: SUPPORTED_SCAN_FORMATS,
          verbose: false,
        });
        qrRef.current = instance;

        const targetFacing = overrideFacing ?? facingMode;
        const cameraConfig: string | MediaTrackConstraints = overrideDeviceId
          ? overrideDeviceId
          : { facingMode: targetFacing };

        await instance.start(
          cameraConfig,
          {
            fps: 12,
            qrbox: (w, h) => {
              const edge = Math.min(280, Math.round(Math.min(w, h) * 0.72));
              return { width: edge, height: edge };
            },
            aspectRatio: 4 / 3,
          },
          (decodedText, result) => {
            const fmt = result?.result?.format?.formatName ?? 'CODE';
            handleDecoded(decodedText, fmt);
          },
          () => {
            // Per-frame miss is normal; suppress noise
          },
        );

        setIsScanning(true);
        setTimeout(inspectCapabilities, 250);

        if (cameras.length === 0) {
          Html5Qrcode.getCameras()
            .then((list) => {
              if (list.length > 0) setCameras(list);
            })
            .catch(() => {});
        }
      } catch (err) {
        setIsScanning(false);
        const msg = err instanceof Error ? err.message : String(err);
        if (/NotAllowed|Permission/i.test(msg)) {
          setErrorMsg('Camera permission was denied. Allow camera access or scan an uploaded image below.');
        } else if (/NotFound|Requested device not found/i.test(msg)) {
          setErrorMsg('No usable camera was found on this device. Try uploading an image instead.');
        } else {
          setErrorMsg(msg || 'Could not start camera.');
        }
      }
    },
    [cameras.length, facingMode, handleDecoded, inspectCapabilities, readerElementId, stopCamera],
  );

  const handleSwitchCamera = async () => {
    if (cameras.length > 1) {
      const nextIdx = (activeCameraIdx + 1) % cameras.length;
      setActiveCameraIdx(nextIdx);
      const cam = cameras[nextIdx];
      if (cam && isScanning) {
        await startCamera(undefined, cam.id);
        return;
      }
    }
    const nextFacing: CameraFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    if (isScanning) {
      await startCamera(nextFacing);
    }
  };

  const handleToggleTorch = async () => {
    const instance = qrRef.current;
    if (!instance || !torchSupported) return;
    const nextTorch = !torchOn;
    try {
      await instance.applyVideoConstraints({
        advanced: [{ torch: nextTorch } as MediaTrackConstraintSet],
      });
      setTorchOn(nextTorch);
    } catch {
      setStatusNotice('Torch could not be toggled on this camera.');
    }
  };

  const handleTapToFocus = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isScanning || !qrRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = (e.clientX - rect.left) / rect.width;
    const yPct = (e.clientY - rect.top) / rect.height;
    setFocusPoint({ x: Math.round(xPct * 100), y: Math.round(yPct * 100) });
    setTimeout(() => setFocusPoint(null), 650);

    if (!focusSupported) return;
    try {
      await qrRef.current.applyVideoConstraints({
        advanced: [
          {
            focusMode: 'single-shot',
            pointsOfInterest: [{ x: xPct, y: yPct }],
          } as unknown as MediaTrackConstraintSet,
        ],
      });
    } catch {
      try {
        await qrRef.current.applyVideoConstraints({
          advanced: [{ focusMode: 'continuous' } as unknown as MediaTrackConstraintSet],
        });
      } catch {
        // Focus constraint unsupported by driver
      }
    }
  };

  const decodeFile = async (file: File) => {
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const wasScanning = isScanning;
      if (wasScanning) {
        await stopCamera();
      }
      const instance = new Html5Qrcode(readerElementId, {
        formatsToSupport: SUPPORTED_SCAN_FORMATS,
        verbose: false,
      });
      qrRef.current = instance;
      const result = await instance.scanFileV2(file, false);
      const fmt = result?.result?.format?.formatName ?? 'IMAGE_CODE';
      handleDecoded(result.decodedText, fmt);
      instance.clear();
    } catch {
      setErrorMsg('No supported barcode or QR code was detected in that image. Try cropping closer or improving lighting.');
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void decodeFile(file);
  };

  const handleCopy = async (text: string, key = 'raw') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      setStatusNotice('Clipboard access unavailable in this browser.');
    }
  };

  const handleShareScan = async (scan: ScanHistoryItem) => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `Scanned ${scan.format}`, text: scan.rawText });
        return;
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
      }
    }
    await handleCopy(scan.rawText, 'share');
    setStatusNotice('Web Share unavailable here — payload copied to clipboard.');
  };

  const handleSmartAction = (action: SmartAction) => {
    if (action.kind === 'copy' && action.copyText) {
      void handleCopy(action.copyText, action.id);
      return;
    }
    if ((action.kind === 'download-vcf' || action.kind === 'download-ics') && action.fileContent && action.filename) {
      const mime = action.kind === 'download-vcf' ? 'text/vcard;charset=utf-8' : 'text/calendar;charset=utf-8';
      downloadBlob(action.filename, new Blob([action.fileContent], { type: mime }));
    }
  };

  const parsedLatest = latestScan ? parseScannedPayload(latestScan.rawText, latestScan.format) : null;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <section className="card space-y-4 lg:col-span-7" aria-label={strings.scanner.title}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="section-title">{strings.scanner.title}</h2>
            <p className="muted-text">{strings.scanner.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onToggleSound}
              aria-pressed={!soundEnabled}
              aria-label={soundEnabled ? strings.scanner.muteAudio : strings.scanner.unmuteAudio}
            >
              {soundEnabled ? <Volume2 size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />}
              <span>{soundEnabled ? 'Sound on' : 'Muted'}</span>
            </button>
            <button
              type="button"
              className={`btn btn-sm ${continuous ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setContinuous((v) => !v)}
              aria-pressed={continuous}
            >
              {continuous ? strings.scanner.continuousMode : strings.scanner.singleShotMode}
            </button>
          </div>
        </div>

        <div
          className="scanner-viewport"
          onClick={(e) => void handleTapToFocus(e)}
          role="region"
          aria-label="Live camera preview"
        >
          <div id={readerElementId} className="scanner-reader-slot" />
          {!isScanning ? (
            <div className="scanner-placeholder">
              <Camera size={36} aria-hidden="true" />
              <p>{strings.scanner.noResultYet}</p>
            </div>
          ) : null}
          {focusPoint ? (
            <span
              className="focus-reticle"
              style={{ left: `${focusPoint.x}%`, top: `${focusPoint.y}%` }}
              aria-hidden="true"
            />
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isScanning ? (
            <button type="button" className="btn btn-primary" onClick={() => void startCamera()}>
              <Camera size={16} aria-hidden="true" />
              <span>{strings.scanner.startCamera}</span>
            </button>
          ) : (
            <button type="button" className="btn btn-danger" onClick={() => void stopCamera()}>
              <CameraOff size={16} aria-hidden="true" />
              <span>{strings.scanner.stopCamera}</span>
            </button>
          )}

          <button type="button" className="btn btn-secondary" onClick={() => void handleSwitchCamera()}>
            <RefreshCw size={15} aria-hidden="true" />
            <span>{strings.scanner.switchCamera}</span>
          </button>

          <button
            type="button"
            className={`btn ${torchOn ? 'btn-primary' : 'btn-secondary'}`}
            disabled={!isScanning || !torchSupported}
            onClick={() => void handleToggleTorch()}
            title={torchSupported ? 'Toggle camera flash' : 'Torch requires an active supported camera'}
          >
            {torchOn ? <Flashlight size={15} aria-hidden="true" /> : <FlashlightOff size={15} aria-hidden="true" />}
            <span>{torchOn ? strings.scanner.torchOff : strings.scanner.torchOn}</span>
          </button>
        </div>

        {isScanning ? (
          <p className="muted-text text-xs">
            {focusSupported ? strings.scanner.tapToFocusHint : 'Camera active — align any supported 1D/2D code.'}
          </p>
        ) : null}

        {errorMsg ? (
          <div role="alert" className="alert alert-error">
            {errorMsg}
          </div>
        ) : null}
        {statusNotice ? (
          <div role="status" className="alert alert-info">
            {statusNotice}
          </div>
        ) : null}

        <div
          className={`dropzone ${isDragging ? 'dropzone-active' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="sr-only"
            aria-label={strings.scanner.uploadLabel}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void decodeFile(f);
              e.target.value = '';
            }}
          />
          <Upload size={20} aria-hidden="true" />
          <div className="space-y-1 text-center">
            <button
              type="button"
              className="link-button"
              onClick={() => fileInputRef.current?.click()}
            >
              {strings.scanner.uploadLabel}
            </button>
            <p className="muted-text text-xs">{strings.scanner.uploadHint}</p>
          </div>
        </div>
      </section>

      <section className="space-y-4 lg:col-span-5" aria-live="polite">
        <div className="card space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="section-title">Decoded Result</h3>
            {latestScan ? (
              <span className="badge badge-accent">{latestScan.format}</span>
            ) : null}
          </div>

          {!latestScan || !parsedLatest ? (
            <p className="muted-text py-6 text-center text-sm">{strings.scanner.noResultYet}</p>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="badge">{parsedLatest.title}</span>
                  <span className="muted-text">
                    {new Date(latestScan.timestamp).toLocaleTimeString()}
                  </span>
                </div>
                <pre className="raw-payload">{latestScan.rawText}</pre>
              </div>

              {parsedLatest.fields.length > 0 ? (
                <dl className="parsed-fields">
                  {parsedLatest.fields.map((field, idx) => {
                    const secretKey = `${latestScan.id}-${idx}`;
                    const revealed = Boolean(revealedSecrets[secretKey]);
                    return (
                      <div key={secretKey} className="parsed-field-row">
                        <dt>{field.label}</dt>
                        <dd className="flex items-center gap-1.5">
                          <span className="break-all">
                            {field.sensitive && !revealed ? '••••••••' : field.value}
                          </span>
                          {field.sensitive ? (
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={revealed ? 'Hide password' : 'Show password'}
                              onClick={() =>
                                setRevealedSecrets((p) => ({ ...p, [secretKey]: !p[secretKey] }))
                              }
                            >
                              {revealed ? <EyeOff size={14} /> : <Eye size={14} />}
                            </button>
                          ) : null}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void handleCopy(latestScan.rawText, 'raw')}
                >
                  {copiedKey === 'raw' ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedKey === 'raw' ? strings.common.copied : strings.common.copy}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void handleShareScan(latestScan)}
                >
                  <Share2 size={14} />
                  <span>{strings.common.share}</span>
                </button>

                {parsedLatest.actions.map((action) =>
                  action.kind === 'link' && action.href ? (
                    <a
                      key={action.id}
                      href={action.href}
                      target={action.href.startsWith('http') ? '_blank' : undefined}
                      rel={action.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                      className="btn btn-primary btn-sm"
                    >
                      <ExternalLink size={14} aria-hidden="true" />
                      <span>{action.label}</span>
                    </a>
                  ) : (
                    <button
                      key={action.id}
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => handleSmartAction(action)}
                    >
                      {action.kind === 'copy' ? (
                        copiedKey === action.id ? <Check size={14} /> : <Copy size={14} />
                      ) : (
                        <Download size={14} />
                      )}
                      <span>
                        {copiedKey === action.id ? strings.common.copied : action.label}
                      </span>
                    </button>
                  ),
                )}
              </div>
            </div>
          )}
        </div>

        {sessionScans.length > 0 ? (
          <div className="card space-y-3">
            <h3 className="section-title text-sm">{strings.scanner.recentSessionScans}</h3>
            <ul className="space-y-2 max-h-56 overflow-y-auto">
              {sessionScans.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`session-log-item ${latestScan?.id === item.id ? 'session-log-active' : ''}`}
                    onClick={() => setLatestScan(item)}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="badge">{item.format}</span>
                      <span className="muted-text">{new Date(item.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <p className="truncate text-left text-xs font-medium">{item.rawText}</p>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
    </div>
  );
}
