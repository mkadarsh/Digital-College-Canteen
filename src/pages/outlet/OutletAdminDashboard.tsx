import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import {
  Store,
  DollarSign,
  ShoppingBag,
  Users,
  Utensils,
  Clock,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Plus,
  Edit2,
  Power,
  Search,
  Filter,
  Eye,
  Check,
  X,
  CreditCard,
  ChevronRight,
  ShieldCheck,
  Send,
  Sliders,
  Sparkles,
  ArrowRight,
  TrendingUp,
} from 'lucide-react';

type ActiveTab = 'overview' | 'menu' | 'staff' | 'orders' | 'settings';

export const OutletAdminDashboard: React.FC = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Core outlet data
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [menuItems, setMenuItems] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>(null);

  // Search & Filter states
  const [menuSearch, setMenuSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('ALL');

  // Modal states
  const [showAddStaffModal, setShowAddStaffModal] = useState(false);
  const [newStaff, setNewStaff] = useState({ name: '', email: '', password: '' });
  const [savingStaff, setSavingStaff] = useState(false);

  const [showAddMenuModal, setShowAddMenuModal] = useState(false);
  const [newMenuItem, setNewMenuItem] = useState({
    name: '',
    description: '',
    price: 50,
    category: 'Lunch',
    availableQuantity: 50,
    dailyRestockQuantity: 50,
    lowStockThreshold: 10,
    isVeg: true,
  });
  const [savingMenu, setSavingMenu] = useState(false);

  // Stock edit modal
  const [editingStockItem, setEditingStockItem] = useState<any | null>(null);
  const [stockAdjustment, setStockAdjustment] = useState<number>(0);
  const [savingStock, setSavingStock] = useState(false);

  // Settings form
  const [savingSettings, setSavingSettings] = useState(false);

  const showNotification = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 4000);
  };

  const loadData = useCallback(async () => {
    setIsRefreshing(true);
    setError(null);
    try {
      // 1. Fetch dashboard overview
      const dashRes = await api.getOutletAdminDashboard();
      if (dashRes.success && dashRes.data) {
        setDashboardData(dashRes.data);
      }

      // 2. Fetch menu items
      const menuRes = await api.getOutletAdminMenu();
      if (menuRes.success && menuRes.data) {
        setMenuItems(Array.isArray(menuRes.data) ? menuRes.data : (menuRes.data as any).items || []);
      }

      // 3. Fetch staff members
      const staffRes = await api.getOutletAdminStaff();
      if (staffRes.success && staffRes.data) {
        setStaffList(Array.isArray(staffRes.data) ? staffRes.data : (staffRes.data as any).staff || []);
      }

      // 4. Fetch orders
      const ordersRes = await api.getOutletAdminOrders();
      if (ordersRes.success && ordersRes.data) {
        setOrders(Array.isArray(ordersRes.data) ? ordersRes.data : (ordersRes.data as any).orders || []);
      }

      // 5. Fetch settings
      const settingsRes = await api.getOutletAdminSettings();
      if (settingsRes.success && settingsRes.data) {
        setSettings(settingsRes.data.settings || settingsRes.data);
      }
    } catch (err: any) {
      console.error('Failed to load outlet admin data:', err);
      setError(err?.message || 'Unable to load food outlet data. Please try again.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Toggle outlet open/closed status
  const handleToggleOutletStatus = async () => {
    try {
      const res = await api.toggleOutletAdminStatus();
      if (res.success) {
        showNotification(res.message || 'Outlet status updated successfully');
        loadData();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to toggle outlet status');
    }
  };

  // Add staff member
  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaff.name || !newStaff.email || !newStaff.password) {
      alert('Please fill out all staff fields');
      return;
    }
    setSavingStaff(true);
    try {
      const res = await api.createOutletAdminStaff(newStaff);
      if (res.success) {
        showNotification(`Staff member ${newStaff.name} created successfully!`);
        setShowAddStaffModal(false);
        setNewStaff({ name: '', email: '', password: '' });
        loadData();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to create staff member');
    } finally {
      setSavingStaff(false);
    }
  };

  // Toggle staff active/inactive
  const handleToggleStaff = async (staffId: string) => {
    try {
      const res = await api.toggleOutletAdminStaff(staffId);
      if (res.success) {
        showNotification(res.message || 'Staff status updated');
        loadData();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to update staff status');
    }
  };

  // Resend staff activation
  const handleResendStaffActivation = async (staffId: string) => {
    try {
      const res = await api.resendOutletAdminStaffActivation(staffId);
      if (res.success) {
        showNotification(`Activation link generated: ${res.activationUrl || 'Sent via email'}`);
      }
    } catch (err: any) {
      alert(err.message || 'Failed to generate activation link');
    }
  };

  // Add menu item
  const handleCreateMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMenu(true);
    try {
      const res = await api.createOutletAdminMenuItem(newMenuItem);
      if (res.success) {
        showNotification(`Item "${newMenuItem.name}" created successfully`);
        setShowAddMenuModal(false);
        setNewMenuItem({
          name: '',
          description: '',
          price: 50,
          category: 'Lunch',
          availableQuantity: 50,
          dailyRestockQuantity: 50,
          lowStockThreshold: 10,
          isVeg: true,
        });
        loadData();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to create menu item');
    } finally {
      setSavingMenu(false);
    }
  };

  // Toggle menu item availability
  const handleToggleMenuItem = async (itemId: string) => {
    try {
      const res = await api.toggleOutletAdminMenuItemStatus(itemId);
      if (res.success) {
        showNotification('Menu item status toggled');
        loadData();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to toggle menu item');
    }
  };

  // Adjust stock
  const handleSaveStock = async () => {
    if (!editingStockItem) return;
    setSavingStock(true);
    try {
      const res = await api.updateOutletAdminMenuStock(editingStockItem.id, {
        quantityAdjustment: stockAdjustment,
      });
      if (res.success) {
        showNotification(`Stock updated for ${editingStockItem.name}`);
        setEditingStockItem(null);
        loadData();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to update stock');
    } finally {
      setSavingStock(false);
    }
  };

  // Advance order status
  const handleAdvanceOrderStatus = async (orderId: string, nextStatus: string) => {
    try {
      const res = await api.updateOutletAdminOrderStatus(orderId, nextStatus);
      if (res.success) {
        showNotification(`Order moved to ${nextStatus}`);
        loadData();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to update order status');
    }
  };

  // Confirm counter cash payment
  const handleConfirmCashPayment = async (orderId: string) => {
    try {
      const res = await api.confirmOutletAdminCashPayment(orderId);
      if (res.success) {
        showNotification(`Cash payment confirmed for Order #${orderId.slice(-4)}`);
        loadData();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to confirm cash payment');
    }
  };

  // Save outlet settings
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingSettings(true);
    try {
      const res = await api.updateOutletAdminSettings({
        openingTime: settings.openingTime,
        closingTime: settings.closingTime,
        lunchCutoffTime: settings.lunchCutoffTime,
        phone: settings.phone,
        location: settings.location,
        allowCounterPayment: settings.allowCounterPayment,
        allowOnlinePayment: settings.allowOnlinePayment,
      });
      if (res.success) {
        showNotification('Outlet settings saved successfully');
        loadData();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to save settings');
    } finally {
      setSavingSettings(false);
    }
  };

  const outlet = dashboardData?.outlet || {};
  const metrics = dashboardData?.metrics || {};
  const topItems = dashboardData?.topItems || [];

  const filteredMenuItems = menuItems.filter((m) =>
    m.name?.toLowerCase().includes(menuSearch.toLowerCase()) ||
    m.category?.toLowerCase().includes(menuSearch.toLowerCase())
  );

  const filteredOrders = orders.filter((o) => {
    if (orderStatusFilter === 'ALL') return true;
    return o.orderStatus === orderStatusFilter;
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 pb-16">
      {/* Top Banner & Outlet Header */}
      <div className="bg-white border-b border-slate-200 sticky top-16 z-20 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center space-x-3">
              <div className="w-12 h-12 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                <Store className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                    {outlet.name || 'Outlet Administration'}
                  </h1>
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                    Sub Admin: {user?.name || 'Assigned Manager'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 flex items-center space-x-2 mt-0.5">
                  <span>Code: <strong className="text-slate-700">{outlet.code || 'OUTLET'}</strong></span>
                  <span>•</span>
                  <span>Type: <strong className="text-slate-700">{outlet.type || 'Main Canteen'}</strong></span>
                  <span>•</span>
                  <span>Location: <strong className="text-slate-700">{outlet.location || 'Campus Center'}</strong></span>
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-3 flex-wrap">
              {/* Status Switch */}
              <button
                type="button"
                onClick={handleToggleOutletStatus}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition border ${
                  outlet.isOpen
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                    : 'bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100'
                }`}
                title="Toggle Outlet Open / Closed"
              >
                <Power className="w-3.5 h-3.5" />
                <span>{outlet.isOpen ? 'Outlet is OPEN' : 'Outlet is CLOSED'}</span>
              </button>

              <button
                type="button"
                onClick={loadData}
                disabled={isRefreshing}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center space-x-1.5 transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* Sub Navigation Tabs */}
          <div className="flex items-center space-x-1 overflow-x-auto mt-4 pt-2 border-t border-slate-100 scrollbar-none">
            {[
              { id: 'overview', label: 'Overview & Metrics', icon: TrendingUp },
              { id: 'menu', label: `Menu Items (${menuItems.length})`, icon: Utensils },
              { id: 'staff', label: `Staff Team (${staffList.length})`, icon: Users },
              { id: 'orders', label: `Live Orders (${orders.length})`, icon: ShoppingBag },
              { id: 'settings', label: 'Operating Settings', icon: Sliders },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as ActiveTab)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center space-x-2 shrink-0 transition ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Notifications / Alerts */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
        {successMsg && (
          <div className="p-3 mb-4 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-medium flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {error && (
          <div className="p-3 mb-4 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 text-xs font-medium flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {isLoading ? (
          <div className="py-24 flex flex-col items-center justify-center space-y-3 text-slate-400">
            <div className="w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs font-semibold">Loading Outlet Dashboard...</span>
          </div>
        ) : (
          <>
            {/* TAB 1: OVERVIEW */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* Metric Cards Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                    <div className="flex items-center justify-between text-slate-500 mb-1">
                      <span className="text-xs font-semibold">Today's Revenue</span>
                      <DollarSign className="w-4 h-4 text-emerald-600" />
                    </div>
                    <div className="text-xl font-extrabold text-slate-900">
                      ₹{(metrics.todayRevenue || 0).toLocaleString()}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">Paid tokens only</div>
                  </div>

                  <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                    <div className="flex items-center justify-between text-slate-500 mb-1">
                      <span className="text-xs font-semibold">Total Orders</span>
                      <ShoppingBag className="w-4 h-4 text-indigo-600" />
                    </div>
                    <div className="text-xl font-extrabold text-slate-900">
                      {metrics.todayOrders || 0}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">Today's intake</div>
                  </div>

                  <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                    <div className="flex items-center justify-between text-slate-500 mb-1">
                      <span className="text-xs font-semibold">Pending Cash</span>
                      <Clock className="w-4 h-4 text-amber-600" />
                    </div>
                    <div className="text-xl font-extrabold text-amber-600">
                      {metrics.pendingPaymentCount || 0}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">Pay at counter</div>
                  </div>

                  <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                    <div className="flex items-center justify-between text-slate-500 mb-1">
                      <span className="text-xs font-semibold">In Preparation</span>
                      <Utensils className="w-4 h-4 text-blue-600" />
                    </div>
                    <div className="text-xl font-extrabold text-blue-600">
                      {metrics.preparingCount || 0}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">Kitchen active</div>
                  </div>

                  <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                    <div className="flex items-center justify-between text-slate-500 mb-1">
                      <span className="text-xs font-semibold">Ready for Dispense</span>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    </div>
                    <div className="text-xl font-extrabold text-emerald-600">
                      {metrics.readyCount || 0}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">At counter</div>
                  </div>

                  <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                    <div className="flex items-center justify-between text-slate-500 mb-1">
                      <span className="text-xs font-semibold">Low Stock Items</span>
                      <AlertTriangle className="w-4 h-4 text-rose-600" />
                    </div>
                    <div className="text-xl font-extrabold text-rose-600">
                      {metrics.lowStockCount || 0}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">Need restock</div>
                  </div>
                </div>

                {/* Split Layout: Top Items & Recent Activity */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Top Items */}
                  <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                        <Sparkles className="w-4 h-4 text-amber-500" />
                        <span>Top Selling Items</span>
                      </h3>
                      <button
                        onClick={() => setActiveTab('menu')}
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                      >
                        Manage Catalog →
                      </button>
                    </div>

                    {topItems.length === 0 ? (
                      <div className="text-xs text-slate-400 py-6 text-center">No item sales recorded today yet.</div>
                    ) : (
                      <div className="space-y-2.5">
                        {topItems.map((item: any, idx: number) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100"
                          >
                            <div className="flex items-center space-x-3">
                              <span className="w-6 h-6 rounded-lg bg-indigo-100 text-indigo-700 text-xs font-extrabold flex items-center justify-center">
                                #{idx + 1}
                              </span>
                              <div>
                                <div className="text-xs font-bold text-slate-800">{item.name}</div>
                                <div className="text-[11px] text-slate-500">₹{item.price} • Left: {item.available}</div>
                              </div>
                            </div>
                            <div className="text-right">
                              <span className="text-xs font-extrabold text-indigo-600">{item.sold} sold</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Outlet Quick Controls */}
                  <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                    <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                      <Store className="w-4 h-4 text-indigo-600" />
                      <span>Outlet Operating Status</span>
                    </h3>

                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Assigned Food Outlet</span>
                        <strong className="text-slate-900">{outlet.name} ({outlet.code})</strong>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Assigned Sub-Admin</span>
                        <strong className="text-slate-900">{user?.name} ({user?.email})</strong>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Active Staff Count</span>
                        <span className="font-bold text-indigo-600">{staffList.length} staff members</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Operating Hours</span>
                        <span className="text-slate-800 font-medium">
                          {settings?.openingTime || '08:00'} - {settings?.closingTime || '17:00'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Lunch Pre-Order Cutoff</span>
                        <span className="font-bold text-orange-600">
                          {settings?.lunchCutoffTime || '10:30'} AM IST
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        onClick={() => setActiveTab('menu')}
                        className="px-3 py-2 rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-bold text-center transition"
                      >
                        Adjust Food Stock
                      </button>
                      <button
                        onClick={() => setActiveTab('staff')}
                        className="px-3 py-2 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-bold text-center transition"
                      >
                        Manage Staff Credentials
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: MENU & STOCK MANAGEMENT */}
            {activeTab === 'menu' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      placeholder="Search menu items..."
                      value={menuSearch}
                      onChange={(e) => setMenuSearch(e.target.value)}
                      className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowAddMenuModal(true)}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center space-x-1.5 transition shadow-xs"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add New Menu Item</span>
                  </button>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-3">Item Name</th>
                          <th className="px-4 py-3">Category</th>
                          <th className="px-4 py-3">Price</th>
                          <th className="px-4 py-3">Live Stock</th>
                          <th className="px-4 py-3">Daily Restock</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredMenuItems.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                              No menu items found.
                            </td>
                          </tr>
                        ) : (
                          filteredMenuItems.map((item) => {
                            const isLowStock = item.availableQuantity <= item.lowStockThreshold;
                            return (
                              <tr key={item.id} className="hover:bg-slate-50/80 transition">
                                <td className="px-4 py-3">
                                  <div className="font-bold text-slate-900">{item.name}</div>
                                  <div className="text-[11px] text-slate-400 truncate max-w-xs">{item.description}</div>
                                </td>
                                <td className="px-4 py-3">
                                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold">
                                    {item.category}
                                  </span>
                                </td>
                                <td className="px-4 py-3 font-bold text-slate-900">₹{item.price}</td>
                                <td className="px-4 py-3">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                      item.availableQuantity === 0
                                        ? 'bg-rose-100 text-rose-700'
                                        : isLowStock
                                        ? 'bg-amber-100 text-amber-700'
                                        : 'bg-emerald-100 text-emerald-700'
                                    }`}
                                  >
                                    {item.availableQuantity} left
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-slate-600 font-medium">
                                  {item.dailyRestockQuantity || 50} units
                                </td>
                                <td className="px-4 py-3">
                                  <button
                                    onClick={() => handleToggleMenuItem(item.id)}
                                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition ${
                                      item.isAvailable
                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                                        : 'bg-rose-50 text-rose-700 border border-rose-300'
                                    }`}
                                  >
                                    {item.isAvailable ? 'In Stock' : 'Out of Stock'}
                                  </button>
                                </td>
                                <td className="px-4 py-3 text-right space-x-2">
                                  <button
                                    onClick={() => {
                                      setEditingStockItem(item);
                                      setStockAdjustment(0);
                                    }}
                                    className="px-2 py-1 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold"
                                  >
                                    Adjust Stock
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: STAFF MANAGEMENT */}
            {activeTab === 'staff' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Assigned Staff Members</h3>
                    <p className="text-xs text-slate-500">
                      Staff members have access to Kitchen Kanban, Counter Dispensing, and POS Cashiering.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowAddStaffModal(true)}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center space-x-1.5 transition shadow-xs"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Outlet Staff</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {staffList.length === 0 ? (
                    <div className="col-span-full py-12 text-center text-slate-400 text-xs">
                      No staff members assigned to this outlet yet.
                    </div>
                  ) : (
                    staffList.map((member) => (
                      <div
                        key={member.id}
                        className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2.5">
                            <div className="w-9 h-9 rounded-full bg-indigo-100 text-indigo-700 font-extrabold flex items-center justify-center text-xs">
                              {member.name.slice(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <div className="text-xs font-bold text-slate-900">{member.name}</div>
                              <div className="text-[11px] text-slate-500">{member.email}</div>
                            </div>
                          </div>

                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              member.isActive !== false
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {member.isActive !== false ? 'ACTIVE' : 'DISABLED'}
                          </span>
                        </div>

                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                          <button
                            onClick={() => handleToggleStaff(member.id)}
                            className={`px-2 py-1 rounded text-[11px] font-semibold transition ${
                              member.isActive !== false
                                ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            {member.isActive !== false ? 'Deactivate' : 'Activate'}
                          </button>

                          <button
                            onClick={() => handleResendStaffActivation(member.id)}
                            className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold"
                            title="Generate a new activation link"
                          >
                            Activation URL
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: LIVE ORDERS QUEUE */}
            {activeTab === 'orders' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                  <div className="flex items-center space-x-2 overflow-x-auto">
                    {['ALL', 'PAYMENT_PENDING', 'PLACED', 'PREPARING', 'READY_FOR_PICKUP', 'CLAIMED'].map((st) => (
                      <button
                        key={st}
                        onClick={() => setOrderStatusFilter(st)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                          orderStatusFilter === st
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {st.replace(/_/g, ' ')}
                      </button>
                    ))}
                  </div>

                  <span className="text-xs text-slate-500 font-semibold">
                    Showing {filteredOrders.length} orders
                  </span>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-3">Order # & Token</th>
                          <th className="px-4 py-3">Student</th>
                          <th className="px-4 py-3">Items Summary</th>
                          <th className="px-4 py-3">Amount</th>
                          <th className="px-4 py-3">Payment</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredOrders.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                              No orders found matching the filter.
                            </td>
                          </tr>
                        ) : (
                          filteredOrders.map((order) => (
                            <tr key={order.id} className="hover:bg-slate-50/80 transition">
                              <td className="px-4 py-3">
                                <div className="font-bold text-slate-900">{order.orderNumber}</div>
                                {order.token ? (
                                  <span className="inline-block mt-0.5 px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[11px] font-extrabold">
                                    Token: {order.token}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-slate-400">No token yet</span>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-semibold text-slate-800">{order.studentName || 'Student'}</div>
                                <div className="text-[10px] text-slate-400">{order.userId}</div>
                              </td>
                              <td className="px-4 py-3 text-slate-700 max-w-xs truncate">
                                {order.itemsSummary || 'Multiple items'}
                              </td>
                              <td className="px-4 py-3 font-bold text-slate-900">₹{order.total}</td>
                              <td className="px-4 py-3">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    order.paymentStatus === 'SUCCESS'
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : 'bg-amber-100 text-amber-700'
                                  }`}
                                >
                                  {order.paymentStatus} ({order.paymentMethod || 'ONLINE'})
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                    order.orderStatus === 'PLACED'
                                      ? 'bg-blue-100 text-blue-700'
                                      : order.orderStatus === 'PREPARING'
                                      ? 'bg-amber-100 text-amber-700'
                                      : order.orderStatus === 'READY_FOR_PICKUP'
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : order.orderStatus === 'CLAIMED'
                                      ? 'bg-slate-100 text-slate-700'
                                      : 'bg-rose-100 text-rose-700'
                                  }`}
                                >
                                  {order.orderStatus}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right space-x-1.5">
                                {order.paymentStatus === 'PENDING' && (
                                  <button
                                    onClick={() => handleConfirmCashPayment(order.id)}
                                    className="px-2 py-1 rounded bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold"
                                  >
                                    Confirm Cash
                                  </button>
                                )}
                                {order.orderStatus === 'PLACED' && (
                                  <button
                                    onClick={() => handleAdvanceOrderStatus(order.id, 'PREPARING')}
                                    className="px-2 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold"
                                  >
                                    Start Prep
                                  </button>
                                )}
                                {order.orderStatus === 'PREPARING' && (
                                  <button
                                    onClick={() => handleAdvanceOrderStatus(order.id, 'READY_FOR_PICKUP')}
                                    className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                                  >
                                    Ready
                                  </button>
                                )}
                                {order.orderStatus === 'READY_FOR_PICKUP' && (
                                  <button
                                    onClick={() => handleAdvanceOrderStatus(order.id, 'CLAIMED')}
                                    className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold"
                                  >
                                    Dispense
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: OUTLET SETTINGS */}
            {activeTab === 'settings' && (
              <div className="max-w-2xl bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
                <h3 className="font-bold text-slate-900 text-base mb-1">Outlet Operating Configuration</h3>
                <p className="text-xs text-slate-500 mb-6">
                  Manage schedule timings, lunch pre-order cutoff, and accepted payment methods for this outlet.
                </p>

                {settings ? (
                  <form onSubmit={handleSaveSettings} className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Opening Time (IST)</label>
                        <input
                          type="time"
                          value={settings.openingTime || '08:00'}
                          onChange={(e) => setSettings({ ...settings, openingTime: e.target.value })}
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Closing Time (IST)</label>
                        <input
                          type="time"
                          value={settings.closingTime || '17:00'}
                          onChange={(e) => setSettings({ ...settings, closingTime: e.target.value })}
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Lunch Pre-Order Cutoff Time (IST)
                      </label>
                      <input
                        type="time"
                        value={settings.lunchCutoffTime || '10:30'}
                        onChange={(e) => setSettings({ ...settings, lunchCutoffTime: e.target.value })}
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      <span className="text-[11px] text-slate-400 mt-0.5 block">
                        Lunch meals will lock for student pre-orders after this time.
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Contact Phone</label>
                        <input
                          type="text"
                          value={settings.phone || ''}
                          onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Campus Location</label>
                        <input
                          type="text"
                          value={settings.location || ''}
                          onChange={(e) => setSettings({ ...settings, location: e.target.value })}
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      <label className="flex items-center space-x-2 text-xs font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settings.allowCounterPayment ?? true}
                          onChange={(e) => setSettings({ ...settings, allowCounterPayment: e.target.checked })}
                          className="rounded text-indigo-600 focus:ring-indigo-500"
                        />
                        <span>Allow Pay at Counter (Cash / Walk-in)</span>
                      </label>

                      <label className="flex items-center space-x-2 text-xs font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settings.allowOnlinePayment ?? true}
                          onChange={(e) => setSettings({ ...settings, allowOnlinePayment: e.target.checked })}
                          className="rounded text-indigo-600 focus:ring-indigo-500"
                        />
                        <span>Allow Online Pre-Payment (UPI / Cards)</span>
                      </label>
                    </div>

                    <button
                      type="submit"
                      disabled={savingSettings}
                      className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition shadow-xs disabled:opacity-50 mt-4"
                    >
                      {savingSettings ? 'Saving Settings...' : 'Save Outlet Settings'}
                    </button>
                  </form>
                ) : (
                  <div className="text-xs text-slate-400 py-6">Loading settings...</div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* MODAL: ADD STAFF */}
      {showAddStaffModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm">Add New Staff Member</h3>
              <button
                onClick={() => setShowAddStaffModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateStaff} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Staff Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Anand Kumar"
                  value={newStaff.name}
                  onChange={(e) => setNewStaff({ ...newStaff, name: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Staff Work Email</label>
                <input
                  type="email"
                  required
                  placeholder="e.g. staff.mc@cetkr.ac.in"
                  value={newStaff.email}
                  onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Initial Password</label>
                <input
                  type="password"
                  required
                  placeholder="At least 6 characters"
                  value={newStaff.password}
                  onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="pt-2 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowAddStaffModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingStaff}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-50"
                >
                  {savingStaff ? 'Saving...' : 'Create Staff Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD MENU ITEM */}
      {showAddMenuModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm">Add Item to {outlet.name}</h3>
              <button
                onClick={() => setShowAddMenuModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateMenuItem} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Item Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Masala Dosa"
                  value={newMenuItem.name}
                  onChange={(e) => setNewMenuItem({ ...newMenuItem, name: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Category</label>
                  <select
                    value={newMenuItem.category}
                    onChange={(e) => setNewMenuItem({ ...newMenuItem, category: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="Breakfast">Breakfast</option>
                    <option value="Lunch">Lunch</option>
                    <option value="Snacks">Snacks</option>
                    <option value="Beverages">Beverages</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Price (₹)</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={newMenuItem.price}
                    onChange={(e) => setNewMenuItem({ ...newMenuItem, price: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Initial Stock</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={newMenuItem.availableQuantity}
                    onChange={(e) => setNewMenuItem({ ...newMenuItem, availableQuantity: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Daily Restock</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={newMenuItem.dailyRestockQuantity}
                    onChange={(e) => setNewMenuItem({ ...newMenuItem, dailyRestockQuantity: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowAddMenuModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMenu}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-50"
                >
                  {savingMenu ? 'Adding Item...' : 'Save Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADJUST STOCK */}
      {editingStockItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4">
            <h3 className="font-bold text-slate-900 text-sm">
              Adjust Stock: {editingStockItem.name}
            </h3>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Current Stock:</span>
                <strong className="text-slate-900">{editingStockItem.availableQuantity} units</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Resulting Stock:</span>
                <strong className="text-indigo-600 font-bold">
                  {Math.max(0, editingStockItem.availableQuantity + stockAdjustment)} units
                </strong>
              </div>
            </div>

            <div className="text-xs space-y-2">
              <label className="block font-bold text-slate-700">Stock Adjustment</label>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setStockAdjustment((prev) => prev - 10)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold"
                >
                  -10
                </button>
                <button
                  type="button"
                  onClick={() => setStockAdjustment((prev) => prev - 1)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold"
                >
                  -1
                </button>
                <input
                  type="number"
                  value={stockAdjustment}
                  onChange={(e) => setStockAdjustment(Number(e.target.value))}
                  className="flex-1 text-center py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-bold"
                />
                <button
                  type="button"
                  onClick={() => setStockAdjustment((prev) => prev + 1)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold"
                >
                  +1
                </button>
                <button
                  type="button"
                  onClick={() => setStockAdjustment((prev) => prev + 10)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold"
                >
                  +10
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingStockItem(null)}
                className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveStock}
                disabled={savingStock}
                className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {savingStock ? 'Saving...' : 'Apply Stock Change'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
