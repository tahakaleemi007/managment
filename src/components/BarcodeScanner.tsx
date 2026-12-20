import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  Flashlight,
  FlashlightOff,
  Keyboard,
  RefreshCw,
  Search,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  forwardRef,
  type DragEvent,
  type FormEvent,
} from 'react';
import { strings } from '@/i18n/strings';
import { playScanBeep, triggerScanVibration } from '@/lib/feedback';
import { sanitizeBarcode } from '@/lib/productValidation';
import type { CameraFacing } from '@/types/barcode';

export const SUPPORTED_SCAN_FORMATS = [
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

export interface BarcodeScannerHandle {
  startCamera: () => Promise<void>;
  stopCamera: () => Promise<void>;
}

interface BarcodeScannerProps {
  defaultCamera: CameraFacing;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  continuous: boolean;
  onToggleContinuous: () => void;
  onToggleSound: () => void;
  onDetected: (decodedText: string, formatName: string) => void;
}

/**
 * Reusable mobile-first camera, image upload, and manual-entry barcode scanner.
 */
export const BarcodeScanner = forwardRef<BarcodeScannerHandle, BarcodeScannerProps>(
  function BarcodeScanner(
    {
      defaultCamera,
      soundEnabled,
      vibrationEnabled,
      continuous,
      onToggleContinuous,
      onToggleSound,
      onDetected,
    },
    ref,
  ) {
    const readerElementId = `bs-reader-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
    const qrRef = useRef<Html5Qrcode | null>(null);
    const lastScanRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const manualInputRef = useRef<HTMLInputElement | null>(null);

    const [isScanning, setIsScanning] = useState(false);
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
    const [manualCode, setManualCode] = useState('');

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

        if (!continuousRef.current) {
          void stopCamera();
        }
        onDetected(decodedText, formatName);
      },
      [onDetected, stopCamera],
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

        if (
          !window.isSecureContext &&
          location.hostname !== 'localhost' &&
          location.hostname !== '127.0.0.1'
        ) {
          setErrorMsg(strings.scanner.cameraSecureHint);
          return;
        }

        if (!navigator.mediaDevices?.getUserMedia) {
          setErrorMsg(
            'This browser does not support camera access. Enter a barcode manually or upload an image below.',
          );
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
            setErrorMsg(
              'Camera permission was denied. Allow camera access in browser settings, or use manual entry / image upload below.',
            );
          } else if (/NotFound|Requested device not found/i.test(msg)) {
            setErrorMsg(
              'No usable camera was found on this device. Use manual barcode entry or upload an image instead.',
            );
          } else {
            setErrorMsg(msg || 'Could not start camera.');
          }
        }
      },
      [cameras.length, facingMode, handleDecoded, inspectCapabilities, readerElementId, stopCamera],
    );

    useImperativeHandle(
      ref,
      () => ({
        startCamera: () => startCamera(),
        stopCamera,
      }),
      [startCamera, stopCamera],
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
        if (isScanning) {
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
        setErrorMsg(
          'No supported barcode or QR code was detected in that image. Try cropping closer or improving lighting.',
        );
      }
    };

    const handleDrop = (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files?.[0];
      if (file) void decodeFile(file);
    };

    const handleManualSubmit = (e: FormEvent) => {
      e.preventDefault();
      const cleaned = sanitizeBarcode(manualCode);
      if (!cleaned) {
        setErrorMsg('Enter a barcode value before looking it up.');
        return;
      }
      setErrorMsg(null);
      if (soundRef.current) playScanBeep();
      if (vibrationRef.current) triggerScanVibration(50);
      setManualCode('');
      onDetected(cleaned, 'MANUAL');
    };

    return (
      <section className="card space-y-4" aria-label={strings.scanner.title}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="section-title">{strings.scanner.title}</h2>
            <p className="muted-text">{strings.scanner.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-secondary btn-sm touch-btn"
              onClick={onToggleSound}
              aria-pressed={!soundEnabled}
              aria-label={soundEnabled ? strings.scanner.muteAudio : strings.scanner.unmuteAudio}
            >
              {soundEnabled ? (
                <Volume2 size={15} aria-hidden="true" />
              ) : (
                <VolumeX size={15} aria-hidden="true" />
              )}
              <span>{soundEnabled ? 'Sound on' : 'Muted'}</span>
            </button>
            <button
              type="button"
              className={`btn btn-sm touch-btn ${continuous ? 'btn-primary' : 'btn-secondary'}`}
              onClick={onToggleContinuous}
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
            <button
              type="button"
              className="btn btn-primary touch-btn"
              onClick={() => void startCamera()}
            >
              <Camera size={16} aria-hidden="true" />
              <span>{strings.scanner.startCamera}</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-danger touch-btn"
              onClick={() => void stopCamera()}
            >
              <CameraOff size={16} aria-hidden="true" />
              <span>{strings.scanner.stopCamera}</span>
            </button>
          )}

          <button
            type="button"
            className="btn btn-secondary touch-btn"
            onClick={() => void handleSwitchCamera()}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>{strings.scanner.switchCamera}</span>
          </button>

          <button
            type="button"
            className={`btn touch-btn ${torchOn ? 'btn-primary' : 'btn-secondary'}`}
            disabled={!isScanning || !torchSupported}
            onClick={() => void handleToggleTorch()}
            title={
              torchSupported
                ? 'Toggle camera flash'
                : 'Torch requires an active supported camera'
            }
          >
            {torchOn ? (
              <Flashlight size={15} aria-hidden="true" />
            ) : (
              <FlashlightOff size={15} aria-hidden="true" />
            )}
            <span>{torchOn ? strings.scanner.torchOff : strings.scanner.torchOn}</span>
          </button>
        </div>

        {isScanning ? (
          <p className="muted-text text-xs">
            {focusSupported
              ? strings.scanner.tapToFocusHint
              : 'Camera active — align any EAN, UPC, Code 128, Code 39, or QR code.'}
          </p>
        ) : null}

        {errorMsg ? (
          <div role="alert" className="alert alert-error space-y-2">
            <p className="m-0">{errorMsg}</p>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => manualInputRef.current?.focus()}
            >
              <Keyboard size={14} aria-hidden="true" />
              <span>Type barcode manually</span>
            </button>
          </div>
        ) : null}

        {statusNotice ? (
          <div role="status" className="alert alert-info">
            {statusNotice}
          </div>
        ) : null}

        {/* Manual barcode fallback */}
        <form onSubmit={handleManualSubmit} className="manual-entry-box">
          <label htmlFor={`${readerElementId}-manual`} className="field-label">
            Manual barcode entry
          </label>
          <div className="flex gap-2">
            <input
              id={`${readerElementId}-manual`}
              ref={manualInputRef}
              type="text"
              className="input font-mono touch-input"
              placeholder="Enter EAN / UPC / SKU / QR text…"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
            />
            <button type="submit" className="btn btn-primary touch-btn shrink-0">
              <Search size={15} aria-hidden="true" />
              <span>Lookup</span>
            </button>
          </div>
        </form>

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
    );
  },
);
