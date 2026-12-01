import React, { useState, useEffect } from 'react';
import { Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';

interface CountdownTimerProps {
  initialSecondsRemaining: number;
  endTimeStr: string;
  categoryName: string;
  mode?: 'PRE_ORDER' | 'REAL_TIME';
  onExpire?: () => void;
}

export const CountdownTimer: React.FC<CountdownTimerProps> = ({
  initialSecondsRemaining,
  endTimeStr,
  categoryName,
  mode = 'PRE_ORDER',
  onExpire,
}) => {
  const [secondsLeft, setSecondsLeft] = useState<number>(initialSecondsRemaining);

  useEffect(() => {
    setSecondsLeft(initialSecondsRemaining);
  }, [initialSecondsRemaining]);

  useEffect(() => {
    if (secondsLeft <= 0) return;

    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          if (onExpire) onExpire();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [secondsLeft, onExpire]);

  const hours = Math.floor(secondsLeft / 3600);
  const minutes = Math.floor((secondsLeft % 3600) / 60);
  const seconds = secondsLeft % 60;

  const pad = (n: number) => n.toString().padStart(2, '0');
  const formattedTime = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;

  if (secondsLeft <= 0) {
    return (
      <div className="flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
        <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
        <span>
          {mode === 'PRE_ORDER'
            ? `Meal pre-order closed for today (${endTimeStr} cutoff reached)`
            : `${categoryName} closed for today`}
        </span>
      </div>
    );
  }

  const isUrgent = secondsLeft < 15 * 60; // less than 15 mins

  return (
    <div
      className={`flex items-center space-x-2 px-3 py-1.5 rounded-lg border text-xs font-medium ${
        isUrgent
          ? 'bg-amber-50 border-amber-200 text-amber-900 animate-pulse'
          : 'bg-emerald-50 border-emerald-200 text-emerald-900'
      }`}
    >
      {isUrgent ? (
        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
      ) : (
        <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
      )}
      <span>
        {categoryName} pre-order closes in:{' '}
        <span className="font-mono font-bold tracking-wider">{formattedTime}</span>{' '}
        <span className="text-[10px] text-slate-500">({endTimeStr} IST)</span>
      </span>
    </div>
  );
};
