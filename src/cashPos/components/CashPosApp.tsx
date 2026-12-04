import React, { useState, useEffect } from 'react';
import {
  Store,
  Barcode,
  FileSearch,
  Package,
  Cloud,
  Bluetooth,
  Lock,
  Settings as SettingsIcon,
  Wifi,
  WifiOff,
  UserCheck,
  RefreshCw,
} from 'lucide-react';
import type {
  CashInvoice,
  ClothingProduct,
  GoogleDriveConfig,
  StoreSettings,
  UserAccount,
} from '../../types/index.ts';
import { DEFAULT_SETTINGS, DEFAULT_USERS, INITIAL_PRODUCTS } from '../../utils/mockData.ts';
import { bluetoothPrinter } from '../../utils/bluetoothPrinter.ts';
import { playRetailSound } from '../../utils/storage.ts';
import { StartupLoginModal } from '../../components/StartupLoginModal.tsx';
import {
  deductStockOnSale,
  enforceInvoiceCapacity,
  isProductCodeUnique,
  mergeCashInvoicesSafely,
  normalizeCodeInput,
} from '../cashPosLogic.ts';
import {
  DEFAULT_DRIVE_CONFIG,
  bulkUpsertInvoicesInDb,
  loadCashPosDatabase,
  markInvoicesSyncedInDb,
  saveCashInvoiceToDb,
  saveKvToDb,
  saveProductsToDb,
} from '../indexedDbStorage.ts';
import {
  GoogleDriveAuthError,
  buildGoogleOAuthRedirectUrl,
  parseOAuthTokenFromHash,
  requestGoogleDriveToken,
  restoreFromGoogleDrive,
  syncPendingToGoogleDrive,
} from '../googleDriveSync.ts';
import { CashInvoiceCreator } from './CashInvoiceCreator.tsx';
import { CashInventoryView } from './CashInventoryView.tsx';
import { InvoiceArchiveView } from './InvoiceArchiveView.tsx';
import { GoogleDriveSyncPanel } from './GoogleDriveSyncPanel.tsx';
import { CashThermalReceiptModal } from './CashThermalReceiptModal.tsx';
import { CashSettingsModal } from './CashSettingsModal.tsx';

type CashTab = 'pos' | 'archive' | 'inventory' | 'drive';

