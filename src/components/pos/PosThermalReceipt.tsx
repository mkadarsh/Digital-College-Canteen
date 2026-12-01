import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';

export interface PosReceiptItem {
  id?: string;
  menuItemId?: string;
  name: string;
  unitPrice?: number;
  price?: number;
  quantity: number;
  subtotal?: number;
}

export interface PosReceiptData {
  order: {
    id?: string;
    orderNumber?: string;
    collegeName?: string;
    canteenId?: string;
    canteenName?: string;
    businessDate?: string;
    studentName?: string;
    customerName?: string;
    rollNumber?: string;
    studentRollNo?: string;
    paymentMethod?: string;
    paymentStatus?: string;
    orderStatus?: string;
    orderSource?: string;
    paymentReference?: string;
    subtotal?: number;
    tax?: number;
    serviceFee?: number;
    total?: number;
    token?: string;
    qrPayload?: string;
    itemsSummary?: string;
    createdAt?: string;
    paymentConfirmedByName?: string;
  };
  items: PosReceiptItem[];
  payment?: {
    method?: string;
    status?: string;
    transactionRef?: string;
    verifiedByName?: string;
  } | null;
  token: string;
  qrDataUrl?: string | null;
  qrPayload?: string | null;
  emergencyOverrideUsed?: boolean;
  isOfflineQueued?: boolean;
}

export type ThermalPaperWidth = '80mm' | '58mm';

interface PosThermalReceiptProps {
  data: PosReceiptData;
  paperWidth?: ThermalPaperWidth;
  copyLabel?: string;
  showUnitRate?: boolean;
  fallbackCanteenName?: string;
  cashierName?: string;
  id?: string;
  className?: string;
}

