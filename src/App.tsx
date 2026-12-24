import { Capacitor } from '@capacitor/core';
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  Camera,
  Download,
  History,
  LogOut,
  Mail,
  Menu,
  Moon,
  Package,
  Phone,
  QrCode,
  Settings as SettingsIcon,
  Sun,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthGate } from '@/components/AuthGate';
import { DownloadAppView } from '@/components/DownloadAppView';
import { PrivacyPolicyView, TermsView } from '@/components/LegalViews';
import { NotFoundView } from '@/components/NotFoundView';
import { siteInfo } from '@/config/siteInfo';
import { GeneratorView } from '@/features/generator/GeneratorView';
import { HistoryView } from '@/features/history/HistoryView';
import { InventoryView } from '@/features/inventory/InventoryView';
import { ProductsView } from '@/features/products/ProductsView';
import { ReportsView } from '@/features/reports/ReportsView';
import { ScannerView } from '@/features/scanner/ScannerView';
import { SettingsView } from '@/features/settings/SettingsView';
import { strings } from '@/i18n/strings';
import { clearSessionUser, loadSessionUser } from '@/lib/authApi';
import { isProductLowStock } from '@/lib/inventoryApi';
import { listProducts } from '@/lib/productsApi';
import {
  loadBillList,
  loadGeneratedHistory,
  loadScanHistory,
  loadSettings,
  saveBillList,
  saveGeneratedHistory,
  saveScanHistory,
  saveSettings,
} from '@/lib/storage';
import type {
  AppSettings,
  AppTab,
  GeneratedHistoryItem,
  ScanHistoryItem,
} from '@/types/barcode';
import type { ShopUser } from '@/types/inventory';
import type { BillListItem, Product } from '@/types/product';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  icon: typeof Camera;
  adminOnly?: boolean;
}> = [
  { id: 'scanner', label: strings.nav.scanner, icon: Camera },
  { id: 'products', label: strings.nav.products, icon: Package },
  { id: 'inventory', label: strings.nav.inventory, icon: Boxes },
  { id: 'reports', label: strings.nav.reports, icon: BarChart3, adminOnly: true },
  { id: 'generator', label: strings.nav.generator, icon: QrCode },
  { id: 'history', label: strings.nav.history, icon: History },
  { id: 'settings', label: strings.nav.settings, icon: SettingsIcon, adminOnly: true },
];

const PAGE_SEO: Record<
  AppTab | 'privacy' | 'terms' | 'download' | 'notFound' | 'login',
  { title: string; description: string }
> = {
  scanner: {
    title: 'Scanner & Billing | Barcode Studio',
    description:
      'Scan barcodes and QR codes with your camera, look up products instantly, and build GST bills in seconds.',
  },
  products: {
    title: 'Products Catalog | Barcode Studio',
    description:
      'Browse, search, edit, import, and export registered products with pricing, GST slabs, and stock levels.',
  },
  inventory: {
    title: 'Inventory & Stock | Barcode Studio',
    description:
      'Manage stock-in receipts, adjustments, physical stock-takes, returns, and low-stock reorder alerts.',
  },
  reports: {
    title: 'Sales & GST Reports | Barcode Studio',
    description:
      'View daily and monthly sales trends, GST summaries, stock valuation, profit reports, and dead stock.',
  },
  generator: {
    title: 'Code Generator | Barcode Studio',
    description:
      'Generate high-contrast QR codes, UPI payment codes, and 1D retail barcodes in SVG or PNG with bulk ZIP export.',
  },
  history: {
    title: 'Scan History | Barcode Studio',
    description:
      'Review pinned and recent scanned barcodes, generated labels, and export or restore your code library.',
  },
  settings: {
    title: 'Store Settings | Barcode Studio',
    description:
      'Configure scanner camera defaults, alerts, staff accounts, backups, and display theme preferences.',
  },
  privacy: {
    title: 'Privacy Policy | Barcode Studio',
    description:
      'Read how Barcode Studio processes camera scans, local browser preferences, product catalog records, and billing data.',
  },
  terms: {
    title: 'Terms & Conditions | Barcode Studio',
    description:
      'Review store usage terms, role access responsibilities, GST billing notes, and backup policies for Barcode Studio.',
  },
  download: {
    title: 'Download Mobile App | Barcode Studio',
    description:
      'Download the Barcode Studio Android APK built with Capacitor or share the direct installer link on LinkedIn.',
  },
  notFound: {
    title: 'Page Not Found | Barcode Studio',
    description:
      'The requested Barcode Studio page could not be found. Return to the scanner or select a valid section.',
  },
  login: {
    title: 'Sign In | Barcode Studio',
    description:
      'Sign in as store Admin or Staff to access barcode scanning, billing, inventory, and reports.',
  },
};

