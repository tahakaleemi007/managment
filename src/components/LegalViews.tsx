import { ArrowLeft, FileText, ShieldCheck } from 'lucide-react';
import { siteInfo } from '@/config/siteInfo';

interface LegalViewProps {
  onBackHome: () => void;
  homeHref: string;
}

/**
 * Privacy Policy page template at /privacy.
 * Business legal name, email, and address come from siteInfo / Vite env vars and require legal review.
 */
export function PrivacyPolicyView({ onBackHome, homeHref }: LegalViewProps) {
  return (
    <section className="mx-auto max-w-3xl space-y-4 py-4" aria-labelledby="privacy-heading">
      <div className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck size={20} className="text-accent" aria-hidden="true" />
            <h2 id="privacy-heading" className="section-title">
              Privacy Policy
            </h2>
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

        <p className="muted-text text-xs">
          Template notice: This Privacy Policy is a standard template prepared for{' '}
          <strong>{siteInfo.legalBusinessName}</strong> ({siteInfo.brandName}) and must be reviewed
          by qualified legal counsel before commercial launch.
        </p>

        <div className="space-y-3 text-sm leading-relaxed">
          <div>
            <h3 className="font-semibold">1. Business Operator</h3>
            <p className="muted-text">
              Operator: <strong>{siteInfo.legalBusinessName}</strong>
              <br />
              Address: <strong>{siteInfo.legalBusinessAddress}</strong>
              <br />
              Contact email:{' '}
              <a href={`mailto:${siteInfo.supportEmail}`} className="underline">
                {siteInfo.supportEmail}
              </a>
            </p>
          </div>

          <div>
            <h3 className="font-semibold">2. Information Processed</h3>
            <p className="muted-text">
              Barcode scanning and code generation run locally in your browser. Product catalog records,
              bills, stock movements, and staff PIN profiles are stored in the configured store database
              (Supabase Postgres and Storage) solely to operate your store inventory and billing workflows.
            </p>
          </div>

          <div>
            <h3 className="font-semibold">3. Camera &amp; Device Permissions</h3>
            <p className="muted-text">
              Camera access is used only while actively scanning a barcode or capturing a product photo.
              Video streams remain on your device and are never uploaded without your explicit upload action.
            </p>
          </div>

          <div>
            <h3 className="font-semibold">4. Local Browser Storage</h3>
            <p className="muted-text">
              Preferences such as theme selection, queued bill draft, scan history cache, and active staff
              session metadata are stored in browser localStorage and can be cleared anytime from Settings.
            </p>
          </div>

          <div>
            <h3 className="font-semibold">5. Data Retention &amp; Requests</h3>
            <p className="muted-text">
              To request export, correction, or deletion of store records, contact{' '}
              <a href={`mailto:${siteInfo.supportEmail}`} className="underline">
                {siteInfo.supportEmail}
              </a>{' '}
              or call{' '}
              <a href={siteInfo.supportPhoneHref} className="underline">
                {siteInfo.supportPhoneDisplay}
              </a>
              .
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Terms and Conditions page template at /terms.
 * Business legal name, email, and address come from siteInfo / Vite env vars and require legal review.
 */
export function TermsView({ onBackHome, homeHref }: LegalViewProps) {
  return (
    <section className="mx-auto max-w-3xl space-y-4 py-4" aria-labelledby="terms-heading">
      <div className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText size={20} className="text-accent" aria-hidden="true" />
            <h2 id="terms-heading" className="section-title">
              Terms and Conditions
            </h2>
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

        <p className="muted-text text-xs">
          Template notice: These Terms and Conditions are a standard template for{' '}
          <strong>{siteInfo.legalBusinessName}</strong> and require legal and tax review before commercial
          launch.
        </p>

        <div className="space-y-3 text-sm leading-relaxed">
          <div>
            <h3 className="font-semibold">1. Scope of Service</h3>
            <p className="muted-text">
              {siteInfo.brandName} is operated by <strong>{siteInfo.legalBusinessName}</strong> (
              {siteInfo.legalBusinessAddress}) for authorized store personnel to scan barcodes, manage
              inventory, generate GST invoices, and maintain audit logs.
            </p>
          </div>

          <div>
            <h3 className="font-semibold">2. Authorized Accounts &amp; Roles</h3>
            <p className="muted-text">
              Store personnel are responsible for safeguarding their Admin and Staff PINs. Stock adjustments,
              product deletions, price changes, and bill cancellations are logged in the store audit trail.
            </p>
          </div>

          <div>
            <h3 className="font-semibold">3. GST &amp; Accounting Accuracy</h3>
            <p className="muted-text">
              Configured GST slabs, HSN codes, taxable splits (CGST, SGST, IGST), and invoice totals should
              be verified periodically by your accountant against current statutory requirements.
            </p>
          </div>

          <div>
            <h3 className="font-semibold">4. Availability &amp; Backups</h3>
            <p className="muted-text">
              Offline camera scanning and local queuing work without connectivity, while shared database sync
              requires network access. Store Admins should export regular JSON and CSV backups via Settings
              and Reports.
            </p>
          </div>

          <div>
            <h3 className="font-semibold">5. Contact</h3>
            <p className="muted-text">
              Questions regarding these terms may be sent to{' '}
              <a href={`mailto:${siteInfo.supportEmail}`} className="underline">
                {siteInfo.supportEmail}
              </a>
              .
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
