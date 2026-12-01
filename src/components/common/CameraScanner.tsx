import React, { useState, useEffect, useRef, useCallback } from 'react';
import jsQR from 'jsqr';
import { api } from '../../api/client';
import {
  Camera,
  CameraOff,
  QrCode,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  PackageCheck,
  FlipHorizontal,
  Flashlight,
  Search,
  ShieldCheck,
  Upload,
  Volume2,
  VolumeX,
  User,
  RotateCcw,
} from 'lucide-react';

export interface CameraScannerResult {
  success: boolean;
  code?: string;
  statusType?:
    | 'VALID_ORDER'
    | 'JUST_CLAIMED'
    | 'ALREADY_CLAIMED'
    | 'ORDER_NOT_READY'
    | 'ORDER_EXPIRED'
    | 'ORDER_CANCELLED'
    | 'PAYMENT_NOT_CONFIRMED'
    | 'INVALID_QR'
    | 'INVALID_TOKEN';
  message?: string;
  data?: {
    order?: any;
    items?: any[];
    verificationMethod?: string;
    isDateMismatch?: boolean;
  };
}

export interface CameraScannerProps {
  /** Controls whether the camera stream is active. Defaults to true. */
  isActive?: boolean;
  /** Counter identifier sent when claiming an order. Defaults to 'Counter-1'. */
  counterId?: string;
  /** Invoked whenever a QR payload or manual token finishes validating against the order database. */
  onVerified?: (result: CameraScannerResult) => void;
  /** Invoked when a verified order is marked CLAIMED at the counter. */
  onClaimed?: (order: any) => void;
  /** Invoked when verification fails with a network/API error. */
  onError?: (error: CameraScannerResult) => void;
  /** Whether to render the inline validation result & dispense card inside CameraScanner. Defaults to true. */
  showResultPanel?: boolean;
  /** Optional className for the outer container. */
  className?: string;
}

type CameraStatus =
  | 'idle'
  | 'requesting'
  | 'scanning'
  | 'paused'
  | 'verifying'
  | 'permission_denied'
  | 'no_camera'
  | 'unsupported'
  | 'error';

interface VideoDeviceOption {
  deviceId: string;
  label: string;
}

