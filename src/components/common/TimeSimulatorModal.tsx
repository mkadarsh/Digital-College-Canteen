import React, { useState, useEffect } from 'react';
import { Clock, CheckCircle2, RotateCcw, AlertCircle, X } from 'lucide-react';
import { api } from '../../api/client';

interface TimeSimulatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

export const TimeSimulatorModal: React.FC<TimeSimulatorModalProps> = ({ isOpen, onClose, onUpdated }) => {
  const [settings, setSettings] = useState<any>(null);
  const [effectiveTime, setEffectiveTime] = useState<string>('');
  const [actualTime, setActualTime] = useState<string>('');
  const [offsetMinutes, setOffsetMinutes] = useState<number>(0);
  const [enableSimulation, setEnableSimulation] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [msg, setMsg] = useState<string | null>(null);

  const fetchSettings = async () => {
    try {
      const res = await api.getAdminSettings();
      if (res.success) {
        setSettings(res.data.settings);
        setEffectiveTime(res.data.effectiveTimeIST);
        setActualTime(res.data.actualTimeIST);
        setOffsetMinutes(res.data.settings.simulatedTimeOffsetMinutes || 0);
        setEnableSimulation(res.data.settings.enableTimeSimulation || false);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchSettings();
      setMsg(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = async (offset: number, enabled: boolean) => {
    setIsLoading(true);
    setMsg(null);
    try {
      const res = await api.updateAdminSettings({
        simulatedTimeOffsetMinutes: offset,
        enableTimeSimulation: enabled,
      });
      if (res.success) {
        setEffectiveTime(res.data.effectiveTimeIST);
        setMsg('Server business clock updated successfully.');
        onUpdated();
      }
    } catch (err: any) {
      setMsg(err.message || 'Failed to update time simulation.');
    } finally {
      setIsLoading(false);
    }
  };

  // Preset fast actions
  const setTimeTo = (targetHour: number, targetMinute: number, addDays: number = 0) => {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      hourCycle: 'h23',
    });
    const [rawH, m] = formatter.format(now).split(':').map(Number);
    const h = rawH % 24;
    const currentMin = h * 60 + m;
    const targetMin = targetHour * 60 + targetMinute + addDays * 24 * 60;
    const offset = targetMin - currentMin;
    setOffsetMinutes(offset);
    setEnableSimulation(true);
    handleSave(offset, true);
  };

  const setTimeToDay = (targetDayOfWeek: number, targetHour: number, targetMinute: number) => {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', weekday: 'short' });
    const weekday = formatter.format(now);
    const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const currentDay = map[weekday] !== undefined ? map[weekday] : now.getDay();
    
    let daysDiff = targetDayOfWeek - currentDay;
    if (daysDiff === 0 && targetDayOfWeek === 6) {
      // If already Saturday, keep same day or offset
      daysDiff = 0;
    } else if (daysDiff < 0) {
      daysDiff += 7;
    }

    setTimeTo(targetHour, targetMinute, daysDiff);
  };

  const resetToActualTime = () => {
    setOffsetMinutes(0);
    setEnableSimulation(false);
    handleSave(0, false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2">
            <Clock className="w-5 h-5 text-orange-400" />
            <h3 className="font-bold text-base text-slate-100">Canteen Time & Schedule Simulator</h3>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          <p className="text-xs text-slate-600 leading-relaxed">
            Test the backend <span className="font-semibold text-slate-900">Canteen Operating Hours</span>,{' '}
            <span className="font-semibold text-slate-900">Weekend Closure Policy</span>, &{' '}
            <span className="font-semibold text-slate-900">Lunch Pre-Order Cutoff</span> configured in CanteenSettings.
            Changing this updates the authoritative server business clock in <strong>Asia/Kolkata (IST)</strong>.
          </p>

          <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200 text-xs">
            <div>
              <span className="text-slate-500 block">Actual IST Clock:</span>
              <span className="font-mono font-semibold text-slate-800 text-sm">{actualTime || '--:--'}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Effective Server IST Time:</span>
              <span className="font-mono font-bold text-orange-600 text-sm">{effectiveTime || '--:--'}</span>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-700 block">
              Quick Test Scenarios (Asia/Kolkata):
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setTimeToDay(6, 12, 0)}
                disabled={isLoading}
                className="p-3 text-xs font-medium rounded-xl bg-rose-50 text-rose-900 border border-rose-200 hover:bg-rose-100 text-left transition"
              >
                <div className="font-bold text-rose-950 flex items-center justify-between">
                  <span>📅 Saturday (Weekend)</span>
                  <span className="text-[10px] px-1.5 py-0.5 bg-rose-200 text-rose-800 rounded font-bold">Closed</span>
                </div>
                <span className="text-[11px] text-rose-700 block mt-0.5">
                  Closed on Saturdays. Opens Monday at 8:30 AM.
                </span>
              </button>

              <button
                type="button"
                onClick={() => setTimeToDay(0, 14, 0)}
                disabled={isLoading}
                className="p-3 text-xs font-medium rounded-xl bg-rose-50 text-rose-900 border border-rose-200 hover:bg-rose-100 text-left transition"
              >
                <div className="font-bold text-rose-950 flex items-center justify-between">
                  <span>📅 Sunday (Weekend)</span>
                  <span className="text-[10px] px-1.5 py-0.5 bg-rose-200 text-rose-800 rounded font-bold">Closed</span>
                </div>
                <span className="text-[11px] text-rose-700 block mt-0.5">
                  Closed on Sundays. Opens tomorrow (Monday) at 8:30 AM.
                </span>
              </button>

              <button
                type="button"
                onClick={() => setTimeToDay(1, 9, 30)}
                disabled={isLoading}
                className="p-3 text-xs font-medium rounded-xl bg-emerald-50 text-emerald-900 border border-emerald-300 hover:bg-emerald-100 text-left transition"
              >
                <div className="font-bold text-emerald-950 flex items-center justify-between">
                  <span>Monday 09:30 AM</span>
                  <span className="text-[10px] px-1.5 py-0.5 bg-emerald-200 text-emerald-900 rounded font-bold">Open</span>
                </div>
                <span className="text-[11px] text-emerald-700 block mt-0.5">
                  Weekday open. Lunch Pre-Order OPEN (Before 10:30 AM).
                </span>
              </button>

              <button
                type="button"
                onClick={() => setTimeToDay(1, 11, 30)}
                disabled={isLoading}
                className="p-3 text-xs font-medium rounded-xl bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100 text-left transition"
              >
                <div className="font-bold text-amber-950 flex items-center justify-between">
                  <span>Monday 11:30 AM</span>
                  <span className="text-[10px] px-1.5 py-0.5 bg-amber-200 text-amber-900 rounded font-bold">Cutoff Passed</span>
                </div>
                <span className="text-[11px] text-amber-700 block mt-0.5">
                  Lunch CLOSED, Snacks/Drinks/Breakfast OPEN.
                </span>
              </button>

              <button
                type="button"
                onClick={() => setTimeTo(7, 30)}
                disabled={isLoading}
                className="p-3 text-xs font-medium rounded-xl bg-slate-100 text-slate-800 border border-slate-300 hover:bg-slate-200 text-left transition"
              >
                <div className="font-bold text-slate-900 flex items-center justify-between">
                  <span>07:30 AM IST (Weekday)</span>
                  <span className="text-[10px] px-1.5 py-0.5 bg-red-100 text-red-700 rounded">Closed</span>
                </div>
                <span className="text-[11px] text-slate-500 block mt-0.5">
                  Before 8:30 AM (Opens today at 8:30 AM)
                </span>
              </button>

              <button
                type="button"
                onClick={() => setTimeTo(18, 0)}
                disabled={isLoading}
                className="p-3 text-xs font-medium rounded-xl bg-slate-100 text-slate-800 border border-slate-300 hover:bg-slate-200 text-left transition"
              >
                <div className="font-bold text-slate-900 flex items-center justify-between">
                  <span>06:00 PM IST (Weekday)</span>
                  <span className="text-[10px] px-1.5 py-0.5 bg-red-100 text-red-700 rounded">Closed</span>
                </div>
                <span className="text-[11px] text-slate-500 block mt-0.5">
                  After 5:30 PM (Canteen Closed for today)
                </span>
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
            <button
              type="button"
              onClick={resetToActualTime}
              disabled={isLoading}
              className="text-xs text-slate-600 hover:text-slate-900 flex items-center space-x-1 underline"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset to Actual Real Time</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-slate-900 text-white hover:bg-slate-800 transition"
            >
              Done
            </button>
          </div>

          {msg && (
            <div className="text-xs p-2.5 rounded-xl bg-slate-100 text-slate-800 border border-slate-200">
              {msg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
