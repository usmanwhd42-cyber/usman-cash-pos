import React, { useState, useEffect } from 'react';
import {
  X,
  Printer,
  Building,
  KeyRound,
  Bluetooth,
  ShieldCheck,
  Check,
  UserPlus,
  Trash2,
} from 'lucide-react';
import type { StoreSettings, UserAccount } from '../../types/index.ts';
import { bluetoothPrinter } from '../../utils/bluetoothPrinter.ts';

interface CashSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: StoreSettings;
  allUsers: UserAccount[];
  onUpdateSettings: (settings: StoreSettings) => void;
  onUpdateUsers: (users: UserAccount[]) => void;
}

export const CashSettingsModal: React.FC<CashSettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  allUsers,
  onUpdateSettings,
  onUpdateUsers,
}) => {
  const [activeTab, setActiveTab] = useState<'store' | 'printer' | 'users'>('printer');
  const [formData, setFormData] = useState<StoreSettings>({ ...settings });
  const [usersData, setUsersData] = useState<UserAccount[]>([...allUsers]);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const [btConnected, setBtConnected] = useState<boolean>(bluetoothPrinter.isConnected());
  const [btDeviceName, setBtDeviceName] = useState<string | null>(bluetoothPrinter.getConnectedDeviceName());
  const [btStatusMsg, setBtStatusMsg] = useState<string | null>(null);
  const [isBtBusy, setIsBtBusy] = useState(false);

  const [showAddUser, setShowAddUser] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserRole, setNewUserRole] = useState<'cashier' | 'accountant' | 'admin'>('cashier');
  const [newUserPin, setNewUserPin] = useState('');

  useEffect(() => {
    return bluetoothPrinter.subscribe((status) => {
      setBtConnected(status.connected);
      setBtDeviceName(status.deviceName);
    });
  }, []);

  useEffect(() => {
    if (isOpen) {
      setFormData({ ...settings });
      setUsersData(allUsers.map((u) => ({ ...u })));
      setSaveSuccess(false);
      setBtStatusMsg(null);
    }
  }, [isOpen, settings, allUsers]);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings(formData);
    onUpdateUsers(usersData);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2000);
  };

  const handleConnectBt = async () => {
    try {
      setIsBtBusy(true);
      const name = await bluetoothPrinter.connect();
      setBtStatusMsg(`✓ Connected to ${name}`);
    } catch (err: any) {
      setBtStatusMsg(`Bluetooth: ${err?.message || 'Cancelled'}`);
    } finally {
      setIsBtBusy(false);
    }
  };

  const handleAddUser = () => {
    if (!newUserName.trim() || !newUserPin.trim()) return;
    setUsersData((prev) => [
      ...prev,
      {
        id: `usr-${Date.now()}`,
        name: newUserName.trim(),
        role: newUserRole,
        pin: newUserPin.trim(),
      },
    ]);
    setNewUserName('');
    setNewUserPin('');
    setShowAddUser(false);
  };

  const brandHex = formData.brandPrimaryHex || '#059669';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-5 my-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="text-base font-bold text-slate-900">
            Cash POS Settings, Brand Colors &amp; Operators
          </h3>
          <button type="button" onClick={onClose} className="p-2 text-slate-400 hover:text-slate-700 rounded-xl">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex space-x-2 border-b border-slate-200 text-xs overflow-x-auto">
          {[
            { id: 'printer', label: 'Bluetooth & Receipt', icon: Printer },
            { id: 'store', label: 'Store & Brand Colors', icon: Building },
            { id: 'users', label: 'Operators & Master PIN', icon: KeyRound },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id as any)}
                className={`py-2.5 px-3 font-bold border-b-2 flex items-center space-x-1.5 whitespace-nowrap transition ${
                  activeTab === t.id
                    ? 'border-emerald-600 text-emerald-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSave} className="space-y-4 text-xs">
          {activeTab === 'printer' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-slate-900 flex items-center space-x-2">
                    <Bluetooth className="w-4 h-4 text-emerald-600" />
                    <span>Android Bluetooth Thermal Printer</span>
                  </div>
                  <span className="text-[11px] font-bold text-emerald-700">
                    {btConnected ? `Connected: ${btDeviceName}` : 'Not Connected'}
                  </span>
                </div>
                {btStatusMsg && <p className="text-[11px] text-emerald-700 font-mono">{btStatusMsg}</p>}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isBtBusy}
                    onClick={handleConnectBt}
                    style={{ backgroundColor: brandHex }}
                    className="px-4 py-2.5 rounded-xl text-white font-bold min-h-[42px]"
                  >
                    {btConnected ? 'Re-pair Bluetooth Printer' : 'Pair Bluetooth Printer'}
                  </button>
                  {btConnected && (
                    <button
                      type="button"
                      onClick={() => bluetoothPrinter.printTestSlip(formData.storeName)}
                      className="px-4 py-2.5 rounded-xl bg-white border border-emerald-300 text-emerald-700 font-bold min-h-[42px]"
                    >
                      Print Test Slip
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Thermal Roll Width
                  </label>
                  <select
                    value={formData.printerWidth}
                    onChange={(e) => setFormData({ ...formData, printerWidth: e.target.value as any })}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900"
                  >
                    <option value="58mm">58mm (32 Chars)</option>
                    <option value="80mm">80mm (48 Chars)</option>
                  </select>
                </div>
                <div className="flex items-center space-x-2 pt-5">
                  <input
                    type="checkbox"
                    checked={formData.autoCutPaper}
                    onChange={(e) => setFormData({ ...formData, autoCutPaper: e.target.checked })}
                    className="rounded border-slate-300 text-emerald-600"
                  />
                  <label className="font-semibold text-slate-700">
                    Auto-Cut ESC/POS Paper
                  </label>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Receipt Footer Message
                </label>
                <input
                  type="text"
                  value={formData.receiptFooterText}
                  onChange={(e) => setFormData({ ...formData, receiptFooterText: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900"
                />
              </div>
            </div>
          )}

          {activeTab === 'store' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Store Name</label>
                  <input
                    type="text"
                    value={formData.storeName}
                    onChange={(e) => setFormData({ ...formData, storeName: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Currency Symbol</label>
                  <input
                    type="text"
                    value={formData.currencySymbol}
                    onChange={(e) => setFormData({ ...formData, currencySymbol: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Address</label>
                  <input
                    type="text"
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900"
                  />
                </div>
              </div>

              {/* Custom Brand Color Picker */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="font-bold text-slate-900">Custom Shop Brand Color Theme</div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { name: 'Usman Emerald', hex: '#059669' },
                    { name: 'Deep Forest', hex: '#15803d' },
                    { name: 'Mint Green', hex: '#10b981' },
                    { name: 'Teal Fresh', hex: '#0d9488' },
                    { name: 'Olive Classic', hex: '#4d7c0f' },
                  ].map((preset) => (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() => setFormData({ ...formData, brandPrimaryHex: preset.hex })}
                      className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center space-x-2 transition ${
                        (formData.brandPrimaryHex || '#059669') === preset.hex
                          ? 'bg-white border-emerald-600 text-slate-900 shadow-xs'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded-full border border-black/10"
                        style={{ backgroundColor: preset.hex }}
                      />
                      <span>{preset.name}</span>
                    </button>
                  ))}
                </div>
                <div className="flex items-center space-x-3 pt-1">
                  <label className="font-semibold text-slate-700">Or Pick Exact Hex:</label>
                  <input
                    type="color"
                    value={formData.brandPrimaryHex || '#059669'}
                    onChange={(e) => setFormData({ ...formData, brandPrimaryHex: e.target.value })}
                    className="w-10 h-8 rounded cursor-pointer border border-slate-300"
                  />
                  <span className="font-mono text-slate-600">{formData.brandPrimaryHex || '#059669'}</span>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'users' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-emerald-800 flex items-center space-x-1 mb-1">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Master Admin PIN</span>
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={formData.masterPin || '1234'}
                    onChange={(e) => setFormData({ ...formData, masterPin: e.target.value.replace(/\D/g, '') })}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-300 font-mono text-center font-bold text-slate-900"
                  />
                </div>
                <div className="flex items-center pt-4">
                  <label className="flex items-center space-x-2 font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={formData.requireLoginOnStartup ?? true}
                      onChange={(e) => setFormData({ ...formData, requireLoginOnStartup: e.target.checked })}
                      className="rounded border-slate-300 text-emerald-600"
                    />
                    <span>Lockscreen on Android Startup</span>
                  </label>
                </div>
              </div>

              <div className="flex justify-between items-center">
                <span className="font-bold text-slate-800">Operators ({usersData.length})</span>
                <button
                  type="button"
                  onClick={() => setShowAddUser(!showAddUser)}
                  style={{ backgroundColor: brandHex }}
                  className="px-3.5 py-2 rounded-xl text-white font-bold flex items-center space-x-1 min-h-[38px]"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Add Operator</span>
                </button>
              </div>

              {showAddUser && (
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Name"
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    className="px-2.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-900"
                  />
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as any)}
                    className="px-2.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-900"
                  >
                    <option value="cashier">Cashier</option>
                    <option value="admin">Admin</option>
                  </select>
                  <div className="flex space-x-1">
                    <input
                      type="text"
                      maxLength={6}
                      placeholder="PIN"
                      value={newUserPin}
                      onChange={(e) => setNewUserPin(e.target.value.replace(/\D/g, ''))}
                      className="w-full px-2 py-2 rounded-xl bg-white border border-slate-300 font-mono text-center text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={handleAddUser}
                      style={{ backgroundColor: brandHex }}
                      className="px-3 rounded-xl text-white font-bold"
                    >
                      Add
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2 max-h-48 overflow-y-auto">
                {usersData.map((u, idx) => (
                  <div
                    key={u.id}
                    className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between"
                  >
                    <div>
                      <div className="font-bold text-slate-900">{u.name}</div>
                      <div className="text-[10px] uppercase text-slate-500">{u.role}</div>
                    </div>
                    <div className="flex items-center space-x-2">
                      <input
                        type="text"
                        maxLength={6}
                        value={u.pin}
                        onChange={(e) => {
                          const copy = [...usersData];
                          copy[idx].pin = e.target.value.replace(/\D/g, '');
                          setUsersData(copy);
                        }}
                        className="w-16 px-2 py-1.5 rounded-xl bg-white border border-slate-300 font-mono text-center text-slate-900 font-bold"
                      />
                      {usersData.length > 1 && u.role !== 'admin' && (
                        <button
                          type="button"
                          onClick={() => setUsersData((prev) => prev.filter((x) => x.id !== u.id))}
                          className="p-1.5 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-3 border-t border-slate-100">
            <span className="text-emerald-600 font-bold flex items-center space-x-1">
              {saveSuccess && (
                <>
                  <Check className="w-4 h-4" />
                  <span>Settings Saved!</span>
                </>
              )}
            </span>
            <button
              type="submit"
              style={{ backgroundColor: brandHex }}
              className="px-5 py-3 rounded-2xl hover:opacity-95 text-white font-black min-h-[46px]"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
