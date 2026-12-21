import { Home } from 'lucide-react';
import type { AppTab } from '@/types/barcode';

interface NavLinkOption {
  id: AppTab;
  label: string;
  href: string;
}

interface NotFoundViewProps {
  navItems: NavLinkOption[];
  onNavigate: (tab: AppTab) => void;
}

/**
 * Custom 404 page matching the app's design, with a link back to the homepage
 * and links to all accessible navigation sections.
 */
export function NotFoundView({ navItems, onNavigate }: NotFoundViewProps) {
  const homeHref = navItems.find((n) => n.id === 'scanner')?.href ?? '/';

  return (
    <section className="mx-auto max-w-2xl py-10" aria-labelledby="not-found-heading">
      <div className="card space-y-5 text-center">
        <span className="badge badge-accent mx-auto">404 · Page Not Found</span>
        <div className="space-y-2">
          <h2 id="not-found-heading" className="section-title">
            We couldn&apos;t find that page
          </h2>
          <p className="muted-text text-sm">
            The link may be broken or the page may have moved. Use the button below to return
            to the homepage or jump to another section.
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-2">
          <a
            href={homeHref}
            className="btn btn-primary touch-btn"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('scanner');
            }}
          >
            <Home size={16} aria-hidden="true" />
            <span>Back to Homepage</span>
          </a>

          {navItems
            .filter((item) => item.id !== 'scanner')
            .map((item) => (
              <a
                key={item.id}
                href={item.href}
                className="btn btn-secondary touch-btn"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(item.id);
                }}
              >
                {item.label}
              </a>
            ))}
        </div>
      </div>
    </section>
  );
}
