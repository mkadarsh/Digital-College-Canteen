import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { AdminNavTabs } from '../../components/common/AdminNavTabs';
import {
  PermissionDefinition,
  PermissionKey,
  PermissionOverrides,
  User,
  UserRole,
} from '../../types';
import {
  Users,
  UserPlus,
  Shield,
  ShieldCheck,
  ChefHat,
  GraduationCap,
  Search,
  CheckCircle2,
  XCircle,
  KeyRound,
  Edit2,
  Power,
  RefreshCw,
  AlertTriangle,
  Lock,
  UserX,
  Sliders,
  MonitorSmartphone,
  LogOut,
  RotateCcw,
  Store,
  Activity,
} from 'lucide-react';

type CanonicalRole = 'MAIN_ADMIN' | 'SUB_ADMIN' | 'STAFF' | 'STUDENT';
type RoleFilterType = 'ALL' | 'MAIN_ADMIN' | 'SUB_ADMIN' | 'STAFF' | 'STUDENT' | 'INACTIVE';
type ActiveTabType = 'users' | 'matrix' | 'sessions';

interface OutletOption {
  id: string;
  name: string;
  code: string;
  type: string;
  isOpen: boolean;
}

interface AccessControlMatrixData {
  permissions: PermissionDefinition[];
  roleDefaults: Record<CanonicalRole, PermissionKey[]>;
  roleMetadata: Record<CanonicalRole, { label: string; scopeSummary: string; description: string }>;
  outlets: OutletOption[];
  summary: {
    totalUsers: number;
    activeSessionsTotal: number;
    customOverrideUsersCount: number;
    roleCounts: Record<CanonicalRole, number>;
  };
}

interface SecuritySessionItem {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userRole: UserRole;
  outletName: string;
  ipAddress: string;
  userAgent: string;
  createdAt: string;
  expiresAt: string;
  lastActiveAt?: string;
}

interface SecurityOverviewData {
  activeSessions: SecuritySessionItem[];
  recentLogins: any[];
  failedLogins: any[];
  passwordResets: any[];
}

function normalizeRoleClient(role?: UserRole | string): CanonicalRole {
  const upper = String(role || 'STUDENT').toUpperCase();
  if (upper === 'MAIN_ADMIN' || upper === 'ADMIN') return 'MAIN_ADMIN';
  if (upper === 'SUB_ADMIN' || upper === 'OUTLET_ADMIN') return 'SUB_ADMIN';
  if (upper === 'STAFF') return 'STAFF';
  return 'STUDENT';
}

function isPermAllowedForRole(def: PermissionDefinition, role: CanonicalRole): boolean {
  if (role === 'MAIN_ADMIN') return true;
  if (def.mainAdminOnly) return false;
  if (role === 'STUDENT') return Boolean(def.studentAllowed);
  return true;
}

const CATEGORY_LABELS: Record<PermissionDefinition['category'], string> = {
  ORDERING: 'Campus Ordering',
  OPERATIONS: 'Kitchen & Counter Operations',
  MANAGEMENT: 'Outlet & Catalog Management',
  GOVERNANCE: 'College Governance & RBAC',
};