export const CashPosApp: React.FC = () => {
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<CashTab>('pos');

  // Core Persistent State (IndexedDB backed for 20,000 invoices)
  const [invoices, setInvoices] = useState<CashInvoice[]>([]);
  const [products, setProducts] = useState<ClothingProduct[]>(INITIAL_PRODUCTS);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_SETTINGS);
  const [users, setUsers] = useState<UserAccount[]>(DEFAULT_USERS);
  const [currentUser, setCurrentUser] = useState<UserAccount>(DEFAULT_USERS[0]);
  const [driveConfig, setDriveConfig] = useState<GoogleDriveConfig>(DEFAULT_DRIVE_CONFIG);
  const [lastSequenceNumber, setLastSequenceNumber] = useState<number>(0);

  // Runtime & Auth UI State
  const [isLocked, setIsLocked] = useState<boolean>(true);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);

  // Google Drive OAuth runtime token
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [isSyncingDrive, setIsSyncingDrive] = useState<boolean>(false);
  const [driveStatusMsg, setDriveStatusMsg] = useState<string | null>(null);

  // Bluetooth printer state
  const [btConnected, setBtConnected] = useState<boolean>(bluetoothPrinter.isConnected());
  const [btName, setBtName] = useState<string | null>(bluetoothPrinter.getConnectedDeviceName());

  // Thermal Receipt / Duplicate Modal state
  const [receiptModal, setReceiptModal] = useState<{
    isOpen: boolean;
    invoice?: CashInvoice;
    isDuplicate: boolean;
  }>({ isOpen: false, isDuplicate: false });

  // Load IndexedDB on startup & recover OAuth redirect token if present in URL hash
  useEffect(() => {
    const hashToken = parseOAuthTokenFromHash(window.location.hash);
    if (hashToken) {
      setDriveToken(hashToken.accessToken);
      setDriveStatusMsg('✓ Signed in to Google Drive via mobile redirect.');
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }

    let mounted = true;
    loadCashPosDatabase()
      .then((db) => {
        if (!mounted) return;
        setInvoices(db.invoices);
        setProducts(db.products);
        setSettings(db.settings);
        setUsers(db.users);
        setCurrentUser(db.currentUser);
        setDriveConfig(db.driveConfig);
        setLastSequenceNumber(db.lastSequenceNumber);
        setIsLocked(db.settings.requireLoginOnStartup !== false);
        setIsLoading(false);
      })
      .catch((err) => {
        console.error('IndexedDB load error:', err);
        setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    return bluetoothPrinter.subscribe((status) => {
      setBtConnected(status.connected);
      setBtName(status.deviceName);
    });
  }, []);

  const handleLoginSuccess = (user: UserAccount) => {
    setCurrentUser(user);
    setIsLocked(false);
    saveKvToDb('currentUser', user).catch(console.error);
  };

  const handleUpdateSettings = (newSettings: StoreSettings) => {
    setSettings(newSettings);
    saveKvToDb('settings', newSettings).catch(console.error);
  };

  const handleUpdateUsers = (newUsers: UserAccount[]) => {
    setUsers(newUsers);
    saveKvToDb('users', newUsers).catch(console.error);
  };

  const handleUpdateDriveConfig = (cfg: GoogleDriveConfig) => {
    setDriveConfig(cfg);
    saveKvToDb('driveConfig', cfg).catch(console.error);
  };

  const handleOpenSettings = () => {
    if (currentUser.role !== 'admin') {
      const entered = prompt(
        `Master Admin PIN Required:\n\nOperator "${currentUser.name}" needs admin clearance to modify settings.\nEnter Master PIN:`
      );
      if (!entered) return;
      if (entered !== (settings.masterPin || '1234')) {
        alert('Incorrect Master Admin PIN.');
        return;
      }
    }
    setIsSettingsOpen(true);
  };

  const handleConnectGoogleDrive = async () => {
    try {
      setDriveStatusMsg('Opening Google Sign-In...');
      const { accessToken, email } = await requestGoogleDriveToken(driveConfig.clientId);
      setDriveToken(accessToken);
      const updatedCfg = { ...driveConfig, userEmail: email || driveConfig.userEmail };
      handleUpdateDriveConfig(updatedCfg);
      setDriveStatusMsg(`✓ Connected to Google Drive (${email || 'Authenticated'}).`);
    } catch (err: any) {
      setDriveStatusMsg(`Google Sign-In Error: ${err?.message || 'Failed'}`);
    }
  };

  const handleConnectGoogleDriveRedirect = () => {
    try {
      const redirectUri = `${window.location.origin}${window.location.pathname}`;
      const url = buildGoogleOAuthRedirectUrl(driveConfig.clientId, redirectUri);
      window.location.href = url;
    } catch (err: any) {
      setDriveStatusMsg(`Google Redirect Error: ${err?.message || 'Invalid Client ID'}`);
    }
  };

  const handleSyncToGoogleDrive = async (
    forceFull = false,
    overrideInvoices?: CashInvoice[],
    overrideProducts?: ClothingProduct[]
  ) => {
    if (!driveToken) {
      setDriveStatusMsg('Please sign in to Google Drive first.');
      return;
    }
    if (!isOnline) {
      setDriveStatusMsg('Offline mode: Invoices remain safely stored locally until back online.');
      return;
    }

    try {
      setIsSyncingDrive(true);
      setDriveStatusMsg('Syncing invoices & inventory to Google Drive...');
      const targetInvoices = overrideInvoices || invoices;
      const targetProducts = overrideProducts || products;

      const result = await syncPendingToGoogleDrive(
        driveToken,
        driveConfig.folderName || 'Usman_Cloth_Rehra_Cash_Invoices',
        targetInvoices,
        targetProducts,
        forceFull
      );

      const syncedSet = new Set(result.syncedInvoiceIds);
      const updatedInvoices = await markInvoicesSyncedInDb(
        targetInvoices,
        syncedSet,
        result.syncedAt
      );
      setInvoices(updatedInvoices);

      const nextCfg: GoogleDriveConfig = {
        ...driveConfig,
        folderId: result.folderId,
        lastSyncedAt: result.syncedAt,
      };
      handleUpdateDriveConfig(nextCfg);

      setDriveStatusMsg(
        `✓ Synced ${result.syncedInvoiceIds.length} invoice(s) & inventory across ${result.uploadedFilesCount} file(s) to Google Drive.`
      );
      if (settings.soundEnabled) playRetailSound('beep');
    } catch (err: any) {
      if (err instanceof GoogleDriveAuthError) {
        setDriveToken(null);
      }
      setDriveStatusMsg(`Drive Sync Error: ${err?.message || 'Upload failed'}`);
    } finally {
      setIsSyncingDrive(false);
    }
  };

  const handleRestoreFromDrive = async () => {
    if (!driveToken) return;
    if (!confirm('Restore invoices & inventory from Google Drive and merge into this device?')) return;

    try {
      setIsSyncingDrive(true);
      setDriveStatusMsg('Downloading invoice batches from Google Drive...');
      const res = await restoreFromGoogleDrive(
        driveToken,
        driveConfig.folderName || 'Usman_Cloth_Rehra_Cash_Invoices'
      );

      if (res.invoices.length > 0) {
        const merged = mergeCashInvoicesSafely(invoices, res.invoices);
        await bulkUpsertInvoicesInDb(merged);
        setInvoices(merged);
        const maxSeq = merged.reduce((m, i) => Math.max(m, i.sequenceNumber), lastSequenceNumber);
        setLastSequenceNumber(maxSeq);
      }

      if (res.products.length > 0) {
        await saveProductsToDb(res.products);
        setProducts(res.products);
      }

      setDriveStatusMsg(
        `✓ Restored ${res.invoices.length} invoice(s) and ${res.products.length} product(s) from ${res.filesRestored} Google Drive file(s)!`
      );
      if (settings.soundEnabled) playRetailSound('success');
    } catch (err: any) {
      if (err instanceof GoogleDriveAuthError) {
        setDriveToken(null);
      }
      setDriveStatusMsg(`Drive Restore Error: ${err?.message || 'Failed'}`);
    } finally {
      setIsSyncingDrive(false);
    }
  };

  const handleImportLocalBackup = async (
    importedInvoices: CashInvoice[],
    importedProducts?: ClothingProduct[]
  ) => {
    const merged = mergeCashInvoicesSafely(invoices, importedInvoices);
    await bulkUpsertInvoicesInDb(merged);
    setInvoices(merged);
    const maxSeq = merged.reduce((m, i) => Math.max(m, i.sequenceNumber), lastSequenceNumber);
    setLastSequenceNumber(maxSeq);

    if (importedProducts && importedProducts.length > 0) {
      await saveProductsToDb(importedProducts);
      setProducts(importedProducts);
    }
    alert(`Restored ${importedInvoices.length} invoice(s) into local IndexedDB archive.`);
  };

  // Save Cash Invoice + Deduct Inventory Stock + Optional Google Drive Auto-Sync
  const handleSaveCashInvoice = async (newInvoice: CashInvoice) => {
    const updatedProducts = deductStockOnSale(products, newInvoice.items);
    const nextInvoices = enforceInvoiceCapacity([newInvoice, ...invoices]);

    setProducts(updatedProducts);
    setInvoices(nextInvoices);
    setLastSequenceNumber(newInvoice.sequenceNumber);

    try {
      await Promise.all([
        saveCashInvoiceToDb(newInvoice),
        saveProductsToDb(updatedProducts),
      ]);
    } catch (err) {
      console.error('Failed saving invoice to IndexedDB:', err);
    }

    setReceiptModal({
      isOpen: true,
      invoice: newInvoice,
      isDuplicate: false,
    });

    if (driveToken && driveConfig.autoSyncOnSave && isOnline) {
      handleSyncToGoogleDrive(false, nextInvoices, updatedProducts).catch(console.error);
    }
  };

  const handleSaveProduct = async (product: ClothingProduct, isEdit: boolean) => {
    const updated = isEdit
      ? products.map((p) => (p.id === product.id ? product : p))
      : [product, ...products];
    setProducts(updated);
    await saveProductsToDb(updated).catch(console.error);
  };

  const handleBulkImportProducts = async (imported: ClothingProduct[]) => {
    let nextList = [...products];
    for (const item of imported) {
      const code = normalizeCodeInput(item.codeNumber || item.sku);
      if (isProductCodeUnique(nextList, code)) {
        nextList.unshift(item);
      }
    }
    setProducts(nextList);
    await saveProductsToDb(nextList).catch(console.error);
  };

  const pendingSyncCount = invoices.filter((i) => i.driveSyncStatus !== 'synced').length;
  const brandPrimary = settings.brandPrimaryHex || '#059669';
  const brandAccent = settings.brandAccentHex || '#10b981';

  if (isLoading) {
    return (
      <div className="min-h-screen bg-white text-emerald-700 flex flex-col items-center justify-center space-y-3 text-sm font-bold">
        <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-lg animate-pulse">
          <Store className="w-6 h-6" />
        </div>
        <span>Loading {settings.storeName} Cash POS...</span>
      </div>
    );
  }

  return (
    <div
      style={
        {
          '--brand-primary': brandPrimary,
          '--brand-primary-hover': brandAccent,
        } as React.CSSProperties
      }
      className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans pb-24"
    >
      {/* Clean White & Emerald Green Android App Bar */}
      <header className="bg-white border-b border-emerald-100 sticky top-0 z-30 shadow-xs">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 gap-2">
            {/* Store Branding */}
            <div className="flex items-center space-x-2.5 min-w-0 cursor-pointer" onClick={() => setActiveTab('pos')}>
              <div
                style={{ backgroundColor: brandPrimary }}
                className="w-10 h-10 rounded-2xl text-white flex items-center justify-center shadow-md shadow-emerald-600/20 shrink-0"
              >
                <Store className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center space-x-1.5">
                  <span className="font-black text-sm sm:text-base text-slate-900 truncate">
                    {settings.storeName}
                  </span>
                  <span className="hidden sm:inline-block text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold uppercase">
                    Cash POS
                  </span>
                </div>
                <p className="text-[11px] text-emerald-700 font-medium truncate">
                  {currentUser.name} • {invoices.length.toLocaleString()} / 20,000 Invoices
                </p>
              </div>
            </div>

            {/* Compact Android Action Pills */}
            <div className="flex items-center space-x-1.5 sm:space-x-2 shrink-0">
              {/* Online / Offline Badge */}
              <button
                type="button"
                onClick={() => setIsOnline(!isOnline)}
                className={`flex items-center space-x-1 px-2.5 py-2 rounded-xl text-xs font-bold border transition ${
                  isOnline
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-rose-50 border-rose-200 text-rose-600'
                }`}
                title="Toggle Online / Offline"
              >
                {isOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
                <span className="hidden md:inline">{isOnline ? 'Online' : 'Offline'}</span>
              </button>

              {/* Bluetooth Printer Quick Pair */}
              <button
                type="button"
                onClick={() =>
                  bluetoothPrinter.connect().catch((err: any) => {
                    alert(`Bluetooth Thermal Printer: ${err?.message || 'Cancelled or unsupported'}`);
                  })
                }
                className={`flex items-center space-x-1 px-2.5 py-2 rounded-xl text-xs font-bold border transition ${
                  btConnected
                    ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-emerald-50 hover:border-emerald-200'
                }`}
                title="Pair Bluetooth Thermal Printer"
              >
                <Bluetooth className="w-4 h-4" />
                <span className="hidden lg:inline">{btConnected ? btName || 'BT Ready' : 'Pair BT'}</span>
              </button>

              {/* Google Drive Sync Quick Button */}
              <button
                type="button"
                onClick={() => (driveToken ? handleSyncToGoogleDrive(false) : setActiveTab('drive'))}
                className={`flex items-center space-x-1 px-2.5 py-2 rounded-xl text-xs font-bold border transition ${
                  pendingSyncCount > 0
                    ? 'bg-amber-50 border-amber-300 text-amber-700'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}
                title="Google Drive Sync Status"
              >
                <RefreshCw className={`w-4 h-4 ${isSyncingDrive ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">
                  {driveToken
                    ? pendingSyncCount > 0
                      ? `Sync (${pendingSyncCount})`
                      : 'Synced'
                    : 'Drive'}
                </span>
              </button>

              {/* Lock Terminal */}
              <button
                type="button"
                onClick={() => setIsLocked(true)}
                className="flex items-center space-x-1 px-2.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-xs font-bold transition"
                title="Lock Terminal / Switch Operator"
              >
                <Lock className="w-4 h-4" />
                <span className="hidden md:inline">Lock</span>
              </button>

              {/* Settings */}
              <button
                type="button"
                onClick={handleOpenSettings}
                className="p-2 rounded-xl bg-slate-100 hover:bg-emerald-50 border border-slate-200 text-slate-700 hover:text-emerald-700 transition"
                title="Settings & Custom Brand Colors"
              >
                <SettingsIcon className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6">
        {activeTab === 'pos' && (
          <CashInvoiceCreator
            products={products}
            settings={settings}
            currentUser={currentUser}
            lastSequenceNumber={lastSequenceNumber}
            storedInvoicesCount={invoices.length}
            lastSavedInvoice={invoices[0]}
            onSaveCashInvoice={handleSaveCashInvoice}
            onReprintInvoice={(inv) =>
              setReceiptModal({
                isOpen: true,
                invoice: inv,
                isDuplicate: true,
              })
            }
          />
        )}

        {activeTab === 'archive' && (
          <InvoiceArchiveView
            invoices={invoices}
            settings={settings}
            onPrintDuplicateThermal={(inv) =>
              setReceiptModal({
                isOpen: true,
                invoice: inv,
                isDuplicate: true,
              })
            }
          />
        )}

        {activeTab === 'inventory' && (
          <CashInventoryView
            products={products}
            settings={settings}
            userRole={currentUser.role}
            onSaveProduct={handleSaveProduct}
            onBulkImportProducts={handleBulkImportProducts}
          />
        )}

        {activeTab === 'drive' && (
          <GoogleDriveSyncPanel
            driveConfig={driveConfig}
            accessToken={driveToken}
            invoices={invoices}
            products={products}
            isOnline={isOnline}
            isSyncing={isSyncingDrive}
            syncStatusMessage={driveStatusMsg}
            onUpdateDriveConfig={handleUpdateDriveConfig}
            onConnectGoogleDrive={handleConnectGoogleDrive}
            onConnectGoogleDriveRedirect={handleConnectGoogleDriveRedirect}
            onDisconnectGoogleDrive={() => {
              setDriveToken(null);
              setDriveStatusMsg('Signed out of Google Drive.');
            }}
            onSyncNow={(forceFull) => handleSyncToGoogleDrive(forceFull)}
            onRestoreFromDrive={handleRestoreFromDrive}
            onImportLocalBackup={handleImportLocalBackup}
          />
        )}
      </main>

      {/* Fixed Android Bottom Navigation Bar */}
      <nav
        aria-label="Primary Android Navigation"
        className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-6px_24px_rgba(15,23,42,0.08)] pb-safe"
      >
        <div className="max-w-3xl mx-auto grid grid-cols-4 gap-1 px-2 pt-1.5 pb-1">
          {[
            { id: 'pos', label: 'Billing', icon: Barcode },
            { id: 'archive', label: 'Archive', icon: FileSearch, badge: invoices.length > 0 ? invoices.length : undefined },
            { id: 'inventory', label: 'Inventory', icon: Package },
            { id: 'drive', label: 'Drive Sync', icon: Cloud, alertBadge: pendingSyncCount > 0 ? pendingSyncCount : undefined },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as CashTab)}
                className="relative flex flex-col items-center justify-center py-2 px-1 rounded-2xl min-h-[58px] transition active:scale-95 select-none"
              >
                <div
                  style={isActive ? { backgroundColor: `${brandPrimary}18`, color: brandPrimary } : undefined}
                  className={`px-4 py-1 rounded-full transition flex items-center justify-center ${
                    isActive ? 'font-bold' : 'text-slate-500'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <span
                  style={isActive ? { color: brandPrimary } : undefined}
                  className={`text-[11px] mt-0.5 tracking-tight ${
                    isActive ? 'font-extrabold' : 'font-semibold text-slate-500'
                  }`}
                >
                  {tab.label}
                </span>
                {tab.alertBadge !== undefined && (
                  <span className="absolute top-1.5 right-3 sm:right-6 px-1.5 min-w-[18px] h-[18px] rounded-full bg-amber-500 text-white text-[10px] font-black flex items-center justify-center shadow-xs">
                    {tab.alertBadge}
                  </span>
                )}
                {tab.badge !== undefined && tab.alertBadge === undefined && (
                  <span className="absolute top-1.5 right-2 sm:right-5 px-1.5 h-[16px] rounded-full bg-emerald-100 text-emerald-800 text-[9px] font-bold flex items-center justify-center">
                    {tab.badge > 999 ? `${Math.floor(tab.badge / 1000)}k` : tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Thermal Receipt / Duplicate Print Modal */}
      <CashThermalReceiptModal
        isOpen={receiptModal.isOpen}
        onClose={() => setReceiptModal({ isOpen: false, isDuplicate: false })}
        invoice={receiptModal.invoice}
        isDuplicate={receiptModal.isDuplicate}
        settings={settings}
      />

      {/* Settings Modal */}
      <CashSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        allUsers={users}
        onUpdateSettings={handleUpdateSettings}
        onUpdateUsers={handleUpdateUsers}
      />

      {/* Startup Operator & Master Admin Lockscreen */}
      <StartupLoginModal
        isOpen={isLocked}
        users={users}
        settings={settings}
        subtitle="Cash Billing, Code Inventory & Google Drive POS"
        theme="light-green"
        onLoginSuccess={handleLoginSuccess}
        onUpdateMasterPin={(pin) => handleUpdateSettings({ ...settings, masterPin: pin })}
        onUpdateSettings={handleUpdateSettings}
      />
    </div>
  );
};
