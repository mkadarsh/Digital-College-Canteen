import { db } from '../database/db';
import { Payment, PaymentMethod, PaymentStatus, UserRole } from '../types';
import { TimeService } from './timeService';

export interface CreatePaymentIntentParams {
  orderId: string;
  collegeId?: string;
  canteenId?: string;
  amount: number;
  currency?: string;
  method?: PaymentMethod;
  expiresInMinutes?: number;
  businessDate?: string;
}

/**
 * Generate a canteen-scoped payment reference according to the standard:
 * PAY-${canteenCode}-${YYYYMMDD}-${sequenceNumber}
 * Example: PAY-MAIN-20260830-000123
 */
export function generatePaymentReference(
  collegeId?: string,
  canteenId?: string,
  businessDate?: string
): string {
  const effectiveCollegeId = collegeId || db.colleges[0]?.id || 'col_sngce';
  const effectiveCanteenId = canteenId || db.canteens[0]?.id || 'can_main';
  const canteen = db.canteens.find((c) => c.id === effectiveCanteenId);
  const canteenCode = (canteen?.code || 'MAIN').toUpperCase();
  const settings = db.getCanteenSettings(effectiveCanteenId);
  const tz = settings?.timezone || 'Asia/Kolkata';
  const bDate = businessDate || TimeService.getBusinessDate(TimeService.getCurrentDate(), tz);
  const dateDigits = bDate.replace(/-/g, ''); // e.g. '20260830'

  if (!db.dailyPaymentCounters) {
    db.dailyPaymentCounters = [];
  }

  let counter = db.dailyPaymentCounters.find(
    (c) => c.canteenId === effectiveCanteenId && (c.businessDate === bDate || c.businessDate === dateDigits)
  );

  if (!counter) {
    // Count existing payments in this canteen with this date prefix
    const existingCount = db.payments.filter(
      (p) => p.canteenId === effectiveCanteenId && p.transactionRef?.includes(`PAY-${canteenCode}-${dateDigits}`)
    ).length;

    counter = {
      id: `pay_cnt_${effectiveCanteenId}_${dateDigits}`,
      collegeId: effectiveCollegeId,
      canteenId: effectiveCanteenId,
      businessDate: dateDigits,
      currentSequence: existingCount,
    };
    db.dailyPaymentCounters.push(counter);
  }

  counter.currentSequence += 1;
  const seqStr = String(counter.currentSequence).padStart(6, '0');
  return `PAY-${canteenCode}-${dateDigits}-${seqStr}`;
}

export interface IPaymentGateway {
  createIntent(params: CreatePaymentIntentParams): Promise<{
    intentId: string;
    clientSecret: string;
    amount: number;
    paymentId: string;
    transactionRef: string;
    collegeId: string;
    canteenId: string;
    orderId: string;
  }>;
  processPayment(intentId: string, shouldSimulateFailure?: boolean): Promise<{ success: boolean; transactionRef: string; error?: string }>;
}

export class MockPaymentGateway implements IPaymentGateway {
  public async createIntent(params: CreatePaymentIntentParams): Promise<{
    intentId: string;
    clientSecret: string;
    amount: number;
    paymentId: string;
    transactionRef: string;
    collegeId: string;
    canteenId: string;
    orderId: string;
  }> {
    const isCounter = params.method === 'COUNTER';
    const targetCollegeId = params.collegeId || db.colleges[0]?.id || 'col_sngce';
    const targetCanteenId = params.canteenId || db.canteens[0]?.id || 'can_main';

    const intentId = isCounter
      ? `pi_counter_${params.orderId}_${Date.now()}`
      : `pi_online_${Date.now()}_${Math.random().toString(36).substr(2, 8)}`;
    const clientSecret = `cs_sec_${Math.random().toString(36).substr(2, 12)}`;
    const now = new Date();
    const expiryMinutes = params.expiresInMinutes || (db.systemSettings.paymentReservationExpiryMinutes || 10);
    const expiresAt = new Date(now.getTime() + expiryMinutes * 60 * 1000).toISOString();
    const paymentId = `pay_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;

    const transactionRef = isCounter
      ? generatePaymentReference(targetCollegeId, targetCanteenId, params.businessDate)
      : `TXN-ONL-${(db.canteens.find((c) => c.id === targetCanteenId)?.code || 'MAIN').toUpperCase()}-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(100000 + Math.random() * 900000)}`;

    const payment: Payment = {
      id: paymentId,
      collegeId: targetCollegeId,
      canteenId: targetCanteenId,
      orderId: params.orderId,
      paymentIntentId: intentId,
      amount: params.amount,
      currency: params.currency || 'INR',
      method: params.method || 'COUNTER',
      status: 'PENDING',
      transactionRef,
      expiresAt: isCounter ? expiresAt : undefined,
      createdAt: now.toISOString(),
    };

    db.payments.unshift(payment);
    await db.save();

    return {
      intentId,
      clientSecret,
      amount: params.amount,
      paymentId,
      transactionRef,
      collegeId: targetCollegeId,
      canteenId: targetCanteenId,
      orderId: params.orderId,
    };
  }

  public async processPayment(
    intentId: string,
    shouldSimulateFailure: boolean = false
  ): Promise<{ success: boolean; transactionRef: string; error?: string }> {
    return db.runInTransaction(async () => {
      const payment = db.payments.find((p) => p.paymentIntentId === intentId);
      if (!payment) {
        return { success: false, transactionRef: '', error: 'PAYMENT_INTENT_NOT_FOUND' };
      }

      if (shouldSimulateFailure) {
        payment.status = 'FAILED';
        payment.errorMessage = 'Bank simulation: Payment declined or user cancelled transaction.';
        return { success: false, transactionRef: '', error: payment.errorMessage };
      }

      const txRef = payment.transactionRef || `TXN_ONL_${Date.now().toString(36).toUpperCase()}_${Math.floor(1000 + Math.random() * 9000)}`;
      payment.status = 'SUCCESS';
      payment.transactionRef = txRef;
      payment.paidAt = new Date().toISOString();

      return {
        success: true,
        transactionRef: txRef,
      };
    });
  }
}

export const paymentGateway: IPaymentGateway = new MockPaymentGateway();

