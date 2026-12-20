import {
  AlertTriangle,
  BarChart3,
  Boxes,
  Camera,
  Download,
  History,
  LogOut,
  Moon,
  Package,
  QrCode,
  Settings as SettingsIcon,
  Sun,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthGate } from '@/components/AuthGate';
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

interface AppProps {
  initialUser?: ShopUser | null;
}

export function App({ initialUser }: AppProps = {}) {
  const [currentUser, setCurrentUser] = useState<ShopUser | null>(() =>
    initialUser !== undefined ? initialUser : loadSessionUser(),
  );
  const [activeTab, setActiveTab] = useState<AppTab>('scanner');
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
    setActiveTab('scanner');
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="brand-logo" />
            <div>
              <h1 className="brand-title">{strings.appName}</h1>
              <p className="brand-sub">{strings.appTagline}</p>
            </div>
          </div>

          {currentUser ? (
            <nav className="desktop-nav" aria-label="Primary navigation">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={safeActiveTab === item.id ? 'page' : undefined}
                    className={safeActiveTab === item.id ? 'nav-btn active' : 'nav-btn'}
                    onClick={() => setActiveTab(item.id)}
                  >
                    <Icon size={16} aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          ) : null}

          <div className="flex items-center gap-2">
            {currentUser && lowStockCount > 0 ? (
              <button
                type="button"
                className="badge badge-error cursor-pointer"
                onClick={() => setActiveTab('inventory')}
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
          </div>
        </div>
      </header>

      <main className="main-content">
        {!currentUser ? (
          <AuthGate onAuthenticated={(user) => setCurrentUser(user)} />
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
              <ReportsView onOpenLowStock={() => setActiveTab('inventory')} />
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
                  setActiveTab('generator');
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

      {currentUser ? (
        <nav className="mobile-nav" aria-label="Mobile navigation">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={safeActiveTab === item.id ? 'page' : undefined}
                className={safeActiveTab === item.id ? 'mobile-nav-btn active' : 'mobile-nav-btn'}
                onClick={() => setActiveTab(item.id)}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      ) : null}
    </div>
  );
}
