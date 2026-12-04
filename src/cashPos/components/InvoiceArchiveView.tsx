import React, { useState, useMemo } from 'react';
import {
  Search,
  Printer,
  FileText,
  Cloud,
  CloudOff,
  CheckCircle2,
  Clock,
  ChevronLeft,
  ChevronRight,
  CopyCheck,
  X,
  Download,
  HardDrive,
} from 'lucide-react';
import type { CashInvoice, StoreSettings } from '../../types/index.ts';
import { MAX_CASH_INVOICES, searchInvoicesByNumber } from '../cashPosLogic.ts';
import { convertToCSV, downloadFile, printFormattedReport } from '../../utils/exportUtils.ts';

interface InvoiceArchiveViewProps {
  invoices: CashInvoice[];
  settings: StoreSettings;
  onPrintDuplicateThermal: (invoice: CashInvoice) => void;
}

const PAGE_SIZE = 25;

export const InvoiceArchiveView: React.FC<InvoiceArchiveViewProps> = ({
  invoices,
  settings,
  onPrintDuplicateThermal,
}) => {
  const curr = settings.currencySymbol;
  const [searchQuery, setSearchQuery] = useState('');
  const [syncFilter, setSyncFilter] = useState<'all' | 'synced' | 'pending'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedInvoice, setSelectedInvoice] = useState<CashInvoice | null>(null);
  const [searchFeedback, setSearchFeedback] = useState<string | null>(null);

  const filteredInvoices = useMemo(() => {
    const byQuery = searchInvoicesByNumber(invoices, searchQuery);
    if (syncFilter === 'all') return byQuery;
    if (syncFilter === 'synced') return byQuery.filter((i) => i.driveSyncStatus === 'synced');
    return byQuery.filter((i) => i.driveSyncStatus !== 'synced');
  }, [invoices, searchQuery, syncFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageItems = filteredInvoices.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const capacityPercent = Math.min(100, Math.round((invoices.length / MAX_CASH_INVOICES) * 100));
  const pendingSyncCount = invoices.filter((i) => i.driveSyncStatus !== 'synced').length;

  const handleQuickFindSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    if (filteredInvoices.length > 0) {
      setSearchFeedback(null);
      setSelectedInvoice(filteredInvoices[0]);
    } else {
      setSearchFeedback(`No stored invoice found matching "${searchQuery.trim()}".`);
    }
  };

  const handlePrintA4Duplicate = (inv: CashInvoice) => {
    const headers = ['Code #', 'Description', 'Sale Price', 'Sold Qty', 'Total'];
    const rows = inv.items.map((item) => [
      `#${item.codeNumber}`,
      item.description,
      `${curr}${item.unitSalePrice.toLocaleString()}`,
      item.soldQuantity,
      `${curr}${item.totalPrice.toLocaleString()}`,
    ]);
    const summary =
      `Invoice #: ${inv.invoiceNumber} (DUPLICATE COPY) | Date: ${new Date(inv.createdAt).toLocaleString()} | ` +
      `Customer: ${inv.customerName}${inv.customerPhone ? ` (${inv.customerPhone})` : ''} | Operator: ${inv.operatorName} | ` +
      `Grand Total: ${curr}${inv.grandTotal.toLocaleString()} (${inv.paymentMethod.toUpperCase()})` +
      (inv.notes ? ` | Note: ${inv.notes}` : '');
    printFormattedReport(
      `DUPLICATE CASH INVOICE — ${inv.invoiceNumber}`,
      headers,
      rows,
      summary,
      settings.storeName
    );
  };

  const handleExportArchiveCSV = () => {
    const headers = [
      'Invoice #',
      'Date',
      'Customer',
      'Phone',
      'Items Count',
      'Subtotal',
      'Discount',
      'Tax',
      'Grand Total',
      'Payment Mode',
      'Operator',
      'Google Drive Sync',
      'Notes',
    ];
    const rows = filteredInvoices.map((inv) => [
      inv.invoiceNumber,
      new Date(inv.createdAt).toLocaleString(),
      inv.customerName,
      inv.customerPhone || '-',
      inv.items.reduce((s, it) => s + it.soldQuantity, 0),
      inv.subtotal,
      inv.discount,
      inv.taxAmount,
      inv.grandTotal,
      inv.paymentMethod,
      inv.operatorName,
      inv.driveSyncStatus,
      inv.notes || '-',
    ]);
    const csv = convertToCSV(headers, rows);
    downloadFile(csv, `cash-invoices-archive-${new Date().toISOString().split('T')[0]}.csv`, 'text/csv');
  };

  const brandHex = settings.brandPrimaryHex || '#059669';

  return (
    <div className="space-y-5">
      {/* Search & Capacity Header */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 text-emerald-700 font-bold text-xs uppercase tracking-wider mb-1">
              <CopyCheck className="w-4 h-4" />
              <span>20,000-Invoice Archive &amp; Duplicate Lookup</span>
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              Search Invoice Number to Open &amp; Reprint Duplicate Copy
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Every invoice is stored locally in IndexedDB (up to 20,000 records) and synced with Google Drive.
            </p>
          </div>

          {/* Capacity & Export */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-xs min-w-[200px]">
              <div className="flex items-center justify-between font-bold text-emerald-900">
                <span className="flex items-center space-x-1">
                  <HardDrive className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Archive Capacity:</span>
                </span>
                <span>{invoices.length.toLocaleString()} / 20,000</span>
              </div>
              <div className="w-full h-2 rounded-full bg-emerald-100 mt-1.5 overflow-hidden">
                <div
                  style={{ width: `${Math.max(2, capacityPercent)}%`, backgroundColor: brandHex }}
                  className="h-full rounded-full transition-all"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleExportArchiveCSV}
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 flex items-center space-x-1.5 transition min-h-[42px]"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <form onSubmit={handleQuickFindSubmit} className="flex flex-col sm:flex-row gap-2.5 pt-3 border-t border-slate-100">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchFeedback(null);
                setCurrentPage(1);
              }}
              placeholder="Enter exact Invoice Number (e.g. INV-00001 or 1) to open full invoice..."
              className="w-full pl-10 pr-4 py-3.5 rounded-2xl bg-slate-50 border-2 border-emerald-500/35 focus:border-emerald-600 text-sm font-mono font-bold text-slate-900 focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="submit"
            style={{ backgroundColor: brandHex }}
            className="px-5 py-3.5 rounded-2xl hover:opacity-95 text-white font-black text-xs flex items-center justify-center space-x-1.5 shadow-md shadow-emerald-600/20 transition min-h-[48px]"
          >
            <FileText className="w-4 h-4" />
            <span>Open Invoice</span>
          </button>

          <div className="flex space-x-1 bg-slate-100 p-1.5 rounded-2xl text-xs">
            {[
              { id: 'all', label: `All (${invoices.length})` },
              { id: 'synced', label: 'Synced' },
              { id: 'pending', label: `Pending (${pendingSyncCount})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setSyncFilter(f.id as any);
                  setCurrentPage(1);
                }}
                className={`px-3 py-2 rounded-xl font-bold transition ${
                  syncFilter === f.id
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </form>

        {searchFeedback && (
          <p className="text-xs text-rose-600 font-semibold">{searchFeedback}</p>
        )}
      </div>

      {/* Invoices Table */}
      <div className="bg-white border border-slate-200 rounded-3xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase font-semibold border-b border-slate-200">
              <tr>
                <th className="py-3.5 px-4">Invoice #</th>
                <th className="py-3.5 px-4">Date &amp; Time</th>
                <th className="py-3.5 px-4">Customer / Operator</th>
                <th className="py-3.5 px-4">Items Summary</th>
                <th className="py-3.5 px-4 text-right">Grand Total</th>
                <th className="py-3.5 px-4 text-center">Drive Sync</th>
                <th className="py-3.5 px-4 text-right">Duplicate Print</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    {invoices.length === 0
                      ? 'No cash invoices recorded yet. Create an invoice in Billing POS.'
                      : `No invoice matched "${searchQuery}".`}
                  </td>
                </tr>
              ) : (
                pageItems.map((inv) => (
                  <tr
                    key={inv.id}
                    onClick={() => setSelectedInvoice(inv)}
                    className="hover:bg-emerald-50/40 cursor-pointer transition"
                  >
                    <td className="py-3.5 px-4 font-mono font-black text-emerald-700">
                      {inv.invoiceNumber}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">
                      {new Date(inv.createdAt).toLocaleString([], {
                        year: 'numeric',
                        month: 'short',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{inv.customerName}</div>
                      <div className="text-[10px] text-slate-500">Op: {inv.operatorName}</div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 max-w-[240px] truncate">
                      {inv.items.map((i) => `[#${i.codeNumber}] ${i.description} ×${i.soldQuantity}`).join(', ')}
                    </td>
                    <td className="py-3.5 px-4 text-right font-black text-slate-900 text-sm">
                      {curr}{inv.grandTotal.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      {inv.driveSyncStatus === 'synced' ? (
                        <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Synced</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">
                          <Clock className="w-3 h-3" />
                          <span>Pending</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end space-x-2">
                        <button
                          type="button"
                          onClick={() => setSelectedInvoice(inv)}
                          className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] min-h-[36px]"
                        >
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => onPrintDuplicateThermal(inv)}
                          className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 font-bold text-[11px] flex items-center space-x-1 transition min-h-[36px]"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Duplicate</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>
              Page {safePage} of {totalPages} ({filteredInvoices.length.toLocaleString()} invoices)
            </span>
            <div className="flex space-x-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="p-2.5 rounded-xl bg-slate-100 hover:bg-emerald-50 text-slate-700 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="p-2.5 rounded-xl bg-slate-100 hover:bg-emerald-50 text-slate-700 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Full Invoice Inspection & Duplicate Print Modal */}
      {selectedInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-4 my-auto">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100">
              <div>
                <div className="flex items-center space-x-2">
                  <span className="font-mono text-lg font-black text-emerald-700">
                    {selectedInvoice.invoiceNumber}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold uppercase">
                    Stored Record
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {new Date(selectedInvoice.createdAt).toLocaleString()} • Operator: {selectedInvoice.operatorName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="p-2 text-slate-400 hover:text-slate-700 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
              <div>
                <div className="text-slate-500">Customer</div>
                <div className="font-bold text-slate-900">{selectedInvoice.customerName}</div>
              </div>
              <div>
                <div className="text-slate-500">Phone</div>
                <div className="font-bold text-slate-900">{selectedInvoice.customerPhone || '-'}</div>
              </div>
              <div>
                <div className="text-slate-500">Payment Mode</div>
                <div className="font-bold text-slate-900 uppercase">
                  {selectedInvoice.paymentMethod.replace('_', ' ')}
                </div>
              </div>
            </div>

            {/* Full Itemized Table */}
            <div className="border border-slate-200 rounded-2xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase">
                  <tr>
                    <th className="py-2.5 px-3">Code #</th>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3 text-right">Sale Price</th>
                    <th className="py-2.5 px-3 text-center">Qty</th>
                    <th className="py-2.5 px-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedInvoice.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 px-3 font-mono font-bold text-emerald-700">
                        #{item.codeNumber}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        {item.description}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-600">
                        {curr}{item.unitSalePrice.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold text-slate-900">{item.soldQuantity}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                        {curr}{item.totalPrice.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selectedInvoice.notes && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                <strong>Note:</strong> {selectedInvoice.notes}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
              <div className="space-y-0.5 text-slate-600">
                <div>
                  Subtotal: <strong>{curr}{selectedInvoice.subtotal.toLocaleString()}</strong>
                  {selectedInvoice.discount > 0 && ` • Discount: -${curr}${selectedInvoice.discount.toLocaleString()}`}
                  {selectedInvoice.taxAmount > 0 && ` • Tax: ${curr}${selectedInvoice.taxAmount.toLocaleString()}`}
                </div>
                <div className="text-base font-black text-emerald-700">
                  Grand Total: {curr}{selectedInvoice.grandTotal.toLocaleString()}
                  <span className="text-xs font-normal text-slate-500 ml-2">
                    (Paid: {curr}{selectedInvoice.amountTendered.toLocaleString()} • Change: {curr}{selectedInvoice.changeReturned.toLocaleString()})
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handlePrintA4Duplicate(selectedInvoice)}
                  className="px-4 py-3.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center space-x-1.5 transition min-h-[48px]"
                >
                  <FileText className="w-4 h-4" />
                  <span>Print A4 / PDF</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const inv = selectedInvoice;
                    setSelectedInvoice(null);
                    onPrintDuplicateThermal(inv);
                  }}
                  style={{ backgroundColor: brandHex }}
                  className="px-5 py-3.5 rounded-2xl hover:opacity-95 text-white font-black text-xs flex items-center justify-center space-x-2 shadow-lg shadow-emerald-600/20 transition min-h-[48px]"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Duplicate Thermal</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
