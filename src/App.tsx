import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { TenantProvider } from './context/TenantContext';
import { CartProvider } from './context/CartContext';
import { NotificationProvider } from './context/NotificationContext';
import { SidebarProvider } from './context/SidebarContext';
import { Navbar } from './components/common/Navbar';
import { DemoRoleBar } from './components/common/DemoRoleBar';
import { AdminSidebar } from './components/common/AdminSidebar';
import { StudentBottomNav } from './components/common/StudentBottomNav';
import { StudentHomePage } from './pages/student/StudentHomePage';
import { StudentProfilePage } from './pages/student/StudentProfilePage';
import { OrderTrackingPage } from './pages/student/OrderTrackingPage';
import { OrderHistoryPage } from './pages/student/OrderHistoryPage';
import { KitchenDashboard } from './pages/staff/KitchenDashboard';
import { CounterPickupScreen } from './pages/staff/CounterPickupScreen';
import { StaffInventoryScreen } from './pages/staff/StaffInventoryScreen';
import { StaffPaymentsScreen } from './pages/staff/StaffPaymentsScreen';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { MenuManagementPage } from './pages/admin/MenuManagementPage';
import { InventoryManagementPage } from './pages/admin/InventoryManagementPage';
import { OrderingRulesPage } from './pages/admin/OrderingRulesPage';
import { AuditLogsPage } from './pages/admin/AuditLogsPage';
import { UserManagementPage } from './pages/admin/UserManagementPage';
import { SettingsPage } from './pages/admin/SettingsPage';
import { TokenDisplayBoard } from './pages/staff/TokenDisplayBoard';
import { OutletAdminDashboard } from './pages/outlet/OutletAdminDashboard';
import { StaffDashboard } from './pages/staff/StaffDashboard';
import { StaffScanner } from './pages/staff/StaffScanner';
import { OutletsManagementPage } from './pages/admin/OutletsManagementPage';
import { CounterPosPage } from './pages/admin/CounterPosPage';
import { PosPrintReceiptPage } from './pages/admin/PosPrintReceiptPage';
import { LoginPage } from './pages/auth/LoginPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';
import { MagicLinkVerifyPage } from './pages/auth/MagicLinkVerifyPage';
import { api } from './api/client';
import { getRoleDashboard, handleLoginSuccess } from './utils/authRedirect';

// Re-export role helpers for application-wide consumption
export { getRoleDashboard, handleLoginSuccess };

export interface ProtectedRouteProps {
  allowedRoles: ('STUDENT' | 'STAFF' | 'MAIN_ADMIN' | 'SUB_ADMIN' | 'ADMIN' | 'OUTLET_ADMIN')[];
  children: React.ReactNode;
}

