import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  setDoc,
  getDoc,
  getDocs,
  collection,
  query,
  where,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize Firebase
export const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// CRITICAL: The app will break without specifying firestoreDatabaseId
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export { onAuthStateChanged };
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

// Enum for operation types conforming to Firebase skill
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Validate connection to Firestore on initialization as requested by skill
export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    console.log('Firestore connection verified successfully.');
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    } else {
      // In early setup, document might not exist yet which is still a valid reachable connection
      console.log('Firestore connection reachable (test doc absent).');
      return true;
    }
    return false;
  }
}

// Call test connection on startup
testConnection().catch((err) => {
  console.warn('Initial Firestore test connection warning:', err);
});

// Helper for Google Sign-in with Firebase
export async function signInWithGoogle() {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error) {
    console.error('Google Sign In error:', error);
    throw error;
  }
}

export async function firebaseSignOut() {
  return signOut(auth);
}

function normalizeFirestoreOrderStatus(status?: string): 'PENDING' | 'CONFIRMED' | 'PREPARING' | 'READY' | 'COLLECTED' | 'CANCELLED' {
  const s = String(status || '').toUpperCase();
  if (s === 'PAYMENT_PENDING' || s === 'PENDING') return 'PENDING';
  if (s === 'PLACED' || s === 'CONFIRMED') return 'CONFIRMED';
  if (s === 'PREPARING') return 'PREPARING';
  if (s === 'READY_FOR_PICKUP' || s === 'READY') return 'READY';
  if (s === 'CLAIMED' || s === 'COLLECTED') return 'COLLECTED';
  if (s === 'CANCELLED' || s === 'EXPIRED') return 'CANCELLED';
  return 'CONFIRMED';
}

function normalizeFirestorePaymentMethod(method?: string): 'CASH' | 'COUNTER_CASH' | 'COUNTER_UPI' | 'ONLINE_UPI' | 'WALLET' {
  const m = String(method || '').toUpperCase();
  if (m === 'CASH') return 'CASH';
  if (m === 'COUNTER' || m === 'COUNTER_CASH') return 'COUNTER_CASH';
  if (m === 'COUNTER_UPI') return 'COUNTER_UPI';
  if (m === 'WALLET') return 'WALLET';
  return 'ONLINE_UPI';
}

function normalizeFirestoreOutletType(type?: string): 'CANTEEN' | 'KIOSK' | 'CAFETERIA' | 'MESS' {
  const t = String(type || '').toUpperCase();
  if (t.includes('KIOSK')) return 'KIOSK';
  if (t.includes('CAFETERIA') || t.includes('CAFE')) return 'CAFETERIA';
  if (t.includes('MESS')) return 'MESS';
  return 'CANTEEN';
}

