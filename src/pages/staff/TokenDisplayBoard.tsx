import React, { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '../../api/client';
import {
  Tv,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Clock,
  Sparkles,
  Flame,
  CheckCircle2,
  UtensilsCrossed,
  Layers,
  RefreshCw,
  BellRing,
} from 'lucide-react';

interface DisplayOrder {
  id: string;
  orderNumber: string;
  tokenNumber: string;
  tokenType: string;
  status: string;
  slotType: string;
  items: { name: string; quantity: number }[];
  updatedAt: string;
  pickupCounter?: string;
}

export const TokenDisplayBoard: React.FC = () => {
  const [preparingOrders, setPreparingOrders] = useState<DisplayOrder[]>([]);
  const [readyOrders, setReadyOrders] = useState<DisplayOrder[]>([]);
  const [collectedOrders, setCollectedOrders] = useState<DisplayOrder[]>([]);
  const [eodDisposedCount, setEodDisposedCount] = useState<number>(0);
  const [autoDisposeEnabled, setAutoDisposeEnabled] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState(true);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [lastAnnouncedToken, setLastAnnouncedToken] = useState<string | null>(null);

  const announcedTokensRef = useRef<Set<string>>(new Set());

  // Clock updater
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Voice synthesizer for token announcements
  const announceToken = useCallback((token: string, counter: string = 'Counter 1') => {
    if (!voiceEnabled || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel(); // stop previous speech
      const formattedToken = token.split('').join(' ');
      const utterance = new SpeechSynthesisUtterance(
        `Token number ${formattedToken} is ready for pickup at ${counter}`
      );
      utterance.rate = 0.95;
      utterance.pitch = 1.05;
      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.warn('Speech synthesis error:', e);
    }
  }, [voiceEnabled]);

  const fetchDisplayOrders = useCallback(async () => {
    try {
      const res = await api.getStaffOrders();
      if (res.success && res.data) {
        const preparing: DisplayOrder[] = res.data.preparingOrders || [];
        const ready: DisplayOrder[] = res.data.readyOrders || [];
        const completed: DisplayOrder[] = (res.data.claimedOrders || []).slice(0, 8);

        setPreparingOrders(preparing);
        setReadyOrders(ready);
        setCollectedOrders(completed);
        setEodDisposedCount(Number(res.data.summary?.expiredCount || res.data.expiredOrders?.length || 0));
        if (typeof res.data.autoExpireUnclaimed === 'boolean') {
          setAutoDisposeEnabled(res.data.autoExpireUnclaimed);
        }
        if (res.data.serverTimestamp) {
          const parsedMs = new Date(res.data.serverTimestamp).getTime();
          if (Number.isFinite(parsedMs)) {
            setServerOffsetMs(parsedMs - Date.now());
          }
        }

        // Check for new ready orders to announce
        if (ready.length > 0) {
          const newest = ready[0];
          if (newest.tokenNumber && !announcedTokensRef.current.has(newest.id)) {
            announcedTokensRef.current.add(newest.id);
            setLastAnnouncedToken(newest.tokenNumber);
            announceToken(newest.tokenNumber, newest.pickupCounter || 'Counter 1');
          }
        }
      }
    } catch (err) {
      console.error('Failed to load display orders:', err);
    } finally {
      setIsLoading(false);
    }
  }, [announceToken]);

  useEffect(() => {
    fetchDisplayOrders();
    const interval = setInterval(fetchDisplayOrders, 3000);
    return () => clearInterval(interval);
  }, [fetchDisplayOrders]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const effectiveClockDate = new Date(currentTime.getTime() + serverOffsetMs);

  const istTimeString = effectiveClockDate.toLocaleTimeString('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const istDateString = effectiveClockDate.toLocaleDateString('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col font-sans select-none overflow-hidden">
      {/* Top Header Bar */}
      <header className="px-6 py-4 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between shadow-lg">
        <div className="flex items-center space-x-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-orange-600 to-amber-500 flex items-center justify-center text-white shadow-md">
            <UtensilsCrossed className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
              <span>CETKR DIGICANTEEN</span>
              <span className="text-xs font-semibold text-orange-400">
                · Calling Board
              </span>
            </h1>
            <p className="text-xs text-slate-400 font-medium">College of Engineering Trikaripur · Present token at the counter when called</p>
          </div>
        </div>

        {/* Live Clock & Controls */}
        <div className="flex items-center space-x-4">
          {/* Audio Chime / Voice Toggle */}
          <button
            onClick={() => {
              setVoiceEnabled(!voiceEnabled);
              if (!voiceEnabled) announceToken('B-101');
            }}
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center space-x-1.5 transition ${
              voiceEnabled
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
            }`}
          >
            {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            <span className="hidden sm:inline">{voiceEnabled ? 'Voice Call ON' : 'Voice Muted'}</span>
          </button>

          {/* Fullscreen Button */}
          <button
            onClick={toggleFullscreen}
            className="p-2 rounded-xl bg-slate-800 border border-slate-700 hover:bg-slate-700 text-slate-300 transition"
            title="Toggle TV Fullscreen Mode"
          >
            {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
          </button>

          {/* Clock */}
          <div className="text-right pl-3 border-l border-slate-800">
            <div className="text-lg sm:text-2xl font-black font-mono tracking-wider text-amber-400">
              {istTimeString}
            </div>
            <div className="text-[11px] font-semibold text-slate-400">{istDateString}</div>
          </div>
        </div>
      </header>

      {/* Main Dual-Column Token Display Grid */}
      <main className="flex-1 p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 overflow-hidden">
        {/* Left Column: READY FOR PICKUP (Span 7) */}
        <section className="lg:col-span-7 flex flex-col bg-slate-900/60 rounded-3xl border-2 border-emerald-500/40 p-6 shadow-2xl backdrop-blur-md relative overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between mb-4 border-b border-emerald-500/30 pb-3">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/40 animate-pulse">
                <Sparkles className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-2xl font-black tracking-wide text-emerald-400 uppercase">
                  Ready For Pickup
                </h2>
                <p className="text-xs text-emerald-300/80 font-medium">Please proceed to the respective counter</p>
              </div>
            </div>

            <div className="px-3.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-extrabold">
              {readyOrders.length} READY NOW
            </div>
          </div>

          {/* Token Grid */}
          <div className="flex-1 overflow-y-auto pr-1">
            {readyOrders.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-600">
                <CheckCircle2 className="w-16 h-16 text-slate-700 mb-3 animate-pulse" />
                <span className="text-lg font-bold text-slate-500">All ready orders collected!</span>
                <span className="text-xs text-slate-600 mt-1">Orders in preparation will appear here shortly.</span>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {readyOrders.map((order, idx) => (
                  <div
                    key={order.id}
                    className={`rounded-2xl p-4 border flex flex-col justify-between transition-all transform hover:scale-[1.02] ${
                      idx === 0
                        ? 'bg-gradient-to-b from-emerald-600/30 to-emerald-950/60 border-emerald-400 shadow-xl shadow-emerald-900/30 animate-pulse'
                        : 'bg-emerald-950/30 border-emerald-500/30'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-bold text-emerald-400/80 uppercase">
                        <span>{order.slotType}</span>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px]">
                          {order.pickupCounter || 'Counter 1'}
                        </span>
                      </div>
                      <div className="text-4xl sm:text-5xl font-black font-mono tracking-tight text-white my-2">
                        {order.tokenNumber}
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-300 font-medium truncate border-t border-emerald-500/20 pt-2">
                      {order.items?.map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right Column: PREPARING (Span 5) */}
        <section className="lg:col-span-5 flex flex-col bg-slate-900/60 rounded-3xl border border-amber-500/30 p-6 shadow-2xl backdrop-blur-md relative overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between mb-4 border-b border-amber-500/30 pb-3">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-400 flex items-center justify-center border border-amber-500/40">
                <Flame className="w-6 h-6 animate-bounce" />
              </div>
              <div>
                <h2 className="text-xl font-black tracking-wide text-amber-400 uppercase">
                  Kitchen Preparing
                </h2>
                <p className="text-xs text-amber-300/80 font-medium">Cooking & plating in progress</p>
              </div>
            </div>

            <div className="px-3.5 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-extrabold">
              {preparingOrders.length} IN OVEN
            </div>
          </div>

          {/* Preparing Grid */}
          <div className="flex-1 overflow-y-auto pr-1">
            {preparingOrders.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-600">
                <Flame className="w-12 h-12 text-slate-700 mb-2" />
                <span className="text-base font-bold text-slate-500">No tickets in kitchen queue</span>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {preparingOrders.map((order) => (
                  <div
                    key={order.id}
                    className="bg-amber-950/20 border border-amber-500/30 rounded-2xl p-3.5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="text-[10px] font-bold text-amber-400/80 uppercase">
                        {order.slotType}
                      </div>
                      <div className="text-3xl font-black font-mono text-amber-200 my-1">
                        {order.tokenNumber}
                      </div>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {order.items?.map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Bottom Sub-strip: Recently Collected */}
          {collectedOrders.length > 0 && (
            <div className="mt-4 pt-3 border-t border-slate-800">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-2">
                Recently Claimed:
              </span>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {collectedOrders.map((o) => (
                  <span
                    key={o.id}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 font-mono text-xs font-semibold"
                  >
                    ✓ {o.tokenNumber}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Footer Marquee */}
      <footer className="px-6 py-2.5 bg-slate-900 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
        <div className="flex items-center space-x-2">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span className="font-semibold text-slate-300">Canteen Live Order Queue Active</span>
        </div>
        <div className="text-slate-500 font-mono text-[11px]">
          {autoDisposeEnabled ? 'EOD Auto-Disposal Active' : 'Manual EOD Mode'}
          {eodDisposedCount > 0 ? ` · ${eodDisposedCount} expired/disposed today` : ''} · Smart Canteen System
        </div>
      </footer>
    </div>
  );
};