export const UserManagementPage: React.FC = () => {
  const { user: currentUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [users, setUsers] = useState<User[]>([]);
  const [accessControl, setAccessControl] = useState<AccessControlMatrixData | null>(null);
  const [securityData, setSecurityData] = useState<SecurityOverviewData | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [outletFilter, setOutletFilter] = useState<string>('ALL');
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Sync active tab and role filter with URL search params
  const tabParam = searchParams.get('tab');
  const activeTab: ActiveTabType =
    tabParam === 'matrix' || tabParam === 'sessions' ? tabParam : 'users';

  const roleParam = searchParams.get('role');
  const roleFilter: RoleFilterType =
    roleParam === 'MAIN_ADMIN' ||
    roleParam === 'SUB_ADMIN' ||
    roleParam === 'STAFF' ||
    roleParam === 'STUDENT' ||
    roleParam === 'INACTIVE'
      ? roleParam
      : 'ALL';

  const setActiveTab = (tab: ActiveTabType) => {
    const next = new URLSearchParams(searchParams);
    if (tab === 'users') {
      next.delete('tab');
    } else {
      next.set('tab', tab);
    }
    setSearchParams(next, { replace: true });
  };

  const setRoleFilter = (role: RoleFilterType) => {
    const next = new URLSearchParams(searchParams);
    next.delete('tab');
    if (role === 'ALL') {
      next.delete('role');
    } else {
      next.set('role', role);
    }
    setSearchParams(next, { replace: true });
  };

  // Modals state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [permissionsUser, setPermissionsUser] = useState<User | null>(null);
  const [resetPasswordUser, setResetPasswordUser] = useState<User | null>(null);

  // Add User Form State
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<CanonicalRole>('STAFF');
  const [newUserOutletId, setNewUserOutletId] = useState('');
  const [newUserDepartment, setNewUserDepartment] = useState('Kitchen & Dining');
  const [newUserPhone, setNewUserPhone] = useState('');
  const [newUserStudentId, setNewUserStudentId] = useState('');
  const [isSubmittingAdd, setIsSubmittingAdd] = useState(false);

  // Edit User Form State
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState<CanonicalRole>('STAFF');
  const [editOutletId, setEditOutletId] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editStudentId, setEditStudentId] = useState('');
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);

  // Permissions Override Modal State
  const [permRole, setPermRole] = useState<CanonicalRole>('STAFF');
  const [permOutletId, setPermOutletId] = useState('');
  const [permOverrides, setPermOverrides] = useState<PermissionOverrides>({ granted: [], revoked: [] });
  const [isSubmittingPerms, setIsSubmittingPerms] = useState(false);

  // Password Reset Form State
  const [newPassword, setNewPassword] = useState('');
  const [isSubmittingPassword, setIsSubmittingPassword] = useState(false);

  const showNotification = useCallback((msg: string, isError = false) => {
    if (isError) {
      setErrorMessage(msg);
      setTimeout(() => setErrorMessage(null), 5000);
    } else {
      setSuccessMessage(msg);
      setTimeout(() => setSuccessMessage(null), 4500);
    }
  }, []);

  const fetchAllData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [usersRes, matrixRes, secRes] = await Promise.all([
        api.getAdminUsers(),
        api.getAccessControlMatrix(),
        api.getAdminSecurity(),
      ]);

      if (usersRes.success && usersRes.data) {
        setUsers(usersRes.data);
      }
      if (matrixRes.success && matrixRes.data) {
        setAccessControl(matrixRes.data);
        if (!newUserOutletId && matrixRes.data.outlets.length > 0) {
          setNewUserOutletId(matrixRes.data.outlets[0].id);
        }
      }
      if (secRes.success && secRes.data) {
        setSecurityData(secRes.data);
      }
    } catch (err: any) {
      showNotification(err.message || 'Failed to load access control directory.', true);
    } finally {
      setIsLoading(false);
    }
  }, [newUserOutletId, showNotification]);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  const handleToggleActive = async (user: User) => {
    if (currentUser?.id === user.id) {
      showNotification('You cannot deactivate your own active administrator account.', true);
      return;
    }
    setActionLoadingId(user.id);
    try {
      const res = await api.toggleUserActive(user.id);
      if (res.success) {
        showNotification(res.message || `User ${user.name} status updated.`);
        await fetchAllData();
      }
    } catch (err: any) {
      showNotification(err.message || 'Failed to toggle account status.', true);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRevokeAllUserSessions = async (user: User) => {
    setActionLoadingId(`revoke_${user.id}`);
    try {
      const res = await api.revokeUserSessions(user.id);
      if (res.success) {
        showNotification(res.message || `Sessions updated for ${user.name}.`);
        await fetchAllData();
      }
    } catch (err: any) {
      showNotification(err.message || 'Failed to revoke sessions.', true);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRevokeSingleSession = async (sessionId: string) => {
    setActionLoadingId(sessionId);
    try {
      const res = await api.adminRevokeSession(sessionId);
      if (res.success) {
        showNotification(res.message || 'Session revoked successfully.');
        await fetchAllData();
      }
    } catch (err: any) {
      showNotification(err.message || 'Failed to revoke session.', true);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserName.trim() || !newUserEmail.trim()) {
      showNotification('Name and email are required.', true);
      return;
    }

    if ((newUserRole === 'SUB_ADMIN' || newUserRole === 'STAFF') && !newUserOutletId) {
      showNotification(`Please assign a CETKR food outlet for ${newUserRole} accounts.`, true);
      return;
    }

    if (newUserRole !== 'STUDENT' && (!newUserPassword || newUserPassword.length < 4)) {
      showNotification('Staff and Admin passwords must be at least 4 characters long.', true);
      return;
    }

    setIsSubmittingAdd(true);
    try {
      const payload: any = {
        name: newUserName.trim(),
        email: newUserEmail.trim().toLowerCase(),
        role: newUserRole,
        department: newUserDepartment.trim(),
        phone: newUserPhone.trim(),
      };

      if (newUserRole === 'SUB_ADMIN' || newUserRole === 'STAFF') {
        payload.foodOutletId = newUserOutletId;
      }

      if (newUserRole === 'STUDENT') {
        payload.studentId = newUserStudentId.trim();
      } else {
        payload.password = newUserPassword;
      }

      const res = await api.createAdminUser(payload);
      if (res.success) {
        showNotification(`Account "${newUserName}" (${newUserRole}) created.`);
        setIsAddModalOpen(false);
        setNewUserName('');
        setNewUserEmail('');
        setNewUserPassword('');
        setNewUserPhone('');
        setNewUserStudentId('');
        await fetchAllData();
      }
    } catch (err: any) {
      showNotification(err.message || 'Failed to create user.', true);
    } finally {
      setIsSubmittingAdd(false);
    }
  };

  const openEditModal = (user: User) => {
    const canonical = normalizeRoleClient(user.role);
    setEditingUser(user);
    setEditName(user.name);
    setEditEmail(user.email);
    setEditRole(canonical);
    setEditOutletId(
      user.foodOutletId || user.canteenId || accessControl?.outlets[0]?.id || ''
    );
    setEditDepartment(user.department || '');
    setEditPhone(user.phone || '');
    setEditStudentId(user.studentId || '');
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;

    if ((editRole === 'SUB_ADMIN' || editRole === 'STAFF') && !editOutletId) {
      showNotification(`Please assign a CETKR food outlet for ${editRole} accounts.`, true);
      return;
    }

    setIsSubmittingEdit(true);
    try {
      const payload: any = {
        name: editName.trim(),
        email: editEmail.trim().toLowerCase(),
        role: editRole,
        foodOutletId: editRole === 'SUB_ADMIN' || editRole === 'STAFF' ? editOutletId : null,
        department: editDepartment.trim(),
        phone: editPhone.trim(),
        studentId: editRole === 'STUDENT' ? editStudentId.trim() : undefined,
      };

      const res = await api.updateAdminUser(editingUser.id, payload);
      if (res.success) {
        showNotification(`Access & profile updated for "${editName}".`);
        setEditingUser(null);
        await fetchAllData();
      }
    } catch (err: any) {
      showNotification(err.message || 'Failed to update user profile.', true);
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  const openPermissionsModal = (user: User) => {
    const canonical = normalizeRoleClient(user.role);
    setPermissionsUser(user);
    setPermRole(canonical);
    setPermOutletId(
      user.foodOutletId || user.canteenId || accessControl?.outlets[0]?.id || ''
    );
    setPermOverrides({
      granted: [...(user.permissionOverrides?.granted || [])],
      revoked: [...(user.permissionOverrides?.revoked || [])],
    });
  };

  const togglePermissionInModal = (def: PermissionDefinition) => {
    if (!accessControl) return;
    if (!isPermAllowedForRole(def, permRole)) return;

    const defaults = new Set<PermissionKey>(accessControl.roleDefaults[permRole] || []);
    const isDefault = defaults.has(def.key);
    const granted = new Set<PermissionKey>(permOverrides.granted || []);
    const revoked = new Set<PermissionKey>(permOverrides.revoked || []);

    const currentlyEnabled = isDefault ? !revoked.has(def.key) : granted.has(def.key);

    if (currentlyEnabled) {
      // Turn OFF
      if (isDefault) {
        revoked.add(def.key);
      } else {
        granted.delete(def.key);
      }
    } else {
      // Turn ON
      if (isDefault) {
        revoked.delete(def.key);
      } else {
        granted.add(def.key);
      }
    }

    setPermOverrides({
      granted: Array.from(granted),
      revoked: Array.from(revoked),
    });
  };

  const handleSavePermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissionsUser) return;

    if ((permRole === 'SUB_ADMIN' || permRole === 'STAFF') && !permOutletId) {
      showNotification(`A food outlet assignment is required for ${permRole}.`, true);
      return;
    }

    setIsSubmittingPerms(true);
    try {
      const res = await api.updateUserPermissions(permissionsUser.id, {
        role: permRole,
        foodOutletId: permRole === 'SUB_ADMIN' || permRole === 'STAFF' ? permOutletId : null,
        permissionOverrides: permOverrides,
      });
      if (res.success) {
        showNotification(res.message || `Updated permissions for ${permissionsUser.name}.`);
        setPermissionsUser(null);
        await fetchAllData();
      }
    } catch (err: any) {
      showNotification(err.message || 'Failed to save permission policy.', true);
    } finally {
      setIsSubmittingPerms(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPasswordUser) return;

    if (!newPassword || newPassword.length < 4) {
      showNotification('New password must be at least 4 characters long.', true);
      return;
    }

    setIsSubmittingPassword(true);
    try {
      const res = await api.adminResetUserPassword(resetPasswordUser.id, newPassword);
      if (res.success) {
        showNotification(res.message || `Password reset successfully for ${resetPasswordUser.name}.`);
        setResetPasswordUser(null);
        setNewPassword('');
      }
    } catch (err: any) {
      showNotification(err.message || 'Failed to reset password.', true);
    } finally {
      setIsSubmittingPassword(false);
    }
  };

  // Filtered Users
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const canonical = normalizeRoleClient(u.role);
      if (roleFilter === 'MAIN_ADMIN' && canonical !== 'MAIN_ADMIN') return false;
      if (roleFilter === 'SUB_ADMIN' && canonical !== 'SUB_ADMIN') return false;
      if (roleFilter === 'STAFF' && canonical !== 'STAFF') return false;
      if (roleFilter === 'STUDENT' && canonical !== 'STUDENT') return false;
      if (roleFilter === 'INACTIVE' && u.isActive !== false) return false;

      if (outletFilter !== 'ALL') {
        const userOutlet = u.foodOutletId || u.canteenId;
        if (outletFilter === 'CAMPUS_WIDE') {
          if (userOutlet) return false;
        } else if (userOutlet !== outletFilter) {
          return false;
        }
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          (u.department || '').toLowerCase().includes(q) ||
          (u.studentId || '').toLowerCase().includes(q) ||
          (u.outletName || '').toLowerCase().includes(q) ||
          (u.phone || '').includes(q)
        );
      }
      return true;
    });
  }, [users, roleFilter, outletFilter, searchQuery]);

  // Statistics
  const totalCount = users.length;
  const mainAdminCount = users.filter((u) => normalizeRoleClient(u.role) === 'MAIN_ADMIN').length;
  const subAdminCount = users.filter((u) => normalizeRoleClient(u.role) === 'SUB_ADMIN').length;
  const staffCount = users.filter((u) => normalizeRoleClient(u.role) === 'STAFF').length;
  const studentCount = users.filter((u) => normalizeRoleClient(u.role) === 'STUDENT').length;
  const inactiveCount = users.filter((u) => u.isActive === false).length;

  const groupedPermissions = useMemo(() => {
    if (!accessControl) return [];
    const order: PermissionDefinition['category'][] = [
      'ORDERING',
      'OPERATIONS',
      'MANAGEMENT',
      'GOVERNANCE',
    ];
    return order.map((cat) => ({
      category: cat,
      title: CATEGORY_LABELS[cat],
      items: accessControl.permissions.filter((p) => p.category === cat),
    }));
  }, [accessControl]);

  return (
    <>
      <AdminNavTabs />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Header Banner */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center space-x-3">
            <div className="w-11 h-11 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                Access Control & User Permissions Management
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                CETKR Role-Based Access Control (RBAC), outlet scope assignments, granular permission overrides, and active session security
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={fetchAllData}
              disabled={isLoading}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center space-x-2 transition disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              onClick={() => setIsAddModalOpen(true)}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-purple-600 hover:bg-purple-700 text-white flex items-center space-x-2 shadow-sm transition"
            >
              <UserPlus className="w-4 h-4" />
              <span>Provision User Account</span>
            </button>
          </div>
        </div>

        {/* Section Switcher Tabs */}
        <div className="flex flex-wrap items-center gap-2 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-2xs w-fit">
          <button
            onClick={() => setActiveTab('users')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center space-x-2 transition ${
              activeTab === 'users'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Users & Permissions ({totalCount})</span>
          </button>
          <button
            onClick={() => setActiveTab('matrix')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center space-x-2 transition ${
              activeTab === 'matrix'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Role-Permission Matrix</span>
          </button>
          <button
            onClick={() => setActiveTab('sessions')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center space-x-2 transition ${
              activeTab === 'sessions'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <MonitorSmartphone className="w-3.5 h-3.5" />
            <span>
              Active Sessions ({securityData?.activeSessions?.length ?? accessControl?.summary?.activeSessionsTotal ?? 0})
            </span>
          </button>
        </div>

        {/* Notifications */}
        {successMessage && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Metric Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Total Users</span>
              <Users className="w-4 h-4 text-slate-400" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
              {totalCount}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">CETKR campus</div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-purple-600">Main Admins</span>
              <Shield className="w-4 h-4 text-purple-500" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-purple-700 mt-1.5">
              {mainAdminCount}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Full governance</div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-indigo-600">Sub Admins</span>
              <Store className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-indigo-700 mt-1.5">
              {subAdminCount}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Outlet scoped</div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-blue-600">Staff Crew</span>
              <ChefHat className="w-4 h-4 text-blue-500" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1.5">
              {staffCount}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Kitchen & POS</div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-600">Students</span>
              <GraduationCap className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1.5">
              {studentCount}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Verified diners</div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-rose-600">Suspended</span>
              <UserX className="w-4 h-4 text-rose-500" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-rose-700 mt-1.5">
              {inactiveCount}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Blocked access</div>
          </div>
        </div>

        {/* TAB 1: USERS & ACCESS ASSIGNMENTS */}
        {activeTab === 'users' && (
          <>
            {/* Filter and Search Bar */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center space-x-1 bg-slate-100 p-1 rounded-xl overflow-x-auto">
                {[
                  { key: 'ALL' as RoleFilterType, label: `All (${totalCount})`, activeClass: 'bg-white text-slate-900 shadow-2xs' },
                  { key: 'MAIN_ADMIN' as RoleFilterType, label: `Main Admin (${mainAdminCount})`, activeClass: 'bg-white text-purple-700 shadow-2xs' },
                  { key: 'SUB_ADMIN' as RoleFilterType, label: `Sub Admins (${subAdminCount})`, activeClass: 'bg-white text-indigo-700 shadow-2xs' },
                  { key: 'STAFF' as RoleFilterType, label: `Staff (${staffCount})`, activeClass: 'bg-white text-blue-700 shadow-2xs' },
                  { key: 'STUDENT' as RoleFilterType, label: `Students (${studentCount})`, activeClass: 'bg-white text-emerald-700 shadow-2xs' },
                  { key: 'INACTIVE' as RoleFilterType, label: `Suspended (${inactiveCount})`, activeClass: 'bg-white text-rose-700 shadow-2xs' },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    onClick={() => setRoleFilter(tab.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                      roleFilter === tab.key
                        ? tab.activeClass
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <select
                  value={outletFilter}
                  onChange={(e) => setOutletFilter(e.target.value)}
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                >
                  <option value="ALL">All Outlets & Scopes</option>
                  <option value="CAMPUS_WIDE">College-Wide / Customer Scope</option>
                  {accessControl?.outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.code})
                    </option>
                  ))}
                </select>

                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name, email, outlet, roll no..."
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
              </div>
            </div>

            {/* Users Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-600">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <tr>
                      <th className="px-5 py-3.5">User Account</th>
                      <th className="px-5 py-3.5">Role</th>
                      <th className="px-5 py-3.5">Assigned Outlet Scope</th>
                      <th className="px-5 py-3.5">Permissions & Sessions</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5 text-right">Access Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {isLoading ? (
                      <tr>
                        <td colSpan={6} className="px-6 py-12 text-center text-slate-400">
                          <RefreshCw className="w-6 h-6 animate-spin mx-auto text-purple-600 mb-2" />
                          <span>Loading access control directory...</span>
                        </td>
                      </tr>
                    ) : filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-6 py-12 text-center text-slate-400">
                          No user accounts match your current filter.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((user) => {
                        const canonical = normalizeRoleClient(user.role);
                        const isSelf = currentUser?.id === user.id;
                        const grantedCount = user.permissionOverrides?.granted?.length || 0;
                        const revokedCount = user.permissionOverrides?.revoked?.length || 0;
                        const effectiveCount = user.permissions?.length || 0;

                        return (
                          <tr key={user.id} className="hover:bg-slate-50/80 transition">
                            {/* User Account */}
                            <td className="px-5 py-4">
                              <div className="flex items-center space-x-3">
                                <div
                                  className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                                    canonical === 'MAIN_ADMIN'
                                      ? 'bg-purple-100 text-purple-700'
                                      : canonical === 'SUB_ADMIN'
                                      ? 'bg-indigo-100 text-indigo-700'
                                      : canonical === 'STAFF'
                                      ? 'bg-blue-100 text-blue-700'
                                      : 'bg-emerald-100 text-emerald-700'
                                  }`}
                                >
                                  {user.name.charAt(0).toUpperCase()}
                                </div>
                                <div>
                                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                    <span>{user.name}</span>
                                    {isSelf && (
                                      <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 text-[10px] font-bold">
                                        You
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-400">
                                    {user.email}
                                    {user.studentId ? ` · ${user.studentId}` : ''}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Role */}
                            <td className="px-5 py-4">
                              {canonical === 'MAIN_ADMIN' && (
                                <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                                  <Shield className="w-3 h-3" />
                                  <span>Main Admin</span>
                                </span>
                              )}
                              {canonical === 'SUB_ADMIN' && (
                                <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                  <Store className="w-3 h-3" />
                                  <span>Sub Admin</span>
                                </span>
                              )}
                              {canonical === 'STAFF' && (
                                <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                  <ChefHat className="w-3 h-3" />
                                  <span>Canteen Staff</span>
                                </span>
                              )}
                              {canonical === 'STUDENT' && (
                                <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  <GraduationCap className="w-3 h-3" />
                                  <span>Student</span>
                                </span>
                              )}
                            </td>

                            {/* Outlet Scope */}
                            <td className="px-5 py-4">
                              {canonical === 'MAIN_ADMIN' ? (
                                <div className="text-slate-800 font-semibold">All CETKR Outlets</div>
                              ) : canonical === 'STUDENT' ? (
                                <div className="text-slate-600">Customer Ordering (Campus)</div>
                              ) : (
                                <div className="text-slate-800 font-semibold">
                                  {user.outletName || 'Unassigned Outlet'}
                                  {user.outletCode ? (
                                    <span className="ml-1.5 font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                      {user.outletCode}
                                    </span>
                                  ) : null}
                                </div>
                              )}
                              <div className="text-[11px] text-slate-400">
                                {user.department || (canonical === 'STUDENT' ? 'CETKR Student' : 'Canteen Operations')}
                              </div>
                            </td>

                            {/* Permissions & Sessions */}
                            <td className="px-5 py-4">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px]">
                                  {effectiveCount} capabilities
                                </span>
                                {(grantedCount > 0 || revokedCount > 0) && (
                                  <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                                    {grantedCount > 0 ? `+${grantedCount}` : ''}
                                    {grantedCount > 0 && revokedCount > 0 ? ' / ' : ''}
                                    {revokedCount > 0 ? `-${revokedCount}` : ''} override
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-1">
                                {(user.activeSessionCount || 0) > 0 ? (
                                  <span className="text-emerald-700 font-medium">
                                    {user.activeSessionCount} active session(s)
                                  </span>
                                ) : (
                                  <span>No active sessions</span>
                                )}
                              </div>
                            </td>

                            {/* Status */}
                            <td className="px-5 py-4">
                              {user.isActive !== false ? (
                                <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                  <span>Active</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700">
                                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                  <span>Deactivated</span>
                                </span>
                              )}
                            </td>

                            {/* Actions */}
                            <td className="px-5 py-4 text-right">
                              <div className="flex items-center justify-end space-x-1.5">
                                <button
                                  onClick={() => openPermissionsModal(user)}
                                  title="Manage Role & Granular Permissions"
                                  className="px-2.5 py-1.5 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-700 font-semibold text-[11px] inline-flex items-center space-x-1 transition"
                                >
                                  <Sliders className="w-3 h-3" />
                                  <span>Permissions</span>
                                </button>

                                <button
                                  onClick={() => openEditModal(user)}
                                  title="Edit User Profile & Outlet"
                                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 transition"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>

                                {canonical !== 'STUDENT' && (
                                  <button
                                    onClick={() => {
                                      setResetPasswordUser(user);
                                      setNewPassword('');
                                    }}
                                    title="Reset Password"
                                    className="p-1.5 rounded-lg border border-amber-200 bg-amber-50/60 hover:bg-amber-100 text-amber-700 transition"
                                  >
                                    <KeyRound className="w-3.5 h-3.5" />
                                  </button>
                                )}

                                {(user.activeSessionCount || 0) > 0 && (
                                  <button
                                    onClick={() => handleRevokeAllUserSessions(user)}
                                    disabled={actionLoadingId === `revoke_${user.id}`}
                                    title={isSelf ? 'Sign Out Other Devices' : 'Revoke Active Sessions'}
                                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 transition disabled:opacity-50"
                                  >
                                    <LogOut className="w-3.5 h-3.5" />
                                  </button>
                                )}

                                <button
                                  onClick={() => handleToggleActive(user)}
                                  disabled={actionLoadingId === user.id || isSelf}
                                  title={
                                    isSelf
                                      ? 'Protected: Cannot deactivate your own signed-in account'
                                      : user.isActive !== false
                                      ? 'Deactivate Account & Revoke Sessions'
                                      : 'Activate Account'
                                  }
                                  className={`p-1.5 rounded-lg border transition disabled:opacity-40 disabled:cursor-not-allowed ${
                                    user.isActive !== false
                                      ? 'border-rose-200 bg-rose-50/40 hover:bg-rose-100 text-rose-600'
                                      : 'border-emerald-200 bg-emerald-50/40 hover:bg-emerald-100 text-emerald-600'
                                  }`}
                                >
                                  <Power
                                    className={`w-3.5 h-3.5 ${
                                      actionLoadingId === user.id ? 'animate-spin' : ''
                                    }`}
                                  />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* TAB 2: ROLE-PERMISSION MATRIX */}
        {activeTab === 'matrix' && accessControl && (
          <div className="space-y-6">
            {/* Role Scope Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {(['MAIN_ADMIN', 'SUB_ADMIN', 'STAFF', 'STUDENT'] as CanonicalRole[]).map((roleKey) => {
                const meta = accessControl.roleMetadata[roleKey];
                const defaultCount = accessControl.roleDefaults[roleKey]?.length || 0;
                const userCount = accessControl.summary.roleCounts[roleKey] || 0;
                return (
                  <div
                    key={roleKey}
                    className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 text-sm">{meta.label}</span>
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                          {userCount} users
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-purple-700 mt-1">
                        Scope: {meta.scopeSummary}
                      </div>
                      <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                        {meta.description}
                      </p>
                    </div>
                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px]">
                      <span className="text-slate-500">Default Capabilities</span>
                      <span className="font-mono font-bold text-slate-800">{defaultCount} / 13</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Matrix Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold text-slate-900 text-sm">
                    Canonical Role-Permission Matrix
                  </h2>
                  <p className="text-xs text-slate-500">
                    Baseline capabilities enforced server-side on every API route. Individual users can also receive scoped overrides.
                  </p>
                </div>
                <span className="inline-flex items-center space-x-1.5 text-[11px] font-semibold text-purple-700 bg-purple-50 border border-purple-200 px-3 py-1 rounded-lg">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Server-Enforced RBAC</span>
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <tr>
                      <th className="px-6 py-3.5">Capability / Permission</th>
                      <th className="px-4 py-3.5 text-center">Main Admin</th>
                      <th className="px-4 py-3.5 text-center">Sub Admin</th>
                      <th className="px-4 py-3.5 text-center">Canteen Staff</th>
                      <th className="px-4 py-3.5 text-center">Student</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {groupedPermissions.map((group) => (
                      <React.Fragment key={group.category}>
                        <tr className="bg-slate-50/70">
                          <td
                            colSpan={5}
                            className="px-6 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-500"
                          >
                            {group.title}
                          </td>
                        </tr>
                        {group.items.map((perm) => (
                          <tr key={perm.key} className="hover:bg-slate-50/60">
                            <td className="px-6 py-3.5">
                              <div className="font-semibold text-slate-900">{perm.label}</div>
                              <div className="text-[11px] text-slate-500">{perm.description}</div>
                            </td>
                            {(['MAIN_ADMIN', 'SUB_ADMIN', 'STAFF', 'STUDENT'] as CanonicalRole[]).map(
                              (roleKey) => {
                                const hasDefault =
                                  accessControl.roleDefaults[roleKey]?.includes(perm.key) ?? false;
                                const allowedOverride = isPermAllowedForRole(perm, roleKey);
                                return (
                                  <td key={roleKey} className="px-4 py-3.5 text-center">
                                    {hasDefault ? (
                                      <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[11px] font-semibold">
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        <span>Default</span>
                                      </span>
                                    ) : allowedOverride ? (
                                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-500 text-[11px]">
                                        Grantable
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center space-x-1 text-slate-300 text-[11px]">
                                        <XCircle className="w-3.5 h-3.5" />
                                        <span>Locked</span>
                                      </span>
                                    )}
                                  </td>
                                );
                              }
                            )}
                          </tr>
                        ))}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Security Policy Safeguards */}
            <div className="bg-slate-900 text-slate-100 rounded-2xl p-6 grid grid-cols-1 md:grid-cols-3 gap-5 text-xs">
              <div>
                <div className="font-bold text-white flex items-center space-x-2">
                  <Lock className="w-4 h-4 text-purple-400" />
                  <span>Self-Lockout Protection</span>
                </div>
                <p className="text-slate-300 mt-1.5 leading-relaxed">
                  Signed-in Main Admins are prevented on both UI and API from demoting or deactivating their own account.
                </p>
              </div>
              <div>
                <div className="font-bold text-white flex items-center space-x-2">
                  <LogOut className="w-4 h-4 text-amber-400" />
                  <span>Immediate Session Revocation</span>
                </div>
                <p className="text-slate-300 mt-1.5 leading-relaxed">
                  Changing a user's role, outlet assignment, permission overrides, or deactivating their account automatically revokes active tokens.
                </p>
              </div>
              <div>
                <div className="font-bold text-white flex items-center space-x-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>CETKR Single-Campus Isolation</span>
                </div>
                <p className="text-slate-300 mt-1.5 leading-relaxed">
                  Sub Admins and Staff cannot escalate privileges across outlets or hold governance capabilities reserved for Main Admin.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: ACTIVE SESSIONS & SECURITY EVENTS */}
        {activeTab === 'sessions' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h2 className="font-bold text-slate-900 text-sm">
                    Active Authenticated Sessions
                  </h2>
                  <p className="text-xs text-slate-500">
                    Revoke individual session tokens immediately across any role or outlet
                  </p>
                </div>
                <span className="font-mono text-xs px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold">
                  {securityData?.activeSessions?.length || 0} live sessions
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-600">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <tr>
                      <th className="px-6 py-3">User</th>
                      <th className="px-6 py-3">Role & Scope</th>
                      <th className="px-6 py-3">Client / IP</th>
                      <th className="px-6 py-3">Expires</th>
                      <th className="px-6 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {!securityData || securityData.activeSessions.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-6 py-10 text-center text-slate-400">
                          No active sessions currently recorded.
                        </td>
                      </tr>
                    ) : (
                      securityData.activeSessions.map((sess) => (
                        <tr key={sess.id} className="hover:bg-slate-50/70">
                          <td className="px-6 py-3.5">
                            <div className="font-bold text-slate-900">{sess.userName}</div>
                            <div className="text-[11px] text-slate-400">{sess.userEmail}</div>
                          </td>
                          <td className="px-6 py-3.5">
                            <span className="font-semibold text-slate-800">
                              {normalizeRoleClient(sess.userRole)}
                            </span>
                            <div className="text-[11px] text-slate-400">{sess.outletName}</div>
                          </td>
                          <td className="px-6 py-3.5">
                            <div className="font-mono text-[11px] text-slate-700">
                              {sess.ipAddress}
                            </div>
                            <div className="text-[11px] text-slate-400 max-w-xs truncate">
                              {sess.userAgent}
                            </div>
                          </td>
                          <td className="px-6 py-3.5 text-[11px] text-slate-500">
                            {new Date(sess.expiresAt).toLocaleString()}
                          </td>
                          <td className="px-6 py-3.5 text-right">
                            <button
                              onClick={() => handleRevokeSingleSession(sess.id)}
                              disabled={actionLoadingId === sess.id}
                              className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-[11px] inline-flex items-center space-x-1 transition disabled:opacity-50"
                            >
                              <LogOut className="w-3 h-3" />
                              <span>Revoke</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Recent Failed Logins & Password Resets */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                    <AlertTriangle className="w-4 h-4 text-rose-500" />
                    <span>Recent Failed Login Attempts</span>
                  </h3>
                  <span className="text-[11px] font-mono text-slate-400">
                    {securityData?.failedLogins?.length || 0} events
                  </span>
                </div>
                {!securityData || securityData.failedLogins.length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">
                    No failed login alerts recorded.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-64 overflow-y-auto">
                    {securityData.failedLogins.map((ev: any) => (
                      <div
                        key={ev.id}
                        className="p-3 rounded-xl bg-rose-50/50 border border-rose-100 text-xs flex items-center justify-between"
                      >
                        <div>
                          <div className="font-semibold text-slate-900">
                            {ev.metadata?.email || ev.userName || 'Unknown account'}
                          </div>
                          <div className="text-[11px] text-rose-700">
                            {ev.metadata?.reason || 'Authentication failed'}
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {new Date(ev.timestamp).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                    <Activity className="w-4 h-4 text-purple-600" />
                    <span>Recent Account Setup / Reset Tokens</span>
                  </h3>
                  <span className="text-[11px] font-mono text-slate-400">
                    {securityData?.passwordResets?.length || 0} tokens
                  </span>
                </div>
                {!securityData || securityData.passwordResets.length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">
                    No setup or password reset tokens generated.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-64 overflow-y-auto">
                    {securityData.passwordResets.map((tok: any) => (
                      <div
                        key={tok.id}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs flex items-center justify-between"
                      >
                        <div>
                          <div className="font-semibold text-slate-900">
                            {tok.userName} ({tok.userRole})
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {tok.userEmail} · {tok.type}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                            tok.usedAt
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {tok.usedAt ? 'Completed' : 'Pending'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* CREATE USER MODAL */}
        {isAddModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <UserPlus className="w-5 h-5 text-purple-600" />
                  <h3 className="font-bold text-slate-900 text-sm">
                    Provision New User Account
                  </h3>
                </div>
                <button
                  onClick={() => setIsAddModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleCreateUser} className="p-6 space-y-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">
                    Access Role *
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: 'MAIN_ADMIN', label: 'Main Admin', cls: 'border-purple-600 bg-purple-50 text-purple-700' },
                        { id: 'SUB_ADMIN', label: 'Sub Admin', cls: 'border-indigo-600 bg-indigo-50 text-indigo-700' },
                        { id: 'STAFF', label: 'Staff', cls: 'border-blue-600 bg-blue-50 text-blue-700' },
                        { id: 'STUDENT', label: 'Student', cls: 'border-emerald-600 bg-emerald-50 text-emerald-700' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setNewUserRole(opt.id)}
                        className={`py-2 px-2 rounded-xl border text-center font-bold transition ${
                          newUserRole === opt.id
                            ? opt.cls
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {(newUserRole === 'SUB_ADMIN' || newUserRole === 'STAFF') && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Assigned CETKR Food Outlet *
                    </label>
                    <select
                      required
                      value={newUserOutletId}
                      onChange={(e) => setNewUserOutletId(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    >
                      <option value="">Select outlet...</option>
                      {accessControl?.outlets.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name} ({o.code})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    placeholder="e.g. Ramesh Kumar"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    CETKR Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    placeholder="e.g. ramesh@cetkr.ac.in"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
                  />
                </div>

                {newUserRole !== 'STUDENT' ? (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Initial Password *
                    </label>
                    <input
                      type="password"
                      required
                      value={newUserPassword}
                      onChange={(e) => setNewUserPassword(e.target.value)}
                      placeholder="Minimum 4 characters"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Student Roll / ID Number
                    </label>
                    <input
                      type="text"
                      value={newUserStudentId}
                      onChange={(e) => setNewUserStudentId(e.target.value)}
                      placeholder="e.g. CETKR-2026-084"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Department</label>
                    <input
                      type="text"
                      value={newUserDepartment}
                      onChange={(e) => setNewUserDepartment(e.target.value)}
                      placeholder="e.g. Main Canteen / CSE"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Phone Number</label>
                    <input
                      type="tel"
                      value={newUserPhone}
                      onChange={(e) => setNewUserPhone(e.target.value)}
                      placeholder="+91 9876543210"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="pt-4 flex items-center justify-end space-x-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingAdd}
                    className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-semibold flex items-center space-x-2 shadow-sm disabled:opacity-50"
                  >
                    {isSubmittingAdd ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UserPlus className="w-3.5 h-3.5" />
                    )}
                    <span>Provision Account</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* EDIT USER MODAL */}
        {editingUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Edit2 className="w-5 h-5 text-purple-600" />
                  <h3 className="font-bold text-slate-900 text-sm">
                    Edit Profile & Scope: {editingUser.name}
                  </h3>
                </div>
                <button
                  onClick={() => setEditingUser(null)}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleUpdateUser} className="p-6 space-y-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Role</label>
                  <select
                    value={editRole}
                    disabled={currentUser?.id === editingUser.id}
                    onChange={(e) => setEditRole(e.target.value as CanonicalRole)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none disabled:opacity-60"
                  >
                    <option value="MAIN_ADMIN">Main Admin (College-Wide)</option>
                    <option value="SUB_ADMIN">Sub Admin (Single Outlet Lead)</option>
                    <option value="STAFF">Canteen Staff (Kitchen & Counter)</option>
                    <option value="STUDENT">Student (Customer Ordering)</option>
                  </select>
                  {currentUser?.id === editingUser.id && (
                    <p className="text-[11px] text-amber-700 mt-1">
                      Role locked while editing your own active Main Admin account.
                    </p>
                  )}
                </div>

                {(editRole === 'SUB_ADMIN' || editRole === 'STAFF') && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Assigned Food Outlet *
                    </label>
                    <select
                      required
                      value={editOutletId}
                      onChange={(e) => setEditOutletId(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    >
                      <option value="">Select outlet...</option>
                      {accessControl?.outlets.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name} ({o.code})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
                  />
                </div>

                {editRole === 'STUDENT' && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Student Roll / ID Number
                    </label>
                    <input
                      type="text"
                      value={editStudentId}
                      onChange={(e) => setEditStudentId(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Department</label>
                    <input
                      type="text"
                      value={editDepartment}
                      onChange={(e) => setEditDepartment(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Phone Number</label>
                    <input
                      type="tel"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="pt-4 flex items-center justify-end space-x-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingEdit}
                    className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-semibold flex items-center space-x-2 shadow-sm disabled:opacity-50"
                  >
                    {isSubmittingEdit ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : null}
                    <span>Save Changes</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* GRANULAR PERMISSIONS MODAL */}
        {permissionsUser && accessControl && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center space-x-2.5">
                  <Sliders className="w-5 h-5 text-purple-600" />
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">
                      Manage Permissions: {permissionsUser.name}
                    </h3>
                    <p className="text-[11px] text-slate-500">{permissionsUser.email}</p>
                  </div>
                </div>
                <button
                  onClick={() => setPermissionsUser(null)}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSavePermissions} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Assigned Role
                    </label>
                    <select
                      value={permRole}
                      disabled={currentUser?.id === permissionsUser.id}
                      onChange={(e) => {
                        setPermRole(e.target.value as CanonicalRole);
                        setPermOverrides({ granted: [], revoked: [] });
                      }}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-purple-500 focus:outline-none disabled:opacity-60"
                    >
                      <option value="MAIN_ADMIN">Main Admin (College-Wide)</option>
                      <option value="SUB_ADMIN">Sub Admin (Outlet Admin)</option>
                      <option value="STAFF">Canteen Staff</option>
                      <option value="STUDENT">Student</option>
                    </select>
                  </div>

                  {permRole === 'SUB_ADMIN' || permRole === 'STAFF' ? (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Scoped CETKR Outlet *
                      </label>
                      <select
                        required
                        value={permOutletId}
                        onChange={(e) => setPermOutletId(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-purple-500 focus:outline-none"
                      >
                        <option value="">Select outlet...</option>
                        {accessControl.outlets.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name} ({o.code})
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="flex flex-col justify-center">
                      <span className="font-semibold text-slate-700">Access Scope</span>
                      <span className="text-slate-500 mt-1">
                        {accessControl.roleMetadata[permRole].scopeSummary}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-slate-900">Capability Overrides</h4>
                    <p className="text-[11px] text-slate-500">
                      Grant or revoke specific operational capabilities relative to {accessControl.roleMetadata[permRole].label} defaults.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPermOverrides({ granted: [], revoked: [] })}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center space-x-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset to Defaults</span>
                  </button>
                </div>

                <div className="space-y-4">
                  {groupedPermissions.map((group) => (
                    <div key={group.category} className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="bg-slate-50 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                        {group.title}
                      </div>
                      <div className="divide-y divide-slate-100">
                        {group.items.map((def) => {
                          const allowed = isPermAllowedForRole(def, permRole);
                          const isDefault =
                            accessControl.roleDefaults[permRole]?.includes(def.key) ?? false;
                          const isGranted = (permOverrides.granted || []).includes(def.key);
                          const isRevoked = (permOverrides.revoked || []).includes(def.key);
                          const effective = allowed && (isDefault ? !isRevoked : isGranted);

                          return (
                            <div
                              key={def.key}
                              className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-slate-50/70"
                            >
                              <div>
                                <div className="font-semibold text-slate-900 flex items-center gap-2">
                                  <span>{def.label}</span>
                                  {!allowed ? (
                                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-400 text-[10px]">
                                      Restricted for role
                                    </span>
                                  ) : isGranted ? (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                                      Explicitly Granted
                                    </span>
                                  ) : isRevoked ? (
                                    <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold">
                                      Explicitly Revoked
                                    </span>
                                  ) : isDefault ? (
                                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">
                                      Role Default
                                    </span>
                                  ) : null}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {def.description}
                                </div>
                              </div>

                              <button
                                type="button"
                                disabled={!allowed}
                                onClick={() => togglePermissionInModal(def)}
                                className={`px-3 py-1.5 rounded-lg font-semibold text-[11px] shrink-0 border transition disabled:opacity-40 disabled:cursor-not-allowed ${
                                  effective
                                    ? 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
                                    : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                {effective ? 'Allowed' : 'Denied'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-4 flex items-center justify-between border-t border-slate-100">
                  <span className="text-[11px] text-slate-500">
                    {currentUser?.id === permissionsUser.id
                      ? 'Your current session remains signed in.'
                      : 'Saving revokes existing sessions for this user so updated permissions apply immediately.'}
                  </span>
                  <div className="flex items-center space-x-3">
                    <button
                      type="button"
                      onClick={() => setPermissionsUser(null)}
                      className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingPerms}
                      className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-semibold flex items-center space-x-2 shadow-sm disabled:opacity-50"
                    >
                      {isSubmittingPerms ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5" />
                      )}
                      <span>Save Access Policy</span>
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* RESET PASSWORD MODAL */}
        {resetPasswordUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <KeyRound className="w-5 h-5 text-amber-600" />
                  <h3 className="font-bold text-slate-900 text-sm">Reset Password</h3>
                </div>
                <button
                  onClick={() => setResetPasswordUser(null)}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleResetPassword} className="p-6 space-y-4 text-xs">
                <p className="text-slate-600">
                  Set a new temporary password for{' '}
                  <span className="font-bold text-slate-900">{resetPasswordUser.name}</span> (
                  {resetPasswordUser.email}).
                </p>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    New Password *
                  </label>
                  <input
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password (min 4 characters)"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>

                <div className="pt-4 flex items-center justify-end space-x-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setResetPasswordUser(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingPassword}
                    className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold flex items-center space-x-2 shadow-sm disabled:opacity-50"
                  >
                    {isSubmittingPassword ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : null}
                    <span>Update Password</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </>
  );
};
