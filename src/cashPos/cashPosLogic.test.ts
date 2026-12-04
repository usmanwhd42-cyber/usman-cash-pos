import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CASH_INVOICES,
  addOrIncrementProductInInvoice,
  calculateCashTotals,
  deductStockOnSale,
  enforceInvoiceCapacity,
  findProductByCode,
  generateCashInvoiceNumber,
  isProductCodeUnique,
  mergeCashInvoicesSafely,
  restoreStockOnVoid,
  searchInvoicesByNumber,
  updateCashInvoiceItemQty,
} from './cashPosLogic.ts';
import {
  buildGoogleOAuthRedirectUrl,
  getInvoiceChunkFileName,
  parseOAuthTokenFromHash,
} from './googleDriveSync.ts';
import { formatCashThermalInvoice } from '../utils/escpos.ts';
import type { CashInvoice, ClothingProduct, StoreSettings } from '../types/index.ts';

const SAMPLE_PRODUCTS: ClothingProduct[] = [
  {
    id: 'p-1',
    codeNumber: '101',
    sku: 'SUIT-WOOL-BLK',
    name: 'Italian Wool 3-Pc Suit',
    category: 'Men Suits',
    size: '40R',
    color: 'Black',
    price: 18500,
    costPrice: 12000,
    stock: 10,
  },
  {
    id: 'p-2',
    codeNumber: '102',
    sku: 'KURTA-SILK-WHT',
    name: 'Pure Raw Silk Kurta',
    category: 'Traditional',
    size: 'L',
    color: 'Off-White',
    price: 8500,
    costPrice: 5000,
    stock: 5,
  },
];

test('Product code lookup auto-reads description & sale price case-insensitively', () => {
  const byNum = findProductByCode(SAMPLE_PRODUCTS, ' 101 ');
  assert.ok(byNum);
  assert.equal(byNum.name, 'Italian Wool 3-Pc Suit');
  assert.equal(byNum.price, 18500);

  const bySku = findProductByCode(SAMPLE_PRODUCTS, 'kurta-silk-wht');
  assert.ok(bySku);
  assert.equal(bySku.codeNumber, '102');
  assert.equal(bySku.price, 8500);

  assert.equal(findProductByCode(SAMPLE_PRODUCTS, '9999'), undefined);
});

test('isProductCodeUnique enforces unique product code numbers', () => {
  assert.equal(isProductCodeUnique(SAMPLE_PRODUCTS, '101'), false);
  assert.equal(isProductCodeUnique(SAMPLE_PRODUCTS, '101', 'p-1'), true);
  assert.equal(isProductCodeUnique(SAMPLE_PRODUCTS, '103'), true);
});

test('Adding by code and updating sold quantity syncs inventory stock accurately', () => {
  const step1 = addOrIncrementProductInInvoice([], SAMPLE_PRODUCTS[0], 2);
  assert.equal(step1.items.length, 1);
  assert.equal(step1.items[0].codeNumber, '101');
  assert.equal(step1.items[0].unitSalePrice, 18500);
  assert.equal(step1.items[0].soldQuantity, 2);
  assert.equal(step1.items[0].totalPrice, 37000);

  // Guard against overselling above stock (10 units)
  const step2 = updateCashInvoiceItemQty(step1.items, step1.items[0].id, 15, SAMPLE_PRODUCTS[0].stock);
  assert.equal(step2.items[0].soldQuantity, 10);
  assert.ok(step2.warning);

  // Sync stock deduction on finalized invoice (say 3 sold)
  const step3 = updateCashInvoiceItemQty(step1.items, step1.items[0].id, 3, SAMPLE_PRODUCTS[0].stock);
  const afterSale = deductStockOnSale(SAMPLE_PRODUCTS, step3.items);
  assert.equal(afterSale[0].stock, 7);
  assert.equal(afterSale[1].stock, 5);

  const restored = restoreStockOnVoid(afterSale, step3.items);
  assert.equal(restored[0].stock, 10);
});

test('calculateCashTotals computes cash totals & change returned with zero credit', () => {
  const { items } = addOrIncrementProductInInvoice([], SAMPLE_PRODUCTS[1], 2); // 2 * 8500 = 17000
  const totals = calculateCashTotals(items, 1000, 0, 20000); // 16000 net, paid 20000
  assert.equal(totals.subtotal, 17000);
  assert.equal(totals.discount, 1000);
  assert.equal(totals.grandTotal, 16000);
  assert.equal(totals.amountTendered, 20000);
  assert.equal(totals.changeReturned, 4000);
});

