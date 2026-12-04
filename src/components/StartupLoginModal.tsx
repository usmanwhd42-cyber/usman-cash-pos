import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  User,
  KeyRound,
  Lock,
  Unlock,
  Store,
  Bluetooth,
  Wifi,
  WifiOff,
  CheckCircle2,
  AlertCircle,
  Smartphone,
  Sparkles,
  Settings,
  Delete,
  Eye,
  EyeOff,
  Clock,
  ArrowRight,
  ShieldAlert,
} from 'lucide-react';
import { UserAccount, StoreSettings, UserRole } from '../types';
import { playRetailSound } from '../utils/storage';
import { bluetoothPrinter } from '../utils/bluetoothPrinter';

interface StartupLoginModalProps {
  isOpen: boolean;
  users: UserAccount[];
  settings: StoreSettings;
  subtitle?: string;
  theme?: 'dark' | 'light-green';
  onLoginSuccess: (user: UserAccount) => void;
  onUpdateMasterPin: (newPin: string) => void;
  onUpdateSettings: (settings: StoreSettings) => void;
}

export const StartupLoginModal: React.FC<StartupLoginModalProps> = ({
  isOpen,
  users,
  settings,
  subtitle = 'Clothing Retail Credit, Khata & Invoicing Suite',
  theme = 'dark',
  onLoginSuccess,
  onUpdateMasterPin,
  onUpdateSettings,
}) => {
  const [mode, setMode] = useState<'operator' | 'admin_master'>('operator');
  const [selectedUser, setSelectedUser] = useState<UserAccount>(() => {
    return users.find((u) => u.role === 'cashier') || users[0];
  });
  const [enteredPin, setEnteredPin] = useState<string>('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [showPin, setShowPin] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<string>(() => new Date().toLocaleTimeString());
  const [btConnected, setBtConnected] = useState<boolean>(bluetoothPrinter.isConnected());
  const [btName, setBtName] = useState<string | null>(bluetoothPrinter.getConnectedDeviceName());
  const [showDemoHelp, setShowDemoHelp] = useState<boolean>(false);

  // Master Admin setup tab states
  const [adminSetupActive, setAdminSetupActive] = useState<boolean>(false);
  const [newMasterPin, setNewMasterPin] = useState<string>('');
  const [confirmMasterPin, setConfirmMasterPin] = useState<string>('');
  const [masterSuccessMsg, setMasterSuccessMsg] = useState<string | null>(null);

  // Keep selectedUser synced with updated users list
  useEffect(() => {
    if (users.length === 0) return;
    const match = users.find((u) => u.id === selectedUser?.id);
    setSelectedUser(match || users.find((u) => u.role === 'cashier') || users[0]);
  }, [users]);

  // Reset PIN entry cleanly whenever lockscreen opens
  useEffect(() => {
    if (isOpen) {
      setEnteredPin('');
      setPinError(null);
      setAdminSetupActive(false);
    }
  }, [isOpen]);

  // Real-time clock update (active only while lockscreen is visible)
  useEffect(() => {
    if (!isOpen) return;
    setCurrentTime(new Date().toLocaleTimeString());
    const timer = setInterval(() => {
      setCurrentTime(new Date().toLocaleTimeString());
    }, 1000);
    return () => clearInterval(timer);
  }, [isOpen]);

  // Bluetooth printer status subscriber
  useEffect(() => {
    return bluetoothPrinter.subscribe((status) => {
      setBtConnected(status.connected);
      setBtName(status.deviceName);
    });
  }, []);

  const triggerError = (msg: string) => {
    if (settings.soundEnabled) playRetailSound('alert');
    if (navigator.vibrate) {
      navigator.vibrate([100, 50, 100]);
    }
    setPinError(msg);
    setTimeout(() => {
      setEnteredPin('');
    }, 600);
  };

  const verifyPin = (pinToTest: string) => {
    if (mode === 'admin_master') {
      const targetMasterPin = settings.masterPin || '1234';
      const adminUsers = users.filter((u) => u.role === 'admin');
      const isAdminPinMatch = adminUsers.some((u) => u.pin === pinToTest);

      if (pinToTest === targetMasterPin || isAdminPinMatch) {
        if (settings.soundEnabled) playRetailSound('success');
        const adminUser = adminUsers[0] || {
          id: 'admin-master',
          name: 'Master Admin (Owner)',
          role: 'admin',
          pin: targetMasterPin,
        };
        onLoginSuccess(adminUser);
      } else {
        triggerError('Incorrect Master Admin PIN. Default is 1234');
      }
    } else {
      if (pinToTest === selectedUser.pin || pinToTest === (settings.masterPin || '1234')) {
        if (settings.soundEnabled) playRetailSound('success');
        onLoginSuccess(selectedUser);
      } else {
        triggerError(`Incorrect PIN for ${selectedUser.name}`);
      }
    }
  };

  const handleDigitPress = (digit: string) => {
    if (enteredPin.length >= 6) return;
    if (settings.soundEnabled) playRetailSound('beep');
    setPinError(null);
    const updated = enteredPin + digit;
    setEnteredPin(updated);

    // Auto-authenticate only once input reaches the active target PIN length (supports 4, 5, or 6 digit PINs)
    const masterLen = (settings.masterPin || '1234').length;
    if (mode === 'admin_master') {
      if (updated.length === masterLen) {
        verifyPin(updated);
      }
    } else if (updated.length === selectedUser.pin.length) {
      verifyPin(updated);
    }
  };

  const handleBackspace = () => {
    if (settings.soundEnabled) playRetailSound('beep');
    setEnteredPin((prev) => prev.slice(0, -1));
    setPinError(null);
  };

  const handleClear = () => {
    setEnteredPin('');
    setPinError(null);
  };

  const handleAuthenticate = () => {
    if (!enteredPin) {
      setPinError('Please enter access PIN');
      return;
    }
    verifyPin(enteredPin);
  };

  // Physical keyboard listener for numpad / digits (only active when lockscreen open and not editing setup form)
  useEffect(() => {
    if (!isOpen || adminSetupActive) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        handleDigitPress(e.key);
      } else if (e.key === 'Backspace') {
        handleBackspace();
      } else if (e.key === 'Enter') {
        handleAuthenticate();
      } else if (e.key === 'Escape') {
        handleClear();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, enteredPin, selectedUser, mode, adminSetupActive, settings.masterPin]);

  if (!isOpen) return null;

  const expectedPinSlots =
    mode === 'admin_master'
      ? Math.max(4, (settings.masterPin || '1234').length)
      : Math.max(4, selectedUser.pin.length);

  const handleSaveNewMasterPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (newMasterPin.length < 4) {
      setPinError('Master PIN must be at least 4 digits');
      return;
    }
    if (newMasterPin !== confirmMasterPin) {
      setPinError('New PINs do not match');
      return;
    }
    onUpdateMasterPin(newMasterPin);
    setMasterSuccessMsg('✓ Master Admin PIN updated successfully!');
    if (settings.soundEnabled) playRetailSound('success');
    setNewMasterPin('');
    setConfirmMasterPin('');
    setTimeout(() => {
      setMasterSuccessMsg(null);
      setAdminSetupActive(false);
    }, 1500);
  };

  const handleConnectBluetooth = async () => {
    try {
      await bluetoothPrinter.connect();
      if (settings.soundEnabled) playRetailSound('success');
    } catch (err: any) {
      alert(`Bluetooth pairing: ${err.message || 'Cancelled'}`);
    }
  };

  const isLight = theme === 'light-green';

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto font-sans ${
        isLight
          ? 'bg-gradient-to-br from-emerald-50 via-white to-emerald-100/80'
          : 'bg-slate-950/95 backdrop-blur-xl'
      }`}
    >
      <div
        className={`max-w-md w-full rounded-3xl shadow-2xl overflow-hidden flex flex-col my-auto transition-all border ${
          isLight
            ? 'bg-white border-emerald-200 shadow-emerald-900/10'
            : 'bg-slate-900 border-slate-800'
        }`}
      >
        
        {/* Android POS Top Status Bar */}
        <div
          className={`px-5 py-3 border-b flex items-center justify-between text-xs ${
            isLight
              ? 'bg-emerald-600 border-emerald-700 text-emerald-50'
              : 'bg-slate-950 border-slate-800 text-slate-400'
          }`}
        >
          <div className="flex items-center space-x-2">
            <span className={`w-2 h-2 rounded-full animate-pulse ${isLight ? 'bg-white' : 'bg-emerald-400'}`} />
            <span className={`font-semibold ${isLight ? 'text-white' : 'text-slate-200'}`}>
              Android POS Lockscreen
            </span>
          </div>

          <div className="flex items-center space-x-3">
            {/* Real-time Clock */}
            <div className={`flex items-center space-x-1 font-mono text-[11px] ${isLight ? 'text-emerald-50' : 'text-slate-300'}`}>
              <Clock className={`w-3 h-3 ${isLight ? 'text-emerald-200' : 'text-amber-400'}`} />
              <span>{currentTime}</span>
            </div>

            {/* BT Thermal status */}
            <button
              type="button"
              onClick={handleConnectBluetooth}
              className={`flex items-center space-x-1 px-2.5 py-1 rounded-full text-[10px] font-semibold transition ${
                btConnected
                  ? isLight
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                  : isLight
                  ? 'bg-emerald-700/60 text-white hover:bg-emerald-700 border border-emerald-500/40'
                  : 'bg-slate-800 text-slate-400 hover:text-white border border-slate-700'
              }`}
              title="Click to Pair Bluetooth Thermal Printer"
            >
              <Bluetooth className="w-3 h-3" />
              <span>{btConnected ? (btName || 'Thermal BT') : 'Pair BT'}</span>
            </button>
          </div>
        </div>

        {/* Store Identity Banner */}
        <div
          className={`p-5 pb-4 text-center border-b ${
            isLight
              ? 'border-slate-100 bg-gradient-to-b from-emerald-50/70 to-white'
              : 'border-slate-800/80 bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950'
          }`}
        >
          <div
            className={`inline-flex items-center justify-center w-14 h-14 rounded-2xl shadow-lg mb-2.5 ${
              isLight
                ? 'bg-emerald-600 shadow-emerald-600/25'
                : 'bg-gradient-to-tr from-amber-500 to-rose-500 shadow-amber-500/20'
            }`}
          >
            <Store className="w-7 h-7 text-white" />
          </div>
          <h2 className={`text-xl font-black tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
            {settings.storeName}
          </h2>
          <p className={`text-xs mt-0.5 ${isLight ? 'text-emerald-700 font-medium' : 'text-slate-400'}`}>
            {subtitle}
          </p>
        </div>

        {/* Startup Mode Toggle Tabs (Operator Login vs Master Admin) */}
        <div
          className={`grid grid-cols-2 p-1.5 mx-5 mt-4 rounded-2xl border text-xs font-bold ${
            isLight ? 'bg-slate-100 border-slate-200' : 'bg-slate-950 border-slate-800'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              setMode('operator');
              setEnteredPin('');
              setPinError(null);
              setAdminSetupActive(false);
            }}
            className={`py-2.5 px-3 rounded-xl flex items-center justify-center space-x-2 transition ${
              mode === 'operator'
                ? isLight
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-amber-500 text-slate-950 shadow-md'
                : isLight
                ? 'text-slate-600 hover:text-slate-900'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>Operator Login</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('admin_master');
              setEnteredPin('');
              setPinError(null);
            }}
            className={`py-2.5 px-3 rounded-xl flex items-center justify-center space-x-2 transition ${
              mode === 'admin_master'
                ? isLight
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 shadow-md'
                : isLight
                ? 'text-slate-600 hover:text-slate-900'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Master Admin</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 pt-4 space-y-4">
          
          {/* MODE 1: OPERATOR LOGIN */}
          {mode === 'operator' && (
            <div className="space-y-4">
              <div>
                <label className={`text-[11px] font-bold uppercase tracking-wider block mb-2 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  Select Terminal Operator:
                </label>
                <div className="grid grid-cols-2 gap-2 max-h-36 overflow-y-auto pr-1">
                  {users.map((u) => {
                    const isSelected = selectedUser.id === u.id;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
                          setSelectedUser(u);
                          setEnteredPin('');
                          setPinError(null);
                        }}
                        className={`p-3 rounded-2xl border text-left transition flex items-center space-x-2.5 ${
                          isSelected
                            ? isLight
                              ? 'bg-emerald-50 border-emerald-500 text-slate-900 shadow-xs'
                              : 'bg-amber-500/15 border-amber-500/80 text-white shadow-sm'
                            : isLight
                            ? 'bg-white border-slate-200 text-slate-700 hover:border-emerald-300'
                            : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 ${
                            isSelected
                              ? isLight
                                ? 'bg-emerald-600 text-white'
                                : 'bg-amber-500 text-slate-950'
                              : isLight
                              ? 'bg-slate-100 text-slate-700'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {u.name.charAt(0)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold truncate">{u.name}</div>
                          <div className={`text-[10px] uppercase tracking-wide ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                            {u.role}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* PIN Display Dots */}
              <div className="text-center space-y-2">
                <div className="flex items-center justify-between px-2">
                  <span className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    Enter Access PIN for <strong className={isLight ? 'text-slate-900' : 'text-white'}>{selectedUser.name}</strong>:
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowPin(!showPin)}
                    className={`p-1 ${isLight ? 'text-slate-500 hover:text-emerald-700' : 'text-slate-400 hover:text-white'}`}
                    title={showPin ? 'Hide PIN' : 'Show PIN'}
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                <div
                  className={`flex justify-center items-center space-x-3 py-2 rounded-2xl border h-14 ${
                    isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
                  }`}
                >
                  {Array.from({ length: expectedPinSlots }, (_, slot) => {
                    const hasValue = enteredPin.length > slot;
                    return (
                      <div
                        key={slot}
                        className={`w-4 h-4 rounded-full transition-all duration-200 ${
                          hasValue
                            ? isLight
                              ? 'bg-emerald-600 scale-110 shadow-md shadow-emerald-600/30'
                              : 'bg-amber-400 scale-125 shadow-lg shadow-amber-400/50'
                            : isLight
                            ? 'bg-slate-200 border border-slate-300'
                            : 'bg-slate-800 border border-slate-700'
                        }`}
                      >
                        {showPin && hasValue && (
                          <span className="text-[10px] text-white font-black flex items-center justify-center">
                            {enteredPin[slot]}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {pinError && (
                  <p className="text-xs font-semibold text-rose-500 flex items-center justify-center space-x-1 animate-pulse">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>{pinError}</span>
                  </p>
                )}
              </div>
            </div>
          )}

          {/* MODE 2: MASTER ADMIN LOGIN */}
          {mode === 'admin_master' && (
            <div className="space-y-4">
              <div
                className={`p-3.5 rounded-2xl border space-y-1.5 ${
                  isLight
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-slate-900 border-amber-500/30'
                }`}
              >
                <div className={`flex items-center space-x-2 font-bold text-xs ${isLight ? 'text-emerald-700' : 'text-amber-400'}`}>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Master Administrator Security Portal</span>
                </div>
                <p className={`text-[11px] leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                  Grants full superuser clearance for <strong>Store Settings</strong>, <strong>Bluetooth Thermal Printer setup</strong>, <strong>Database Backup &amp; Restore</strong>, and <strong>Operator Management</strong>.
                </p>
              </div>

              {!adminSetupActive ? (
                <div className="space-y-3">
                  <div className={`flex justify-between items-center text-xs px-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    <span>Enter Master Admin Security PIN:</span>
                    <button
                      type="button"
                      onClick={() => setAdminSetupActive(true)}
                      className={`hover:underline flex items-center space-x-1 font-semibold ${isLight ? 'text-emerald-700' : 'text-amber-400'}`}
                    >
                      <Settings className="w-3 h-3" />
                      <span>Setup Master PIN</span>
                    </button>
                  </div>

                  <div
                    className={`flex justify-center items-center space-x-3 py-2 rounded-2xl border h-14 ${
                      isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
                    }`}
                  >
                    {Array.from({ length: expectedPinSlots }, (_, slot) => {
                      const hasValue = enteredPin.length > slot;
                      return (
                        <div
                          key={slot}
                          className={`w-4 h-4 rounded-full transition-all duration-200 ${
                            hasValue
                              ? isLight
                                ? 'bg-emerald-600 scale-110 shadow-md shadow-emerald-600/30'
                                : 'bg-amber-400 scale-125 shadow-lg shadow-amber-400/50'
                              : isLight
                              ? 'bg-slate-200 border border-slate-300'
                              : 'bg-slate-800 border border-slate-700'
                          }`}
                        />
                      );
                    })}
                  </div>

                  {pinError && (
                    <p className="text-xs font-semibold text-rose-500 flex items-center justify-center space-x-1 animate-pulse">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>{pinError}</span>
                    </p>
                  )}
                </div>
              ) : (
                /* Admin Master Setup Form */
                <form
                  onSubmit={handleSaveNewMasterPin}
                  className={`p-4 rounded-2xl border space-y-3 text-xs ${
                    isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
                  }`}
                >
                  <div className={`flex items-center justify-between font-bold ${isLight ? 'text-slate-900' : 'text-slate-200'}`}>
                    <span>Configure Master Admin PIN</span>
                    <button
                      type="button"
                      onClick={() => setAdminSetupActive(false)}
                      className={isLight ? 'text-slate-500 hover:text-slate-800' : 'text-slate-400 hover:text-white'}
                    >
                      Cancel
                    </button>
                  </div>

                  <div>
                    <label className={`block mb-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                      New Master PIN (4-6 Digits)
                    </label>
                    <input
                      type="password"
                      maxLength={6}
                      value={newMasterPin}
                      onChange={(e) => setNewMasterPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="e.g. 5678"
                      required
                      className={`w-full px-3 py-2.5 rounded-xl border font-mono text-center text-sm ${
                        isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-700 text-white'
                      }`}
                    />
                  </div>

                  <div>
                    <label className={`block mb-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                      Confirm New Master PIN
                    </label>
                    <input
                      type="password"
                      maxLength={6}
                      value={confirmMasterPin}
                      onChange={(e) => setConfirmMasterPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="Re-enter PIN"
                      required
                      className={`w-full px-3 py-2.5 rounded-xl border font-mono text-center text-sm ${
                        isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-700 text-white'
                      }`}
                    />
                  </div>

                  <div className="pt-1 flex items-center justify-between">
                    <label className={`flex items-center space-x-2 text-[11px] ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                      <input
                        type="checkbox"
                        checked={settings.requireLoginOnStartup ?? true}
                        onChange={(e) =>
                          onUpdateSettings({
                            ...settings,
                            requireLoginOnStartup: e.target.checked,
                          })
                        }
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>Require login every time app starts</span>
                    </label>
                  </div>

                  {masterSuccessMsg && (
                    <p className="text-emerald-600 text-center font-bold text-xs">{masterSuccessMsg}</p>
                  )}

                  <button
                    type="submit"
                    className={`w-full py-3 rounded-xl font-bold transition ${
                      isLight
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    }`}
                  >
                    Save Master PIN
                  </button>
                </form>
              )}
            </div>
          )}

          {/* TOUCH NUMERIC KEYPAD (Designed for Android POS Touchscreens & Mobile) */}
          {!adminSetupActive && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-3 gap-2.5">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => handleDigitPress(digit)}
                    className={`h-14 sm:h-15 rounded-2xl border font-bold text-xl transition active:scale-95 flex items-center justify-center shadow-xs select-none ${
                      isLight
                        ? 'bg-slate-50 hover:bg-emerald-50 active:bg-emerald-600 active:text-white border-slate-200 text-slate-900'
                        : 'bg-slate-950 hover:bg-slate-800 active:bg-amber-500 active:text-slate-950 border-slate-800/80 text-white'
                    }`}
                  >
                    {digit}
                  </button>
                ))}

                {/* Bottom Keypad Row: Clear, 0, Backspace */}
                <button
                  type="button"
                  onClick={handleClear}
                  className={`h-14 sm:h-15 rounded-2xl border font-bold text-xs transition active:scale-95 flex items-center justify-center select-none ${
                    isLight
                      ? 'bg-rose-50 hover:bg-rose-100 text-rose-600 border-rose-200'
                      : 'bg-slate-950 hover:bg-slate-800 active:bg-rose-500/20 text-slate-400 hover:text-white border-slate-800/80'
                  }`}
                >
                  Clear
                </button>

                <button
                  type="button"
                  onClick={() => handleDigitPress('0')}
                  className={`h-14 sm:h-15 rounded-2xl border font-bold text-xl transition active:scale-95 flex items-center justify-center shadow-xs select-none ${
                    isLight
                      ? 'bg-slate-50 hover:bg-emerald-50 active:bg-emerald-600 active:text-white border-slate-200 text-slate-900'
                      : 'bg-slate-950 hover:bg-slate-800 active:bg-amber-500 active:text-slate-950 border-slate-800/80 text-white'
                  }`}
                >
                  0
                </button>

                <button
                  type="button"
                  onClick={handleBackspace}
                  className={`h-14 sm:h-15 rounded-2xl border transition active:scale-95 flex items-center justify-center select-none ${
                    isLight
                      ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                      : 'bg-slate-950 hover:bg-slate-800 active:bg-slate-700 text-slate-400 hover:text-white border-slate-800/80'
                  }`}
                  title="Backspace"
                >
                  <Delete className="w-5 h-5" />
                </button>
              </div>

              {/* Unlock / Login Button */}
              <button
                type="button"
                onClick={handleAuthenticate}
                className={`w-full py-4 px-4 rounded-2xl font-black text-sm flex items-center justify-center space-x-2 shadow-lg transition active:scale-[0.99] ${
                  isLight
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/25'
                    : 'bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 shadow-amber-500/20'
                }`}
              >
                <Unlock className="w-4 h-4" />
                <span>
                  {mode === 'admin_master'
                    ? 'Authenticate Master Admin'
                    : `Log In as ${selectedUser.name}`}
                </span>
              </button>
            </div>
          )}

          {/* Quick Demo Credentials & Operator Help */}
          <div className={`pt-2 border-t text-center ${isLight ? 'border-slate-100' : 'border-slate-800/80'}`}>
            <button
              type="button"
              onClick={() => setShowDemoHelp(!showDemoHelp)}
              className={`text-[11px] transition ${isLight ? 'text-slate-500 hover:text-emerald-700' : 'text-slate-500 hover:text-slate-300'}`}
            >
              {showDemoHelp ? 'Hide Demo PINs ▲' : 'Show Default Operator PINs ▼'}
            </button>

            {showDemoHelp && (
              <div
                className={`mt-2 p-2.5 rounded-xl border text-[11px] text-left space-y-1 ${
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-600' : 'bg-slate-950 border-slate-800 text-slate-400'
                }`}
              >
                <div className={`font-bold mb-1 ${isLight ? 'text-slate-800' : 'text-slate-300'}`}>
                  Default Demo PINs:
                </div>
                <div className="grid grid-cols-2 gap-1 font-mono">
                  <div>• Master Admin: <strong>{settings.masterPin || '1234'}</strong></div>
                  <div>• Usman (Owner): <strong>1234</strong></div>
                  <div>• Counter 1 Cashier: <strong>0000</strong></div>
                  <div>• Counter 2 Sales: <strong>1111</strong></div>
                  <div>• Farhan Accountant: <strong>8888</strong></div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