// Helper to sync user profile into Firestore (only when signed in via Firebase Auth)
export async function syncUserProfileToFirestore(userPayload: {
  id: string;
  email: string;
  name: string;
  role: string;
  collegeId?: string;
  foodOutletId?: string | null;
  emailVerified?: boolean;
}) {
  const fbUser = auth.currentUser;
  if (!fbUser) return;

  const isFirebaseAdmin = fbUser.email === 'adarshmk199@gmail.com' && fbUser.emailVerified;
  const targetRole = ['STUDENT', 'STAFF', 'SUB_ADMIN', 'MAIN_ADMIN'].includes(userPayload.role)
    ? userPayload.role
    : 'STUDENT';

  // Non-admin Firebase users may only write their own STUDENT profile matching request.auth.uid & token.email
  if (!isFirebaseAdmin && targetRole !== 'STUDENT') return;

  const targetId = fbUser.uid;
  const path = `users/${targetId}`;
  try {
    const docPayload: Record<string, any> = {
      id: targetId,
      email: (fbUser.email || userPayload.email || '').slice(0, 256),
      name: (userPayload.name || fbUser.displayName || 'Campus User').slice(0, 128),
      role: isFirebaseAdmin ? targetRole : 'STUDENT',
      collegeId: (userPayload.collegeId || 'col_cetkr').slice(0, 64),
      emailVerified: Boolean(fbUser.emailVerified ?? userPayload.emailVerified),
      updatedAt: new Date().toISOString(),
    };
    if (userPayload.foodOutletId) {
      docPayload.foodOutletId = String(userPayload.foodOutletId).slice(0, 64);
    }

    await setDoc(doc(db, 'users', targetId), docPayload, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// Helper to sync food outlet to Firestore (only when verified Firebase Admin is signed in)
export async function syncOutletToFirestore(outlet: {
  id: string;
  name: string;
  code: string;
  type: string;
  status: string;
  location?: string;
  openingTime?: string;
  closingTime?: string;
  lunchCutoffTime?: string;
  collegeId?: string;
  assignedSubAdminId?: string;
}) {
  const fbUser = auth.currentUser;
  if (!fbUser || fbUser.email !== 'adarshmk199@gmail.com' || !fbUser.emailVerified) {
    return;
  }

  const path = `outlets/${outlet.id}`;
  try {
    await setDoc(
      doc(db, 'outlets', outlet.id),
      {
        id: outlet.id.slice(0, 64),
        name: outlet.name.slice(0, 128),
        code: (outlet.code || 'OUT').slice(0, 32),
        type: normalizeFirestoreOutletType(outlet.type),
        status: ['ACTIVE', 'INACTIVE', 'MAINTENANCE'].includes(outlet.status) ? outlet.status : 'ACTIVE',
        location: (outlet.location || '').slice(0, 256),
        openingTime: (outlet.openingTime || '08:30').slice(0, 16),
        closingTime: (outlet.closingTime || '17:30').slice(0, 16),
        lunchCutoffTime: (outlet.lunchCutoffTime || '10:30').slice(0, 16),
        collegeId: (outlet.collegeId || 'col_cetkr').slice(0, 64),
        assignedSubAdminId: (outlet.assignedSubAdminId || '').slice(0, 128),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// Helper to sync order to Firestore (only when user is signed in via Firebase Auth)
export async function syncOrderToFirestore(orderData: {
  id: string;
  orderNumber: string;
  userId?: string | null;
  userEmail?: string;
  customerName?: string;
  rollNumber?: string;
  orderSource?: 'ONLINE_APP' | 'COUNTER_POS';
  outletId: string;
  totalAmount: number;
  status: string;
  paymentStatus: string;
  paymentMethod?: string;
  tokenCode?: string;
}) {
  const fbUser = auth.currentUser;
  if (!fbUser) return;

  const path = `orders/${orderData.id}`;
  const normalizedStatus = normalizeFirestoreOrderStatus(orderData.status);
  const normalizedPaymentStatus = ['PENDING', 'SUCCESS', 'FAILED', 'REFUNDED'].includes(
    String(orderData.paymentStatus || '').toUpperCase()
  )
    ? String(orderData.paymentStatus).toUpperCase()
    : 'PENDING';
  const orderSource = orderData.orderSource === 'COUNTER_POS' ? 'COUNTER_POS' : 'ONLINE_APP';

  try {
    const payload: Record<string, any> = {
      id: orderData.id.slice(0, 64),
      orderNumber: (orderData.orderNumber || orderData.id).slice(0, 64),
      userId: orderSource === 'COUNTER_POS' && !orderData.userId ? null : fbUser.uid,
      orderSource,
      outletId: (orderData.outletId || 'can_main').slice(0, 64),
      totalAmount: Number.isFinite(Number(orderData.totalAmount)) ? Math.max(0, Number(orderData.totalAmount)) : 0,
      status: normalizedStatus,
      paymentStatus: normalizedPaymentStatus,
      paymentMethod: normalizeFirestorePaymentMethod(orderData.paymentMethod),
      tokenCode: (orderData.tokenCode || '').slice(0, 64),
      updatedAt: new Date().toISOString(),
    };

    if (orderData.userId !== null && (fbUser.email || orderData.userEmail)) {
      payload.userEmail = (fbUser.email || orderData.userEmail || '').slice(0, 256);
    }
    if (orderData.customerName) {
      payload.customerName = orderData.customerName.slice(0, 128);
    }
    if (orderData.rollNumber) {
      payload.rollNumber = orderData.rollNumber.slice(0, 64);
    }

    await setDoc(doc(db, 'orders', orderData.id), payload, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// Live listener for food outlets
export function subscribeOutletsFromFirestore(
  onUpdate: (outlets: any[]) => void,
  onError?: (err: unknown) => void
) {
  const path = 'outlets';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      onUpdate(items);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

// Live listener for user orders
export function subscribeUserOrdersFromFirestore(
  userId: string,
  onUpdate: (orders: any[]) => void,
  onError?: (err: unknown) => void
) {
  const path = 'orders';
  const q = query(collection(db, path), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      onUpdate(items);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

