export type UserRole = 'admin' | 'cashier' | 'accountant';

export interface UserAccount {
  id: string;
  name: string;
  role: UserRole;
  pin: string;
}

export type ClientRating = 'A+' | 'Good' | 'Fair' | 'Overdue' | 'High Risk';

export interface Client {
  id: string;
  name: string;
  phone: string;
  email?: string;
  address: string;
  paperFolioNumber?: string; // Current physical paper register book folio/page (e.g. B2-P045)
  previousPaperFolioNumber?: string; // Reference number of previous page of physical record (e.g. B1-P180)
  creditLimit: number;
  currentBalance: number;
  monthlyInstallmentTarget: number;
  notes?: string;
  rating: ClientRating;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceItem {
  id: string;
  productId?: string;
  description: string;
  category: string;
  size: string;
  color?: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export type PaymentMethod = 'cash' | 'card' | 'bank_transfer' | 'mobile_wallet';

export interface Invoice {
  id: string;
  invoiceNumber: string;
  clientId: string;
  clientName: string;
  clientPhone: string;
  items: InvoiceItem[];
  subtotal: number;
  discount: number;
  taxRate: number;
  taxAmount: number;
  grandTotal: number;
  downPayment: number;
  downPaymentMethod: PaymentMethod;
  creditAmountAdded: number; // grandTotal - downPayment
  previousBalance: number;
  newBalance: number; // previousBalance + creditAmountAdded
  installmentMonths: number;
  monthlyInstallmentAmount: number;
  firstDueDate: string;
  status: 'active' | 'completed' | 'cancelled';
  cashierName: string;
  notes?: string;
  createdAt: string;
}

export interface Payment {
  id: string;
  receiptNumber: string;
  clientId: string;
  clientName: string;
  amount: number;
  paymentMethod: PaymentMethod;
  referenceNote?: string;
  previousBalance: number;
  remainingBalance: number;
  cashierName: string;
  createdAt: string;
}

export interface Installment {
  id: string;
  clientId: string;
  invoiceId: string;
  invoiceNumber: string;
  installmentNumber: number;
  totalInstallments: number;
  amount: number;
  dueDate: string;
  status: 'paid' | 'pending' | 'overdue';
  paidAt?: string;
  paidAmount?: number;
}

export interface ClothingProduct {
  id: string;
  sku: string;
  codeNumber?: string; // Numeric or alphanumeric quick code (e.g. '101', '1002')
  name: string;
  category: string;
  size: string;
  color: string;
  price: number;
  costPrice: number;
  stock: number;
}

export interface StoreSettings {
  storeName: string;
  tagline: string;
  phone: string;
  email: string;
  address: string;
  taxNumber: string;
  currencySymbol: string;
  printerWidth: '58mm' | '80mm';
  receiptFooterText: string;
  whatsappTemplate: string;
  smsTemplate: string;
  smsGatewayProvider: 'device_sms' | 'custom_api' | 'twilio';
  smsSenderId: string;
  smsApiKey?: string;
  smsApiUrl?: string;
  autoCutPaper: boolean;
  soundEnabled: boolean;
  masterPin?: string; // Master admin security PIN (default '1234')
  requireLoginOnStartup?: boolean; // When true, forces login lockscreen upon app startup
  brandPrimaryHex?: string; // Custom brand primary color (default '#059669' emerald green)
  brandAccentHex?: string; // Custom brand secondary/accent color (default '#10b981')
}

export interface SyncQueueItem {
  id: string;
  action: 'create_invoice' | 'record_payment' | 'create_client' | 'migrate_paper' | 'update_client';
  entityId: string;
  payload: any;
  timestamp: string;
  status: 'pending' | 'synced';
}

export interface LedgerEntry {
  id: string;
  date: string;
  type: 'invoice' | 'payment' | 'paper_migration' | 'adjustment';
  refNumber: string;
  description: string;
  debit: number; // Increases balance (purchases)
  credit: number; // Decreases balance (payments)
  balance: number; // Running balance
}

// ============================================================================
// Cash & Inventory POS Edition Types (No Credit / Installment System)
// ============================================================================

export interface CashInvoiceItem {
  id: string;
  productId: string;
  codeNumber: string;
  description: string;
  category?: string;
  size?: string;
  color?: string;
  soldQuantity: number;
  unitSalePrice: number;
  totalPrice: number;
}

export interface CashInvoice {
  id: string;
  sequenceNumber: number; // 1..20000+ unique sequential counter
  invoiceNumber: string; // e.g., 'INV-00001'
  customerName: string;
  customerPhone?: string;
  items: CashInvoiceItem[];
  subtotal: number;
  discount: number;
  taxRate: number;
  taxAmount: number;
  grandTotal: number;
  paymentMethod: PaymentMethod;
  amountTendered: number;
  changeReturned: number;
  operatorName: string;
  operatorRole: UserRole;
  notes?: string;
  createdAt: string;
  driveSyncStatus: 'pending' | 'synced' | 'error';
  driveFileId?: string;
  syncedAt?: string;
}

export interface GoogleDriveConfig {
  clientId: string;
  folderName: string;
  folderId?: string;
  autoSyncOnSave: boolean;
  userEmail?: string;
  lastSyncedAt?: string;
}
