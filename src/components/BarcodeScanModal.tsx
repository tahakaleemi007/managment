import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Flashlight, FlashlightOff, Loader2, X } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { triggerScanVibration } from '@/lib/feedback';

const MODAL_SCAN_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.QR_CODE,
];

interface BarcodeScanModalProps {
  onScanned: (barcode: string) => void;
  onClose: () => void;
}

/**
 * Modal / mobile bottom-sheet camera scanner for populating the Barcode field.
 * Always stops all camera tracks on scan, cancel, or unmount.
 */
export function BarcodeScanModal({ onScanned, onClose }: BarcodeScanModalProps) {
  const readerId = `bs-modal-reader-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const qrRef = useRef<Html5Qrcode | null>(null);
  const closedRef = useRef(false);

  const [starting, setStarting] = useState(true);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stopAllTracks = useCallback(async () => {
    const instance = qrRef.current;
    qrRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
        instance.clear();
      } catch {
        // Ignore cleanup races when camera already stopped
      }
    }
    const videos = containerRef.current?.querySelectorAll('video') ?? [];
    videos.forEach((video) => {
      const stream = video.srcObject as MediaStream | null;
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
        video.srcObject = null;
      }
    });
  }, []);

  const handleClose = useCallback(() => {
    if (closedRef.current) return;
    closedRef.current = true;
    void stopAllTracks().finally(() => {
      onClose();
    });
  }, [onClose, stopAllTracks]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleClose]);

  useEffect(() => {
    let active = true;

    const start = async () => {
      if (
        !window.isSecureContext &&
        location.hostname !== 'localhost' &&
        location.hostname !== '127.0.0.1'
      ) {
        setErrorMsg(
          'Camera access requires HTTPS (works on Vercel) or localhost. Enter or generate a barcode instead.',
        );
        setStarting(false);
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setErrorMsg('This browser does not support camera access.');
        setStarting(false);
        return;
      }

      try {
        const instance = new Html5Qrcode(readerId, {
          formatsToSupport: MODAL_SCAN_FORMATS,
          verbose: false,
        });
        qrRef.current = instance;

        await instance.start(
          { facingMode: 'environment' },
          {
            fps: 12,
            qrbox: (w, h) => {
              const edge = Math.min(260, Math.round(Math.min(w, h) * 0.72));
              return { width: edge, height: edge };
            },
            aspectRatio: 4 / 3,
          },
          (decodedText) => {
            if (!active || closedRef.current) return;
            closedRef.current = true;
            triggerScanVibration(100);
            void stopAllTracks().finally(() => {
              onScanned(decodedText.trim());
            });
          },
          () => {
            // Per-frame miss is expected
          },
        );

        if (!active || closedRef.current) {
          await stopAllTracks();
          return;
        }

        setStarting(false);
        setTimeout(() => {
          if (!active || !qrRef.current) return;
          try {
            const caps = qrRef.current.getRunningTrackCapabilities() as MediaTrackCapabilities & {
              torch?: boolean;
            };
            setTorchSupported(Boolean(caps?.torch));
          } catch {
            setTorchSupported(false);
          }
        }, 250);
      } catch (err) {
        if (!active) return;
        setStarting(false);
        const msg = err instanceof Error ? err.message : String(err);
        if (/NotAllowed|Permission/i.test(msg)) {
          setErrorMsg(
            'Camera permission was denied. Allow camera access in your browser settings and try again.',
          );
        } else if (/NotFound|Requested device not found/i.test(msg)) {
          setErrorMsg('No camera was found on this device.');
        } else {
          setErrorMsg(msg || 'Could not start rear camera.');
        }
      }
    };

    void start();

    return () => {
      active = false;
      void stopAllTracks();
    };
  }, [onScanned, readerId, stopAllTracks]);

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
      setErrorMsg('Torch could not be toggled on this device.');
    }
  };

  return (
    <div
      className="barcode-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Scan barcode with camera"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="barcode-modal-sheet space-y-3" ref={containerRef}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <h4 className="section-title text-sm">Scan Barcode</h4>
            <p className="muted-text text-xs">
              Point the rear camera at EAN, UPC, Code 128, Code 39, or QR.
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close scanner"
            onClick={handleClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="scanner-viewport">
          <div id={readerId} className="scanner-reader-slot" />
          {starting && !errorMsg ? (
            <div className="scanner-placeholder">
              <Loader2 size={24} className="spin-icon" aria-hidden="true" />
              <p className="text-xs">Starting rear camera…</p>
            </div>
          ) : null}
        </div>

        {errorMsg ? (
          <div role="alert" className="alert alert-error">
            {errorMsg}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          {torchSupported ? (
            <button
              type="button"
              className={`btn touch-btn ${torchOn ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => void handleToggleTorch()}
            >
              {torchOn ? <Flashlight size={15} /> : <FlashlightOff size={15} />}
              <span>{torchOn ? 'Torch off' : 'Torch on'}</span>
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            className="btn btn-secondary touch-btn"
            onClick={handleClose}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