// Strict Backend-Verified Role Guard Component
export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ allowedRoles, children }) => {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  const [verificationState, setVerificationState] = useState<{
    isVerifying: boolean;
    isAuthorized: boolean;
    redirectUrl?: string;
  }>({
    isVerifying: true,
    isAuthorized: false,
  });

  // Support canonical roles and legacy aliases
  const userRoles: string[] = user ? [user.role] : [];
  if (user?.role === 'MAIN_ADMIN' || user?.role === 'ADMIN') {
    userRoles.push('MAIN_ADMIN', 'ADMIN');
  }
  if (user?.role === 'SUB_ADMIN' || user?.role === 'OUTLET_ADMIN') {
    userRoles.push('SUB_ADMIN', 'OUTLET_ADMIN');
  }

  const hasClientAccess = user ? allowedRoles.some((r) => userRoles.includes(r as any)) : false;

  useEffect(() => {
    let isSubscribed = true;

    if (isLoading) return;

    if (!user) {
      setVerificationState({
        isVerifying: false,
        isAuthorized: false,
        redirectUrl: '/login',
      });
      return;
    }

    // Preliminary client-side check: fast fail if local credentials don't match allowed roles
    if (!hasClientAccess) {
      setVerificationState({
        isVerifying: false,
        isAuthorized: false,
        redirectUrl: getRoleDashboard(user.role),
      });
      return;
    }

    // Strict backend-verified session & role validation call
    const verifyWithBackend = async () => {
      setVerificationState((prev) => ({ ...prev, isVerifying: true }));
      try {
        const response = await api.validateSession(location.pathname);
        if (!isSubscribed) return;

        // Verify that server-authenticated role is permitted for this route
        const serverRole = response.role;
        const serverRoles: string[] = serverRole ? [serverRole] : [];
        if (serverRole === 'MAIN_ADMIN' || serverRole === 'ADMIN') {
          serverRoles.push('MAIN_ADMIN', 'ADMIN');
        }
        if (serverRole === 'SUB_ADMIN' || serverRole === 'OUTLET_ADMIN') {
          serverRoles.push('SUB_ADMIN', 'OUTLET_ADMIN');
        }

        const isServerRolePermitted = allowedRoles.some((r) => serverRoles.includes(r as any));

        // If foodOutletId is returned, ensure local outlet tenant is synchronized
        const outletId = response.foodOutletId || response.FoodOutletId;
        if (outletId) {
          localStorage.setItem('tenant_canteen_id', outletId);
        }

        if (response.valid && response.allowed !== false && isServerRolePermitted) {
          setVerificationState({
            isVerifying: false,
            isAuthorized: true,
          });
        } else {
          setVerificationState({
            isVerifying: false,
            isAuthorized: false,
            redirectUrl: response.redirect || response.defaultDashboard || getRoleDashboard(serverRole),
          });
        }
      } catch (err: any) {
        if (!isSubscribed) return;
        if (err.status === 401) {
          setVerificationState({
            isVerifying: false,
            isAuthorized: false,
            redirectUrl: '/login',
          });
        } else {
          const target = err.data?.redirect || err.data?.defaultDashboard || getRoleDashboard(user.role);
          setVerificationState({
            isVerifying: false,
            isAuthorized: false,
            redirectUrl: target,
          });
        }
      }
    };

    verifyWithBackend();

    return () => {
      isSubscribed = false;
    };
  }, [user?.id, user?.role, location.pathname, isLoading, hasClientAccess]);

  if (isLoading || (user && verificationState.isVerifying)) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center bg-[#F5F8FC] space-y-3">
        <div className="w-8 h-8 border-4 border-[#0A66D6] border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-semibold text-slate-500 animate-pulse">
          Verifying security authorization...
        </p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!verificationState.isAuthorized) {
    return <Navigate to={verificationState.redirectUrl || getRoleDashboard(user.role)} replace />;
  }

  return <>{children}</>;
};

