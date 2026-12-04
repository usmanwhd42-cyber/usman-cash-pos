import React, { useState, useRef, useMemo } from 'react';
import {
  Barcode,
  Plus,
  Minus,
  Trash2,
  Printer,
  ShoppingBag,
  AlertCircle,
  CheckCircle2,
  FileText,
  Banknote,
  CreditCard,
  Smartphone,
  Building2,
  Search,
  RefreshCw,
} from 'lucide-react';
import type {
  CashInvoice,
  CashInvoiceItem,
  ClothingProduct,
  PaymentMethod,
  StoreSettings,
  UserAccount,
} from '../../types/index.ts';
import {
  addOrIncrementProductInInvoice,
  calculateCashTotals,
  findProductByCode,
  generateCashInvoiceNumber,
  getProductCode,
  updateCashInvoiceItemQty,
} from '../cashPosLogic.ts';
import { playRetailSound } from '../../utils/storage.ts';

interface CashInvoiceCreatorProps {
  products: ClothingProduct[];
  settings: StoreSettings;
  currentUser: UserAccount;
  lastSequenceNumber: number;
  storedInvoicesCount: number;
  lastSavedInvoice?: CashInvoice;
  onSaveCashInvoice: (invoice: CashInvoice) => void;
  onReprintInvoice?: (invoice: CashInvoice) => void;
}