test('Supports 20,000 invoice capacity, unique sequential numbers, Google Drive batches, and instant search', () => {
  const invMeta1 = generateCashInvoiceNumber(0);
  assert.equal(invMeta1.invoiceNumber, 'INV-00001');
  const invMeta20k = generateCashInvoiceNumber(19999);
  assert.equal(invMeta20k.invoiceNumber, 'INV-20000');

  assert.equal(getInvoiceChunkFileName(1), 'invoices_batch_01.json');
  assert.equal(getInvoiceChunkFileName(1000), 'invoices_batch_01.json');
  assert.equal(getInvoiceChunkFileName(1001), 'invoices_batch_02.json');
  assert.equal(getInvoiceChunkFileName(20000), 'invoices_batch_20.json');

  // Generate 20,005 synthetic invoices and verify cap + search speed/accuracy
  const many: CashInvoice[] = [];
  for (let i = 1; i <= 20005; i++) {
    many.push({
      id: `id-${i}`,
      sequenceNumber: i,
      invoiceNumber: `INV-${String(i).padStart(5, '0')}`,
      customerName: 'Walk-in Customer',
      items: [],
      subtotal: 1000,
      discount: 0,
      taxRate: 0,
      taxAmount: 0,
      grandTotal: 1000,
      paymentMethod: 'cash',
      amountTendered: 1000,
      changeReturned: 0,
      operatorName: 'Counter 1',
      operatorRole: 'cashier',
      createdAt: '2026-12-05T00:00:00Z',
      driveSyncStatus: 'synced',
    });
  }

  const capped = enforceInvoiceCapacity(many, MAX_CASH_INVOICES);
  assert.equal(capped.length, 20000);
  assert.equal(capped[0].invoiceNumber, 'INV-20005');

  const found = searchInvoicesByNumber(capped, 'INV-15432');
  assert.equal(found[0].invoiceNumber, 'INV-15432');
});

test('formatCashThermalInvoice renders original and duplicate thermal receipts without credit info', () => {
  const dummySettings: StoreSettings = {
    storeName: 'Usman Cloth Rehra',
    tagline: 'Cash & Inventory POS',
    address: 'Main Bazaar, Rehra',
    phone: '0300-8472910',
    email: '',
    taxNumber: '',
    currencySymbol: 'Rs.',
    printerWidth: '58mm',
    receiptFooterText: 'Thank you!',
    whatsappTemplate: '',
    smsTemplate: '',
    smsGatewayProvider: 'device_sms',
    smsSenderId: '',
    autoCutPaper: true,
    soundEnabled: false,
  };

  const cashInv: CashInvoice = {
    id: 'c1',
    sequenceNumber: 42,
    invoiceNumber: 'INV-00042',
    customerName: 'Walk-in Customer',
    items: [
      {
        id: 'ci-1',
        productId: 'p-1',
        codeNumber: '101',
        description: 'Italian Wool 3-Pc Suit (40R)',
        soldQuantity: 2,
        unitSalePrice: 18500,
        totalPrice: 37000,
      },
    ],
    subtotal: 37000,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    grandTotal: 37000,
    paymentMethod: 'cash',
    amountTendered: 40000,
    changeReturned: 3000,
    operatorName: 'Counter 1',
    operatorRole: 'cashier',
    createdAt: '2026-12-05T01:00:00Z',
    driveSyncStatus: 'pending',
  };

  const original = formatCashThermalInvoice(cashInv, dummySettings, false);
  assert.ok(original.includes('*** CASH SALE INVOICE ***'));
  assert.ok(original.includes('[101]'));
  assert.ok(!original.includes('INSTALLMENT'));
  assert.ok(!original.includes('Credit'));

  const duplicate = formatCashThermalInvoice(cashInv, dummySettings, true);
  assert.ok(duplicate.includes('*** DUPLICATE INVOICE COPY ***'));
  assert.ok(duplicate.includes('INV-00042'));
});

test('mergeCashInvoicesSafely resolves duplicate invoiceNumber collisions without ConstraintError', () => {
  const base: CashInvoice = {
    id: 'device-a-1',
    sequenceNumber: 1,
    invoiceNumber: 'INV-00001',
    customerName: 'Walk-in Customer',
    items: [],
    subtotal: 500,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    grandTotal: 500,
    paymentMethod: 'cash',
    amountTendered: 500,
    changeReturned: 0,
    operatorName: 'Op A',
    operatorRole: 'cashier',
    createdAt: '2026-12-05T01:00:00Z',
    driveSyncStatus: 'pending',
  };

  const collidingOtherDevice: CashInvoice = {
    ...base,
    id: 'device-b-1',
    operatorName: 'Op B',
    createdAt: '2026-12-05T00:30:00Z',
  };

  const merged = mergeCashInvoicesSafely([base], [collidingOtherDevice]);
  assert.equal(merged.length, 2);
  const numbers = new Set(merged.map((m) => m.invoiceNumber));
  const seqs = new Set(merged.map((m) => m.sequenceNumber));
  assert.equal(numbers.size, 2, 'Merged invoice numbers must remain strictly unique');
  assert.equal(seqs.size, 2, 'Merged sequence numbers must remain strictly unique');
});

test('OAuth redirect fallback URL and hash token parsing work reliably for Android WebView', () => {
  const url = buildGoogleOAuthRedirectUrl('my-client-id.apps.googleusercontent.com', 'https://localhost/cash-pos.html');
  assert.ok(url.includes('response_type=token'));
  assert.ok(url.includes('drive.file'));

  const parsed = parseOAuthTokenFromHash('#access_token=ya29.testtoken&token_type=Bearer&expires_in=3600');
  assert.ok(parsed);
  assert.equal(parsed.accessToken, 'ya29.testtoken');
  assert.equal(parsed.expiresIn, 3600);
  assert.equal(parseOAuthTokenFromHash(''), null);
});
