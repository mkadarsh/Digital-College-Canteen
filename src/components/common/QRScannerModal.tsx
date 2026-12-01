import React, { useEffect } from 'react';
import { QrCode, X } from 'lucide-react';
import { CameraScanner, CameraScannerResult } from './CameraScanner';

export interface QRScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onVerified?: (result: any) => void;
  onClaimed?: (order: any) => void;
  onError?: (error: any) => void;
  title?: string;
  subtitle?: string;
  counterId?: string;
  autoCloseOnSuccess?: boolean;
}

export const QRScannerModal: React.FC<QRScannerModalProps> = ({
  isOpen,
  onClose,
  onVerified,
  onClaimed,
  onError,
  title = 'Scan Pickup Token QR',
  subtitle = 'Point camera at the student digital token QR code',
  counterId = 'Counter-1',
  autoCloseOnSuccess = false,
}) => {
  // Handle ESC key to dismiss
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleVerified = (result: CameraScannerResult) => {
    onVerified?.(result);
    if (autoCloseOnSuccess && result.success && result.statusType === 'VALID_ORDER') {
      setTimeout(() => {
        onClose();
      }, 900);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base text-slate-900 leading-snug">{title}</h3>
              <p className="text-xs text-slate-500 line-clamp-1">{subtitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition cursor-pointer"
            title="Close scanner (Esc)"
            aria-label="Close scanner"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* CameraScanner Body */}
        <div className="p-4 overflow-y-auto flex-1">
          <CameraScanner
            isActive={isOpen}
            counterId={counterId}
            onVerified={handleVerified}
            onClaimed={onClaimed}
            onError={onError}
            showResultPanel={true}
            className="border-0"
          />
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
          <span>DigiCanteen Web Camera QR Scanner</span>
          <span>College: CETKR</span>
        </div>
      </div>
    </div>
  );
};
