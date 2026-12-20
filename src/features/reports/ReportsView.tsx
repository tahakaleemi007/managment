import {
  AlertTriangle,
  Database,
  FileSpreadsheet,
  FileText,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatInr } from '@/lib/gst';
import {
  exportAllShopData,
  listAuditLogs,
  listBills,
  listCreditNotes,
} from '@/lib/inventoryApi';
import { listProducts } from '@/lib/productsApi';
import {
  exportTabularCsv,
  exportTabularExcel,
  exportTabularPdf,
} from '@/lib/reportExports';
import {
  buildDeadStockReport,
  buildGstReport,
  buildProfitReport,
  buildStockValuationReport,
  computeCategorySales,
  computeDashboardKpis,
  computePaymentModeSales,
  computeSalesTrend,
  computeTopProducts,
  filterBillsByDateRange,
  filterCreditNotesByDateRange,
  getBillNetGrandTotal,
} from '@/lib/reportsEngine';
import { downloadBlob } from '@/lib/storage';
import type { AuditLogEntry, BillRecord, CreditNoteRecord } from '@/types/inventory';
import type { Product } from '@/types/product';

type ReportTab = 'sales' | 'gst' | 'valuation' | 'profit' | 'dead-stock' | 'audit';
type TrendGranularity = 'daily' | 'weekly' | 'monthly';

interface ReportsViewProps {
  onOpenLowStock?: () => void;
}

