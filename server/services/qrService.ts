import crypto from 'crypto';
import QRCode from 'qrcode';
import { QRPayload } from '../types';

const QR_SIGNING_SECRET = process.env.QR_SIGNING_SECRET || 'canteen_qr_signature_hmac_secret_sha256_2026';

export class QRService {
  /**
   * Computes an HMAC SHA-256 signature for the order payload to prevent tampering
   */
  public static signPayload(data: {
    orderId: string;
    token: string;
    businessDate: string;
    total: number;
    collegeId?: string;
    canteenId?: string;
  }): string {
    const rawString = `${data.orderId}:${data.token}:${data.businessDate}:${data.collegeId || ''}:${data.canteenId || ''}:${data.total.toFixed(2)}`;
    return crypto.createHmac('sha256', QR_SIGNING_SECRET).update(rawString).digest('hex');
  }

  /**
   * Builds the signed QR payload object and JSON string
   */
  public static createQRPayload(order: {
    id: string;
    token: string;
    businessDate: string;
    total: number;
    itemCount: number;
    collegeId?: string;
    canteenId?: string;
  }): { payloadString: string; signature: string } {
    const collegeId = order.collegeId || 'col_cetkr';
    const canteenId = order.canteenId || 'can_main';

    const signature = this.signPayload({
      orderId: order.id,
      token: order.token,
      businessDate: order.businessDate,
      total: order.total,
      collegeId,
      canteenId,
    });

    const qrObject: QRPayload = {
      orderId: order.id,
      token: order.token,
      businessDate: order.businessDate,
      collegeId,
      canteenId,
      foodOutletId: canteenId,
      total: order.total,
      itemCount: order.itemCount,
      issuedAt: new Date().toISOString(),
      signature,
    };

    return {
      payloadString: JSON.stringify(qrObject),
      signature,
    };
  }

  /**
   * Validates a scanned QR payload string.
   * Checks structure and HMAC signature.
   */
  public static verifyQRPayload(payloadString: string): { valid: boolean; payload?: QRPayload; error?: string } {
    try {
      const payload: QRPayload = JSON.parse(payloadString);
      if (!payload.orderId || !payload.token || !payload.businessDate || !payload.signature) {
        return { valid: false, error: 'INVALID_QR_FORMAT' };
      }

      // 1. Verify with collegeId & canteenId
      const expectedSignature = this.signPayload({
        orderId: payload.orderId,
        token: payload.token,
        businessDate: payload.businessDate,
        total: payload.total,
        collegeId: payload.collegeId,
        canteenId: payload.canteenId,
      });

      // 2. Legacy fallback signature without collegeId & canteenId
      const legacyRaw = `${payload.orderId}:${payload.token}:${payload.businessDate}:${payload.total.toFixed(2)}`;
      const legacySignature = crypto.createHmac('sha256', QR_SIGNING_SECRET).update(legacyRaw).digest('hex');

      const matchesPrimary =
        payload.signature.length === expectedSignature.length &&
        crypto.timingSafeEqual(Buffer.from(payload.signature), Buffer.from(expectedSignature));

      const matchesLegacy =
        payload.signature.length === legacySignature.length &&
        crypto.timingSafeEqual(Buffer.from(payload.signature), Buffer.from(legacySignature));

      if (matchesPrimary || matchesLegacy) {
        return { valid: true, payload };
      } else {
        return { valid: false, error: 'SIGNATURE_VERIFICATION_FAILED' };
      }
    } catch {
      return { valid: false, error: 'MALFORMED_QR_DATA' };
    }
  }

  /**
   * Generates a Data URL image of the QR Code for display in UI
   */
  public static async generateQRDataURL(text?: string | null): Promise<string | null> {
    if (!text || typeof text !== 'string' || text.trim() === '') {
      return null;
    }
    try {
      return await QRCode.toDataURL(text, {
        errorCorrectionLevel: 'H',
        margin: 2,
        width: 300,
        color: {
          dark: '#0f172a', // Deep slate for high contrast
          light: '#ffffff',
        },
      });
    } catch (err) {
      console.error('Failed to generate QR Data URL:', err);
      return null;
    }
  }
}