export const CameraScanner: React.FC<CameraScannerProps> = ({
  isActive = true,
  counterId = 'Counter-1',
  onVerified,
  onClaimed,
  onError,
  showResultPanel = true,
  className = '',
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const lastScanAttemptTsRef = useRef<number>(0);
  const lastDecodedPayloadRef = useRef<{ value: string; timestamp: number } | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const barcodeDetectorRef = useRef<any>(null);

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [devices, setDevices] = useState<VideoDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [isMirrored, setIsMirrored] = useState<boolean>(false);
  const [torchSupported, setTorchSupported] = useState<boolean>(false);
  const [torchEnabled, setTorchEnabled] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  const [inputMode, setInputMode] = useState<'camera' | 'manual'>('camera');
  const [manualToken, setManualToken] = useState<string>('');
  const [isVerifyingManual, setIsVerifyingManual] = useState<boolean>(false);

  const [verificationResult, setVerificationResult] = useState<CameraScannerResult | null>(null);
  const [actionNotice, setActionNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isClaiming, setIsClaiming] = useState<boolean>(false);
  const [isUndoing, setIsUndoing] = useState<boolean>(false);

  // Audio chime via Web Audio API
  const playTone = useCallback(
    (ok: boolean) => {
      if (!soundEnabled) return;
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        if (ok) {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(660, ctx.currentTime);
          osc.frequency.setValueAtTime(880, ctx.currentTime + 0.08);
          gain.gain.setValueAtTime(0.18, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
        } else {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(220, ctx.currentTime);
          osc.frequency.setValueAtTime(165, ctx.currentTime + 0.1);
          gain.gain.setValueAtTime(0.2, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
        }
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.3);
      } catch {
        // Ignore audio context restrictions
      }
    },
    [soundEnabled]
  );

  // Stop Web Camera stream and cancel animation loop
  const stopCamera = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track cleanup error
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchSupported(false);
    setTorchEnabled(false);
  }, []);

  // Validate decoded QR payload or manual token against order database
  const validateAgainstOrderDatabase = useCallback(
    async (rawValue: string, isManualToken: boolean) => {
      const cleaned = rawValue.trim();
      if (!cleaned) return;

      setActionNotice(null);
      setCameraStatus('verifying');
      stopCamera();

      try {
        const res = (await api.verifyToken(
          isManualToken ? { token: cleaned } : { qrPayload: cleaned }
        )) as CameraScannerResult;

        if (!isMountedRef.current) return;

        const isValidOrder = Boolean(res.success && res.statusType === 'VALID_ORDER');
        playTone(isValidOrder);
        setVerificationResult(res);
        setCameraStatus('paused');
        onVerified?.(res);
      } catch (err: any) {
        if (!isMountedRef.current) return;
        playTone(false);
        const failure: CameraScannerResult = {
          success: false,
          code: err?.code || 'VERIFICATION_FAILED',
          statusType: isManualToken ? 'INVALID_TOKEN' : 'INVALID_QR',
          message: err?.message || 'Unable to validate QR token against the order database.',
        };
        setVerificationResult(failure);
        setCameraStatus('paused');
        onError?.(failure);
        onVerified?.(failure);
      }
    },
    [onError, onVerified, playTone, stopCamera]
  );

  // Decode single canvas frame using native BarcodeDetector or jsQR fallback
  const decodeCanvasFrame = useCallback(async (canvas: HTMLCanvasElement): Promise<string | null> => {
    if (barcodeDetectorRef.current) {
      try {
        const barcodes = await barcodeDetectorRef.current.detect(canvas);
        if (barcodes && barcodes.length > 0 && barcodes[0]?.rawValue) {
          return String(barcodes[0].rawValue);
        }
      } catch {
        // Fall through to jsQR if BarcodeDetector throws
      }
    }

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
      inversionAttempts: 'attemptBoth',
    });
    return decoded?.data ? decoded.data : null;
  }, []);

  // Continuous scan loop using requestAnimationFrame
  const scheduleFrameScan = useCallback(() => {
    const tick = async (now: number) => {
      if (!isMountedRef.current || !streamRef.current) return;

      const video = videoRef.current;
      const canvas = canvasRef.current;

      if (
        video &&
        canvas &&
        video.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA &&
        video.videoWidth > 0 &&
        video.videoHeight > 0 &&
        now - lastScanAttemptTsRef.current >= 120
      ) {
        lastScanAttemptTsRef.current = now;

        const targetWidth = Math.min(video.videoWidth, 960);
        const targetHeight = Math.round((video.videoHeight / video.videoWidth) * targetWidth);
        if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
          canvas.width = targetWidth;
          canvas.height = targetHeight;
        }

        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
          const decodedText = await decodeCanvasFrame(canvas);
          if (decodedText && isMountedRef.current) {
            const prev = lastDecodedPayloadRef.current;
            const isDuplicateCooldown =
              prev && prev.value === decodedText && Date.now() - prev.timestamp < 2500;
            if (!isDuplicateCooldown) {
              lastDecodedPayloadRef.current = { value: decodedText, timestamp: Date.now() };
              await validateAgainstOrderDatabase(decodedText, false);
              return;
            }
          }
        }
      }

      if (isMountedRef.current && streamRef.current) {
        rafIdRef.current = requestAnimationFrame(tick);
      }
    };

    rafIdRef.current = requestAnimationFrame(tick);
  }, [decodeCanvasFrame, validateAgainstOrderDatabase]);

  // Initialize native BarcodeDetector once if supported
  useEffect(() => {
    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      try {
        const Detector = (window as unknown as { BarcodeDetector: any }).BarcodeDetector;
        barcodeDetectorRef.current = new Detector({ formats: ['qr_code'] });
      } catch {
        barcodeDetectorRef.current = null;
      }
    }
  }, []);

  // Start Web Camera API stream
  const startCamera = useCallback(
    async (explicitDeviceId?: string) => {
      if (!isActive || inputMode !== 'camera') return;

      stopCamera();
      setCameraError(null);
      setCameraStatus('requesting');

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraStatus('unsupported');
        setCameraError(
          'Web Camera API (navigator.mediaDevices.getUserMedia) is unavailable in this browser context. Use HTTPS or manual token verification.'
        );
        return;
      }

      try {
        const deviceToUse = explicitDeviceId ?? selectedDeviceId;
        const constraints: MediaStreamConstraints = {
          audio: false,
          video: deviceToUse
            ? {
                deviceId: { exact: deviceToUse },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              }
            : {
                facingMode: { ideal: 'environment' },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
        };

        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        if (!isMountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;

        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          await videoEl.play().catch(() => {});
        }

        // Check active video track capabilities (torch + active deviceId)
        const [videoTrack] = stream.getVideoTracks();
        const settings = videoTrack?.getSettings?.();
        const activeDeviceId = settings?.deviceId || deviceToUse || '';

        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
          setTorchSupported(Boolean(caps?.torch));
        } else {
          setTorchSupported(false);
        }

        // Enumerate cameras now that permission is granted
        try {
          const allDevices = await navigator.mediaDevices.enumerateDevices();
          const videoInputs = allDevices
            .filter((d) => d.kind === 'videoinput')
            .map((d, index) => ({
              deviceId: d.deviceId,
              label: d.label || `Camera ${index + 1}`,
            }));
          setDevices(videoInputs);
          if (activeDeviceId) {
            setSelectedDeviceId(activeDeviceId);
          } else if (videoInputs.length > 0 && !selectedDeviceId) {
            setSelectedDeviceId(videoInputs[0].deviceId);
          }
        } catch {
          // Ignore enumerateDevices failures
        }

        setCameraStatus('scanning');
        scheduleFrameScan();
      } catch (err: any) {
        if (!isMountedRef.current) return;
        const name = String(err?.name || '');
        const msg = String(err?.message || '');

        if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || msg.toLowerCase().includes('permission')) {
          setCameraStatus('permission_denied');
          setCameraError(
            'Camera permission was denied. Allow camera access in your browser site settings, upload a QR image, or enter the token number manually.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCameraStatus('no_camera');
          setCameraError(
            'No camera device was found on this workstation. Upload a QR screenshot or use manual token lookup.'
          );
        } else {
          setCameraStatus('error');
          setCameraError(msg || 'Failed to start the web camera stream.');
        }
      }
    },
    [inputMode, isActive, scheduleFrameScan, selectedDeviceId, stopCamera]
  );

  // Lifecycle management
  useEffect(() => {
    isMountedRef.current = true;
    if (isActive && inputMode === 'camera' && !verificationResult) {
      startCamera();
    } else {
      stopCamera();
    }
    return () => {
      isMountedRef.current = false;
      stopCamera();
    };
    // Only re-trigger when active/inputMode/verificationResult changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, inputMode, verificationResult]);

  // Toggle hardware camera torch
  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (!track || !torchSupported) return;
    const next = !torchEnabled;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchEnabled(next);
    } catch {
      setActionNotice({ type: 'error', text: 'Torch control is unavailable on this camera.' });
    }
  };

  // Switch between available cameras
  const handleSelectCamera = async (deviceId: string) => {
    setSelectedDeviceId(deviceId);
    if (inputMode === 'camera' && !verificationResult) {
      await startCamera(deviceId);
    }
  };

  // QR Image file upload fallback using canvas + jsQR
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
        image.src = dataUrl;
      });

      const canvas = canvasRef.current || document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        setActionNotice({ type: 'error', text: 'Canvas decoder is unavailable.' });
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const decodedText = await decodeCanvasFrame(canvas);
      if (!decodedText) {
        playTone(false);
        setActionNotice({
          type: 'error',
          text: 'No valid QR code was detected inside the uploaded image.',
        });
        return;
      }

      await validateAgainstOrderDatabase(decodedText, false);
    } catch (err: any) {
      setActionNotice({
        type: 'error',
        text: err?.message || 'Failed to decode QR image.',
      });
    }
  };

  // Manual token verification submit
  const handleManualVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualToken.trim()) return;
    setIsVerifyingManual(true);
    try {
      await validateAgainstOrderDatabase(manualToken.trim().toUpperCase(), true);
    } finally {
      if (isMountedRef.current) setIsVerifyingManual(false);
    }
  };

  // Atomic Claim Order at counter
  const handleClaimOrder = async () => {
    const orderId = verificationResult?.data?.order?.id;
    if (!orderId) return;

    setIsClaiming(true);
    setActionNotice(null);
    try {
      const res = await api.claimToken(orderId, counterId);
      if (res.success && res.data) {
        playTone(true);
        const claimedResult: CameraScannerResult = {
          success: true,
          code: 'CLAIM_SUCCESS',
          statusType: 'JUST_CLAIMED',
          message: `Token ${res.data.token} dispensed and marked CLAIMED.`,
          data: {
            ...verificationResult?.data,
            order: res.data,
          },
        };
        setVerificationResult(claimedResult);
        setActionNotice({
          type: 'success',
          text: `Order #${res.data.orderNumber} (${res.data.token}) dispensed successfully.`,
        });
        onClaimed?.(res.data);
        onVerified?.(claimedResult);
      }
    } catch (err: any) {
      playTone(false);
      setActionNotice({
        type: 'error',
        text: err?.message || 'Failed to claim order. It may already have been claimed.',
      });
      if (verificationResult?.data?.order?.token) {
        try {
          const refreshed = (await api.verifyToken({
            token: verificationResult.data.order.token,
          })) as CameraScannerResult;
          setVerificationResult(refreshed);
          onVerified?.(refreshed);
        } catch {
          // Ignore refresh failure
        }
      }
    } finally {
      if (isMountedRef.current) setIsClaiming(false);
    }
  };

  // Undo accidental claim
  const handleUndoClaim = async () => {
    const orderId = verificationResult?.data?.order?.id;
    if (!orderId) return;
    setIsUndoing(true);
    setActionNotice(null);
    try {
      const res = await api.undoClaimOrder(orderId);
      if (res.success) {
        setActionNotice({
          type: 'success',
          text: 'Claim reversed — order restored to READY FOR PICKUP.',
        });
        if (verificationResult?.data?.order?.token) {
          const refreshed = (await api.verifyToken({
            token: verificationResult.data.order.token,
          })) as CameraScannerResult;
          setVerificationResult(refreshed);
          onVerified?.(refreshed);
        }
      }
    } catch (err: any) {
      setActionNotice({
        type: 'error',
        text: err?.message || 'Failed to reverse claim.',
      });
    } finally {
      if (isMountedRef.current) setIsUndoing(false);
    }
  };

  // Reset scanner for next student
  const handleResetScanner = () => {
    setVerificationResult(null);
    setActionNotice(null);
    setManualToken('');
    lastDecodedPayloadRef.current = null;
    if (inputMode === 'camera' && isActive) {
      startCamera();
    }
  };

  const verifiedOrder = verificationResult?.data?.order;
  const verifiedItems = verificationResult?.data?.items || [];

  return (
    <div className={`bg-white rounded-2xl border border-slate-200 overflow-hidden ${className}`}>
      {/* Hidden canvas for Web Camera & Upload QR frame decoding */}
      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleImageUpload}
        className="hidden"
        aria-label="Upload QR Code Image"
      />

      {/* Top Toolbar: Mode Switch + Sound + Upload Fallback */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setInputMode('camera');
              setVerificationResult(null);
              setActionNotice(null);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              inputMode === 'camera'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Live Camera</span>
          </button>

          <button
            type="button"
            onClick={() => {
              stopCamera();
              setInputMode('manual');
              setActionNotice(null);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              inputMode === 'manual'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>Token Lookup</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            title="Decode QR from an image file"
          >
            <Upload className="w-3.5 h-3.5 text-slate-500" />
            <span>Scan Image</span>
          </button>

          <button
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            title={soundEnabled ? 'Mute scan audio chime' : 'Enable scan audio chime'}
            aria-label={soundEnabled ? 'Mute scan audio chime' : 'Enable scan audio chime'}
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-400" />
            )}
          </button>
        </div>
      </div>

      {/* Inline Feedback Notice */}
      {actionNotice && (
        <div
          className={`mx-4 mt-4 px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            actionNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {actionNotice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{actionNotice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-slate-500 hover:text-slate-800 text-xs font-bold cursor-pointer"
            aria-label="Dismiss message"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Body */}
      <div className="p-5 space-y-5">
        {/* Verification Result View */}
        {verificationResult && showResultPanel ? (
          <div className="space-y-4">
            {/* Status Banner */}
            {verificationResult.statusType === 'VALID_ORDER' && (
              <div className="p-4 rounded-xl bg-emerald-600 text-white flex items-center gap-3">
                <CheckCircle2 className="w-7 h-7 shrink-0" />
                <div>
                  <h3 className="font-bold text-sm tracking-tight">Valid Token Verified</h3>
                  <p className="text-xs text-emerald-100 mt-0.5">
                    {verificationResult.message || 'Order is paid and ready for counter pickup.'}
                  </p>
                </div>
              </div>
            )}

            {verificationResult.statusType === 'JUST_CLAIMED' && (
              <div className="p-4 rounded-xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <PackageCheck className="w-7 h-7 text-emerald-400 shrink-0" />
                  <div>
                    <h3 className="font-bold text-sm tracking-tight">Order Dispensed & Claimed</h3>
                    <p className="text-xs text-slate-300 mt-0.5">
                      {verificationResult.message || 'Pickup completed and digital token closed.'}
                    </p>
                  </div>
                </div>
                {verifiedOrder?.id && (
                  <button
                    type="button"
                    disabled={isUndoing}
                    onClick={handleUndoClaim}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isUndoing ? 'Reversing...' : 'Undo Claim'}</span>
                  </button>
                )}
              </div>
            )}

            {verificationResult.statusType === 'ALREADY_CLAIMED' && (
              <div className="p-4 rounded-xl bg-rose-600 text-white flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <AlertTriangle className="w-7 h-7 shrink-0" />
                  <div>
                    <h3 className="font-bold text-sm tracking-tight">Token Already Claimed</h3>
                    <p className="text-xs text-rose-100 mt-0.5">
                      {verificationResult.message || 'This token has already been dispensed.'}
                    </p>
                  </div>
                </div>
                {verifiedOrder?.id && (
                  <button
                    type="button"
                    disabled={isUndoing}
                    onClick={handleUndoClaim}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isUndoing ? 'Reversing...' : 'Undo Claim'}</span>
                  </button>
                )}
              </div>
            )}

            {verificationResult.statusType === 'ORDER_NOT_READY' && (
              <div className="p-4 rounded-xl bg-amber-500 text-white flex items-center gap-3">
                <Clock className="w-7 h-7 shrink-0" />
                <div>
                  <h3 className="font-bold text-sm tracking-tight">Order Still Preparing</h3>
                  <p className="text-xs text-amber-50 mt-0.5">
                    {verificationResult.message || 'Kitchen has not marked this order ready yet.'}
                  </p>
                </div>
              </div>
            )}

            {!['VALID_ORDER', 'JUST_CLAIMED', 'ALREADY_CLAIMED', 'ORDER_NOT_READY'].includes(
              verificationResult.statusType || ''
            ) && (
              <div className="p-4 rounded-xl bg-rose-600 text-white flex items-center gap-3">
                <XCircle className="w-7 h-7 shrink-0" />
                <div>
                  <h3 className="font-bold text-sm tracking-tight">
                    {verificationResult.code === 'INVALID_ORDER_FOR_THIS_CANTEEN'
                      ? 'Wrong Food Outlet Token'
                      : 'QR Validation Rejected'}
                  </h3>
                  <p className="text-xs text-rose-100 mt-0.5">
                    {verificationResult.message ||
                      'Cryptographic verification failed or order was not found.'}
                  </p>
                </div>
              </div>
            )}

            {/* Verified Order Breakdown */}
            {verifiedOrder && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                  <div>
                    <span className="text-xs font-medium text-slate-500 block">Pickup Token</span>
                    <div className="flex items-baseline gap-2.5 mt-0.5">
                      <span className="text-3xl font-black font-mono tabular-nums text-orange-600">
                        {verifiedOrder.token}
                      </span>
                      <span className="text-xs font-mono text-slate-500">
                        #{verifiedOrder.orderNumber}
                      </span>
                    </div>
                  </div>

                  <div className="text-left sm:text-right text-xs text-slate-600 space-y-0.5">
                    <div className="font-bold text-slate-900 flex items-center sm:justify-end gap-1.5">
                      <User className="w-3.5 h-3.5 text-slate-500" />
                      <span>{verifiedOrder.studentName || 'Student'}</span>
                    </div>
                    {verifiedOrder.studentRollNo && (
                      <div className="font-mono text-slate-500">
                        Roll: {verifiedOrder.studentRollNo}
                      </div>
                    )}
                    <div className="flex items-center sm:justify-end gap-2 text-xs text-slate-500">
                      <span>Payment: <strong className="text-slate-800">{verifiedOrder.paymentStatus}</strong></span>
                      <span aria-hidden="true">·</span>
                      <span>Status: <strong className="text-slate-800">{verifiedOrder.orderStatus}</strong></span>
                    </div>
                  </div>
                </div>

                {/* Items Checklist */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>Items Checklist ({verifiedItems.length})</span>
                    <span className="font-mono tabular-nums text-slate-900">
                      Total: ₹{Number(verifiedOrder.total ?? 0).toFixed(2)}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-200 bg-white rounded-lg border border-slate-200">
                    {verifiedItems.map((it: any, idx: number) => {
                      const lineAmount =
                        it.subtotal ?? (it.unitPrice ?? it.price ?? 0) * (it.quantity ?? 1);
                      return (
                        <div
                          key={it.id || it.menuItemId || `${it.name}-${idx}`}
                          className="px-3 py-2.5 flex items-center justify-between text-xs"
                        >
                          <span className="font-semibold text-slate-900">
                            {it.quantity}× {it.name}
                          </span>
                          <span className="font-mono tabular-nums text-slate-600">
                            ₹{Number(lineAmount).toFixed(2)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Verified against order database</span>
                  </span>
                  {verificationResult.data?.isDateMismatch && (
                    <span className="font-semibold text-amber-700">
                      Note: Business date differs from today
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Primary Action Buttons */}
            <div className="flex flex-col sm:flex-row items-center gap-2.5">
              {verificationResult.statusType === 'VALID_ORDER' && verifiedOrder?.id && (
                <button
                  type="button"
                  onClick={handleClaimOrder}
                  disabled={isClaiming}
                  className="w-full sm:flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  <PackageCheck className="w-4 h-4" />
                  <span>{isClaiming ? 'Dispensing...' : 'Dispense Food & Mark Claimed'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleResetScanner}
                className="w-full sm:flex-1 py-3 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <RefreshCw className="w-4 h-4 text-slate-500" />
                <span>Scan Next Token</span>
              </button>
            </div>
          </div>
        ) : inputMode === 'camera' ? (
          /* Live Web Camera Viewfinder */
          <div className="space-y-4">
            {['permission_denied', 'no_camera', 'unsupported', 'error'].includes(cameraStatus) ? (
              <div className="p-6 bg-slate-50 rounded-xl border border-slate-200 text-center space-y-4">
                <div className="w-12 h-12 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
                  <CameraOff className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h4 className="font-bold text-sm text-slate-900">Web Camera Unavailable</h4>
                  <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                    {cameraError || 'Could not initialize the camera stream.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => startCamera()}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition cursor-pointer"
                  >
                    Retry Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition cursor-pointer"
                  >
                    Upload QR Image
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('manual')}
                    className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition cursor-pointer"
                  >
                    Manual Token Entry
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Video Stream Viewport */}
                <div className="relative rounded-xl overflow-hidden bg-slate-950 aspect-[4/3] max-w-md mx-auto border border-slate-800 flex items-center justify-center">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className={`w-full h-full object-cover ${isMirrored ? '-scale-x-100' : ''}`}
                  />

                  {/* Targeting Reticle */}
                  <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                    <div className="relative w-48 h-48 sm:w-56 sm:h-56 border border-white/25 rounded-xl">
                      <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-4 border-l-4 border-orange-500 rounded-tl-lg" />
                      <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-4 border-r-4 border-orange-500 rounded-tr-lg" />
                      <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-4 border-l-4 border-orange-500 rounded-bl-lg" />
                      <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-4 border-r-4 border-orange-500 rounded-br-lg" />
                    </div>
                  </div>

                  {/* Requesting or Verifying Overlay */}
                  {(cameraStatus === 'requesting' || cameraStatus === 'verifying') && (
                    <div className="absolute inset-0 bg-slate-950/75 flex flex-col items-center justify-center text-white gap-2">
                      <RefreshCw className="w-6 h-6 text-orange-400 animate-spin" />
                      <span className="text-xs font-semibold text-slate-200">
                        {cameraStatus === 'requesting'
                          ? 'Starting web camera stream...'
                          : 'Validating QR token against order database...'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Camera Hardware Controls */}
                <div className="max-w-md mx-auto flex flex-wrap items-center justify-between gap-2">
                  {devices.length > 1 ? (
                    <select
                      value={selectedDeviceId}
                      onChange={(e) => handleSelectCamera(e.target.value)}
                      aria-label="Select camera device"
                      className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {devices.map((dev) => (
                        <option key={dev.deviceId} value={dev.deviceId}>
                          {dev.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-xs text-slate-500 flex items-center gap-1.5">
                      <QrCode className="w-3.5 h-3.5 text-orange-600" />
                      <span>Point student QR code inside the frame</span>
                    </span>
                  )}

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsMirrored((m) => !m)}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 transition cursor-pointer ${
                        isMirrored
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                      title="Mirror camera preview"
                    >
                      <FlipHorizontal className="w-3.5 h-3.5" />
                      <span>Mirror</span>
                    </button>

                    {torchSupported && (
                      <button
                        type="button"
                        onClick={handleToggleTorch}
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 transition cursor-pointer ${
                          torchEnabled
                            ? 'border-amber-500 bg-amber-50 text-amber-700'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                        title="Toggle camera flashlight"
                      >
                        <Flashlight className="w-3.5 h-3.5" />
                        <span>Flash</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Manual Token Verification Form */
          <form onSubmit={handleManualVerify} className="space-y-3 max-w-md mx-auto py-2">
            <label htmlFor="camera-scanner-manual-token" className="block text-xs font-semibold text-slate-700">
              Enter Student Token Number
            </label>
            <div className="flex gap-2">
              <input
                id="camera-scanner-manual-token"
                type="text"
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value.toUpperCase())}
                placeholder="e.g. L-001, M-101, S-004"
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-sm font-mono font-bold uppercase text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={!manualToken.trim() || isVerifyingManual}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {isVerifyingManual ? 'Validating...' : 'Validate Token'}
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Validates the token directly against today's active order queue for your assigned outlet.
            </p>
          </form>
        )}
      </div>
    </div>
  );
};