export const PosThermalReceipt: React.FC<PosThermalReceiptProps> = ({
  data,
  paperWidth = '80mm',
  copyLabel,
  showUnitRate = true,
  fallbackCanteenName = 'Main Canteen',
  cashierName,
  id = 'pos-thermal-receipt',
  className = '',
}) => {
  const { order, items, payment, token, emergencyOverrideUsed, isOfflineQueued } = data;
  const [generatedQrUrl, setGeneratedQrUrl] = useState<string | null>(data.qrDataUrl || null);

  const effectiveQrPayload = useMemo(() => {
    const raw = data.qrPayload || order?.qrPayload;
    if (raw && typeof raw === 'string' && raw.trim() !== '') {
      return raw;
    }
    return JSON.stringify({
      orderId: order?.id || order?.orderNumber || 'POS',
      orderNumber: order?.orderNumber || token,
      token,
      businessDate: order?.businessDate || new Date().toISOString().slice(0, 10),
      canteenId: order?.canteenId || 'can_main',
      total: Number(order?.total || 0),
      offlineQueued: Boolean(isOfflineQueued),
    });
  }, [data.qrPayload, order, token, isOfflineQueued]);

  useEffect(() => {
    let active = true;

    if (data.qrDataUrl && data.qrDataUrl.trim() !== '') {
      setGeneratedQrUrl(data.qrDataUrl);
      return;
    }

    if (!effectiveQrPayload) {
      setGeneratedQrUrl(null);
      return;
    }

    QRCode.toDataURL(effectiveQrPayload, {
      errorCorrectionLevel: 'H',
      margin: 1,
      width: 240,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setGeneratedQrUrl(url);
      })
      .catch(() => {
        if (active) setGeneratedQrUrl(null);
      });

    return () => {
      active = false;
    };
  }, [data.qrDataUrl, effectiveQrPayload]);

  const isCompact = paperWidth === '58mm';

  const normalizedItems = useMemo(() => {
    if (Array.isArray(items) && items.length > 0) {
      return items.map((it) => {
        const qty = Number(it.quantity ?? 1);
        const unitPrice = Number(it.unitPrice ?? it.price ?? 0);
        const lineTotal = Number(it.subtotal ?? unitPrice * qty);
        return {
          key: it.id || it.menuItemId || `${it.name}-${qty}`,
          name: it.name,
          quantity: qty,
          unitPrice,
          subtotal: lineTotal,
        };
      });
    }
    return [];
  }, [items]);

  const computedSubtotal = useMemo(() => {
    if (typeof order?.subtotal === 'number') return order.subtotal;
    if (normalizedItems.length > 0) {
      return normalizedItems.reduce((sum, item) => sum + item.subtotal, 0);
    }
    return Number(order?.total || 0);
  }, [order?.subtotal, order?.total, normalizedItems]);

  const taxAmount = Number(order?.tax || 0);
  const serviceFee = Number(order?.serviceFee || 0);
  const totalAmount = Number(order?.total ?? computedSubtotal + taxAmount + serviceFee);

  const methodRaw = order?.paymentMethod || payment?.method || 'CASH';
  const methodLabel =
    methodRaw === 'COUNTER_UPI'
      ? 'COUNTER UPI'
      : methodRaw === 'ONLINE_UPI' || methodRaw === 'ONLINE'
        ? 'ONLINE UPI'
        : methodRaw === 'CASH'
          ? 'CASH'
          : methodRaw.replace(/_/g, ' ');

  const statusLabel = isOfflineQueued
    ? 'QUEUED (PENDING SYNC)'
    : order?.paymentStatus === 'PENDING'
      ? 'PAYMENT PENDING'
      : 'PAID';

  const issuedTimestamp = order?.createdAt
    ? new Date(order.createdAt).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata',
      })
    : new Date().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata',
      });

  const customerLabel = order?.customerName || order?.studentName || 'Walk-in Customer';
  const rollNo = order?.rollNumber || order?.studentRollNo;
  const verifiedStaff =
    cashierName || payment?.verifiedByName || order?.paymentConfirmedByName || 'Counter Cashier';
  const txRef = payment?.transactionRef || order?.paymentReference;

  return (
    <section
      id={id}
      data-paper-width={paperWidth}
      aria-label="Thermal POS Receipt"
      className={`pos-thermal-receipt mx-auto bg-white text-black ${
        isCompact ? 'p-2.5 text-[10px]' : 'p-3.5 text-[11px]'
      } leading-snug ${className}`}
    >
      {/* Store / Canteen Identity Header */}
      <div className="text-center border-b border-dashed border-black pb-2 space-y-0.5">
        <div className="text-[9px] font-bold uppercase tracking-wider">
          {order?.collegeName || 'College Campus Canteen'}
        </div>
        <div className={`${isCompact ? 'text-xs' : 'text-sm'} font-black uppercase tracking-tight`}>
          {order?.canteenName || fallbackCanteenName}
        </div>
        <div className="text-[9px] font-bold uppercase tracking-wide">
          {isOfflineQueued
            ? 'Walk-In POS Slip (Offline Queue)'
            : order?.orderSource === 'COUNTER_POS'
              ? 'Counter POS Walk-In Receipt'
              : 'Canteen Order & Token Receipt'}
        </div>
        {copyLabel && (
          <div className="pt-0.5 text-[9px] font-black uppercase tracking-widest">
            *** {copyLabel} ***
          </div>
        )}
      </div>

      {/* Pickup Token Banner */}
      <div className="pos-thermal-avoid-break my-2.5 border-2 border-black py-2 px-2 text-center space-y-0.5">
        <div className="text-[9px] font-bold uppercase tracking-widest">
          {isOfflineQueued ? 'Temporary Offline Token' : 'Pickup Token Number'}
        </div>
        <div className={`${isCompact ? 'text-3xl' : 'text-4xl'} font-black tracking-tight`}>
          #{token || order?.token || 'PENDING'}
        </div>
        <div className="text-[9px] font-bold uppercase tracking-wide">
          {statusLabel} · {methodLabel}
          {emergencyOverrideUsed ? ' · OVERRIDE' : ''}
        </div>
      </div>

      {/* Order Metadata */}
      <div className="border-y border-dashed border-black py-2 space-y-1 text-[10px]">
        <div className="flex justify-between gap-2">
          <span>Order No:</span>
          <span className="font-bold">#{order?.orderNumber || order?.id || 'POS'}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Issued (IST):</span>
          <span className="text-right">{issuedTimestamp}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Customer:</span>
          <span className="font-bold text-right truncate max-w-[60%]">{customerLabel}</span>
        </div>
        {rollNo && (
          <div className="flex justify-between gap-2">
            <span>Roll / ID:</span>
            <span className="font-bold">{rollNo}</span>
          </div>
        )}
        <div className="flex justify-between gap-2">
          <span>Cashier:</span>
          <span className="text-right truncate max-w-[60%]">{verifiedStaff}</span>
        </div>
        {txRef && (
          <div className="flex justify-between gap-2">
            <span>Txn Ref:</span>
            <span className="truncate max-w-[62%]">{txRef}</span>
          </div>
        )}
      </div>

      {/* Itemized Order Breakdown */}
      <div className="py-2">
        {normalizedItems.length > 0 ? (
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr className="border-b border-black text-left uppercase text-[9px]">
                <th className="py-1 pr-1 font-black">Item</th>
                <th className="py-1 px-1 text-center font-black">Qty</th>
                {showUnitRate && !isCompact && (
                  <th className="py-1 px-1 text-right font-black">Rate</th>
                )}
                <th className="py-1 pl-1 text-right font-black">Amt</th>
              </tr>
            </thead>
            <tbody>
              {normalizedItems.map((it) => (
                <tr key={it.key} className="border-b border-dotted border-black/40 last:border-b-0">
                  <td className="py-1 pr-1 font-semibold align-top break-words">{it.name}</td>
                  <td className="py-1 px-1 text-center align-top font-bold">{it.quantity}</td>
                  {showUnitRate && !isCompact && (
                    <td className="py-1 px-1 text-right align-top">₹{it.unitPrice.toFixed(2)}</td>
                  )}
                  <td className="py-1 pl-1 text-right align-top font-bold">
                    ₹{it.subtotal.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="py-1 text-[10px] font-semibold">
            {order?.itemsSummary || 'Counter Order Items'}
          </div>
        )}
      </div>

      {/* Totals Section */}
      <div className="pos-thermal-avoid-break border-t-2 border-black pt-1.5 pb-2 space-y-0.5 text-[10px]">
        {(taxAmount > 0 || serviceFee > 0) && (
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>₹{computedSubtotal.toFixed(2)}</span>
          </div>
        )}
        {taxAmount > 0 && (
          <div className="flex justify-between">
            <span>Tax</span>
            <span>₹{taxAmount.toFixed(2)}</span>
          </div>
        )}
        {serviceFee > 0 && (
          <div className="flex justify-between">
            <span>Service Fee</span>
            <span>₹{serviceFee.toFixed(2)}</span>
          </div>
        )}
        <div
          className={`flex justify-between items-baseline font-black pt-1 ${
            isCompact ? 'text-xs' : 'text-sm'
          }`}
        >
          <span>{isOfflineQueued ? 'COLLECTED' : 'TOTAL PAID'}</span>
          <span>₹{totalAmount.toFixed(2)}</span>
        </div>
      </div>

      {/* Verification QR Code Section */}
      {generatedQrUrl && (
        <div className="pos-thermal-avoid-break border-t border-dashed border-black pt-2.5 pb-1.5 flex flex-col items-center text-center space-y-1">
          <img
            src={generatedQrUrl}
            alt={`Token QR for #${token || order?.token}`}
            className={`pos-thermal-qr border border-black bg-white p-0.5 ${
              isCompact ? 'w-24 h-24' : 'w-28 h-28'
            }`}
          />
          <div className="text-[9px] font-bold uppercase tracking-wide">
            {isOfflineQueued
              ? 'Offline Token Ref QR · Verify at Counter'
              : 'Scan QR at Pickup Counter to Verify'}
          </div>
          <div className="text-[8px] tracking-wider uppercase">
            Valid Today Only · EOD Auto-Disposal
          </div>
        </div>
      )}

      {/* Thermal Cut / Footer */}
      <div className="border-t border-dashed border-black pt-2 text-center text-[9px] space-y-0.5">
        <div className="font-bold">Thank you for dining with us</div>
        <div>
          Printed:{' '}
          {new Date().toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            timeZone: 'Asia/Kolkata',
          })}{' '}
          IST
        </div>
        <div className="pt-1 text-[8px] tracking-[0.2em]">----------------✂----------------</div>
      </div>
    </section>
  );
};
