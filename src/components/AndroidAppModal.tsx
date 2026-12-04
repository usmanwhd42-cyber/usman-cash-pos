import React, { useState, useEffect } from 'react';
import {
  X,
  Smartphone,
  Bluetooth,
  Printer,
  CheckCircle2,
  AlertCircle,
  Download,
  Share2,
  Send,
  MessageSquare,
  ShieldCheck,
  Zap,
  HelpCircle,
  Radio,
} from 'lucide-react';
import { bluetoothPrinter } from '../utils/bluetoothPrinter';
import { StoreSettings } from '../types';

interface AndroidAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: StoreSettings;
}

export const AndroidAppModal: React.FC<AndroidAppModalProps> = ({
  isOpen,
  onClose,
  settings,
}) => {
  const [btConnected, setBtConnected] = useState<boolean>(bluetoothPrinter.isConnected());
  const [btDeviceName, setBtDeviceName] = useState<string | null>(bluetoothPrinter.getConnectedDeviceName());
  const [isConnecting, setIsConnecting] = useState<boolean>(false);
  const [isTestPrinting, setIsTestPrinting] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [installPromptEvent, setInstallPromptEvent] = useState<any>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(false);
  const [showInstallGuide, setShowInstallGuide] = useState<boolean>(false);

  useEffect(() => {
    const unsub = bluetoothPrinter.subscribe((status) => {
      setBtConnected(status.connected);
      setBtDeviceName(status.deviceName);
    });

    const handleBeforeInstall = (e: any) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);

    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsInstalled(true);
    }

    return () => {
      unsub();
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  if (!isOpen) return null;

  const handleConnectBluetooth = async () => {
    try {
      setIsConnecting(true);
      setTestResult(null);
      const name = await bluetoothPrinter.connect();
      setTestResult(`✓ Successfully connected to ${name}`);
    } catch (err: any) {
      setTestResult(`Bluetooth Error: ${err.message || 'Cancelled'}`);
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnectBluetooth = async () => {
    await bluetoothPrinter.disconnect();
    setTestResult('Bluetooth printer disconnected.');
  };

  const handlePrintTestSlip = async () => {
    try {
      setIsTestPrinting(true);
      setTestResult('Sending test slip to Bluetooth printer...');
      await bluetoothPrinter.printTestSlip(settings.storeName);
      setTestResult(`✓ Test slip printed on ${bluetoothPrinter.getConnectedDeviceName()}!`);
    } catch (err: any) {
      setTestResult(`Print failed: ${err.message || 'Device disconnected'}`);
    } finally {
      setIsTestPrinting(false);
    }
  };

  const handleTriggerPWAInstall = async () => {
    if (installPromptEvent) {
      installPromptEvent.prompt();
      const choice = await installPromptEvent.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
      }
      setInstallPromptEvent(null);
    } else {
      setShowInstallGuide(true);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-emerald-500/10 via-blue-500/10 to-transparent">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500 flex items-center justify-center text-slate-950 shadow-md">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Android App & Bluetooth Printer Companion
                </h3>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/30">
                  Ready
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Turn your store terminal into a portable Android POS with direct Bluetooth thermal printing.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1 text-xs">
          {/* Section 1: Bluetooth Thermal Printer */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="p-2 rounded-xl bg-blue-500/10 text-blue-500">
                  <Bluetooth className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-white">
                    Bluetooth Thermal POS Printer (58mm / 80mm)
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pairs with portable receipt printers (PT-210, MPT-II, XP-58, POS-5802, Rongta, Goojprt).
                  </p>
                </div>
              </div>

              <span
                className={`text-[10px] px-2.5 py-1 rounded-full font-bold flex items-center space-x-1 ${
                  btConnected
                    ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Radio className={`w-3 h-3 ${btConnected ? 'animate-pulse text-emerald-500' : ''}`} />
                <span>{btConnected ? `Connected: ${btDeviceName}` : 'Disconnected'}</span>
              </span>
            </div>

            {testResult && (
              <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-200">
                {testResult}
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              {!btConnected ? (
                <button
                  type="button"
                  onClick={handleConnectBluetooth}
                  disabled={isConnecting}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center space-x-2 shadow-md transition disabled:opacity-50"
                >
                  <Bluetooth className="w-4 h-4" />
                  <span>{isConnecting ? 'Searching Devices...' : 'Pair Bluetooth Printer'}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handlePrintTestSlip}
                    disabled={isTestPrinting}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center space-x-2 shadow-md transition disabled:opacity-50"
                  >
                    <Printer className="w-4 h-4" />
                    <span>{isTestPrinting ? 'Printing...' : 'Print Test Receipt'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDisconnectBluetooth}
                    className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-xs hover:bg-slate-300 transition"
                  >
                    Disconnect
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Section 2: Install as Android App (PWA) */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-500">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-white">
                    Android Home Screen App Installation
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Installs as a full-screen native Android app with offline storage and quick launch icon.
                  </p>
                </div>
              </div>

              {isInstalled && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold">
                  ✓ Installed
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-300">
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <strong>Step 1:</strong> Tap below or in Android Chrome tap <strong>(⋮) Menu</strong> &gt; <strong>"Install app"</strong> or <strong>"Add to Home screen"</strong>.
              </div>
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <strong>Step 2:</strong> App launches full screen with <strong>100% offline support</strong> for all 2,000+ client accounts.
              </div>
            </div>

            <button
              type="button"
              onClick={handleTriggerPWAInstall}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center space-x-2 shadow-md transition"
            >
              <Download className="w-4 h-4" />
              <span>Install Usman Cloth Rehra on Android</span>
            </button>

            {showInstallGuide && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs space-y-1 animate-fadeIn">
                <div className="font-bold flex items-center space-x-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  <span>How to Install on Your Android Device:</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  1. Open this POS web application in <strong>Google Chrome</strong> on your Android phone or tablet.<br />
                  2. Tap the Chrome three-dot menu <strong>(⋮)</strong> in the top-right corner.<br />
                  3. Select <strong>"Install app"</strong> or <strong>"Add to Home screen"</strong>.<br />
                  4. The <strong>Usman Cloth POS</strong> icon will now appear on your home screen and open in standalone full-screen mode!
                </p>
              </div>
            )}
          </div>

          {/* Section 3: SMS & WhatsApp Reminders with Anti-Ban Delay Timers */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 space-y-3">
            <div className="flex items-center space-x-2">
              <div className="p-2 rounded-xl bg-amber-500/10 text-amber-500">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 dark:text-white">
                  SMS & WhatsApp Anti-Ban Delay Protection
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Built-in protection when sending monthly reminders to multiple clients on the same day.
                </p>
              </div>
            </div>

            <div className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
              <div className="flex items-center space-x-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span><strong>1-Click Native SMS:</strong> Uses Android SIM card to send text messages without external API fees.</span>
              </div>
              <div className="flex items-center space-x-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span><strong>1-Click WhatsApp:</strong> Opens WhatsApp directly with pre-filled monthly installment balance and ledger folio.</span>
              </div>
              <div className="flex items-center space-x-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span><strong>Anti-Block Delay Timer:</strong> Spaces monthly bulk dispatches (e.g. November queue) by 15s to 2 minutes in 15-second intervals to prevent cellular carrier SMS throttle blocks or WhatsApp spam flags.</span>
              </div>
            </div>
          </div>

          {/* Section 4: Cash & Inventory POS APK Edition */}
          <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="font-bold text-slate-900 dark:text-white">
                  Cash & Inventory POS APK Edition (No Credit System)
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Dedicated Android app with Product Code auto-lookup, instant stock sync, 20,000-invoice archive, duplicate receipt printing & Google Drive sync.
                </p>
              </div>
              <a
                href="/cash-pos.html"
                className="shrink-0 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-md transition"
              >
                Launch Cash POS
              </a>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs transition"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