type PublicRoute = 'privacy' | 'terms' | 'download' | null;

const VALID_TABS = new Set<AppTab>([
  'scanner',
  'products',
  'inventory',
  'reports',
  'generator',
  'history',
  'settings',
]);

const BASE_PATH = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

function getTabHref(tab: AppTab): string {
  return tab === 'scanner' ? BASE_PATH || '/' : `${BASE_PATH}/${tab}`;
}

function getPublicHref(page: 'privacy' | 'terms' | 'download'): string {
  return `${BASE_PATH}/${page}`;
}

function parseRoute(pathname: string): { tab: AppTab; legal: PublicRoute; notFound: boolean } {
  let rel = pathname;
  if (BASE_PATH && rel.startsWith(BASE_PATH)) {
    rel = rel.slice(BASE_PATH.length);
  }
  const segment = rel.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!segment || segment === 'index.html' || segment === 'scanner') {
    return { tab: 'scanner', legal: null, notFound: false };
  }
  if (segment === 'privacy' || segment === 'terms' || segment === 'download') {
    return { tab: 'scanner', legal: segment, notFound: false };
  }
  if (VALID_TABS.has(segment as AppTab)) {
    return { tab: segment as AppTab, legal: null, notFound: false };
  }
  return { tab: 'scanner', legal: null, notFound: true };
}

interface AppProps {
  initialUser?: ShopUser | null;
}