export function ReportsView({ onOpenLowStock }: ReportsViewProps) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bills, setBills] = useState<BillRecord[]>([]);
  const [creditNotes, setCreditNotes] = useState<CreditNoteRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [granularity, setGranularity] = useState<TrendGranularity>('daily');
  const [deadStockDays, setDeadStockDays] = useState('30');
  const [activeReport, setActiveReport] = useState<ReportTab>('sales');
  const [backingUp, setBackingUp] = useState(false);

  const loadReportsSnapshot = useCallback(async () => {
    const allBills: BillRecord[] = [];
    let page = 1;
    while (page <= 10) {
      const res = await listBills({ page, pageSize: 200 });
      allBills.push(...res.items);
      if (allBills.length >= res.total || res.items.length < 200) break;
      page += 1;
    }
    const [cnRes, prods, auditRes] = await Promise.all([
      listCreditNotes({ page: 1, pageSize: 200 }),
      listProducts(),
      listAuditLogs({ page: 1, pageSize: 100 }),
    ]);
    return { allBills, creditNotes: cnRes.items, prods, auditLogs: auditRes.items };
  }, []);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const snap = await loadReportsSnapshot();
      setBills(snap.allBills);
      setCreditNotes(snap.creditNotes);
      setProducts(snap.prods);
      setAuditLogs(snap.auditLogs);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load reports data.');
    } finally {
      setLoading(false);
    }
  }, [loadReportsSnapshot]);

  useEffect(() => {
    let active = true;
    loadReportsSnapshot()
      .then((snap) => {
        if (!active) return;
        setBills(snap.allBills);
        setCreditNotes(snap.creditNotes);
        setProducts(snap.prods);
        setAuditLogs(snap.auditLogs);
        setErrorMsg(null);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load reports data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadReportsSnapshot]);

  const kpis = useMemo(
    () => computeDashboardKpis(bills, creditNotes, products),
    [bills, creditNotes, products],
  );

  const filteredBills = useMemo(
    () => filterBillsByDateRange(bills, fromDate || undefined, toDate || undefined),
    [bills, fromDate, toDate],
  );

  const filteredCreditNotes = useMemo(
    () => filterCreditNotesByDateRange(creditNotes, fromDate || undefined, toDate || undefined),
    [creditNotes, fromDate, toDate],
  );

  const trend = useMemo(
    () => computeSalesTrend(filteredBills, granularity),
    [filteredBills, granularity],
  );
  const topProducts = useMemo(() => computeTopProducts(filteredBills, 10), [filteredBills]);
  const categorySales = useMemo(() => computeCategorySales(filteredBills), [filteredBills]);
  const paymentSales = useMemo(() => computePaymentModeSales(filteredBills), [filteredBills]);

  const gstReport = useMemo(() => buildGstReport(filteredBills), [filteredBills]);
  const valuationReport = useMemo(() => buildStockValuationReport(products), [products]);
  const profitReport = useMemo(() => buildProfitReport(filteredBills), [filteredBills]);
  const deadStock = useMemo(
    () => buildDeadStockReport(products, bills, Number(deadStockDays) || 30),
    [bills, deadStockDays, products],
  );

  const maxTrendSales = Math.max(1, ...trend.map((t) => t.sales));
  const maxTopRevenue = Math.max(1, ...topProducts.map((t) => t.revenue));
  const maxCatAmount = Math.max(1, ...categorySales.map((c) => c.amount));
  const maxPayAmount = Math.max(1, ...paymentSales.map((p) => p.amount));

  const getExportTable = (): {
    filenameBase: string;
    title: string;
    headers: string[];
    rows: Array<Array<string | number>>;
  } => {
    const rangeLabel = `${fromDate || 'all'} to ${toDate || 'now'}`;
    if (activeReport === 'sales') {
      return {
        filenameBase: 'sales-report',
        title: `Sales Report (${rangeLabel})`,
        headers: ['Invoice', 'Date', 'Status', 'Payment', 'Customer', 'Taxable', 'GST', 'Billed Total', 'Net Total'],
        rows: filteredBills.map((b) => [
          b.invoice_number,
          b.created_at.slice(0, 10),
          b.status,
          b.payment_mode.toUpperCase(),
          b.customer_name ?? '-',
          b.taxable_total,
          b.gst_total,
          b.grand_total,
          getBillNetGrandTotal(b),
        ]),
      };
    }
    if (activeReport === 'gst') {
      return {
        filenameBase: 'gst-report',
        title: `GST Summary Report (${rangeLabel})`,
        headers: ['GST %', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total GST', 'Gross Total'],
        rows: [
          ...gstReport.rows.map((r) => [
            `${r.gstPercent}%`,
            r.taxableAmount,
            r.cgstAmount,
            r.sgstAmount,
            r.igstAmount,
            r.totalGst,
            r.grossTotal,
          ]),
          [
            'TOTAL',
            gstReport.totals.taxableAmount,
            gstReport.totals.cgstAmount,
            gstReport.totals.sgstAmount,
            gstReport.totals.igstAmount,
            gstReport.totals.totalGst,
            gstReport.totals.grossTotal,
          ],
        ],
      };
    }
    if (activeReport === 'valuation') {
      return {
        filenameBase: 'stock-valuation',
        title: 'Stock Valuation Report',
        headers: ['Barcode', 'Product', 'Category', 'Stock Qty', 'Cost Price', 'Valuation'],
        rows: valuationReport.rows.map((r) => [
          r.barcode,
          r.name,
          r.category,
          r.stockQuantity,
          r.costPrice !== null ? r.costPrice : 'N/A',
          r.valuation !== null ? r.valuation : 'N/A',
        ]),
      };
    }
    if (activeReport === 'profit') {
      return {
        filenameBase: 'profit-report',
        title: `Profit Report (${rangeLabel})`,
        headers: ['Invoice', 'Date', 'Product', 'Qty', 'Net Revenue', 'Unit Cost', 'Profit'],
        rows: profitReport.rows.map((r) => [
          r.invoiceNumber,
          r.date.slice(0, 10),
          r.productName,
          r.quantity,
          r.netRevenue,
          r.costPrice !== null ? r.costPrice : 'N/A',
          r.profit !== null ? r.profit : 'N/A',
        ]),
      };
    }
    return {
      filenameBase: 'dead-stock-report',
      title: `Dead Stock (No sales in ${Number(deadStockDays) || 30} days)`,
      headers: ['Barcode', 'Product', 'Category', 'Stock Qty', 'Cost Value', 'Last Sold'],
      rows: deadStock.map((d) => [
        d.barcode,
        d.name,
        d.category,
        d.stockQuantity,
        d.costValue !== null ? d.costValue : 'N/A',
        d.lastSoldAt ? d.lastSoldAt.slice(0, 10) : 'Never',
      ]),
    };
  };

  const handleExport = (format: 'csv' | 'xls' | 'pdf') => {
    const tbl = getExportTable();
    if (format === 'csv') {
      exportTabularCsv(`${tbl.filenameBase}.csv`, tbl.headers, tbl.rows);
    } else if (format === 'xls') {
      exportTabularExcel(`${tbl.filenameBase}.xls`, tbl.filenameBase, tbl.headers, tbl.rows);
    } else {
      exportTabularPdf(
        `${tbl.filenameBase}.pdf`,
        tbl.title,
        `Generated ${new Date().toLocaleString()}`,
        tbl.headers,
        tbl.rows,
      );
    }
  };

  const handleFullBackup = async () => {
    setBackingUp(true);
    try {
      const json = await exportAllShopData();
      downloadBlob(
        `shop-backup-${new Date().toISOString().slice(0, 10)}.json`,
        new Blob([json], { type: 'application/json;charset=utf-8' }),
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Backup export failed.');
    } finally {
      setBackingUp(false);
    }
  };

  if (loading) {
    return (
      <div className="card flex items-center justify-center gap-2 py-12">
        <Loader2 size={20} className="spin-icon" />
        <span className="muted-text text-sm">Loading Reports Dashboard…</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="section-title">Reports & Analytics Dashboard</h2>
          <p className="muted-text text-xs">
            Sales, GST breakup, stock valuation, profit, dead stock, and full backup.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-secondary btn-sm touch-btn"
            disabled={backingUp}
            onClick={() => void handleFullBackup()}
          >
            <Database size={14} />
            <span>{backingUp ? 'Exporting…' : 'Export all data'}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm touch-btn"
            onClick={() => void fetchAll()}
          >
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {errorMsg ? (
        <div role="alert" className="alert alert-error">
          {errorMsg}
        </div>
      ) : null}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="card space-y-1">
          <span className="muted-text text-xs">Today&apos;s sales</span>
          <div className="kpi-value">{formatInr(kpis.todaysSales)}</div>
        </div>
        <div className="card space-y-1">
          <span className="muted-text text-xs">This month&apos;s sales</span>
          <div className="kpi-value">{formatInr(kpis.thisMonthSales)}</div>
        </div>
        <div className="card space-y-1">
          <span className="muted-text text-xs">Bills count</span>
          <div className="kpi-value">{kpis.billsCount}</div>
        </div>
        <div className="card space-y-1">
          <span className="muted-text text-xs">Average bill value</span>
          <div className="kpi-value">{formatInr(kpis.averageBillValue)}</div>
        </div>
        <div className="card space-y-1">
          <span className="muted-text text-xs">Total GST collected</span>
          <div className="kpi-value">{formatInr(kpis.totalGstCollected)}</div>
        </div>
        <div className="card space-y-1">
          <span className="muted-text text-xs">Items low on stock</span>
          <div className="flex items-center justify-between gap-2">
            <span className="kpi-value">{kpis.lowStockCount}</span>
            {kpis.lowStockCount > 0 && onOpenLowStock ? (
              <button type="button" className="btn btn-danger btn-sm" onClick={onOpenLowStock}>
                <AlertTriangle size={12} />
                <span>View</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Date Range Filters */}
      <div className="card grid grid-cols-1 gap-3 sm:grid-cols-4 items-end">
        <label className="field-group">
          <span className="text-xs">From date</span>
          <input
            type="date"
            className="input"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
        </label>
        <label className="field-group">
          <span className="text-xs">To date</span>
          <input
            type="date"
            className="input"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
        </label>
        <label className="field-group">
          <span className="text-xs">Dead stock window (days)</span>
          <input
            type="number"
            min="1"
            className="input"
            value={deadStockDays}
            onChange={(e) => setDeadStockDays(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="btn btn-secondary touch-btn"
          onClick={() => {
            setFromDate('');
            setToDate('');
          }}
        >
          Clear dates
        </button>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Sales Trend */}
        <div className="card space-y-3 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="section-title text-sm">Sales Trend</h3>
            <div className="segmented">
              {(['daily', 'weekly', 'monthly'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  className={granularity === g ? 'segmented-btn active' : 'segmented-btn'}
                  onClick={() => setGranularity(g)}
                >
                  {g[0]!.toUpperCase() + g.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {trend.length === 0 ? (
            <p className="muted-text text-sm py-8 text-center">No finalized sales in this range.</p>
          ) : (
            <div className="space-y-2">
              <svg
                viewBox={`0 0 ${Math.max(280, trend.length * 42)} 130`}
                className="w-full"
                role="img"
                aria-label="Sales trend chart"
              >
                {trend.map((b, idx) => {
                  const barH = Math.max(4, Math.round((b.sales / maxTrendSales) * 90));
                  const x = idx * 42 + 8;
                  const y = 104 - barH;
                  return (
                    <g key={b.label}>
                      <rect
                        x={x}
                        y={y}
                        width={26}
                        height={barH}
                        rx={4}
                        fill="var(--accent)"
                      />
                      <text
                        x={x + 13}
                        y={120}
                        textAnchor="middle"
                        fontSize="8"
                        fill="currentColor"
                      >
                        {b.label.slice(-5)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>

        {/* Top 10 Products */}
        <div className="card space-y-3 lg:col-span-6">
          <h3 className="section-title text-sm">Top 10 Selling Products</h3>
          {topProducts.length === 0 ? (
            <p className="muted-text text-sm py-8 text-center">No product sales yet.</p>
          ) : (
            <ul className="space-y-2">
              {topProducts.map((item) => (
                <li key={item.productId} className="space-y-1 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="truncate font-semibold">{item.name}</span>
                    <span>
                      {item.quantitySold} sold · {formatInr(item.revenue)}
                    </span>
                  </div>
                  <div className="chart-bar-track">
                    <div
                      className="chart-bar-fill"
                      style={{ width: `${Math.round((item.revenue / maxTopRevenue) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Sales by Category */}
        <div className="card space-y-3 lg:col-span-6">
          <h3 className="section-title text-sm">Sales by Category</h3>
          {categorySales.length === 0 ? (
            <p className="muted-text text-sm py-6 text-center">No category sales yet.</p>
          ) : (
            <ul className="space-y-2">
              {categorySales.map((c) => (
                <li key={c.label} className="space-y-1 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold">{c.label}</span>
                    <span>{formatInr(c.amount)}</span>
                  </div>
                  <div className="chart-bar-track">
                    <div
                      className="chart-bar-fill"
                      style={{ width: `${Math.round((c.amount / maxCatAmount) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Sales by Payment Mode */}
        <div className="card space-y-3 lg:col-span-6">
          <h3 className="section-title text-sm">Sales by Payment Mode</h3>
          <ul className="space-y-2">
            {paymentSales.map((p) => (
              <li key={p.label} className="space-y-1 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="font-semibold">
                    {p.label} ({p.count} bills)
                  </span>
                  <span>{formatInr(p.amount)}</span>
                </div>
                <div className="chart-bar-track">
                  <div
                    className="chart-bar-fill"
                    style={{ width: `${Math.round((p.amount / maxPayAmount) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Reports Tabs + Exports */}
      <div className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Report views">
            {(
              [
                ['sales', 'Sales'],
                ['gst', 'GST Report'],
                ['valuation', 'Stock Valuation'],
                ['profit', 'Profit'],
                ['dead-stock', 'Dead Stock'],
                ['audit', 'Audit Trail'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeReport === id}
                className={`chip ${activeReport === id ? 'chip-active' : ''}`}
                onClick={() => setActiveReport(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {activeReport !== 'audit' ? (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleExport('csv')}
              >
                <FileSpreadsheet size={14} />
                <span>CSV</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleExport('xls')}
              >
                <FileSpreadsheet size={14} />
                <span>Excel</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleExport('pdf')}
              >
                <FileText size={14} />
                <span>PDF</span>
              </button>
            </div>
          ) : null}
        </div>

        {/* Report Tables */}
        {activeReport === 'sales' ? (
          filteredBills.length === 0 ? (
            <p className="muted-text text-sm py-6 text-center">
              No bills found for the selected date range.
            </p>
          ) : (
            <div className="report-table-wrap">
              <table className="report-table">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Date</th>
                    <th>Status</th>
                    <th>Mode</th>
                    <th>Taxable</th>
                    <th>GST</th>
                    <th>Billed</th>
                    <th>Net Total</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBills.map((b) => (
                    <tr key={b.id}>
                      <td className="font-mono">{b.invoice_number}</td>
                      <td>{b.created_at.slice(0, 10)}</td>
                      <td>{b.status}</td>
                      <td>{b.payment_mode.toUpperCase()}</td>
                      <td>{formatInr(b.taxable_total)}</td>
                      <td>{formatInr(b.gst_total)}</td>
                      <td>{formatInr(b.grand_total)}</td>
                      <td className="font-semibold">{formatInr(getBillNetGrandTotal(b))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredCreditNotes.length > 0 ? (
                <p className="muted-text text-xs pt-2">
                  Note: {filteredCreditNotes.length} credit note(s) issued in this range totaling{' '}
                  {formatInr(
                    filteredCreditNotes.reduce((acc, c) => acc + c.grand_total, 0),
                  )}.
                </p>
              ) : null}
            </div>
          )
        ) : null}

        {activeReport === 'gst' ? (
          gstReport.rows.length === 0 ? (
            <p className="muted-text text-sm py-6 text-center">No GST transactions in this range.</p>
          ) : (
            <div className="report-table-wrap">
              <table className="report-table">
                <thead>
                  <tr>
                    <th>GST Rate</th>
                    <th>Taxable</th>
                    <th>CGST</th>
                    <th>SGST</th>
                    <th>IGST</th>
                    <th>Total GST</th>
                    <th>Gross Total</th>
                  </tr>
                </thead>
                <tbody>
                  {gstReport.rows.map((r) => (
                    <tr key={r.gstPercent}>
                      <td>{r.gstPercent}%</td>
                      <td>{formatInr(r.taxableAmount)}</td>
                      <td>{formatInr(r.cgstAmount)}</td>
                      <td>{formatInr(r.sgstAmount)}</td>
                      <td>{formatInr(r.igstAmount)}</td>
                      <td>{formatInr(r.totalGst)}</td>
                      <td className="font-semibold">{formatInr(r.grossTotal)}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td>TOTAL</td>
                    <td>{formatInr(gstReport.totals.taxableAmount)}</td>
                    <td>{formatInr(gstReport.totals.cgstAmount)}</td>
                    <td>{formatInr(gstReport.totals.sgstAmount)}</td>
                    <td>{formatInr(gstReport.totals.igstAmount)}</td>
                    <td>{formatInr(gstReport.totals.totalGst)}</td>
                    <td>{formatInr(gstReport.totals.grossTotal)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )
        ) : null}

        {activeReport === 'valuation' ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-3 text-xs">
              <span className="badge badge-accent">
                Total Known Valuation: {formatInr(valuationReport.totalKnownValue)}
              </span>
              {valuationReport.missingCostCount > 0 ? (
                <span className="badge">
                  {valuationReport.missingCostCount} stocked item(s) missing cost price (shown as N/A)
                </span>
              ) : null}
            </div>
            {valuationReport.rows.length === 0 ? (
              <p className="muted-text text-sm py-6 text-center">No products in inventory.</p>
            ) : (
              <div className="report-table-wrap">
                <table className="report-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Barcode</th>
                      <th>Stock</th>
                      <th>Cost Price</th>
                      <th>Valuation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {valuationReport.rows.map((r) => (
                      <tr key={r.id}>
                        <td>{r.name}</td>
                        <td className="font-mono">{r.barcode}</td>
                        <td>{r.stockQuantity}</td>
                        <td>{r.costPrice !== null ? formatInr(r.costPrice) : 'N/A'}</td>
                        <td className="font-semibold">
                          {r.valuation !== null ? formatInr(r.valuation) : 'N/A'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}

        {activeReport === 'profit' ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-3 text-xs">
              <span className="badge badge-accent">
                Known Profit: {formatInr(profitReport.totalKnownProfit)}
              </span>
              {profitReport.missingCostLines > 0 ? (
                <span className="badge">
                  {profitReport.missingCostLines} sold line(s) missing cost price (shown as N/A)
                </span>
              ) : null}
            </div>
            {profitReport.rows.length === 0 ? (
              <p className="muted-text text-sm py-6 text-center">No finalized sales in this range.</p>
            ) : (
              <div className="report-table-wrap">
                <table className="report-table">
                  <thead>
                    <tr>
                      <th>Invoice</th>
                      <th>Product</th>
                      <th>Qty</th>
                      <th>Net Revenue</th>
                      <th>Unit Cost</th>
                      <th>Profit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {profitReport.rows.map((r, i) => (
                      <tr key={`${r.invoiceNumber}-${i}`}>
                        <td className="font-mono">{r.invoiceNumber}</td>
                        <td>{r.productName}</td>
                        <td>{r.quantity}</td>
                        <td>{formatInr(r.netRevenue)}</td>
                        <td>{r.costPrice !== null ? formatInr(r.costPrice) : 'N/A'}</td>
                        <td className="font-semibold">
                          {r.profit !== null ? formatInr(r.profit) : 'N/A'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}

        {activeReport === 'dead-stock' ? (
          deadStock.length === 0 ? (
            <p className="muted-text text-sm py-6 text-center">
              No dead stock found for {deadStockDays} days.
            </p>
          ) : (
            <div className="report-table-wrap">
              <table className="report-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Barcode</th>
                    <th>Stock</th>
                    <th>Cost Value</th>
                    <th>Last Sold</th>
                  </tr>
                </thead>
                <tbody>
                  {deadStock.map((d) => (
                    <tr key={d.id}>
                      <td>{d.name}</td>
                      <td className="font-mono">{d.barcode}</td>
                      <td>{d.stockQuantity}</td>
                      <td>{d.costValue !== null ? formatInr(d.costValue) : 'N/A'}</td>
                      <td>{d.lastSoldAt ? d.lastSoldAt.slice(0, 10) : 'Never'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}

        {activeReport === 'audit' ? (
          auditLogs.length === 0 ? (
            <p className="muted-text text-sm py-6 text-center">No audit events recorded yet.</p>
          ) : (
            <ul className="space-y-2">
              {auditLogs.map((log) => (
                <li key={log.id} className="bill-list-row flex-wrap">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="badge badge-accent">{log.action}</span>
                      <span className="font-semibold text-sm">{log.summary}</span>
                    </div>
                    <div className="muted-text text-xs">
                      {new Date(log.created_at).toLocaleString()} · By {log.actor_name} ({log.actor_role})
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )
        ) : null}
      </div>
    </div>
  );
}
