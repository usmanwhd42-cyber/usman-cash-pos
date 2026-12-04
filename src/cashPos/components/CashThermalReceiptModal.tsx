import React, { useState, useEffect } from 'react';
import {
  Printer,
  Download,
  Copy,
  Check,
  X,
  Bluetooth,
  Zap,
  CopyCheck,
} from 'lucide-react';
import type { CashInvoice, StoreSettings } from '../../types/index.ts';
import {
  formatCashThermalInvoice,
  generateEscPosBinary,
  printThermalReceiptInBrowser,
} from '../../utils/escpos.ts';
import { downloadFile } from '../../utils/exportUtils.ts';
import { playRetailSound } from '../../utils/storage.ts';
import { bluetoothPrinter } from '../../utils/bluetoothPrinter.ts';

interface CashThermalReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoice?: CashInvoice;
  isDuplicate?: boolean;
  settings: StoreSettings;
}

export const CashThermalReceiptModal: React.FC<CashThermalReceiptModalProps> = ({
  isOpen,
  onClose,
  invoice,
  isDuplicate = false,
  settings,
}) => {
  const [printerWidth, setPrinterWidth] = useState<'58mm' | '80mm'>(settings.printerWidth || '58mm');
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [btConnected, setBtConnected] = useState<boolean>(bluetoothPrinter.isConnected());
  const [btDeviceName, setBtDeviceName] = useState<string | null>(bluetoothPrinter.getConnectedDeviceName());
  const [isBtPrinting, setIsBtPrinting] = useState<boolean>(false);

  useEffect(() => {
    return bluetoothPrinter.subscribe((status) => {
      setBtConnected(status.connected);
      setBtDeviceName(status.deviceName);
    });
  }, []);

  useEffect(() => {
    if (isOpen) {
      setPrinterWidth(settings.printerWidth || '58mm');
      setStatusMsg(null);
      setCopied(false);
    }
  }, [isOpen, invoice?.id, settings.printerWidth]);

  if (!isOpen || !invoice) return null;

  const activeSettings: StoreSettings = { ...settings, printerWidth };
  const receiptText = formatCashThermalInvoice(invoice, activeSettings, isDuplicate);

  const handleCopy = () => {
    navigator.clipboard.writeText(receiptText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleBrowserPrint = () => {
    if (settings.soundEnabled) playRetailSound('print');
    printThermalReceiptInBrowser(receiptText, printerWidth);
  };

  const handleBluetoothPrint = async () => {
    try {
      setIsBtPrinting(true);
      setStatusMsg('Connecting to Bluetooth thermal printer...');
      if (!bluetoothPrinter.isConnected()) {
        const name = await bluetoothPrinter.connect();
        setStatusMsg(`Connected to ${name}. Printing...`);
      } else {
        setStatusMsg(`Sending to ${bluetoothPrinter.getConnectedDeviceName()}...`);
      }

      const binary = generateEscPosBinary(receiptText, settings.autoCutPaper);
      await bluetoothPrinter.printRaw(binary);
      setStatusMsg(`✓ Printed via Bluetooth to ${bluetoothPrinter.getConnectedDeviceName()}!`);
      if (settings.soundEnabled) playRetailSound('success');
    } catch (err: any) {
      setStatusMsg(`Bluetooth Error: ${err?.message || 'Cancelled or printer offline'}`);
    } finally {
      setIsBtPrinting(false);
    }
  };

  const handleWebSerialPrint = async () => {
    try {
      if (!('serial' in navigator)) {
        setStatusMsg('Web Serial is unsupported here. Use Bluetooth or Browser Print.');
        return;
      }
      setStatusMsg('Requesting USB/Serial thermal port...');
      const port = await (navigator as any).serial.requestPort();
      await port.open({ baudRate: 9600 });
      const writer = port.writable.getWriter();
      const binary = generateEscPosBinary(receiptText, settings.autoCutPaper);
      await writer.write(binary);
      writer.releaseLock();
      await port.close();
      setStatusMsg('✓ Printed over USB Serial!');
      if (settings.soundEnabled) playRetailSound('success');
    } catch (err: any) {
      setStatusMsg(`USB Serial: ${err?.message || 'Cancelled'}`);
    }
  };

  const brandHex = settings.brandPrimaryHex || '#059669';

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 my-auto">
        <div className="flex items-start justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200">
              {isDuplicate ? <CopyCheck className="w-5 h-5" /> : <Printer className="w-5 h-5" />}
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-base font-bold text-slate-900">
                  {isDuplicate ? 'Duplicate Invoice Print' : 'Cash Thermal Receipt'}
                </h3>
                {isDuplicate && (
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold uppercase">
                    Duplicate Copy
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 font-mono">
                {invoice.invoiceNumber} • {new Date(invoice.createdAt).toLocaleString()}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-xl"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Roll Width */}
        <div className="flex items-center justify-between p-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
          <span className="font-bold text-slate-700 pl-1">Paper Roll Width:</span>
          <div className="flex space-x-1.5">
            <button
              type="button"
              onClick={() => setPrinterWidth('58mm')}
              style={printerWidth === '58mm' ? { backgroundColor: brandHex } : undefined}
              className={`px-3.5 py-2 rounded-xl font-bold text-xs transition ${
                printerWidth === '58mm'
                  ? 'text-white shadow-xs'
                  : 'bg-white text-slate-600 border border-slate-200'
              }`}
            >
              58mm (32-Col)
            </button>
            <button
              type="button"
              onClick={() => setPrinterWidth('80mm')}
              style={printerWidth === '80mm' ? { backgroundColor: brandHex } : undefined}
              className={`px-3.5 py-2 rounded-xl font-bold text-xs transition ${
                printerWidth === '80mm'
                  ? 'text-white shadow-xs'
                  : 'bg-white text-slate-600 border border-slate-200'
              }`}
            >
              80mm (48-Col)
            </button>
          </div>
        </div>

        {/* Receipt Preview */}
        <div className="flex justify-center bg-slate-100 p-4 rounded-2xl border border-slate-200 max-h-80 overflow-y-auto">
          <div
            style={{ borderTopColor: brandHex }}
            className={`bg-white text-slate-950 font-mono shadow-md border-t-4 p-4 rounded-sm text-[11px] leading-tight select-text ${
              printerWidth === '58mm' ? 'w-64 max-w-[58mm]' : 'w-96 max-w-[80mm]'
            }`}
          >
            <pre className="whitespace-pre-wrap font-mono">{receiptText}</pre>
            <div className="border-t border-dashed border-slate-400 mt-2 pt-2 text-center text-[10px] text-slate-400">
              ✂ [Auto Cut Paper Line]
            </div>
          </div>
        </div>

        {statusMsg && (
          <p className="text-xs text-emerald-700 font-semibold text-center">
            {statusMsg}
          </p>
        )}

        <div className="space-y-2.5 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleBluetoothPrint}
              disabled={isBtPrinting}
              style={{ backgroundColor: brandHex }}
              className="min-h-[48px] py-3 px-4 rounded-2xl text-white text-xs font-black flex items-center justify-center space-x-2 shadow-lg shadow-emerald-600/20 hover:opacity-95 transition disabled:opacity-50"
            >
              <Bluetooth className="w-4 h-4" />
              <span>
                {isBtPrinting
                  ? 'Printing...'
                  : btConnected
                  ? `Print Bluetooth (${btDeviceName || 'POS'})`
                  : 'Pair & Print Bluetooth'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleBrowserPrint}
              className="min-h-[48px] py-3 px-4 rounded-2xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-black text-xs flex items-center justify-center space-x-2 transition"
            >
              <Printer className="w-4 h-4" />
              <span>{isDuplicate ? 'Print Duplicate Copy' : 'Browser / System Print'}</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleWebSerialPrint}
              className="min-h-[42px] py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center space-x-1 transition"
            >
              <Zap className="w-3.5 h-3.5 text-emerald-600" />
              <span>USB POS</span>
            </button>

            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[42px] py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center space-x-1 transition"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>

            <button
              type="button"
              onClick={() => downloadFile(receiptText, `${invoice.invoiceNumber}${isDuplicate ? '-DUPLICATE' : ''}.txt`, 'text/plain')}
              className="min-h-[42px] py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center space-x-1 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Save .txt</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