// Root Router dispatcher: dynamically redirects authenticated users to their specific role dashboard
const RootDispatcher: React.FC = () => {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center bg-[#F5F8FC]">
        <div className="w-8 h-8 border-4 border-[#0A66D6] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }
  if (user && user.role !== 'STUDENT') {
    return <Navigate to={getRoleDashboard(user.role)} replace />;
  }
  return <StudentHomePage />;
};

export const AppContent: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#F5F8FC] print:bg-white text-slate-900 flex flex-col font-sans antialiased selection:bg-[#0A66D6] selection:text-white">
      {/* Top Demo Switcher Bar */}
      <DemoRoleBar />

      {/* Main Navigation Bar */}
      <Navbar />

      {/* Global Main Admin Sidebar (Slide-Out on click) */}
      <AdminSidebar />

      {/* Main View Router */}
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<RootDispatcher />} />
          <Route path="/menu" element={<StudentHomePage viewMode="MENU" />} />
          <Route path="/profile" element={<StudentProfilePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<LoginPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/verify-magic-link" element={<MagicLinkVerifyPage />} />

          {/* Student Routes */}
          <Route
            path="/student/orders"
            element={
              <ProtectedRoute allowedRoles={['STUDENT', 'STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN']}>
                <OrderHistoryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/orders/:id"
            element={
              <ProtectedRoute allowedRoles={['STUDENT', 'STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN']}>
                <OrderTrackingPage />
              </ProtectedRoute>
            }
          />

          {/* Staff Operations Routes */}
          <Route
            path="/staff"
            element={
              <ProtectedRoute allowedRoles={['STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN']}>
                <StaffDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff/kitchen"
            element={
              <ProtectedRoute allowedRoles={['STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN']}>
                <KitchenDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff/counter"
            element={
              <ProtectedRoute allowedRoles={['STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN']}>
                <CounterPickupScreen />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff/payments"
            element={
              <ProtectedRoute allowedRoles={['STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN']}>
                <StaffPaymentsScreen />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff/inventory"
            element={
              <ProtectedRoute allowedRoles={['STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN']}>
                <StaffInventoryScreen />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff/pos"
            element={
              <ProtectedRoute allowedRoles={['STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN']}>
                <CounterPosPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff/pos/receipt"
            element={
              <ProtectedRoute allowedRoles={['STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN']}>
                <PosPrintReceiptPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff/pos/receipt/:orderId"
            element={
              <ProtectedRoute allowedRoles={['STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN']}>
                <PosPrintReceiptPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff/scanner"
            element={
              <ProtectedRoute allowedRoles={['STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN']}>
                <StaffScanner />
              </ProtectedRoute>
            }
          />

          {/* Public TV Kiosk Token Calling Board */}
          <Route path="/counter/display" element={<TokenDisplayBoard />} />

          {/* Sub Admin / Outlet Admin Dashboard */}
          <Route
            path="/outlet-admin"
            element={
              <ProtectedRoute allowedRoles={['SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN']}>
                <OutletAdminDashboard />
              </ProtectedRoute>
            }
          />

          {/* Main Admin Dashboard & Portals */}
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['MAIN_ADMIN', 'ADMIN']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/dashboard"
            element={<Navigate to="/admin" replace />}
          />
          <Route
            path="/admin/outlets"
            element={
              <ProtectedRoute allowedRoles={['MAIN_ADMIN', 'ADMIN']}>
                <OutletsManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/pos"
            element={
              <ProtectedRoute allowedRoles={['MAIN_ADMIN', 'ADMIN']}>
                <CounterPosPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/pos/receipt"
            element={
              <ProtectedRoute allowedRoles={['MAIN_ADMIN', 'ADMIN']}>
                <PosPrintReceiptPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/pos/receipt/:orderId"
            element={
              <ProtectedRoute allowedRoles={['MAIN_ADMIN', 'ADMIN']}>
                <PosPrintReceiptPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/users"
            element={
              <ProtectedRoute allowedRoles={['MAIN_ADMIN', 'ADMIN']}>
                <UserManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/settings"
            element={
              <ProtectedRoute allowedRoles={['MAIN_ADMIN', 'ADMIN']}>
                <SettingsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/menu"
            element={
              <ProtectedRoute allowedRoles={['MAIN_ADMIN', 'ADMIN']}>
                <MenuManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/inventory"
            element={
              <ProtectedRoute allowedRoles={['MAIN_ADMIN', 'ADMIN']}>
                <InventoryManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/rules"
            element={
              <ProtectedRoute allowedRoles={['MAIN_ADMIN', 'ADMIN']}>
                <OrderingRulesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/audit-logs"
            element={
              <ProtectedRoute allowedRoles={['MAIN_ADMIN', 'ADMIN']}>
                <AuditLogsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/security"
            element={
              <ProtectedRoute allowedRoles={['MAIN_ADMIN', 'ADMIN']}>
                <AuditLogsPage />
              </ProtectedRoute>
            }
          />

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      {/* Footer */}
      <footer className="print:hidden bg-white border-t border-[#E2EAF4] py-6 pb-20 md:pb-6 text-center text-xs text-slate-400">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>College of Engineering Trikaripur · Canteen Ordering Platform</span>
          <span className="font-mono text-[11px]">Server Timezone: Asia/Kolkata (IST)</span>
        </div>
      </footer>

      {/* Mobile Student Bottom Navigation Bar */}
      <StudentBottomNav />
    </div>
  );
};

export default function App() {
  return (
    <Router>
      <AuthProvider>
        <TenantProvider>
          <CartProvider>
            <NotificationProvider>
              <SidebarProvider>
                <AppContent />
              </SidebarProvider>
            </NotificationProvider>
          </CartProvider>
        </TenantProvider>
      </AuthProvider>
    </Router>
  );
}
