import { NavigateFunction } from 'react-router-dom';

/**
 * Returns the destination dashboard path for a given user role.
 * - MAIN_ADMIN / ADMIN -> '/admin'
 * - SUB_ADMIN / OUTLET_ADMIN -> '/outlet-admin'
 * - STAFF -> '/staff'
 * - STUDENT (or other) -> '/'
 */
export const getRoleDashboard = (role?: string): string => {
  if (!role) return '/';
  const normalized = role.toUpperCase();
  if (normalized === 'MAIN_ADMIN' || normalized === 'ADMIN') return '/admin';
  if (normalized === 'SUB_ADMIN' || normalized === 'OUTLET_ADMIN') return '/outlet-admin';
  if (normalized === 'STAFF') return '/staff';
  return '/';
};

/**
 * Login success handler that dynamically redirects authenticated users
 * to their specific dashboard (/admin, /outlet-admin, /staff) rather than the default student view.
 *
 * @param user The authenticated user object or role container
 * @param navigate React Router navigate function
 * @param fallbackRoute Optional specific route override (e.g. from location state)
 * @returns The destination path redirected to
 */
export const handleLoginSuccess = (
  user: { role?: string } | null | undefined,
  navigate: NavigateFunction | ((path: string, options?: { replace?: boolean; state?: any }) => void),
  fallbackRoute?: string
): string => {
  // If a specific return route was requested and is not the login or student default for privileged roles
  const defaultDashboard = getRoleDashboard(user?.role);
  let target = defaultDashboard;

  if (fallbackRoute && fallbackRoute !== '/login' && fallbackRoute !== '/register') {
    // If student, fallbackRoute is fine; if staff/admin, ensure fallback is not sending them to unprivileged student page unless explicit
    if (user?.role === 'STUDENT' || user?.role === undefined) {
      target = fallbackRoute;
    } else {
      // For staff/admin, prefer their dashboard unless fallback was an admin/staff path
      if (
        (fallbackRoute.startsWith('/admin') && (user?.role === 'MAIN_ADMIN' || user?.role === 'ADMIN')) ||
        (fallbackRoute.startsWith('/outlet-admin') && ['SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN'].includes(user?.role)) ||
        (fallbackRoute.startsWith('/staff') && ['STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN'].includes(user?.role))
      ) {
        target = fallbackRoute;
      } else {
        target = defaultDashboard;
      }
    }
  }

  navigate(target, { replace: true });
  return target;
};