export function App({ initialUser }: AppProps = {}) {
  const [currentUser, setCurrentUser] = useState<ShopUser | null>(() => {
    const candidate = initialUser !== undefined ? initialUser : loadSessionUser();
    return candidate?.role === 'admin' ? candidate : null;
  });
  const initialRoute =
    typeof window !== 'undefined'
      ? parseRoute(window.location.pathname)
      : { tab: 'scanner' as AppTab, legal: null as PublicRoute, notFound: false };
  const [activeTab, setActiveTab] = useState<AppTab>(initialRoute.tab);
  const [legalPage, setLegalPage] = useState<PublicRoute>(initialRoute.legal);
  const [isNotFound, setIsNotFound] = useState<boolean>(initialRoute.notFound);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [scans, setScans] = useState<ScanHistoryItem[]>(() => loadScanHistory());
  const [generated, setGenerated] = useState<GeneratedHistoryItem[]>(() => loadGeneratedHistory());
  const [billItems, setBillItems] = useState<BillListItem[]>(() => loadBillList());
  const [productsRefreshSignal, setProductsRefreshSignal] = useState(0);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [regenerateSeed, setRegenerateSeed] = useState<GeneratedHistoryItem | null>(null);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseRoute(window.location.pathname);
      setActiveTab(parsed.tab);
      setLegalPage(parsed.legal);
      setIsNotFound(parsed.notFound);
      setMobileMenuOpen(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    let active = true;
    listProducts()
      .then((list) => {
        if (!active) return;
        setLowStockCount(list.filter(isProductLowStock).length);
        // Keep queued bill items synced with latest stock/price changes from Inventory or Product edits
        if (list.length > 0) {
          const byId = new Map(list.map((p) => [p.id, p]));
          setBillItems((prev) => {
            if (prev.length === 0) return prev;
            let changed = false;
            const next = prev.map((item) => {
              const fresh = byId.get(item.product.id);
              if (!fresh) return item;
              if (
                fresh.stock_quantity !== item.product.stock_quantity ||
                fresh.price !== item.product.price ||
                fresh.gst_percent !== item.product.gst_percent ||
                fresh.updated_at !== item.product.updated_at
              ) {
                changed = true;
                return { ...item, product: fresh };
              }
              return item;
            });
            if (changed) saveBillList(next);
            return changed ? next : prev;
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [currentUser, productsRefreshSignal]);

  const visibleNavItems = useMemo(() => {
    const isAdmin = currentUser?.role === 'admin';
    return NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);
  }, [currentUser?.role]);

  const safeActiveTab: AppTab = useMemo(() => {
    if (visibleNavItems.some((item) => item.id === activeTab)) {
      return activeTab;
    }
    return 'scanner';
  }, [activeTab, visibleNavItems]);

  const navigateTo = useCallback((tab: AppTab) => {
    setActiveTab(tab);
    setLegalPage(null);
    setIsNotFound(false);
    setMobileMenuOpen(false);
    if (typeof window !== 'undefined') {
      const targetHref = getTabHref(tab);
      if (window.location.pathname !== targetHref) {
        try {
          window.history.pushState({ tab }, '', targetHref);
        } catch {
          // Ignore pushState restrictions in embedded contexts
        }
      }
    }
  }, []);

  const navigatePublic = useCallback((page: 'privacy' | 'terms' | 'download') => {
    setLegalPage(page);
    setIsNotFound(false);
    setMobileMenuOpen(false);
    if (typeof window !== 'undefined') {
      const targetHref = getPublicHref(page);
      if (window.location.pathname !== targetHref) {
        try {
          window.history.pushState({ publicPage: page }, '', targetHref);
        } catch {
          // Ignore pushState restrictions in embedded contexts
        }
      }
    }
  }, []);

  useEffect(() => {
    const seoKey: keyof typeof PAGE_SEO = legalPage
      ? legalPage
      : !currentUser
        ? 'login'
        : isNotFound
          ? 'notFound'
          : safeActiveTab;
    const seo = PAGE_SEO[seoKey];
    document.title = seo.title;

    const upsertMeta = (attr: 'name' | 'property', key: string, value: string) => {
      let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', value);
    };

    const routeSuffix = legalPage
      ? `/${legalPage}`
      : isNotFound || !currentUser || safeActiveTab === 'scanner'
        ? '/'
        : `/${safeActiveTab}`;
    const canonicalUrl = `${siteInfo.siteUrl}${routeSuffix}`;

    upsertMeta('name', 'description', seo.description);
    upsertMeta('property', 'og:title', seo.title);
    upsertMeta('property', 'og:description', seo.description);
    upsertMeta('property', 'og:url', canonicalUrl);

    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl;
  }, [currentUser, isNotFound, legalPage, safeActiveTab]);

  const updateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  const handleInstallPwa = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    setInstallEvent(null);
  };

  const handleScanRecorded = useCallback((item: ScanHistoryItem) => {
    setScans((prev) => {
      const next = [item, ...prev].slice(0, 250);
      saveScanHistory(next);
      return next;
    });
  }, []);

  const handleSaveGenerated = useCallback((item: GeneratedHistoryItem) => {
    setGenerated((prev) => {
      const next = [item, ...prev].slice(0, 250);
      saveGeneratedHistory(next);
      return next;
    });
  }, []);

  const handleImportHistory = useCallback(
    (data: { scans: ScanHistoryItem[]; generated: GeneratedHistoryItem[] }) => {
      setScans((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        const merged = [...data.scans.filter((x) => !seen.has(x.id)), ...prev].slice(0, 500);
        saveScanHistory(merged);
        return merged;
      });
      setGenerated((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        const merged = [...data.generated.filter((x) => !seen.has(x.id)), ...prev].slice(0, 500);
        saveGeneratedHistory(merged);
        return merged;
      });
    },
    [],
  );

  const handleAddToBill = useCallback((product: Product) => {
    setBillItems((prev) => {
      const idx = prev.findIndex((x) => x.product.id === product.id);
      const next =
        idx >= 0
          ? prev.map((x, i) =>
              i === idx ? { product, quantity: x.quantity + 1 } : x,
            )
          : [...prev, { product, quantity: 1 }];
      saveBillList(next);
      return next;
    });
  }, []);

  const handleUpdateBillQty = useCallback((productId: string, delta: number) => {
    setBillItems((prev) => {
      const next = prev
        .map((x) =>
          x.product.id === productId ? { ...x, quantity: x.quantity + delta } : x,
        )
        .filter((x) => x.quantity > 0);
      saveBillList(next);
      return next;
    });
  }, []);

  const handleClearBill = useCallback(() => {
    setBillItems([]);
    saveBillList([]);
  }, []);

  const handleBillProductUpdated = useCallback((updated: Product) => {
    setBillItems((prev) => {
      if (!prev.some((x) => x.product.id === updated.id)) return prev;
      const next = prev.map((x) =>
        x.product.id === updated.id ? { ...x, product: updated } : x,
      );
      saveBillList(next);
      return next;
    });
  }, []);

  const handleBillProductDeleted = useCallback((productId: string) => {
    setBillItems((prev) => {
      if (!prev.some((x) => x.product.id === productId)) return prev;
      const next = prev.filter((x) => x.product.id !== productId);
      saveBillList(next);
      return next;
    });
  }, []);

  const handleSignOut = () => {
    clearSessionUser();
    setCurrentUser(null);
    setMobileMenuOpen(false);
    navigateTo('scanner');
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <a
            href={getTabHref('scanner')}
            className="brand brand-link"
            aria-label={`${siteInfo.brandName} homepage`}
            onClick={(e) => {
              e.preventDefault();
              navigateTo('scanner');
            }}
          >
            <img
              src={`${import.meta.env.BASE_URL}favicon.svg`}
              alt=""
              width={34}
              height={34}
              className="brand-logo"
            />
            <div className="min-w-0">
              <h1 className="brand-title">{strings.appName}</h1>
              <p className="brand-sub">{strings.appTagline}</p>
            </div>
          </a>

          {currentUser ? (
            <nav className="desktop-nav" aria-label="Primary navigation">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = !isNotFound && safeActiveTab === item.id;
                return (
                  <a
                    key={item.id}
                    href={getTabHref(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={isActive ? 'nav-btn active' : 'nav-btn'}
                    onClick={(e) => {
                      e.preventDefault();
                      navigateTo(item.id);
                    }}
                  >
                    <Icon size={16} aria-hidden="true" />
                    <span>{item.label}</span>
                  </a>
                );
              })}
            </nav>
          ) : null}

          <div className="flex shrink-0 items-center gap-2">
            {currentUser && lowStockCount > 0 ? (
              <button
                type="button"
                className="badge badge-error cursor-pointer"
                onClick={() => navigateTo('inventory')}
                title="Items low on stock"
              >
                <AlertTriangle size={12} className="mr-1" aria-hidden="true" />
                <span>{lowStockCount} low</span>
              </button>
            ) : null}

            {currentUser ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleSignOut}
                title="Switch user / sign out"
              >
                <span className="hidden sm:inline">
                  {currentUser.display_name} ({currentUser.role})
                </span>
                <LogOut size={14} aria-hidden="true" />
              </button>
            ) : null}

            {installEvent ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void handleInstallPwa()}
              >
                <Download size={14} aria-hidden="true" />
                <span className="hidden sm:inline">{strings.common.installApp}</span>
              </button>
            ) : null}

            <button
              type="button"
              className="icon-btn"
              aria-label={settings.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              onClick={() =>
                updateSettings({
                  ...settings,
                  theme: settings.theme === 'dark' ? 'light' : 'dark',
                })
              }
            >
              {settings.theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            {currentUser ? (
              <button
                type="button"
                className="icon-btn mobile-menu-toggle"
                aria-expanded={mobileMenuOpen}
                aria-controls="mobile-nav-drawer"
                aria-label="Toggle navigation menu"
                onClick={() => setMobileMenuOpen((open) => !open)}
              >
                {mobileMenuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
              </button>
            ) : null}
          </div>
        </div>

        {currentUser ? (
          <nav
            id="mobile-nav-drawer"
            aria-label="Mobile menu navigation"
            aria-hidden={!mobileMenuOpen}
            className={mobileMenuOpen ? 'mobile-drawer mobile-drawer-open' : 'mobile-drawer'}
          >
            <div className="mobile-drawer-inner">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = !isNotFound && safeActiveTab === item.id;
                return (
                  <a
                    key={item.id}
                    href={getTabHref(item.id)}
                    tabIndex={mobileMenuOpen ? undefined : -1}
                    aria-current={isActive ? 'page' : undefined}
                    className={isActive ? 'mobile-drawer-link active' : 'mobile-drawer-link'}
                    onClick={(e) => {
                      e.preventDefault();
                      navigateTo(item.id);
                    }}
                  >
                    <Icon size={17} aria-hidden="true" />
                    <span>{item.label}</span>
                  </a>
                );
              })}
            </div>
          </nav>
        ) : null}
      </header>

      <main className="main-content">
        {legalPage === 'download' ? (
          <DownloadAppView
            onBackHome={() => navigateTo('scanner')}
            homeHref={getTabHref('scanner')}
            canInstallPwa={Boolean(installEvent)}
            onInstallPwa={() => void handleInstallPwa()}
          />
        ) : legalPage === 'privacy' ? (
          <PrivacyPolicyView
            onBackHome={() => navigateTo('scanner')}
            homeHref={getTabHref('scanner')}
          />
        ) : legalPage === 'terms' ? (
          <TermsView
            onBackHome={() => navigateTo('scanner')}
            homeHref={getTabHref('scanner')}
          />
        ) : !currentUser ? (
          <AuthGate onAuthenticated={(user) => setCurrentUser(user)} />
        ) : isNotFound ? (
          <NotFoundView
            navItems={visibleNavItems.map((item) => ({
              id: item.id,
              label: item.label,
              href: getTabHref(item.id),
            }))}
            onNavigate={navigateTo}
          />
        ) : (
          <>
            {safeActiveTab === 'scanner' ? (
              <ScannerView
                defaultCamera={settings.defaultCamera}
                soundEnabled={settings.soundEnabled}
                vibrationEnabled={settings.vibrationEnabled}
                billItems={billItems}
                actorName={currentUser.display_name}
                actorRole={currentUser.role}
                onToggleSound={() =>
                  updateSettings({ ...settings, soundEnabled: !settings.soundEnabled })
                }
                onScanRecorded={handleScanRecorded}
                onAddToBill={handleAddToBill}
                onUpdateBillQty={handleUpdateBillQty}
                onClearBill={handleClearBill}
                onProductChanged={() => setProductsRefreshSignal((n) => n + 1)}
              />
            ) : null}

            {safeActiveTab === 'products' ? (
              <ProductsView
                refreshSignal={productsRefreshSignal}
                billItems={billItems}
                userRole={currentUser.role}
                actorName={currentUser.display_name}
                onAddToBill={handleAddToBill}
                onProductUpdated={handleBillProductUpdated}
                onProductDeleted={handleBillProductDeleted}
              />
            ) : null}

            {safeActiveTab === 'inventory' ? (
              <InventoryView
                userRole={currentUser.role}
                actorName={currentUser.display_name}
                soundEnabled={settings.soundEnabled}
                vibrationEnabled={settings.vibrationEnabled}
                onInventoryChanged={() => setProductsRefreshSignal((n) => n + 1)}
              />
            ) : null}

            {safeActiveTab === 'reports' && currentUser.role === 'admin' ? (
              <ReportsView onOpenLowStock={() => navigateTo('inventory')} />
            ) : null}

            {safeActiveTab === 'generator' ? (
              <GeneratorView
                key={regenerateSeed?.id ?? 'default'}
                defaultExportFormat={settings.defaultExportFormat}
                regenerateSeed={regenerateSeed}
                onSaveGenerated={handleSaveGenerated}
              />
            ) : null}

            {safeActiveTab === 'history' ? (
              <HistoryView
                scans={scans}
                generated={generated}
                onTogglePinScan={(id) =>
                  setScans((prev) => {
                    const next = prev.map((x) => (x.id === id ? { ...x, pinned: !x.pinned } : x));
                    saveScanHistory(next);
                    return next;
                  })
                }
                onDeleteScan={(id) =>
                  setScans((prev) => {
                    const next = prev.filter((x) => x.id !== id);
                    saveScanHistory(next);
                    return next;
                  })
                }
                onClearScans={() => {
                  setScans([]);
                  saveScanHistory([]);
                }}
                onTogglePinGenerated={(id) =>
                  setGenerated((prev) => {
                    const next = prev.map((x) => (x.id === id ? { ...x, pinned: !x.pinned } : x));
                    saveGeneratedHistory(next);
                    return next;
                  })
                }
                onDeleteGenerated={(id) =>
                  setGenerated((prev) => {
                    const next = prev.filter((x) => x.id !== id);
                    saveGeneratedHistory(next);
                    return next;
                  })
                }
                onClearGenerated={() => {
                  setGenerated([]);
                  saveGeneratedHistory([]);
                }}
                onImportHistory={handleImportHistory}
                onRegenerate={(item) => {
                  setRegenerateSeed({ ...item });
                  navigateTo('generator');
                }}
              />
            ) : null}

            {safeActiveTab === 'settings' && currentUser.role === 'admin' ? (
              <SettingsView
                settings={settings}
                onUpdate={updateSettings}
                canInstallPwa={Boolean(installEvent)}
                onInstallPwa={() => void handleInstallPwa()}
                scanCount={scans.length}
                generatedCount={generated.length}
                currentUser={currentUser}
              />
            ) : null}
          </>
        )}
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <div className="space-y-1">
            <p className="font-semibold text-sm">{siteInfo.brandName}</p>
            <p className="muted-text text-xs">{siteInfo.tagline}</p>
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <a href={siteInfo.supportPhoneHref} className="footer-link">
                <Phone size={13} aria-hidden="true" />
                <span>{siteInfo.supportPhoneDisplay}</span>
              </a>
              <a href={`mailto:${siteInfo.supportEmail}`} className="footer-link">
                <Mail size={13} aria-hidden="true" />
                <span>{siteInfo.supportEmail}</span>
              </a>
            </div>
          </div>

          <nav className="footer-links" aria-label="Footer navigation">
            {currentUser
              ? visibleNavItems.map((item) => (
                  <a
                    key={item.id}
                    href={getTabHref(item.id)}
                    className="footer-link"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateTo(item.id);
                    }}
                  >
                    {item.label}
                  </a>
                ))
              : null}
            {!Capacitor.isNativePlatform() ? (
              <a
                href={getPublicHref('download')}
                className="footer-link"
                onClick={(e) => {
                  e.preventDefault();
                  navigatePublic('download');
                }}
              >
                Download App
              </a>
            ) : null}
            <a
              href={getPublicHref('privacy')}
              className="footer-link"
              onClick={(e) => {
                e.preventDefault();
                navigatePublic('privacy');
              }}
            >
              Privacy Policy
            </a>
            <a
              href={getPublicHref('terms')}
              className="footer-link"
              onClick={(e) => {
                e.preventDefault();
                navigatePublic('terms');
              }}
            >
              Terms &amp; Conditions
            </a>
          </nav>
        </div>
        <div className="footer-bottom">
          &copy; {new Date().getFullYear()} {siteInfo.brandName}. All rights reserved.
        </div>
      </footer>
    </div>
  );
}
