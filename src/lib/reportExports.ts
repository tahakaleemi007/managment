import { jsPDF } from 'jspdf';
import { formatInr } from '@/lib/gst';
import { downloadBlob } from '@/lib/storage';
import type { BillRecord, CreditNoteRecord } from '@/types/inventory';

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function exportTabularCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>,
): void {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const bodyLines = rows.map((row) =>
    row.map((cell) => escapeCsvCell(String(cell))).join(','),
  );
  const csv = `\uFEFF${[headerLine, ...bodyLines].join('\n')}`;
  downloadBlob(filename, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
}

export function exportTabularExcel(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number>>,
): void {
  const headerCells = headers
    .map((h) => `<Cell><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`)
    .join('');

  const dataRows = rows
    .map((row) => {
      const cells = row
        .map((cell) => {
          const isNum = typeof cell === 'number' && Number.isFinite(cell);
          return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${escapeXml(String(cell))}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cells}</Row>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="${escapeXml(sheetName.slice(0, 31))}">
  <Table>
   <Row>${headerCells}</Row>
   ${dataRows}
  </Table>
 </Worksheet>
</Workbook>`;

  downloadBlob(
    filename,
    new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8' }),
  );
}

export function exportTabularPdf(
  filename: string,
  title: string,
  subtitle: string,
  headers: string[],
  rows: Array<Array<string | number>>,
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 32;
  const colWidth = (pageWidth - margin * 2) / Math.max(1, headers.length);

  let y = 40;
  doc.setFontSize(14);
  doc.text(title, margin, y);
  y += 16;
  doc.setFontSize(9);
  doc.text(subtitle, margin, y);
  y += 18;

  const drawRow = (cells: Array<string | number>, bold = false) => {
    if (y > pageHeight - 36) {
      doc.addPage();
      y = 40;
    }
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(8);
    cells.forEach((cell, idx) => {
      const txt = String(cell).replace(/₹/g, 'INR ').slice(0, 30);
      doc.text(txt, margin + idx * colWidth, y);
    });
    y += 15;
  };

  drawRow(headers, true);
  doc.line(margin, y - 10, pageWidth - margin, y - 10);
  rows.forEach((r) => drawRow(r, false));

  doc.save(filename);
}

export function exportInvoicePdf(bill: BillRecord): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  let y = 44;
  doc.setFontSize(15);
  doc.text(`TAX INVOICE: ${bill.invoice_number}`, 40, y);
  y += 18;
  doc.setFontSize(10);
  doc.text(
    `Date: ${new Date(bill.created_at).toLocaleString()} | Status: ${bill.status.toUpperCase()} | Mode: ${bill.payment_mode.toUpperCase()} | Supply: ${bill.supply_type === 'intra' ? 'Intra-state (CGST+SGST)' : 'Inter-state (IGST)'}`,
    40,
    y,
  );
  y += 16;
  if (bill.customer_name || bill.customer_phone) {
    doc.text(
      `Customer: ${bill.customer_name ?? '-'} ${bill.customer_phone ? `(${bill.customer_phone})` : ''}`,
      40,
      y,
    );
    y += 16;
  }
  y += 8;

  doc.setFont('helvetica', 'bold');
  doc.text('Item', 40, y);
  doc.text('Qty', 250, y);
  doc.text('GST%', 310, y);
  doc.text('Taxable', 370, y);
  doc.text('Total', 470, y);
  y += 8;
  doc.line(40, y, 550, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  for (const item of bill.items) {
    const label = (item.variant ? `${item.product_name} (${item.variant})` : item.product_name).slice(0, 34);
    doc.text(label, 40, y);
    doc.text(String(item.quantity), 250, y);
    doc.text(`${item.gst_percent}%`, 310, y);
    doc.text(formatInr(item.taxable_amount).replace('₹', 'INR '), 370, y);
    doc.text(formatInr(item.line_total).replace('₹', 'INR '), 470, y);
    y += 16;
  }

  y += 10;
  doc.line(40, y, 550, y);
  y += 18;
  doc.setFont('helvetica', 'bold');
  doc.text(`Taxable Total: ${formatInr(bill.taxable_total).replace('₹', 'INR ')}`, 40, y);
  y += 15;
  if (bill.supply_type === 'intra') {
    doc.text(
      `CGST: ${formatInr(bill.cgst_total).replace('₹', 'INR ')} | SGST: ${formatInr(bill.sgst_total).replace('₹', 'INR ')}`,
      40,
      y,
    );
  } else {
    doc.text(`IGST: ${formatInr(bill.igst_total).replace('₹', 'INR ')}`, 40, y);
  }
  y += 18;
  doc.setFontSize(12);
  doc.text(`Grand Total: ${formatInr(bill.grand_total).replace('₹', 'INR ')}`, 40, y);

  if (bill.status === 'cancelled' && bill.cancel_reason) {
    y += 24;
    doc.setFontSize(10);
    doc.text(`CANCELLED: ${bill.cancel_reason}`, 40, y);
  }

  doc.save(`${bill.invoice_number}.pdf`);
}

export function exportCreditNotePdf(note: CreditNoteRecord): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  let y = 44;
  doc.setFontSize(15);
  doc.text(`CREDIT NOTE: ${note.credit_note_number}`, 40, y);
  y += 18;
  doc.setFontSize(10);
  doc.text(`Original Invoice: ${note.invoice_number}`, 40, y);
  y += 15;
  doc.text(`Date: ${new Date(note.created_at).toLocaleString()} | Reason: ${note.reason}`, 40, y);
  y += 24;

  doc.setFont('helvetica', 'bold');
  doc.text('Returned Item', 40, y);
  doc.text('Qty', 280, y);
  doc.text('GST%', 340, y);
  doc.text('Credit Total', 440, y);
  y += 8;
  doc.line(40, y, 550, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  for (const item of note.items) {
    doc.text(item.product_name.slice(0, 36), 40, y);
    doc.text(String(item.quantity), 280, y);
    doc.text(`${item.gst_percent}%`, 340, y);
    doc.text(formatInr(item.line_total).replace('₹', 'INR '), 440, y);
    y += 16;
  }

  y += 12;
  doc.line(40, y, 550, y);
  y += 18;
  doc.setFont('helvetica', 'bold');
  doc.text(
    `Credit Taxable: ${formatInr(note.taxable_total).replace('₹', 'INR ')} | GST: ${formatInr(note.gst_total).replace('₹', 'INR ')}`,
    40,
    y,
  );
  y += 18;
  doc.setFontSize(12);
  doc.text(`Total Credit: ${formatInr(note.grand_total).replace('₹', 'INR ')}`, 40, y);
  doc.save(`${note.credit_note_number}.pdf`);
}

/**
 * Prints a 58mm or 80mm thermal POS receipt via an isolated iframe.
 */
export function printThermalInvoice(bill: BillRecord, widthMm: 58 | 80 = 80): void {
  const itemRows = bill.items
    .map((item) => {
      const label = escapeXml(
        item.variant ? `${item.product_name} (${item.variant})` : item.product_name,
      );
      return `<tr>
        <td>${label}<br/><small>${item.quantity} x ${escapeXml(formatInr(item.unit_price))} (${item.gst_percent}% GST)</small></td>
        <td style="text-align:right;vertical-align:top;">${escapeXml(formatInr(item.line_total))}</td>
      </tr>`;
    })
    .join('');

  const taxLines =
    bill.supply_type === 'intra'
      ? `<div><span>CGST</span><span>${escapeXml(formatInr(bill.cgst_total))}</span></div>
         <div><span>SGST</span><span>${escapeXml(formatInr(bill.sgst_total))}</span></div>`
      : `<div><span>IGST</span><span>${escapeXml(formatInr(bill.igst_total))}</span></div>`;

  const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${escapeXml(bill.invoice_number)}</title>
    <style>
      @page { size: ${widthMm}mm auto; margin: 3mm; }
      body {
        width: ${widthMm - 6}mm;
        margin: 0 auto;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: ${widthMm === 58 ? '10px' : '11px'};
        color: #000;
        background: #fff;
      }
      .center { text-align: center; }
      .hr { border-top: 1px dashed #000; margin: 6px 0; }
      table { width: 100%; border-collapse: collapse; }
      td { padding: 2px 0; }
      .row { display: flex; justify-content: space-between; margin: 2px 0; }
      .tot { font-weight: 700; font-size: ${widthMm === 58 ? '12px' : '13px'}; }
    </style>
  </head>
  <body>
    <div class="center">
      <strong>TAX INVOICE</strong><br/>
      <span>${escapeXml(bill.invoice_number)}</span><br/>
      <small>${escapeXml(new Date(bill.created_at).toLocaleString())}</small><br/>
      <small>Mode: ${escapeXml(bill.payment_mode.toUpperCase())}${bill.status === 'cancelled' ? ' · CANCELLED' : ''}</small>
    </div>
    ${bill.customer_name ? `<div>Customer: ${escapeXml(bill.customer_name)}</div>` : ''}
    <div class="hr"></div>
    <table>${itemRows}</table>
    <div class="hr"></div>
    <div class="row"><span>Taxable</span><span>${escapeXml(formatInr(bill.taxable_total))}</span></div>
    ${taxLines.replace(/<div>/g, '<div class="row">')}
    <div class="hr"></div>
    <div class="row tot"><span>TOTAL</span><span>${escapeXml(formatInr(bill.grand_total))}</span></div>
    ${bill.cancel_reason ? `<div class="hr"></div><div>CANCELLED: ${escapeXml(bill.cancel_reason)}</div>` : ''}
    <div class="hr"></div>
    <div class="center"><small>Thank you!</small></div>
  </body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const cleanup = () => setTimeout(() => iframe.remove(), 1000);
  try {
    const doc = iframe.contentWindow?.document;
    if (doc && iframe.contentWindow) {
      doc.open();
      doc.write(html);
      doc.close();
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      cleanup();
      return;
    }
  } catch {
    // Fallback below
  }
  cleanup();
  window.print();
}
