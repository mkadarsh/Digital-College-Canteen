import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { College, Canteen, UserTenantScope, TenantScopeType } from '../types';
import { useAuth } from './AuthContext';
import { api } from '../api/client';

interface TenantContextType {
  colleges: College[];
  canteens: Canteen[];
  currentCollege: College | null;
  currentCanteen: Canteen | null;
  userScope: UserTenantScope | null;
  availableColleges: College[];
  availableCanteens: Canteen[];
  isGlobalAdmin: boolean;
  isCollegeAdmin: boolean;
  isOutletAdmin: boolean;
  canSwitchCollege: boolean;
  canSwitchCanteen: boolean;
  scopeBadgeText: string;
  scopeLevelDescription: string;
  switchCollege: (collegeId: string) => Promise<void>;
  switchCanteen: (canteenId: string) => Promise<void>;
  switchTenant: (collegeId: string, canteenId?: string) => Promise<void>;
  isLoading: boolean;
  refreshTenants: () => Promise<void>;
}

const TenantContext = createContext<TenantContextType | undefined>(undefined);

const STORAGE_COLLEGE_KEY = 'tenant_college_id';
const STORAGE_CANTEEN_KEY = 'tenant_canteen_id';

export const TenantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [colleges, setColleges] = useState<College[]>([]);
  const [canteens, setCanteens] = useState<Canteen[]>([]);
  const [currentCollege, setCurrentCollege] = useState<College | null>(null);
  const [currentCanteen, setCurrentCanteen] = useState<Canteen | null>(null);
  const [userScope, setUserScope] = useState<UserTenantScope | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Fetch tenant list & scoped permissions from server
  const refreshTenants = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await api.getTenants();
      if (res.success && res.data) {
        const { scope, colleges: scopedColleges, canteens: scopedCanteens, allColleges, allCanteens } = res.data;
        const loadedColleges = allColleges?.length ? allColleges : scopedColleges;
        const loadedCanteens = allCanteens?.length ? allCanteens : scopedCanteens;

        setColleges(loadedColleges);
        setCanteens(loadedCanteens);
        setUserScope(scope);

        // Determine active college
        const savedCollegeId = localStorage.getItem(STORAGE_COLLEGE_KEY);
        const savedCanteenId = localStorage.getItem(STORAGE_CANTEEN_KEY);

        // Check if saved college is authorized for this user
        const isCollegeAllowed = (colId: string) => 
          scope.allowedColleges.includes('*') || scope.allowedColleges.includes(colId);

        let selectedCol = loadedColleges.find(c => c.id === savedCollegeId && isCollegeAllowed(c.id))
          || loadedColleges.find(c => c.id === scope.defaultCollegeId)
          || loadedColleges[0];

        // Determine active canteen inside selected college
        const isCanteenAllowed = (canId: string) => 
          scope.allowedCanteens.includes('*') || scope.allowedCanteens.includes(canId);

        const canteensInCollege = loadedCanteens.filter(c => c.collegeId === selectedCol?.id);
        let selectedCan = canteensInCollege.find(c => c.id === savedCanteenId && isCanteenAllowed(c.id))
          || canteensInCollege.find(c => c.id === scope.defaultCanteenId && isCanteenAllowed(c.id))
          || canteensInCollege.find(c => isCanteenAllowed(c.id))
          || canteensInCollege[0];

        setCurrentCollege(selectedCol || null);
        setCurrentCanteen(selectedCan || null);

        if (selectedCol) localStorage.setItem(STORAGE_COLLEGE_KEY, selectedCol.id);
        if (selectedCan) localStorage.setItem(STORAGE_CANTEEN_KEY, selectedCan.id);
      }
    } catch (err) {
      console.error('Failed to load tenants:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Sync when user session changes
  useEffect(() => {
    refreshTenants();
  }, [user?.id, user?.role, refreshTenants]);

  // Derived available colleges & canteens based on active user scope
  const availableColleges = useMemo(() => {
    if (!userScope) return colleges;
    if (userScope.scopeType === 'GLOBAL_ADMIN' || userScope.allowedColleges.includes('*')) {
      return colleges;
    }
    return colleges.filter(c => userScope.allowedColleges.includes(c.id));
  }, [colleges, userScope]);

  const availableCanteens = useMemo(() => {
    if (!currentCollege) return [];
    const canteensInCollege = canteens.filter(c => c.collegeId === currentCollege.id);
    if (!userScope) return canteensInCollege;
    if (userScope.scopeType === 'GLOBAL_ADMIN' || userScope.allowedCanteens.includes('*')) {
      return canteensInCollege;
    }
    return canteensInCollege.filter(c => userScope.allowedCanteens.includes(c.id));
  }, [canteens, currentCollege, userScope]);

  const isOutletAdmin = Boolean(
    user?.role === 'OUTLET_ADMIN' || userScope?.scopeType === 'OUTLET_ADMIN'
  );

  const isGlobalAdmin = false;

  const isCollegeAdmin = Boolean(
    user?.role === 'ADMIN' && (userScope?.scopeType === 'COLLEGE_ADMIN' || userScope?.scopeType === 'GLOBAL_ADMIN')
  );

  const canSwitchCollege = false; // Single college deployment
  const canSwitchCanteen = user?.role === 'STUDENT' || (isCollegeAdmin && availableCanteens.length > 1);

  const scopeBadgeText = useMemo(() => {
    if (isOutletAdmin) return `Outlet Admin (${currentCanteen?.name || 'Kiosk'})`;
    if (isCollegeAdmin) return `Campus Admin (${currentCollege?.shortCode || 'College'})`;
    if (user?.role === 'STAFF') return `Staff (${currentCanteen?.name || 'Counter'})`;
    if (user?.role === 'STUDENT') return `${currentCollege?.shortCode || 'Campus'} Student`;
    return 'Campus Guest';
  }, [isOutletAdmin, isCollegeAdmin, user?.role, currentCollege, currentCanteen]);

  const scopeLevelDescription = useMemo(() => {
    if (isOutletAdmin) {
      return `Managing ${currentCanteen?.name || 'assigned food outlet'} (${currentCanteen?.typeLabel || 'Outlet'}). Full control over menu, daily stock, counter payments, and QR token fulfillment.`;
    }
    if (isCollegeAdmin) {
      return `Campus administrator for ${currentCollege?.name || 'this college'}. Overseeing operations across all ${availableCanteens.length} food outlets.`;
    }
    if (user?.role === 'STAFF') {
      return `Stationed at ${currentCanteen?.name || 'this outlet'}. Authorized to confirm counter payments and verify/claim pickup QR tokens.`;
    }
    return `Student enrolled at ${currentCollege?.name || 'college'}. You can order from all ${availableCanteens.length} canteens and kiosks on your campus.`;
  }, [isOutletAdmin, isCollegeAdmin, user?.role, currentCollege, currentCanteen, availableCanteens.length]);

  // Switch functions
  const switchTenant = useCallback(async (collegeId: string, canteenId?: string) => {
    try {
      const res = await api.switchTenant(collegeId, canteenId);
      if (res.success && res.data) {
        setCurrentCollege(res.data.college);
        setCurrentCanteen(res.data.canteen);
        localStorage.setItem(STORAGE_COLLEGE_KEY, res.data.college.id);
        localStorage.setItem(STORAGE_CANTEEN_KEY, res.data.canteen.id);
      }
    } catch (err) {
      console.error('Failed to switch tenant:', err);
      // Fallback local update
      const targetCol = colleges.find(c => c.id === collegeId);
      if (targetCol) {
        setCurrentCollege(targetCol);
        localStorage.setItem(STORAGE_COLLEGE_KEY, targetCol.id);
        const canteensInCol = canteens.filter(c => c.collegeId === targetCol.id);
        const targetCan = canteensInCol.find(c => c.id === canteenId) || canteensInCol[0];
        if (targetCan) {
          setCurrentCanteen(targetCan);
          localStorage.setItem(STORAGE_CANTEEN_KEY, targetCan.id);
        }
      }
    }
  }, [colleges, canteens]);

  const switchCollege = useCallback(async (collegeId: string) => {
    await switchTenant(collegeId);
  }, [switchTenant]);

  const switchCanteen = useCallback(async (canteenId: string) => {
    if (!currentCollege) return;
    await switchTenant(currentCollege.id, canteenId);
  }, [currentCollege, switchTenant]);

  return (
    <TenantContext.Provider
      value={{
        colleges,
        canteens,
        currentCollege,
        currentCanteen,
        userScope,
        availableColleges,
        availableCanteens,
        isGlobalAdmin,
        isCollegeAdmin,
        isOutletAdmin,
        canSwitchCollege,
        canSwitchCanteen,
        scopeBadgeText,
        scopeLevelDescription,
        switchCollege,
        switchCanteen,
        switchTenant,
        isLoading,
        refreshTenants,
      }}
    >
      {children}
    </TenantContext.Provider>
  );
};

export const useTenant = (): TenantContextType => {
  const context = useContext(TenantContext);
  if (!context) {
    throw new Error('useTenant must be used within a TenantProvider');
  }
  return context;
};