export const CashInvoiceCreator: React.FC<CashInvoiceCreatorProps> = ({
  products,
  settings,
  currentUser,
  lastSequenceNumber,
  storedInvoicesCount,
  lastSavedInvoice,
  onSaveCashInvoice,
  onReprintInvoice,
}) => {
  const curr = settings.currencySymbol;
  const codeInputRef = useRef<HTMLInputElement>(null);

  // Code lookup state
  const [codeInput, setCodeInput] = useState<string>('');
  const [entryQty, setEntryQty] = useState<number>(1);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'error' | 'warn' | 'ok'; text: string } | null>(null);

  // Invoice items & checkout fields (NO credit fields)
  const [items, setItems] = useState<CashInvoiceItem[]>([]);
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [discount, setDiscount] = useState<number>(0);
  const [taxRate, setTaxRate] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [amountTenderedInput, setAmountTenderedInput] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [showQuickCatalog, setShowQuickCatalog] = useState<boolean>(false);

  const nextInvoiceMeta = useMemo(
    () => generateCashInvoiceNumber(lastSequenceNumber),
    [lastSequenceNumber]
  );

  // Live match preview as operator types a Product Code Number
  const liveMatchedProduct = useMemo(
    () => findProductByCode(products, codeInput),
    [products, codeInput]
  );

  // Quick search suggestions when typing partial code or name
  const matchingSuggestions = useMemo(() => {
    const q = codeInput.trim().toLowerCase();
    if (!q || liveMatchedProduct) return [];
    return products
      .filter(
        (p) =>
          getProductCode(p).toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [products, codeInput, liveMatchedProduct]);

  const parsedTendered =
    amountTenderedInput.trim() === ''
      ? undefined
      : Math.max(0, parseFloat(amountTenderedInput) || 0);

  const totals = calculateCashTotals(items, discount, taxRate, parsedTendered);

  const handleAddByCode = (e?: React.FormEvent, overrideProduct?: ClothingProduct) => {
    if (e) e.preventDefault();
    const product = overrideProduct || findProductByCode(products, codeInput);

    if (!product) {
      if (settings.soundEnabled) playRetailSound('alert');
      setFeedbackMsg({
        type: 'error',
        text: `No product found with Code Number "${codeInput.trim()}". Check Inventory list.`,
      });
      return;
    }

    const { items: nextItems, warning } = addOrIncrementProductInInvoice(
      items,
      product,
      entryQty
    );

    setItems(nextItems);
    if (warning) {
      if (settings.soundEnabled) playRetailSound('alert');
      setFeedbackMsg({ type: 'warn', text: warning });
    } else {
      if (settings.soundEnabled) playRetailSound('beep');
      setFeedbackMsg({
        type: 'ok',
        text: `Added [${getProductCode(product)}] ${product.name} × ${entryQty} @ ${curr}${product.price.toLocaleString()}`,
      });
    }

    setCodeInput('');
    setEntryQty(1);
    codeInputRef.current?.focus();
  };

  const handleQtyChange = (item: CashInvoiceItem, nextQty: number) => {
    const prod = products.find((p) => p.id === item.productId);
    const { items: updated, warning } = updateCashInvoiceItemQty(
      items,
      item.id,
      nextQty,
      prod?.stock
    );
    setItems(updated);
    if (warning) {
      setFeedbackMsg({ type: 'warn', text: warning });
    } else {
      setFeedbackMsg(null);
    }
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
  };

  const handleCompleteInvoice = () => {
    if (items.length === 0) {
      setFeedbackMsg({
        type: 'error',
        text: 'Enter at least one Product Code Number before completing the invoice.',
      });
      codeInputRef.current?.focus();
      return;
    }

    if (paymentMethod === 'cash' && parsedTendered !== undefined && parsedTendered < totals.grandTotal) {
      setFeedbackMsg({
        type: 'error',
        text: `Cash paid (${curr}${parsedTendered.toLocaleString()}) is less than Grand Total (${curr}${totals.grandTotal.toLocaleString()}). This Cash POS does not allow unpaid credit balances.`,
      });
      return;
    }

    const newInvoice: CashInvoice = {
      id: `cinv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sequenceNumber: nextInvoiceMeta.sequenceNumber,
      invoiceNumber: nextInvoiceMeta.invoiceNumber,
      customerName: customerName.trim() || 'Walk-in Customer',
      customerPhone: customerPhone.trim() || undefined,
      items,
      subtotal: totals.subtotal,
      discount: totals.discount,
      taxRate,
      taxAmount: totals.taxAmount,
      grandTotal: totals.grandTotal,
      paymentMethod,
      amountTendered: totals.amountTendered,
      changeReturned: totals.changeReturned,
      operatorName: currentUser.name,
      operatorRole: currentUser.role,
      notes: notes.trim() || undefined,
      createdAt: new Date().toISOString(),
      driveSyncStatus: 'pending',
    };

    if (settings.soundEnabled) playRetailSound('success');
    onSaveCashInvoice(newInvoice);

    // Reset cart for next walk-in customer
    setItems([]);
    setCustomerName('');
    setCustomerPhone('');
    setDiscount(0);
    setTaxRate(0);
    setAmountTenderedInput('');
    setNotes('');
    setFeedbackMsg({
      type: 'ok',
      text: `✓ Saved ${newInvoice.invoiceNumber}, synced stock with inventory & queued for Google Drive!`,
    });
    codeInputRef.current?.focus();
  };

  const brandHex = settings.brandPrimaryHex || '#059669';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* LEFT 8 COLS: Code Entry + Live Cart */}
      <div className="lg:col-span-8 space-y-5">
        {/* Product Code Entry Card */}
        <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center space-x-2 text-emerald-700 font-bold text-xs uppercase tracking-wider">
                <Barcode className="w-4 h-4" />
                <span>Product Code Auto-Lookup</span>
              </div>
              <h2 className="text-base font-bold text-slate-900 mt-0.5">
                Enter Product Code # to Auto-Fill Description &amp; Sale Price
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-3 py-1.5 rounded-xl bg-emerald-50 font-mono font-black text-emerald-800 border border-emerald-200">
                Next #: {nextInvoiceMeta.invoiceNumber}
              </span>
              {lastSavedInvoice && onReprintInvoice && (
                <button
                  type="button"
                  onClick={() => onReprintInvoice(lastSavedInvoice)}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold flex items-center space-x-1.5 transition min-h-[40px]"
                >
                  <Printer className="w-4 h-4 text-emerald-600" />
                  <span>Reprint {lastSavedInvoice.invoiceNumber}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowQuickCatalog(!showQuickCatalog)}
                className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold transition min-h-[40px]"
              >
                {showQuickCatalog ? 'Hide Code List' : 'Browse Codes'}
              </button>
            </div>
          </div>

          {/* Code Input Form — Oversized Android Touch Controls */}
          <form onSubmit={(e) => handleAddByCode(e)} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6 relative">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Product Code # (e.g. 101, 102, 103...)
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  ref={codeInputRef}
                  type="text"
                  autoFocus
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="Enter product code number..."
                  className="w-full pl-10 pr-3 py-3.5 rounded-2xl bg-slate-50 border-2 border-emerald-500/40 focus:border-emerald-600 text-base font-mono font-bold text-slate-900 focus:bg-white focus:outline-none transition"
                />
              </div>
            </div>

            <div className="sm:col-span-3">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Sold Qty
              </label>
              <input
                type="number"
                min={1}
                value={entryQty}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setEntryQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="w-full px-3 py-3.5 rounded-2xl bg-slate-50 border border-slate-300 text-base font-black text-center text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="sm:col-span-3 flex items-end">
              <button
                type="submit"
                style={{ backgroundColor: brandHex }}
                className="w-full min-h-[52px] py-3.5 px-4 rounded-2xl hover:opacity-95 text-white font-black text-sm flex items-center justify-center space-x-1.5 shadow-lg shadow-emerald-600/20 transition active:scale-[0.98]"
              >
                <Plus className="w-5 h-5" />
                <span>Add Item</span>
              </button>
            </div>
          </form>

          {/* Auto-Read Preview Banner when Code matches */}
          {liveMatchedProduct && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-300 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <div className="flex items-center space-x-2">
                  <span className="px-2.5 py-0.5 rounded-lg bg-emerald-600 text-white font-mono font-black text-[11px]">
                    CODE {getProductCode(liveMatchedProduct)}
                  </span>
                  <span className="font-bold text-slate-900 text-sm">
                    {liveMatchedProduct.name}
                  </span>
                </div>
                <div className="text-[11px] text-slate-600">
                  {liveMatchedProduct.category} • Size: {liveMatchedProduct.size} • Color: {liveMatchedProduct.color}
                </div>
              </div>
              <div className="text-right">
                <div className="text-base font-black text-emerald-700">
                  Sale Price: {curr}{liveMatchedProduct.price.toLocaleString()}
                </div>
                <div className="text-[11px] text-slate-600">
                  Available Stock: <strong>{liveMatchedProduct.stock} units</strong>
                </div>
              </div>
            </div>
          )}

          {/* Partial Code / Description Suggestions */}
          {matchingSuggestions.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {matchingSuggestions.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleAddByCode(undefined, p)}
                  className="px-3 py-2.5 rounded-xl bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-xs flex items-center space-x-2 transition shadow-xs min-h-[42px]"
                >
                  <span className="font-mono font-black text-emerald-700">
                    #{getProductCode(p)}
                  </span>
                  <span className="text-slate-700 truncate max-w-[180px] font-medium">
                    {p.name}
                  </span>
                  <span className="font-black text-slate-900">
                    {curr}{p.price.toLocaleString()}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Quick Inventory Code Chips */}
          {showQuickCatalog && (
            <div className="pt-3 border-t border-slate-100">
              <div className="text-[11px] font-bold text-slate-500 mb-2">
                Tap any inventory item to add immediately:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-60 overflow-y-auto pr-1">
                {products.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={p.stock <= 0}
                    onClick={() => handleAddByCode(undefined, p)}
                    className="p-3.5 rounded-2xl bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-left text-xs transition disabled:opacity-40 active:scale-[0.98]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-black text-emerald-700">
                        #{getProductCode(p)}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500">Stock: {p.stock}</span>
                    </div>
                    <div className="font-bold text-slate-900 truncate mt-1">
                      {p.name}
                    </div>
                    <div className="font-black text-emerald-700 mt-0.5 text-sm">
                      {curr}{p.price.toLocaleString()}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {feedbackMsg && (
            <div
              className={`p-3 rounded-2xl text-xs font-semibold flex items-center space-x-2 ${
                feedbackMsg.type === 'error'
                  ? 'bg-rose-50 border border-rose-200 text-rose-700'
                  : feedbackMsg.type === 'warn'
                  ? 'bg-amber-50 border border-amber-200 text-amber-800'
                  : 'bg-emerald-50 border border-emerald-200 text-emerald-800'
              }`}
            >
              {feedbackMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{feedbackMsg.text}</span>
            </div>
          )}
        </div>

        {/* Invoice Line Items Table */}
        <div className="bg-white border border-slate-200 rounded-3xl shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <ShoppingBag className="w-4 h-4 text-emerald-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Current Cash Invoice Items ({items.length})
              </h3>
            </div>
            <span className="text-[11px] text-emerald-700 font-semibold flex items-center space-x-1">
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Auto-syncs stock on save</span>
            </span>
          </div>

          {items.length === 0 ? (
            <div className="p-10 text-center text-slate-400 text-xs space-y-2">
              <Barcode className="w-9 h-9 mx-auto text-emerald-600/30" />
              <p>No items added yet. Enter a Product Code Number above (e.g. <strong>101</strong>) to begin.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Code #</th>
                    <th className="py-3 px-4">Product Description</th>
                    <th className="py-3 px-4 text-right">Sale Price</th>
                    <th className="py-3 px-4 text-center">Sold Qty</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((item) => {
                    const invProd = products.find((p) => p.id === item.productId);
                    const stockLeft = invProd ? invProd.stock - item.soldQuantity : 0;
                    return (
                      <tr key={item.id} className="hover:bg-emerald-50/30">
                        <td className="py-3.5 px-4 font-mono font-black text-emerald-700">
                          #{item.codeNumber}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-900">{item.description}</div>
                          <div className="text-[10px] text-slate-500">
                            {item.category} • Remaining after sale: {Math.max(0, stockLeft)} units
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold text-slate-700">
                          {curr}{item.unitSalePrice.toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-center space-x-1.5">
                            <button
                              type="button"
                              disabled={item.soldQuantity <= 1}
                              onClick={() => handleQtyChange(item, item.soldQuantity - 1)}
                              className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-emerald-50 active:bg-emerald-100 text-slate-800 border border-slate-200 flex items-center justify-center disabled:opacity-40 transition"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={invProd?.stock || 999}
                              value={item.soldQuantity}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => handleQtyChange(item, parseInt(e.target.value, 10) || 1)}
                              className="w-14 h-10 text-center font-black text-sm rounded-xl bg-white border border-slate-300 text-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() => handleQtyChange(item, item.soldQuantity + 1)}
                              className="w-10 h-10 rounded-xl bg-emerald-50 hover:bg-emerald-100 active:bg-emerald-200 text-emerald-700 border border-emerald-200 flex items-center justify-center transition"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-black text-slate-900 text-sm">
                          {curr}{item.totalPrice.toLocaleString()}
                        </td>
                        <td className="py-3.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.id)}
                            className="p-2.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* RIGHT 4 COLS: Cash Checkout (No Credit System) */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Cash Checkout Summary
              </h3>
              <p className="text-[11px] text-slate-500">
                Archive: {storedInvoicesCount.toLocaleString()} / 20,000 invoices
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-extrabold">
              NO CREDIT
            </span>
          </div>

          {/* Optional Customer Info */}
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Customer (Optional)
              </label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Walk-in Customer"
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Phone (Optional)
              </label>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="03xx-xxxxxxx"
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900"
              />
            </div>
          </div>

          {/* Subtotal / Discount / Tax */}
          <div className="space-y-2.5 text-xs py-3 border-y border-slate-100">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal:</span>
              <span className="font-bold text-slate-900">
                {curr}{totals.subtotal.toLocaleString()}
              </span>
            </div>

            <div className="flex items-center justify-between text-slate-600">
              <span>Discount ({curr}):</span>
              <input
                type="number"
                min={0}
                max={totals.subtotal}
                value={discount}
                onChange={(e) => setDiscount(Math.max(0, parseFloat(e.target.value) || 0))}
                className="w-28 px-3 py-2 text-right rounded-xl bg-slate-50 border border-slate-300 text-slate-900 font-bold"
              />
            </div>

            <div className="flex items-center justify-between text-slate-600">
              <span>Tax (%):</span>
              <input
                type="number"
                min={0}
                max={50}
                value={taxRate}
                onChange={(e) => setTaxRate(Math.max(0, parseFloat(e.target.value) || 0))}
                className="w-28 px-3 py-2 text-right rounded-xl bg-slate-50 border border-slate-300 text-slate-900 font-bold"
              />
            </div>

            <div className="flex justify-between items-center pt-2 border-t border-slate-100">
              <span className="text-sm font-black text-slate-900">GRAND TOTAL:</span>
              <span className="text-2xl font-black text-emerald-700">
                {curr}{totals.grandTotal.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Payment Method & Tendered — Large Android Touch Tiles */}
          <div className="space-y-2.5 text-xs">
            <label className="font-bold text-slate-700 block">
              Payment Mode (Full Payment):
            </label>
            <div className="grid grid-cols-4 gap-2">
              {[
                { id: 'cash', label: 'Cash', icon: Banknote },
                { id: 'card', label: 'Card', icon: CreditCard },
                { id: 'bank_transfer', label: 'Bank', icon: Building2 },
                { id: 'mobile_wallet', label: 'Wallet', icon: Smartphone },
              ].map((m) => {
                const Icon = m.icon;
                const active = paymentMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id as PaymentMethod)}
                    style={active ? { backgroundColor: brandHex, borderColor: brandHex } : undefined}
                    className={`min-h-[56px] py-2.5 px-1 rounded-2xl border flex flex-col items-center justify-center space-y-1 text-[11px] font-bold transition active:scale-95 ${
                      active
                        ? 'text-white shadow-md shadow-emerald-600/20'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-emerald-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {paymentMethod === 'cash' && (
              <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-700">
                    Cash Received ({curr}):
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={amountTenderedInput}
                    onChange={(e) => setAmountTenderedInput(e.target.value)}
                    placeholder={String(totals.grandTotal)}
                    className="w-32 px-3 py-2 text-right font-black text-sm rounded-xl bg-white border border-emerald-300 text-slate-900"
                  />
                </div>
                <div className="flex items-center justify-between text-xs pt-1.5 border-t border-emerald-200/70">
                  <span className="text-slate-600 font-semibold">Change to Return:</span>
                  <span className="font-black text-base text-emerald-700">
                    {curr}{totals.changeReturned.toLocaleString()}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Notes */}
          <div className="space-y-1.5 text-xs">
            <label className="font-bold text-slate-700 flex items-center space-x-1.5">
              <FileText className="w-3.5 h-3.5 text-emerald-600" />
              <span>Invoice Notes / Comments</span>
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional alteration or receipt note..."
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 resize-none"
            />
          </div>

          {/* Finalize & Sync — Oversized Primary Touch CTA */}
          <button
            type="button"
            onClick={handleCompleteInvoice}
            style={{ backgroundColor: brandHex }}
            className="w-full min-h-[56px] py-4 px-4 rounded-2xl hover:opacity-95 text-white font-black text-sm flex items-center justify-center space-x-2 shadow-xl shadow-emerald-600/25 transition active:scale-[0.98]"
          >
            <Printer className="w-5 h-5" />
            <span>Save Invoice, Sync Stock &amp; Print</span>
          </button>
        </div>
      </div>
    </div>
  );
};
