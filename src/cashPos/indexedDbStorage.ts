import type {
  CashInvoice,
  ClothingProduct,
  GoogleDriveConfig,
  StoreSettings,
  UserAccount,
} from '../types/index.ts';
import { DEFAULT_SETTINGS, DEFAULT_USERS, INITIAL_PRODUCTS } from '../utils/mockData.ts';
import { MAX_CASH_INVOICES } from './cashPosLogic.ts';

const DB_NAME = 'UsmanClothCashPOS_DB_v1';
const DB_VERSION = 1;

const STORES = {
  INVOICES: 'invoices',
  PRODUCTS: 'products',
  KV: 'kv',
} as const;

export const DEFAULT_DRIVE_CONFIG: GoogleDriveConfig = {
  clientId: '',
  folderName: 'Usman_Cloth_Rehra_Cash_Invoices',
  autoSyncOnSave: true,
};

export interface CashPosDatabase {
  invoices: CashInvoice[];
  products: ClothingProduct[];
  settings: StoreSettings;
  users: UserAccount[];
  currentUser: UserAccount;
  driveConfig: GoogleDriveConfig;
  lastSequenceNumber: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }

    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;

      if (!db.objectStoreNames.contains(STORES.INVOICES)) {
        const invStore = db.createObjectStore(STORES.INVOICES, { keyPath: 'id' });
        invStore.createIndex('invoiceNumber', 'invoiceNumber', { unique: true });
        invStore.createIndex('sequenceNumber', 'sequenceNumber', { unique: true });
        invStore.createIndex('createdAt', 'createdAt', { unique: false });
        invStore.createIndex('driveSyncStatus', 'driveSyncStatus', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORES.PRODUCTS)) {
        const prodStore = db.createObjectStore(STORES.PRODUCTS, { keyPath: 'id' });
        prodStore.createIndex('codeNumber', 'codeNumber', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORES.KV)) {
        db.createObjectStore(STORES.KV, { keyPath: 'key' });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

function idbGetAll<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result || []) as T[]);
    req.onerror = () => reject(req.error);
  });
}

function idbGetKv<T>(db: IDBDatabase, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.KV, 'readonly');
    const req = tx.objectStore(STORES.KV).get(key);
    req.onsuccess = () => resolve(req.result?.value as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function saveKvToDb(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.KV, 'readwrite');
    tx.objectStore(STORES.KV).put({ key, value });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveProductsToDb(products: ClothingProduct[]): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.PRODUCTS, 'readwrite');
    const store = tx.objectStore(STORES.PRODUCTS);
    store.clear();
    for (const p of products) {
      store.put(p);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveCashInvoiceToDb(invoice: CashInvoice): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORES.INVOICES, STORES.KV], 'readwrite');
    tx.objectStore(STORES.INVOICES).put(invoice);
    tx.objectStore(STORES.KV).put({ key: 'lastSequenceNumber', value: invoice.sequenceNumber });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteCashInvoiceFromDb(invoiceId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.INVOICES, 'readwrite');
    tx.objectStore(STORES.INVOICES).delete(invoiceId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function bulkUpsertInvoicesInDb(invoices: CashInvoice[]): Promise<void> {
  const db = await openDb();
  const capped = [...invoices]
    .sort((a, b) => b.sequenceNumber - a.sequenceNumber)
    .slice(0, MAX_CASH_INVOICES);

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORES.INVOICES, STORES.KV], 'readwrite');
    const store = tx.objectStore(STORES.INVOICES);
    store.clear();
    let maxSeq = 0;
    for (const inv of capped) {
      store.put(inv);
      if (inv.sequenceNumber > maxSeq) maxSeq = inv.sequenceNumber;
    }
    tx.objectStore(STORES.KV).put({ key: 'lastSequenceNumber', value: maxSeq });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function markInvoicesSyncedInDb(
  invoices: CashInvoice[],
  syncedIds: Set<string>,
  syncedAt: string,
  driveFileId?: string
): Promise<CashInvoice[]> {
  const db = await openDb();
  const updatedList = invoices.map((inv) =>
    syncedIds.has(inv.id)
      ? {
          ...inv,
          driveSyncStatus: 'synced' as const,
          syncedAt,
          driveFileId: driveFileId || inv.driveFileId,
        }
      : inv
  );

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORES.INVOICES, 'readwrite');
    const store = tx.objectStore(STORES.INVOICES);
    for (const inv of updatedList) {
      if (syncedIds.has(inv.id)) {
        store.put(inv);
      }
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return updatedList;
}

/**
 * Direct O(log N) IndexedDB lookup by exact invoiceNumber across 20,000+ records.
 */
export async function getInvoiceByNumberFromDb(
  invoiceNumber: string
): Promise<CashInvoice | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.INVOICES, 'readonly');
    const index = tx.objectStore(STORES.INVOICES).index('invoiceNumber');
    const req = index.get(invoiceNumber.trim().toUpperCase());
    req.onsuccess = () => resolve(req.result as CashInvoice | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function loadCashPosDatabase(): Promise<CashPosDatabase> {
  const db = await openDb();

  const [invoices, productsRaw, settingsRaw, usersRaw, currentUserRaw, driveConfigRaw, lastSeqRaw] =
    await Promise.all([
      idbGetAll<CashInvoice>(db, STORES.INVOICES),
      idbGetAll<ClothingProduct>(db, STORES.PRODUCTS),
      idbGetKv<StoreSettings>(db, 'settings'),
      idbGetKv<UserAccount[]>(db, 'users'),
      idbGetKv<UserAccount>(db, 'currentUser'),
      idbGetKv<GoogleDriveConfig>(db, 'driveConfig'),
      idbGetKv<number>(db, 'lastSequenceNumber'),
    ]);

  const products = productsRaw.length > 0 ? productsRaw : INITIAL_PRODUCTS;
  if (productsRaw.length === 0) {
    await saveProductsToDb(products);
  }

  const settings: StoreSettings = settingsRaw
    ? { ...DEFAULT_SETTINGS, ...settingsRaw }
    : DEFAULT_SETTINGS;

  const users: UserAccount[] = usersRaw && usersRaw.length > 0 ? usersRaw : DEFAULT_USERS;
  const currentUser: UserAccount = currentUserRaw || users[0];
  const driveConfig: GoogleDriveConfig = driveConfigRaw
    ? { ...DEFAULT_DRIVE_CONFIG, ...driveConfigRaw }
    : DEFAULT_DRIVE_CONFIG;

  const sortedInvoices = [...invoices].sort((a, b) => b.sequenceNumber - a.sequenceNumber);
  const highestSeq = sortedInvoices.reduce(
    (max, inv) => (inv.sequenceNumber > max ? inv.sequenceNumber : max),
    lastSeqRaw || 0
  );

  return {
    invoices: sortedInvoices,
    products,
    settings,
    users,
    currentUser,
    driveConfig,
    lastSequenceNumber: highestSeq,
  };
}
