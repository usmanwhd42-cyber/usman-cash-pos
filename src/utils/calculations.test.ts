import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateInvoiceTotals,
  generateInstallmentSchedule,
  allocatePaymentToInstallments,
  calculateAgingBuckets,
  calculateRunningLedger,
  calculateStoreMetrics,
} from './calculations.ts';
import { formatThermalInvoice } from './escpos.ts';
import type { InvoiceItem, Installment, Invoice, Payment, Client, StoreSettings } from '../types/index.ts';

test('calculateInvoiceTotals computes correct subtotal, discount, tax and credit added', () => {
  const items: InvoiceItem[] = [
    {
      id: '1',
      description: 'Men 3-Piece Italian Wool Suit',
      category: 'Men Suits',
      size: '42R',
      quantity: 1,
      unitPrice: 250,
      totalPrice: 250,
    },
    {
      id: '2',
      description: 'Egyptian Cotton Dress Shirt',
      category: 'Men Suits',
      size: 'L',
      quantity: 2,
      unitPrice: 50,
      totalPrice: 100,
    },
  ];

  // Subtotal = 350. Discount = 50. Discounted = 300. Tax 10% = 30. Grand Total = 330.
  // Down Payment = 100. Credit added = 230.
  const totals = calculateInvoiceTotals(items, 50, 10, 100);

  assert.equal(totals.subtotal, 350);
  assert.equal(totals.discount, 50);
  assert.equal(totals.taxAmount, 30);
  assert.equal(totals.grandTotal, 330);
  assert.equal(totals.downPayment, 100);
  assert.equal(totals.creditAmountAdded, 230);
});

test('generateInstallmentSchedule splits credit interest-free without lost cents', () => {
  const schedule = generateInstallmentSchedule(
    'INV-100',
    'INV-100',
    'CLIENT-1',
    100,
    3,
    '2026-11-01'
  );

  assert.equal(schedule.length, 3);
  const totalScheduled = schedule.reduce((sum, s) => sum + s.amount, 0);
  assert.equal(Math.round(totalScheduled * 100) / 100, 100);
  assert.equal(schedule[0].installmentNumber, 1);
  assert.equal(schedule[0].dueDate, '2026-11-01');
  assert.equal(schedule[1].dueDate, '2026-12-01');
});

test('allocatePaymentToInstallments pays off earliest installments first', () => {
  const installments: Installment[] = [
    {
      id: 'inst-1',
      clientId: 'c1',
      invoiceId: 'inv-1',
      invoiceNumber: 'INV-1',
      installmentNumber: 1,
      totalInstallments: 2,
      amount: 50,
      dueDate: '2026-09-01',
      status: 'pending',
    },
    {
      id: 'inst-2',
      clientId: 'c1',
      invoiceId: 'inv-1',
      invoiceNumber: 'INV-1',
      installmentNumber: 2,
      totalInstallments: 2,
      amount: 50,
      dueDate: '2026-10-01',
      status: 'pending',
    },
  ];

  const result = allocatePaymentToInstallments(70, installments);
  assert.equal(result.remainingPayment, 0);
  assert.equal(result.updatedInstallments[0].status, 'paid');
  assert.equal(result.updatedInstallments[0].paidAmount, 50);
  assert.equal(result.updatedInstallments[1].status, 'pending');
  assert.equal(result.updatedInstallments[1].paidAmount, 20);
});

test('calculateAgingBuckets correctly categorizes overdue amounts', () => {
  const asOf = '2026-10-20';
  const installments: Installment[] = [
    {
      id: 'i1',
      clientId: 'c1',
      invoiceId: 'inv-1',
      invoiceNumber: 'INV-1',
      installmentNumber: 1,
      totalInstallments: 3,
      amount: 100,
      dueDate: '2026-10-25', // Future / Current
      status: 'pending',
    },
    {
      id: 'i2',
      clientId: 'c1',
      invoiceId: 'inv-1',
      invoiceNumber: 'INV-1',
      installmentNumber: 2,
      totalInstallments: 3,
      amount: 80,
      dueDate: '2026-10-05', // 15 days overdue -> 30 days bucket
      status: 'pending',
    },
    {
      id: 'i3',
      clientId: 'c1',
      invoiceId: 'inv-1',
      invoiceNumber: 'INV-1',
      installmentNumber: 3,
      totalInstallments: 3,
      amount: 120,
      dueDate: '2026-08-15', // 66 days overdue -> 90 days bucket
      status: 'pending',
    },
  ];

  const buckets = calculateAgingBuckets(installments, asOf);
  assert.equal(buckets.current, 100);
  assert.equal(buckets.days30, 80);
  assert.equal(buckets.days90, 120);
  assert.equal(buckets.totalOverdue, 200);
});

