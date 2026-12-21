import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  Smartphone,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { siteInfo } from '@/config/siteInfo';

interface DownloadAppViewProps {
  onBackHome: () => void;
  homeHref: string;
  canInstallPwa?: boolean;
  onInstallPwa?: () => void;
}

/**
 * Public /download landing page for sharing the Capacitor Android APK and PWA installer on LinkedIn.
 */
export function DownloadAppView({
  onBackHome,
  homeHref,
  canInstallPwa = false,
  onInstallPwa,
}: DownloadAppViewProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(siteInfo.androidApkUrl, {
      width: 160,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        // Canvas may be unavailable in headless test environments
      });
    return () => {
      active = false;
    };
  }, []);

  const linkedInShareUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(
    siteInfo.downloadPageUrl,
  )}`;

  const linkedInCaption =
    `Try ${siteInfo.brandName} on your phone for barcode scanning, GST billing, and inventory tracking.\n` +
    `Download page: ${siteInfo.downloadPageUrl}\n` +
    `Direct Android APK: ${siteInfo.androidApkUrl}`;

  const handleCopyLinkedInPost = async () => {
    try {
      await navigator.clipboard.writeText(linkedInCaption);
      setCopiedMsg('Download link and LinkedIn post text copied to clipboard.');
    } catch {
      setCopiedMsg('Clipboard access is blocked here. Copy the URL shown above manually.');
    }
  };

  return (
    <section className="mx-auto max-w-3xl space-y-4 py-4" aria-labelledby="download-app-heading">
      <div className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Smartphone size={20} className="text-accent" aria-hidden="true" />
            <div>
              <h2 id="download-app-heading" className="section-title">
                Download {siteInfo.brandName} Phone App
              </h2>
              <p className="muted-text text-xs">
                Install on Android via Capacitor APK or share this page directly on LinkedIn.
              </p>
            </div>
          </div>
          <a
            href={homeHref}
            className="btn btn-secondary btn-sm touch-btn"
            onClick={(e) => {
              e.preventDefault();
              onBackHome();
            }}
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Back to Home</span>
          </a>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="space-y-3 sm:col-span-7">
            <h3 className="font-semibold text-sm">Android App (Capacitor APK)</h3>
            <p className="muted-text text-xs leading-relaxed">
              Works on Android 8.0+ with native WebView camera scanning, offline product lookup,
              billing, and inventory sync.
            </p>

            <div className="flex flex-wrap gap-2">
              <a
                href={siteInfo.androidApkUrl}
                download="BarcodeStudio.apk"
                className="btn btn-primary touch-btn"
              >
                <Download size={16} aria-hidden="true" />
                <span>Download Android APK</span>
              </a>

              {canInstallPwa && onInstallPwa ? (
                <button
                  type="button"
                  className="btn btn-secondary touch-btn"
                  onClick={onInstallPwa}
                >
                  <Smartphone size={16} aria-hidden="true" />
                  <span>Install Web App</span>
                </button>
              ) : null}
            </div>

            <ol className="muted-text space-y-1 text-xs leading-relaxed" style={{ paddingLeft: 18 }}>
              <li>Tap Download Android APK above to save BarcodeStudio.apk.</li>
              <li>Open the downloaded file from your browser bar or Downloads folder.</li>
              <li>If prompted, allow installs from your browser once and tap Install.</li>
            </ol>
          </div>

          <div className="card space-y-2 text-center sm:col-span-5">
            <p className="font-semibold text-xs">Scan on Android Phone</p>
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="QR code to download Barcode Studio Android APK"
                width={160}
                height={160}
                loading="lazy"
                className="mx-auto rounded-md"
              />
            ) : (
              <div className="muted-text py-6 text-xs">Direct APK link ready</div>
            )}
            <p className="muted-text break-all text-xs">{siteInfo.androidPackageId}</p>
          </div>
        </div>
      </div>

      <div className="card space-y-3">
        <h3 className="font-semibold text-sm">Share on LinkedIn</h3>
        <p className="muted-text text-xs leading-relaxed">
          LinkedIn does not host APK files directly. Share this page link ({siteInfo.downloadPageUrl})
          or the direct GitHub Release APK link in a post or your Featured section so anyone can install it.
        </p>

        <div className="flex flex-wrap gap-2">
          <a
            href={linkedInShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary touch-btn"
          >
            <ExternalLink size={15} aria-hidden="true" />
            <span>Post Download Link on LinkedIn</span>
          </a>

          <button
            type="button"
            className="btn btn-secondary touch-btn"
            onClick={() => void handleCopyLinkedInPost()}
          >
            {copiedMsg ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
            <span>Copy LinkedIn Post &amp; Link</span>
          </button>
        </div>

        {copiedMsg ? (
          <div role="status" aria-live="polite" className="alert alert-info text-xs">
            {copiedMsg}
          </div>
        ) : null}
      </div>

      <div className="card space-y-2">
        <h3 className="font-semibold text-sm">iPhone &amp; iPad (iOS) Note</h3>
        <p className="muted-text text-xs leading-relaxed">
          Apple blocks public direct IPA installs from website or LinkedIn links outside the App Store
          or TestFlight. On iPhone or iPad, open {siteInfo.siteUrl} in Safari and tap Share, then Add to
          Home Screen for full-screen camera scanning and billing.
        </p>
      </div>
    </section>
  );
}
