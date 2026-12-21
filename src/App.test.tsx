import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import * as authApi from '@/lib/authApi';
import * as inventoryApi from '@/lib/inventoryApi';
import * as productsApi from '@/lib/productsApi';
import type { ShopUser } from '@/types/inventory';

vi.mock('@/lib/codeRenderer', () => ({
  renderCodeToCanvas: vi.fn().mockResolvedValue(undefined),
  renderCodeToSvgString: vi.fn().mockResolvedValue('<svg></svg>'),
  canvasToPngBlob: vi.fn().mockResolvedValue(new Blob()),
  exportCodeFile: vi.fn().mockResolvedValue(undefined),
}));

const ADMIN_USER: ShopUser = {
  id: 'u-admin',
  username: 'owner',
  display_name: 'Owner',
  role: 'admin',
  active: true,
};

const STAFF_USER: ShopUser = {
  id: 'u-staff',
  username: 'cashier1',
  display_name: 'Cashier',
  role: 'staff',
  active: true,
};

describe('Barcode Studio App', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.pushState({}, '', '/');
    vi.spyOn(productsApi, 'listProducts').mockResolvedValue([]);
    vi.spyOn(productsApi, 'listProductsPage').mockResolvedValue({ items: [], total: 0 });
    vi.spyOn(authApi, 'listShopAccounts').mockResolvedValue([ADMIN_USER, STAFF_USER]);
    vi.spyOn(inventoryApi, 'listBills').mockResolvedValue({ items: [], total: 0 });
    vi.spyOn(inventoryApi, 'listCreditNotes').mockResolvedValue({ items: [], total: 0 });
    vi.spyOn(inventoryApi, 'listAuditLogs').mockResolvedValue({ items: [], total: 0 });
  });

  it('toggles Light/Dark theme, updates SEO metadata, and navigates all Admin tabs', async () => {
    render(<App initialUser={ADMIN_USER} />);

    expect(screen.getByRole('heading', { name: /Code Scanner/i })).toBeInTheDocument();
    expect(document.title).toBe('Scanner & Billing | Barcode Studio');
    expect(
      document.querySelector('meta[name="description"]')?.getAttribute('content'),
    ).toContain('Scan barcodes');

    const themeBtn = screen.getByRole('button', { name: /Switch to dark theme/i });
    fireEvent.click(themeBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    // Toggle mobile drawer, follow a link, and verify it closes
    const menuBtn = screen.getByRole('button', { name: /Toggle navigation menu/i });
    expect(menuBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(menuBtn);
    expect(menuBtn).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(screen.getAllByRole('link', { name: /Products/i })[0]!);
    expect(await screen.findByRole('heading', { name: /Products Inventory/i })).toBeInTheDocument();
    expect(document.title).toBe('Products Catalog | Barcode Studio');

    fireEvent.click(screen.getAllByRole('link', { name: /Inventory/i })[0]!);
    expect(await screen.findByRole('heading', { name: /Inventory & Stock Control/i })).toBeInTheDocument();
    expect(document.title).toBe('Inventory & Stock | Barcode Studio');

    fireEvent.click(screen.getAllByRole('link', { name: /Reports/i })[0]!);
    expect(await screen.findByRole('heading', { name: /Reports & Analytics Dashboard/i })).toBeInTheDocument();
    expect(document.title).toBe('Sales & GST Reports | Barcode Studio');

    fireEvent.click(screen.getAllByRole('link', { name: /Generator/i })[0]!);
    expect(screen.getByRole('heading', { name: /Code Generator/i })).toBeInTheDocument();
    expect(document.title).toBe('Code Generator | Barcode Studio');

    fireEvent.click(screen.getByRole('tab', { name: /1D Barcode/i }));
    fireEvent.click(screen.getByRole('button', { name: 'EAN-13' }));
    expect(screen.getByText(/Auto check digit/i)).toBeInTheDocument();

    const valInput = screen.getByRole('textbox');
    fireEvent.change(valInput, { target: { value: '12345' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/EAN-13 requires 12 digits/i);

    fireEvent.click(screen.getAllByRole('link', { name: /History/i })[0]!);
    expect(screen.getByRole('heading', { name: /History & Library/i })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('link', { name: /Settings/i })[0]!);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Settings/i })).toBeInTheDocument();
    });

    // Clickable logo returns to homepage
    fireEvent.click(screen.getByRole('link', { name: /Barcode Studio homepage/i }));
    expect(await screen.findByRole('heading', { name: /Code Scanner/i })).toBeInTheDocument();
    expect(menuBtn).toHaveAttribute('aria-expanded', 'false');

    // Footer tel:, mailto:, legal links, and dynamic copyright year
    const footer = document.querySelector('footer');
    expect(footer).not.toBeNull();
    expect(footer?.querySelector('a[href^="tel:"]')).not.toBeNull();
    expect(footer?.querySelector('a[href^="mailto:"]')).not.toBeNull();
    expect(footer?.querySelector('a[href="/privacy"]')).not.toBeNull();
    expect(footer?.querySelector('a[href="/terms"]')).not.toBeNull();
    expect(footer?.textContent).toContain(String(new Date().getFullYear()));
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toContain(
      'https://barcodestudio.app/',
    );
  });

  it('restricts Staff role from Reports, Settings, and Stock Adjustments', async () => {
    render(<App initialUser={STAFF_USER} />);

    expect(screen.queryByRole('link', { name: /^Reports$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Settings$/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('link', { name: /Inventory/i })[0]!);
    expect(await screen.findByRole('tab', { name: /Stock In/i })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Adjustments/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Stock-take/i })).not.toBeInTheDocument();
  });

  it('renders custom 404, Download (/download), Privacy (/privacy), and Terms (/terms) pages', async () => {
    window.history.pushState({}, '', '/nonexistent-page');
    render(<App initialUser={ADMIN_USER} />);

    expect(screen.getByRole('heading', { name: /We couldn't find that page/i })).toBeInTheDocument();
    expect(document.title).toBe('Page Not Found | Barcode Studio');

    fireEvent.click(screen.getByRole('link', { name: /Download App/i }));
    expect(await screen.findByRole('heading', { name: /Download Barcode Studio Phone App/i })).toBeInTheDocument();
    expect(document.title).toBe('Download Mobile App | Barcode Studio');
    expect(window.location.pathname).toBe('/download');
    expect(screen.getByRole('link', { name: /Download Android APK/i })).toHaveAttribute(
      'href',
      expect.stringContaining('BarcodeStudio.apk'),
    );
    expect(screen.getByRole('link', { name: /Post Download Link on LinkedIn/i })).toHaveAttribute(
      'href',
      expect.stringContaining('linkedin.com/sharing/share-offsite'),
    );

    fireEvent.click(screen.getByRole('link', { name: /Privacy Policy/i }));
    expect(await screen.findByRole('heading', { name: /Privacy Policy/i })).toBeInTheDocument();
    expect(document.title).toBe('Privacy Policy | Barcode Studio');
    expect(window.location.pathname).toBe('/privacy');

    fireEvent.click(screen.getByRole('link', { name: /Terms & Conditions/i }));
    expect(await screen.findByRole('heading', { name: /Terms and Conditions/i })).toBeInTheDocument();
    expect(document.title).toBe('Terms & Conditions | Barcode Studio');
    expect(window.location.pathname).toBe('/terms');

    fireEvent.click(screen.getByRole('link', { name: /Back to Home/i }));
    expect(await screen.findByRole('heading', { name: /Code Scanner/i })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
  });
});
