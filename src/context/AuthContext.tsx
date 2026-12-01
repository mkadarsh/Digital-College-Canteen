import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { User, UserRole, AuthConfig } from '../types';
import { api } from '../api/client';
import { signInWithGoogle, firebaseSignOut, syncUserProfileToFirestore, auth, onAuthStateChanged } from '../lib/firebase';


interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isEmailVerified: boolean;
  authConfig: AuthConfig | null;
  loginWithGoogle: () => Promise<User>;
  staffLogin: (email: string, pass: string) => Promise<User>;
  registerStudent: (payload: {
    name: string;
    email: string;
    studentNumber?: string;
    department?: string;
    year?: string;
    phone?: string;
  }) => Promise<{ success: boolean; message: string; email: string; verificationToken?: string }>;
  verifyEmail: (token: string) => Promise<{
    success: boolean;
    message: string;
    user: User;
    college?: any;
    hasMultipleCanteens?: boolean;
    needsCanteenSelection?: boolean;
    availableCanteens?: any[];
  }>;
  resendVerification: (email: string) => Promise<{ success: boolean; message: string; verificationToken?: string }>;
  requestMagicLink: (email: string) => Promise<{ success: boolean; message: string; magicLinkToken?: string }>;
  verifyMagicLink: (token: string) => Promise<{ success: boolean; message: string; user: User }>;
  logout: () => Promise<void>;
  switchRole: (
    roleOrParams:
      | UserRole
      | string
      | { role?: string; email?: string; personaId?: string; outletId?: string; outletCode?: string }
  ) => Promise<User | null>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function readStoredAuthToken(): string | null {
  const raw = localStorage.getItem('canteen_auth_token');
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') {
    localStorage.removeItem('canteen_auth_token');
    return null;
  }
  return trimmed;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(() => readStoredAuthToken());
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);

  const fetchAuthConfig = useCallback(async () => {
    try {
      const res = await api.getAuthConfig();
      if (res.success && res.data) {
        setAuthConfig(res.data);
      }
    } catch {
      // Fallback auth configuration
      setAuthConfig({
        canteenName: 'Campus Food Hub',
        allowedDomains: ['cetkr.ac.in', 'student.cetkr.ac.in', 'college.edu', 'canteen.demo'],
        verificationExpiryMinutes: 60,
        magicLinkExpiryMinutes: 15,
        sessionDurationDays: 14,
      });
    }
  }, []);

  const isRecoveringRef = React.useRef(false);

  const tryRestoreFromFirebase = useCallback(async (fbUser: typeof auth.currentUser): Promise<boolean> => {
    if (!fbUser || isRecoveringRef.current) return false;
    isRecoveringRef.current = true;
    try {
      const res = await api.firebaseLogin({
        firebaseUid: fbUser.uid,
        email: fbUser.email || '',
        name: fbUser.displayName || '',
        emailVerified: fbUser.emailVerified,
      });
      if (res.sessionToken || res.token) {
        const activeToken = res.sessionToken || res.token || '';
        localStorage.setItem('canteen_auth_token', activeToken);
        setToken(activeToken);
      }
      setUser(res.user);
      return true;
    } catch (e) {
      console.warn('Auto Firebase session restore warning:', e);
      return false;
    } finally {
      isRecoveringRef.current = false;
    }
  }, []);

  const fetchCurrentUser = useCallback(async () => {
    setIsLoading(true);
    try {
      // 1. First try to authenticate with existing server session cookie or JWT
      const res = await api.getMe();
      if (res.success && res.user) {
        setUser(res.user);
        if (res.sessionToken) {
          localStorage.setItem('canteen_auth_token', res.sessionToken);
          setToken(res.sessionToken);
        }
      }
    } catch {
      // 2. If server session is invalid/expired, try restoring from active Firebase Auth user if signed in
      localStorage.removeItem('canteen_auth_token');
      setToken(null);
      const restored = await tryRestoreFromFirebase(auth.currentUser);
      if (!restored) {
        setUser(null);
      }
    } finally {
      setIsLoading(false);
    }
  }, [tryRestoreFromFirebase]);

  useEffect(() => {
    fetchAuthConfig();
    fetchCurrentUser();

    // Listen to Firebase Auth state changes
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser && !localStorage.getItem('canteen_auth_token')) {
        await tryRestoreFromFirebase(fbUser);
      }
    });

    // Listen to 401 auth-expired events from API client so stale sessions never loop errors
    const handleAuthExpired = async () => {
      localStorage.removeItem('canteen_auth_token');
      setToken(null);
      const restored = await tryRestoreFromFirebase(auth.currentUser);
      if (!restored) {
        setUser(null);
      }
    };

    window.addEventListener('canteen:auth-expired', handleAuthExpired);

    return () => {
      unsubscribe();
      window.removeEventListener('canteen:auth-expired', handleAuthExpired);
    };
  }, [fetchAuthConfig, fetchCurrentUser, tryRestoreFromFirebase]);


  const refreshUser = async () => {
    try {
      const res = await api.getMe();
      if (res.success && res.user) {
        setUser(res.user);
        if (res.sessionToken) {
          localStorage.setItem('canteen_auth_token', res.sessionToken);
          setToken(res.sessionToken);
        }
      }
    } catch {
      localStorage.removeItem('canteen_auth_token');
      setToken(null);
      setUser(null);
    }
  };

  const staffLogin = async (email: string, pass: string): Promise<User> => {
    const res = await api.staffLogin(email, pass);
    if (res.token || res.sessionToken) {
      const activeToken = res.sessionToken || res.token || '';
      localStorage.setItem('canteen_auth_token', activeToken);
      setToken(activeToken);
    }
    setUser(res.user);
    return res.user;
  };

  const registerStudent = async (payload: {
    name: string;
    email: string;
    studentNumber?: string;
    department?: string;
    year?: string;
    phone?: string;
  }) => {
    return await api.registerStudent(payload);
  };

  const verifyEmail = async (verificationToken: string) => {
    const res = await api.verifyEmail(verificationToken);
    if (res.sessionToken || res.token) {
      const activeToken = res.sessionToken || res.token || '';
      localStorage.setItem('canteen_auth_token', activeToken);
      setToken(activeToken);
    }
    setUser(res.user);
    return res;
  };

  const resendVerification = async (email: string) => {
    return await api.resendVerification(email);
  };

  const requestMagicLink = async (email: string) => {
    return await api.requestMagicLink(email);
  };

  const verifyMagicLink = async (magicToken: string) => {
    const res = await api.verifyMagicLink(magicToken);
    if (res.sessionToken || res.token) {
      const activeToken = res.sessionToken || res.token || '';
      localStorage.setItem('canteen_auth_token', activeToken);
      setToken(activeToken);
    }
    setUser(res.user);
    return res;
  };

  const loginWithGoogle = async (): Promise<User> => {
    setIsLoading(true);
    try {
      const fbUser = await signInWithGoogle();
      const res = await api.firebaseLogin({
        firebaseUid: fbUser.uid,
        email: fbUser.email || '',
        name: fbUser.displayName || '',
        emailVerified: fbUser.emailVerified,
      });

      if (res.sessionToken || res.token) {
        const activeToken = res.sessionToken || res.token || '';
        localStorage.setItem('canteen_auth_token', activeToken);
        setToken(activeToken);
      }
      setUser(res.user);

      if (res.user) {
        syncUserProfileToFirestore({
          id: fbUser.uid,
          email: fbUser.email || res.user.email,
          name: res.user.name,
          role: res.user.role,
          collegeId: res.user.collegeId,
          foodOutletId: res.user.foodOutletId,
          emailVerified: fbUser.emailVerified,
        }).catch((e) => console.warn('Firestore profile sync warning:', e));
      }

      return res.user;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // Ignore network failure on logout
    }
    try {
      await firebaseSignOut();
    } catch {
      // Ignore firebase signout failure
    }
    localStorage.removeItem('canteen_auth_token');
    setToken(null);
    setUser(null);
  };

  const switchRole = async (
    roleOrParams:
      | UserRole
      | string
      | { role?: string; email?: string; personaId?: string; outletId?: string; outletCode?: string }
  ): Promise<User | null> => {
    setIsLoading(true);
    try {
      const res = await api.demoSwitch(roleOrParams as any);
      const activeToken = (res.sessionToken || res.token || '').trim();
      if (activeToken) {
        localStorage.setItem('canteen_auth_token', activeToken);
        setToken(activeToken);
      }
      setUser(res.user);

      const targetOutlet = res.user?.foodOutletId || res.user?.canteenId;
      if (targetOutlet) {
        localStorage.setItem('tenant_canteen_id', targetOutlet);
      }
      return res.user || null;
    } catch (err) {
      console.error('Demo switch failed:', err);
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        isAuthenticated: Boolean(user),
        isEmailVerified: Boolean(user?.emailVerified),
        authConfig,
        loginWithGoogle,
        staffLogin,
        registerStudent,
        verifyEmail,
        resendVerification,
        requestMagicLink,
        verifyMagicLink,
        logout,
        switchRole,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );

};

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
