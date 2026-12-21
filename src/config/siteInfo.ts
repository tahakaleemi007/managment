/**
 * Public shop contact, branding, custom domain, and legal template metadata.
 * Override values via Vite environment variables in Vercel or .env.local.
 */
const configuredSiteUrl = (
  (import.meta.env.VITE_SITE_URL as string | undefined)?.trim() || 'https://barcodestudio.app'
).replace(/\/+$/, '');

export const siteInfo = {
  brandName: 'Barcode Studio',
  tagline: 'Scan, register & manage shop inventory',
  siteUrl: configuredSiteUrl,
  downloadPageUrl: `${configuredSiteUrl}/download`,
  androidPackageId: 'app.barcodestudio.inventory',
  androidApkUrl:
    (import.meta.env.VITE_ANDROID_APK_URL as string | undefined)?.trim() ||
    'https://github.com/tahakaleemi007/managment/releases/latest/download/BarcodeStudio.apk',
  // TODO: Replace fallback phone & email with live business contact via VITE_SHOP_PHONE / VITE_SHOP_EMAIL
  supportPhoneDisplay:
    (import.meta.env.VITE_SHOP_PHONE as string | undefined)?.trim() || '+91 98200 00000',
  supportPhoneHref: `tel:${(
    (import.meta.env.VITE_SHOP_PHONE as string | undefined)?.trim() || '+919820000000'
  ).replace(/[\s()-]/g, '')}`,
  supportEmail:
    (import.meta.env.VITE_SHOP_EMAIL as string | undefined)?.trim() ||
    'support@barcodestudio.app',
  // TODO: Replace legal placeholders below via env vars before commercial launch
  legalBusinessName:
    (import.meta.env.VITE_LEGAL_BUSINESS_NAME as string | undefined)?.trim() ||
    '[BUSINESS LEGAL NAME REQUIRED]',
  legalBusinessAddress:
    (import.meta.env.VITE_LEGAL_BUSINESS_ADDRESS as string | undefined)?.trim() ||
    '[BUSINESS REGISTERED ADDRESS REQUIRED]',
} as const;

/**
 * Navigates inside the SPA via pushState and notifies listeners without full reload.
 */
export function navigateSpa(path: string): void {
  if (typeof window === 'undefined') return;
  const basePath = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const target = `${basePath}${normalized}` || '/';
  if (window.location.pathname !== target) {
    try {
      window.history.pushState({}, '', target);
    } catch {
      // Ignore pushState restrictions in embedded environments
    }
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
}
