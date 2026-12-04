import React, { useState, useEffect } from 'react';
import {
  Cloud,
  UploadCloud,
  DownloadCloud,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  FolderSync,
  LogIn,
  LogOut,
  FileJson,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import type { CashInvoice, ClothingProduct, GoogleDriveConfig } from '../../types/index.ts';
import { downloadFile } from '../../utils/exportUtils.ts';

interface GoogleDriveSyncPanelProps {
  driveConfig: GoogleDriveConfig;
  accessToken: string | null;
  invoices: CashInvoice[];
  products: ClothingProduct[];
  isOnline: boolean;
  isSyncing: boolean;
  syncStatusMessage: string | null;
  onUpdateDriveConfig: (cfg: GoogleDriveConfig) => void;
  onConnectGoogleDrive: () => Promise<void>;
  onConnectGoogleDriveRedirect: () => void;
  onDisconnectGoogleDrive: () => void;
  onSyncNow: (forceFull?: boolean) => Promise<void>;
  onRestoreFromDrive: () => Promise<void>;
  onImportLocalBackup: (invoices: CashInvoice[], products?: ClothingProduct[]) => Promise<void>;
}

export const GoogleDriveSyncPanel: React.FC<GoogleDriveSyncPanelProps> = ({
  driveConfig,
  accessToken,
  invoices,
  products,
  isOnline,
  isSyncing,
  syncStatusMessage,
  onUpdateDriveConfig,
  onConnectGoogleDrive,
  onConnectGoogleDriveRedirect,
  onDisconnectGoogleDrive,
  onSyncNow,
  onRestoreFromDrive,
  onImportLocalBackup,
}) => {
  const [clientIdInput, setClientIdInput] = useState(driveConfig.clientId);
  const [folderInput, setFolderInput] = useState(
    driveConfig.folderName || 'Usman_Cloth_Rehra_Cash_Invoices'
  );
  const [savedCfgMsg, setSavedCfgMsg] = useState(false);

  useEffect(() => {
    setClientIdInput(driveConfig.clientId || '');
    setFolderInput(driveConfig.folderName || 'Usman_Cloth_Rehra_Cash_Invoices');
  }, [driveConfig.clientId, driveConfig.folderName]);

  const pendingCount = invoices.filter((i) => i.driveSyncStatus !== 'synced').length;
  const syncedCount = invoices.length - pendingCount;

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateDriveConfig({
      ...driveConfig,
      clientId: clientIdInput.trim(),
      folderName: folderInput.trim() || 'Usman_Cloth_Rehra_Cash_Invoices',
    });
    setSavedCfgMsg(true);
    setTimeout(() => setSavedCfgMsg(false), 2500);
  };

  const handleExportOfflineJson = () => {
    const payload = {
      app: 'Usman Cloth Rehra Cash & Inventory POS',
      exportedAt: new Date().toISOString(),
      totalInvoices: invoices.length,
      products,
      invoices,
    };
    downloadFile(
      JSON.stringify(payload, null, 2),
      `UsmanCloth-CashPOS-Archive-${new Date().toISOString().split('T')[0]}.json`,
      'application/json'
    );
  };

  const handleImportOfflineJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || '{}'));
        if (!Array.isArray(parsed.invoices)) {
          alert('Invalid archive file: missing invoices list.');
          return;
        }
        await onImportLocalBackup(
          parsed.invoices,
          Array.isArray(parsed.products) ? parsed.products : undefined
        );
      } catch {
        alert('Could not parse backup JSON file.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      {/* Status Banner */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start space-x-3">
            <div className="p-3 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200">
              <Cloud className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Google Drive Invoice &amp; Inventory Cloud Sync
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Syncs up to 20,000 invoices into chunked JSON archives inside Google Drive folder{' '}
                <code className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 font-mono">
                  {driveConfig.folderName}
                </code>
                .
              </p>
            </div>
          </div>

          <div>
            {accessToken ? (
              <div className="flex items-center space-x-2">
                <span className="px-3.5 py-2 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-bold flex items-center space-x-1.5 border border-emerald-200">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{driveConfig.userEmail || 'Google Connected'}</span>
                </span>
                <button
                  type="button"
                  onClick={onDisconnectGoogleDrive}
                  className="p-2.5 rounded-xl bg-slate-100 text-slate-500 hover:text-rose-600 transition"
                  title="Sign out Google Drive"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!isOnline || !driveConfig.clientId.trim()}
                  onClick={onConnectGoogleDrive}
                  className="px-4 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs flex items-center space-x-2 shadow-md shadow-emerald-600/20 disabled:opacity-40 transition min-h-[44px]"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Sign In with Google Drive</span>
                </button>
                <button
                  type="button"
                  disabled={!isOnline || !driveConfig.clientId.trim()}
                  onClick={onConnectGoogleDriveRedirect}
                  className="px-3.5 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs disabled:opacity-40 transition min-h-[44px]"
                  title="Use full-page OAuth redirect if Android WebView blocks popups"
                >
                  Mobile Redirect Login
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Metrics Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
          <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200">
            <div className="text-emerald-800 font-medium">Invoices Synced to Drive</div>
            <div className="text-2xl font-black text-emerald-700 mt-0.5">
              {syncedCount.toLocaleString()}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="text-slate-600 font-medium">Pending Upload Queue</div>
            <div className="text-2xl font-black text-amber-600 mt-0.5">
              {pendingCount.toLocaleString()}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="text-slate-600 font-medium">Last Drive Sync</div>
            <div className="text-sm font-bold text-slate-900 mt-1.5">
              {driveConfig.lastSyncedAt
                ? new Date(driveConfig.lastSyncedAt).toLocaleString()
                : 'Not synced yet'}
            </div>
          </div>
        </div>

        {syncStatusMessage && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">
            {syncStatusMessage}
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap gap-2.5 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={!accessToken || isSyncing || !isOnline}
            onClick={() => onSyncNow(false)}
            className="px-4 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs flex items-center space-x-2 shadow-md shadow-emerald-600/20 disabled:opacity-40 transition min-h-[46px]"
          >
            <UploadCloud className={`w-4 h-4 ${isSyncing ? 'animate-bounce' : ''}`} />
            <span>{isSyncing ? 'Syncing to Drive...' : `Sync Pending Invoices (${pendingCount})`}</span>
          </button>

          <button
            type="button"
            disabled={!accessToken || isSyncing || !isOnline}
            onClick={() => onSyncNow(true)}
            className="px-4 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center space-x-2 disabled:opacity-40 transition min-h-[46px]"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Force Full Sync (All {invoices.length})</span>
          </button>

          <button
            type="button"
            disabled={!accessToken || isSyncing || !isOnline}
            onClick={onRestoreFromDrive}
            className="px-4 py-3 rounded-2xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold text-xs flex items-center space-x-2 disabled:opacity-40 transition min-h-[46px]"
          >
            <DownloadCloud className="w-4 h-4" />
            <span>Restore Archive from Google Drive</span>
          </button>
        </div>
      </div>

      {/* OAuth Client ID Setup Card */}
      <form
        onSubmit={handleSaveConfig}
        className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4 text-xs"
      >
        <div className="flex items-center space-x-2 text-slate-900 font-bold text-sm">
          <KeyRound className="w-4 h-4 text-emerald-600" />
          <span>Google Drive API Credentials Configuration</span>
        </div>

        <p className="text-slate-500 leading-relaxed">
          To connect directly to your personal or shop Google Drive account: create a free OAuth 2.0 Web Client ID in{' '}
          <strong>Google Cloud Console</strong> with the Google Drive API enabled, add your app origin to Authorized JavaScript Origins, and paste the Client ID below.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Google OAuth 2.0 Client ID
            </label>
            <input
              type="text"
              value={clientIdInput}
              onChange={(e) => setClientIdInput(e.target.value)}
              placeholder="1234567890-xxxxx.apps.googleusercontent.com"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 font-mono text-slate-900"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Google Drive Backup Folder Name
            </label>
            <input
              type="text"
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 font-mono text-slate-900"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="flex items-center space-x-2 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={driveConfig.autoSyncOnSave}
              onChange={(e) =>
                onUpdateDriveConfig({ ...driveConfig, autoSyncOnSave: e.target.checked })
              }
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>Auto-sync each new invoice to Google Drive immediately when online</span>
          </label>

          <button
            type="submit"
            className="px-5 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black transition min-h-[44px]"
          >
            {savedCfgMsg ? '✓ Configuration Saved' : 'Save Drive Settings'}
          </button>
        </div>
      </form>

      {/* Manual Offline Backup Fallback */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-3 text-xs">
        <div className="flex items-center space-x-2 font-bold text-sm text-slate-900">
          <FileJson className="w-4 h-4 text-emerald-600" />
          <span>Manual Drive Upload / Local Archive Snapshot (.json)</span>
        </div>
        <p className="text-slate-500">
          Need to save an offline backup file directly into your phone&apos;s Google Drive app? Export all stored invoices &amp; inventory below or restore an archive file on another device.
        </p>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExportOfflineJson}
            className="px-4 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black flex items-center space-x-1.5 min-h-[44px]"
          >
            <DownloadCloud className="w-4 h-4" />
            <span>Download Full Archive (.json)</span>
          </button>

          <label className="px-4 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold flex items-center space-x-1.5 cursor-pointer min-h-[44px]">
            <UploadCloud className="w-4 h-4" />
            <span>Restore Archive (.json)</span>
            <input type="file" accept=".json" onChange={handleImportOfflineJson} className="hidden" />
          </label>
        </div>
      </div>
    </div>
  );
};
