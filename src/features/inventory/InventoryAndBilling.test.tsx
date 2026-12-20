import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BillCheckoutPanel } from '@/components/BillCheckoutPanel';
import { InventoryView } from '@/features/inventory/InventoryView';
import * as inventoryApi from '@/lib/inventoryApi';
import * as productsApi from '@/lib/productsApi';
import type { BillRecord } from '@/types/inventory';
import type { Product } from '@/types/product';

const lowStockShirt: Product = {
  id: 'prod-shirt',
  barcode: '2001000000018',
  name: 'Cotton Shirt',
  price: 525,
  gst_percent: 5,
  price_includes_gst: true,
  category: 'Clothes',
  brand: 'Basics',
  variant: 'M / Navy',
  sku: null,
  hsn_code: '6105',
  cost_price: 300,
  stock_quantity: 2,
  unit: 'pcs',
  description: null,
  image_url: null,
  low_stock_threshold: 5,
  parent_product_id: null,
  created_at: '2026-12-20T00:00:00.000Z',
  updated_at: '2026-12-20T00:00:00.000Z',
};

const sampleBill: BillRecord = {
  id: 'bill-1',
  invoice_number: 'INV-20261220-ABC123',
  status: 'finalized',
  payment_mode: 'cash',
  supply_type: 'intra',
  customer_name: null,
  customer_phone: null,
  taxable_total: 500,
  cgst_total: 12.5,
  sgst_total: 12.5,
  igst_total: 0,
  gst_total: 25,
  grand_total: 525,
  cancel_reason: null,
  cancelled_by: null,
  cancelled_at: null,
  created_by: 'Owner',
  created_by_role: 'admin',
  created_at: '2026-12-20T10:00:00.000Z',
  items: [
    {
      id: 'bi-1',
      bill_id: 'bill-1',
      product_id: 'prod-shirt',
      barcode: '2001000000018',
      product_name: 'Cotton Shirt',
      category: 'Clothes',
      variant: 'M / Navy',
      hsn_code: '6105',
      unit_price: 525,
      cost_price_snapshot: 300,
      gst_percent: 5,
      price_includes_gst: true,
      quantity: 2,
      returned_quantity: 0,
      deducted_quantity: 2,
      taxable_amount: 1000,
      cgst_amount: 25,
      sgst_amount: 25,
      igst_amount: 0,
      gst_amount: 50,
      line_total: 1050,
    },
  ],
};

describe('Billing oversell guard, cancel, returns, low-stock, and variants', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks Staff oversell and allows Admin oversell override when checked', async () => {
    const finalizeSpy = vi.spyOn(inventoryApi, 'finalizeBill').mockResolvedValue({
      id: 'bill-1',
      invoice_number: 'INV-20261220-ABC123',
      grand_total: 1575,
    });
    vi.spyOn(inventoryApi, 'getBillByInvoiceNumber').mockResolvedValue(sampleBill);

    // Staff cannot finalize 3 when stock is 2
    const { rerender } = render(
      <BillCheckoutPanel
        billItems={[{ product: lowStockShirt, quantity: 3 }]}
        actorName="Cashier"
        actorRole="staff"
        onUpdateQty={vi.fn()}
        onClearBill={vi.fn()}
        onBillFinalized={vi.fn()}
      />,
    );

    expect(screen.getByText(/Insufficient stock for Cotton Shirt/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Finalize Bill/i })).toBeDisabled();

    // Admin sees override checkbox and can finalize once checked
    rerender(
      <BillCheckoutPanel
        billItems={[{ product: lowStockShirt, quantity: 3 }]}
        actorName="Owner"
        actorRole="admin"
        onUpdateQty={vi.fn()}
        onClearBill={vi.fn()}
        onBillFinalized={vi.fn()}
      />,
    );

    const finalizeBtn = screen.getByRole('button', { name: /Finalize Bill/i });
    expect(finalizeBtn).toBeDisabled();

    fireEvent.click(screen.getByLabelText(/Admin override/i));
    expect(finalizeBtn).toBeEnabled();
    fireEvent.click(finalizeBtn);

    await waitFor(() => {
      expect(finalizeSpy).toHaveBeenCalledWith(
        expect.objectContaining({ allowOversell: true }),
      );
    });
  });

  it('handles low-stock tab, bill cancellation with reason, returns/credit notes, and empty ledger state', async () => {
    vi.spyOn(productsApi, 'listProducts').mockResolvedValue([lowStockShirt]);
    vi.spyOn(inventoryApi, 'listBills').mockResolvedValue({ items: [sampleBill], total: 1 });
    vi.spyOn(inventoryApi, 'listCreditNotes').mockResolvedValue({ items: [], total: 0 });
    vi.spyOn(inventoryApi, 'listStockLedger').mockResolvedValue({ items: [], total: 0 });
    const cancelSpy = vi.spyOn(inventoryApi, 'cancelBill').mockResolvedValue(undefined);
    const returnSpy = vi.spyOn(inventoryApi, 'processBillReturn').mockResolvedValue({
      id: 'cn-1',
      credit_note_number: 'CN-20261220-001',
      grand_total: 525,
    });

    render(
      <InventoryView
        userRole="admin"
        actorName="Owner"
        soundEnabled={false}
        vibrationEnabled={false}
        onInventoryChanged={vi.fn()}
      />,
    );

    // Low stock tab shows shirt (stock 2 <= 5)
    expect(await screen.findByRole('tab', { name: /Low Stock \(1\)/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Low Stock \(1\)/i }));
    expect(screen.getByText(/2 pcs left/i)).toBeInTheDocument();

    // Bills & Returns: expand items, return item -> credit note
    fireEvent.click(screen.getByRole('tab', { name: /Bills & Returns/i }));
    expect(await screen.findByText('INV-20261220-ABC123')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Items \(1\)/i }));
    expect(screen.getByText(/Cotton Shirt \(M \/ Navy\)/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Print 80mm/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Return items/i }));
    fireEvent.change(screen.getByLabelText(/Return qty for Cotton Shirt/i), {
      target: { value: '1' },
    });
    fireEvent.change(screen.getByPlaceholderText(/Return reason/i), {
      target: { value: 'Size exchange' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Process Return & Issue Credit Note/i }));

    await waitFor(() => {
      expect(returnSpy).toHaveBeenCalledWith(
        expect.objectContaining({ billId: 'bill-1', reason: 'Size exchange' }),
      );
    });

    // Cancel bill with reason
    fireEvent.click(screen.getByRole('button', { name: /Cancel bill/i }));
    fireEvent.change(screen.getByPlaceholderText(/Mandatory cancellation reason/i), {
      target: { value: 'Mistake bill' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Confirm Cancel & Restore Stock/i }));

    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledWith(
        expect.objectContaining({ billId: 'bill-1', reason: 'Mistake bill' }),
      );
    });

    // Empty ledger state
    fireEvent.click(screen.getByRole('tab', { name: /^Ledger$/i }));
    expect(await screen.findByText(/No stock movements recorded yet/i)).toBeInTheDocument();
  });
});