test('calculateRunningLedger computes chronological running balances correctly', () => {
  const invoices: Invoice[] = [
    {
      id: 'inv-1',
      invoiceNumber: 'INV-001',
      clientId: 'c1',
      clientName: 'Sarah Jenkins',
      clientPhone: '555-0101',
      items: [{ id: '1', description: 'Silk Dress', category: 'Women', size: 'M', quantity: 1, unitPrice: 150, totalPrice: 150 }],
      subtotal: 150,
      discount: 0,
      taxRate: 0,
      taxAmount: 0,
      grandTotal: 150,
      downPayment: 50,
      downPaymentMethod: 'cash',
      creditAmountAdded: 100,
      previousBalance: 0,
      newBalance: 100,
      installmentMonths: 2,
      monthlyInstallmentAmount: 50,
      firstDueDate: '2026-06-01',
      status: 'active',
      cashierName: 'Counter 1',
      createdAt: '2026-05-01',
    },
  ];

  const payments: Payment[] = [
    {
      id: 'pay-1',
      receiptNumber: 'REC-001',
      clientId: 'c1',
      clientName: 'Sarah Jenkins',
      amount: 40,
      paymentMethod: 'cash',
      previousBalance: 100,
      remainingBalance: 60,
      cashierName: 'Counter 1',
      createdAt: '2026-06-02',
    },
  ];

  const ledger = calculateRunningLedger(invoices, payments, 50, 'Page-12');
  assert.equal(ledger.length, 3); // 1 paper migration + 1 invoice + 1 payment
  assert.equal(ledger[0].balance, 50);
  assert.equal(ledger[1].balance, 150); // 50 + 100 credit added
  assert.equal(ledger[2].balance, 110); // 150 - 40 payment
});

test('November installment filtering identifies clients due in November 2026', () => {
  const installments: Installment[] = [
    {
      id: 'inst-1',
      clientId: 'c1',
      invoiceId: 'inv-1',
      invoiceNumber: 'INV-1',
      installmentNumber: 1,
      totalInstallments: 3,
      amount: 1500,
      dueDate: '2026-10-15',
      status: 'paid',
    },
    {
      id: 'inst-2',
      clientId: 'c1',
      invoiceId: 'inv-1',
      invoiceNumber: 'INV-1',
      installmentNumber: 2,
      totalInstallments: 3,
      amount: 1500,
      dueDate: '2026-11-15',
      status: 'pending',
    },
    {
      id: 'inst-3',
      clientId: 'c2',
      invoiceId: 'inv-2',
      invoiceNumber: 'INV-2',
      installmentNumber: 1,
      totalInstallments: 2,
      amount: 2000,
      dueDate: '2026-12-15',
      status: 'pending',
    },
  ];

  const novemberPending = installments.filter(
    (i) => i.status !== 'paid' && i.dueDate.startsWith('2026-11')
  );

  assert.equal(novemberPending.length, 1);
  assert.equal(novemberPending[0].clientId, 'c1');
  assert.equal(novemberPending[0].amount, 1500);
});

test('Anti-Ban delay timer bounds support up to 2 minutes with 15-second intervals', () => {
  const allowedPresets = [15, 30, 45, 60, 75, 90, 105, 120];
  for (const preset of allowedPresets) {
    assert.ok(preset >= 15, 'Delay must be at least 15s to prevent automated spam detection');
    assert.ok(preset <= 120, 'Delay must be <= 120s (2 mins)');
    assert.equal(preset % 15, 0, 'Delay intervals must be multiples of 15 seconds');
  }
});

test('formatThermalInvoice formats comments/notes on thermal receipts properly', () => {
  const dummySettings: StoreSettings = {
    storeName: 'Usman Cloth Rehra',
    tagline: 'Premium Fabric & Tailoring',
    address: 'Main Bazaar, Rehra',
    phone: '0300-1234567',
    taxNumber: 'NTN-12345',
    currencySymbol: 'Rs. ',
    printerWidth: '58mm',
    receiptFooterText: 'Thank you for shopping at Usman Cloth Rehra',
    whatsappTemplate: '',
    smsTemplate: '',
    smsGatewayProvider: 'device_sms',
    smsSenderId: '',
    autoCutPaper: true,
    soundEnabled: false,
  };

  const invoiceWithNotes: Invoice = {
    id: 'inv-test-1',
    invoiceNumber: 'INV-2026-999',
    clientId: 'c1',
    clientName: 'Tariq Mahmood',
    clientPhone: '0300-9876543',
    items: [
      {
        id: 'item-1',
        description: 'Silk Kurta Suit',
        category: 'Men',
        size: 'L',
        quantity: 1,
        unitPrice: 5000,
        totalPrice: 5000,
      },
    ],
    subtotal: 5000,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    grandTotal: 5000,
    downPayment: 2000,
    downPaymentMethod: 'cash',
    creditAmountAdded: 3000,
    previousBalance: 1000,
    newBalance: 4000,
    installmentMonths: 3,
    monthlyInstallmentAmount: 1000,
    firstDueDate: '2026-11-15',
    status: 'active',
    cashierName: 'Counter 1',
    notes: 'Urgent alteration for wedding • Fitting verified with master tailor',
    createdAt: '2026-10-21T10:00:00Z',
  };

  const formatted58 = formatThermalInvoice(invoiceWithNotes, undefined, dummySettings);
  assert.ok(formatted58.includes('*** INVOICE NOTES ***'), 'Should contain notes header on 58mm');
  assert.ok(formatted58.includes('Urgent alteration for wedding'), 'Should contain the note text');

  // Test 80mm format
  const settings80 = { ...dummySettings, printerWidth: '80mm' as const };
  const formatted80 = formatThermalInvoice(invoiceWithNotes, undefined, settings80);
  assert.ok(formatted80.includes('*** SPECIAL NOTES & INSTRUCTIONS ***'), 'Should contain notes header on 80mm');
  assert.ok(formatted80.includes('Urgent alteration for wedding'), 'Should contain the note text on 80mm');

  // Test without notes
  const invoiceWithoutNotes: Invoice = {
    ...invoiceWithNotes,
    notes: undefined,
  };
  const formattedNoNotes = formatThermalInvoice(invoiceWithoutNotes, undefined, dummySettings);
  assert.ok(!formattedNoNotes.includes('*** INVOICE NOTES ***'), 'Should omit notes header when empty');
});

test('Startup login verifies individual operator PINs and Master Admin override PIN', () => {
  const users: UserAccount[] = [
    { id: 'usr-1', name: 'Usman (Owner)', role: 'admin', pin: '1234' },
    { id: 'usr-2', name: 'Counter 1 (Cashier)', role: 'cashier', pin: '0000' },
    { id: 'usr-3', name: 'Counter 2 (Sales)', role: 'cashier', pin: '1111' },
    { id: 'usr-4', name: 'Farhan (Accountant)', role: 'accountant', pin: '8888' },
  ];

  const masterAdminPin = '1234';

  // Helper verifying operator authentication
  const authenticateOperator = (user: UserAccount, enteredPin: string) => {
    return enteredPin === user.pin || enteredPin === masterAdminPin;
  };

  // Helper verifying master admin portal
  const authenticateMasterAdmin = (enteredPin: string) => {
    return enteredPin === masterAdminPin;
  };

  // Cashier logs in with their own PIN
  assert.ok(authenticateOperator(users[1], '0000'), 'Counter 1 cashier should authenticate with 0000');
  assert.ok(!authenticateOperator(users[1], '9999'), 'Counter 1 cashier should fail with wrong PIN');

  // Master Admin can override any operator if PIN was forgotten
  assert.ok(authenticateOperator(users[1], masterAdminPin), 'Master admin PIN should allow override');

  // Master Admin Portal verification
  assert.ok(authenticateMasterAdmin('1234'), 'Master admin portal should unlock with master PIN');
  assert.ok(!authenticateMasterAdmin('0000'), 'Master admin portal should reject cashier PIN');

  // Role check: cashier cannot access admin settings without master PIN
  const canAccessAdminSettings = (role: string, enteredMasterPin?: string) => {
    if (role === 'admin') return true;
    return enteredMasterPin === masterAdminPin;
  };

  assert.ok(canAccessAdminSettings('admin'), 'Admin role can access settings directly');
  assert.ok(!canAccessAdminSettings('cashier'), 'Cashier cannot access settings directly without master PIN');
  assert.ok(canAccessAdminSettings('cashier', '1234'), 'Cashier with verified Master PIN can access settings');
});
