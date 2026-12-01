import React, { useState, useEffect } from 'react';
import { api } from '../../api/client';
import { AdminNavTabs } from '../../components/common/AdminNavTabs';
import { useAuth } from '../../context/AuthContext';
import { auth, syncOutletToFirestore } from '../../lib/firebase';

import {
  Store,
  Plus,
  Edit2,
  Trash2,
  Clock,
  MapPin,
  Phone,
  Power,
  Calendar,
  AlertCircle,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Search,
  UserCheck,
  Building2,
  Sparkles,
} from 'lucide-react';

interface FoodOutletItem {
  id: string;
  name: string;
  code: string;
  type: string;
  location?: string;
  building?: string;
  phone?: string;
  isActive: boolean;
  isOperatingDay?: boolean;
  openTime?: string;
  closeTime?: string;
  lunchCutoffTime?: string;
  subAdmin?: {
    id: string;
    name: string;
    email: string;
  } | null;
  activeTokensCount?: number;
  totalItemsCount?: number;
}

export const OutletsManagementPage: React.FC = () => {
  const { user } = useAuth();
  const [outlets, setOutlets] = useState<FoodOutletItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingOutlet, setEditingOutlet] = useState<FoodOutletItem | null>(null);

  // Form Fields
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [type, setType] = useState('MAIN_CANTEEN');
  const [location, setLocation] = useState('');
  const [building, setBuilding] = useState('');
  const [phone, setPhone] = useState('');
  const [openTime, setOpenTime] = useState('08:00');
  const [closeTime, setCloseTime] = useState('17:00');
  const [lunchCutoffTime, setLunchCutoffTime] = useState('10:30');
  const [isActive, setIsActive] = useState(true);
  const [isOperatingDay, setIsOperatingDay] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchOutlets = async () => {
    setIsLoading(true);
    try {
      const res = await api.getAdminOutlets();
      if (res.success && res.data) {
        setOutlets(res.data);
        // Mirror outlets into Firestore only when authenticated as verified Firebase admin
        if (auth.currentUser?.email === 'adarshmk199@gmail.com' && auth.currentUser?.emailVerified) {
          res.data.forEach((o: FoodOutletItem) => {
            syncOutletToFirestore({
              id: o.id,
              name: o.name,
              code: o.code,
              type: o.type,
              status: o.isActive ? 'ACTIVE' : 'INACTIVE',
              location: o.location,
              openingTime: o.openTime,
              closingTime: o.closeTime,
              lunchCutoffTime: o.lunchCutoffTime,
              assignedSubAdminId: o.subAdmin?.id,
            }).catch((e) => console.warn('Firestore outlet sync warning:', e));
          });
        }
      }

    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to load food outlets');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchOutlets();
  }, []);

  const showNotification = (msg: string, isError = false) => {
    if (isError) {
      setErrorMessage(msg);
      setTimeout(() => setErrorMessage(null), 5000);
    } else {
      setSuccessMessage(msg);
      setTimeout(() => setSuccessMessage(null), 4000);
    }
  };

  const handleOpenAddModal = () => {
    setEditingOutlet(null);
    setName('');
    setCode('');
    setType('MAIN_CANTEEN');
    setLocation('Main Campus Ground Floor');
    setBuilding('Admin Block');
    setPhone('+91 98765 43210');
    setOpenTime('08:00');
    setCloseTime('17:00');
    setLunchCutoffTime('10:30');
    setIsActive(true);
    setIsOperatingDay(true);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (outlet: FoodOutletItem) => {
    setEditingOutlet(outlet);
    setName(outlet.name);
    setCode(outlet.code);
    setType(outlet.type || 'MAIN_CANTEEN');
    setLocation(outlet.location || '');
    setBuilding(outlet.building || '');
    setPhone(outlet.phone || '');
    setOpenTime(outlet.openTime || '08:00');
    setCloseTime(outlet.closeTime || '17:00');
    setLunchCutoffTime(outlet.lunchCutoffTime || '10:30');
    setIsActive(Boolean(outlet.isActive));
    setIsOperatingDay(outlet.isOperatingDay !== false);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) {
      showNotification('Name and code are required', true);
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        code: code.trim().toUpperCase(),
        type,
        location: location.trim(),
        building: building.trim(),
        phone: phone.trim(),
        openTime,
        closeTime,
        lunchCutoffTime,
        isActive,
        isOperatingDay,
      };

      if (editingOutlet) {
        const res = await api.updateAdminOutlet(editingOutlet.id, payload);
        if (res.success) {
          showNotification(`Outlet "${name}" updated successfully`);
          setIsModalOpen(false);
          fetchOutlets();
        }
      } else {
        const res = await api.createAdminOutlet(payload);
        if (res.success) {
          showNotification(`Outlet "${name}" created successfully`);
          setIsModalOpen(false);
          fetchOutlets();
        }
      }
    } catch (err: any) {
      showNotification(err.message || 'Operation failed', true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (outlet: FoodOutletItem) => {
    setActionLoadingId(outlet.id);
    try {
      const res = await api.toggleAdminOutletStatus(outlet.id);
      if (res.success) {
        showNotification(res.message);
        fetchOutlets();
      }
    } catch (err: any) {
      showNotification(err.message || 'Failed to toggle status', true);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleToggleOperatingDay = async (outlet: FoodOutletItem) => {
    setActionLoadingId(outlet.id);
    try {
      const res = await api.toggleAdminOutletOperatingDay(outlet.id);
      if (res.success) {
        showNotification(res.message);
        fetchOutlets();
      }
    } catch (err: any) {
      showNotification(err.message || 'Failed to toggle operating day', true);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDeleteOutlet = async (outlet: FoodOutletItem) => {
    if (!window.confirm(`Are you sure you want to delete outlet "${outlet.name}" (${outlet.code})? All associated sub-admins will be unlinked.`)) {
      return;
    }
    setActionLoadingId(outlet.id);
    try {
      const res = await api.deleteAdminOutlet(outlet.id);
      if (res.success) {
        showNotification(res.message);
        fetchOutlets();
      }
    } catch (err: any) {
      showNotification(err.message || 'Failed to delete outlet', true);
    } finally {
      setActionLoadingId(null);
    }
  };

  const filteredOutlets = outlets.filter((o) => {
    const q = searchQuery.toLowerCase();
    return (
      o.name.toLowerCase().includes(q) ||
      o.code.toLowerCase().includes(q) ||
      (o.building && o.building.toLowerCase().includes(q)) ||
      (o.subAdmin && o.subAdmin.name.toLowerCase().includes(q))
    );
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Navigation tabs */}
      <AdminNavTabs />

      {/* Header Banner */}
      <div className="mt-6 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center space-x-2.5">
            <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">Food Outlets Management</h1>
              <p className="text-xs text-slate-500">
                Single-College Deployment: Configure active canteens, cafes, kiosks and their operating hours.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={fetchOutlets}
            disabled={isLoading}
            className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition"
            title="Refresh outlets"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={handleOpenAddModal}
            className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center space-x-2 shadow-xs transition"
          >
            <Plus className="w-4 h-4" />
            <span>Add Food Outlet</span>
          </button>
        </div>
      </div>

      {/* Notifications */}
      {successMessage && (
        <div className="mt-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center space-x-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}
      {errorMessage && (
        <div className="mt-4 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center space-x-2 animate-in fade-in">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Search Bar */}
      <div className="mt-6 flex items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by outlet name, code, building, or sub-admin..."
            className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
          />
        </div>
        <div className="text-xs text-slate-500 font-medium">
          Total: <strong className="text-slate-800">{outlets.length}</strong> Outlets
        </div>
      </div>

      {/* Outlets Grid */}
      {isLoading ? (
        <div className="mt-8 flex justify-center py-16">
          <div className="w-8 h-8 border-4 border-purple-600 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : filteredOutlets.length === 0 ? (
        <div className="mt-8 text-center py-16 bg-white rounded-2xl border border-slate-200 p-8">
          <Store className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-sm font-bold text-slate-800">No Food Outlets Found</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            {searchQuery ? 'No outlets match your search query.' : 'Get started by creating your first food outlet.'}
          </p>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredOutlets.map((outlet) => {
            const isProcessing = actionLoadingId === outlet.id;
            return (
              <div
                key={outlet.id}
                className={`bg-white rounded-2xl border ${
                  outlet.isActive ? 'border-slate-200' : 'border-rose-200 bg-rose-50/20'
                } shadow-xs p-5 flex flex-col justify-between transition hover:shadow-md`}
              >
                <div>
                  {/* Top Bar: Code and Badges */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center space-x-2">
                      <span className="px-2 py-0.5 rounded-md bg-purple-100 text-purple-800 font-mono font-extrabold text-xs">
                        {outlet.code}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        {outlet.type.replace('_', ' ')}
                      </span>
                    </div>

                    <div className="flex items-center space-x-1.5 text-xs">
                      <span
                        className={`font-bold ${
                          outlet.isActive ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {outlet.isActive ? 'Active' : 'Suspended'}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span
                        className={`font-medium ${
                          outlet.isOperatingDay !== false ? 'text-blue-700' : 'text-amber-800'
                        }`}
                      >
                        {outlet.isOperatingDay !== false ? 'Open Today' : 'Closed Today'}
                      </span>
                    </div>
                  </div>

                  {/* Name and Building */}
                  <h3 className="text-base font-bold text-slate-900 mt-2">{outlet.name}</h3>
                  <div className="flex items-center space-x-1.5 text-xs text-slate-500 mt-1">
                    <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{outlet.building || 'Campus Central'}</span>
                    {outlet.location && <span className="text-slate-400">· {outlet.location}</span>}
                  </div>

                  {/* Timing Box */}
                  <div className="mt-3.5 bg-slate-50 p-2.5 rounded-xl border border-slate-100 space-y-1 text-xs text-slate-600">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center space-x-1 text-slate-500">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span>Hours:</span>
                      </span>
                      <span className="font-semibold text-slate-800 font-mono tabular-nums">
                        {outlet.openTime || '08:00'} – {outlet.closeTime || '17:00'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-amber-700 font-medium">Lunch Cutoff:</span>
                      <span className="font-bold text-amber-800 font-mono tabular-nums">{outlet.lunchCutoffTime || '10:30'}</span>
                    </div>
                  </div>

                  {/* Sub-Admin Assignment */}
                  <div className="mt-3 pt-3 border-t border-slate-100">
                    <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider mb-1">
                      Assigned Sub-Admin
                    </div>
                    {outlet.subAdmin ? (
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center space-x-1.5">
                          <UserCheck className="w-3.5 h-3.5 text-indigo-600" />
                          <span className="font-bold text-slate-800">{outlet.subAdmin.name}</span>
                        </div>
                        <span className="text-slate-400 text-[11px] truncate max-w-[140px]">
                          {outlet.subAdmin.email}
                        </span>
                      </div>
                    ) : (
                      <div className="text-xs text-amber-600 font-semibold italic flex items-center space-x-1">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>No Sub-Admin assigned yet</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Actions Footer */}
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div className="flex items-center space-x-1">
                    <button
                      onClick={() => handleToggleOperatingDay(outlet)}
                      disabled={isProcessing}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                        outlet.isOperatingDay !== false
                          ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                          : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                      }`}
                      title="Toggle whether outlet is scheduled open today"
                    >
                      <Calendar className="w-3.5 h-3.5 inline mr-1" />
                      {outlet.isOperatingDay !== false ? 'Close Today' : 'Open Today'}
                    </button>

                    <button
                      onClick={() => handleToggleStatus(outlet)}
                      disabled={isProcessing}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                        outlet.isActive
                          ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                      }`}
                      title={outlet.isActive ? 'Suspend Outlet' : 'Activate Outlet'}
                    >
                      <Power className="w-3.5 h-3.5 inline mr-1" />
                      {outlet.isActive ? 'Suspend' : 'Activate'}
                    </button>
                  </div>

                  <div className="flex items-center space-x-1">
                    <button
                      onClick={() => handleOpenEditModal(outlet)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-purple-600 hover:bg-purple-50 transition"
                      title="Edit Outlet Details"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDeleteOutlet(outlet)}
                      disabled={isProcessing}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                      title="Delete Outlet"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">
                {editingOutlet ? `Edit Food Outlet: ${editingOutlet.name}` : 'Add New Food Outlet'}
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg leading-none"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Outlet Name *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Campus Cafe"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Outlet Code * <span className="text-slate-400 font-normal">(Prefix for tokens)</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="e.g. CF"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-mono font-bold uppercase text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Outlet Type</label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                  >
                    <option value="MAIN_CANTEEN">Main Canteen</option>
                    <option value="CAFE_BISTRO">Cafe & Bistro</option>
                    <option value="SNACK_BAR">Snack Bar</option>
                    <option value="KIOSK">Express Kiosk</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Building / Block</label>
                  <input
                    type="text"
                    value={building}
                    onChange={(e) => setBuilding(e.target.value)}
                    placeholder="e.g. North Academic Block"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Campus Location</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Ground Floor, Near Library"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Open Time</label>
                  <input
                    type="time"
                    value={openTime}
                    onChange={(e) => setOpenTime(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-xs text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Close Time</label>
                  <input
                    type="time"
                    value={closeTime}
                    onChange={(e) => setCloseTime(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-xs text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-amber-700 mb-1">Lunch Cutoff</label>
                  <input
                    type="time"
                    value={lunchCutoffTime}
                    onChange={(e) => setLunchCutoffTime(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-amber-300 bg-amber-50/40 rounded-xl text-xs font-bold text-amber-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Contact Phone</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-800"
                />
              </div>

              <div className="flex items-center space-x-6 pt-2">
                <label className="flex items-center space-x-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="w-4 h-4 text-purple-600 rounded-sm border-slate-300 focus:ring-purple-500"
                  />
                  <span>Active in System</span>
                </label>
                <label className="flex items-center space-x-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isOperatingDay}
                    onChange={(e) => setIsOperatingDay(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded-sm border-slate-300 focus:ring-blue-500"
                  />
                  <span>Operating Today</span>
                </label>
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-xs transition"
                >
                  {isSubmitting ? 'Saving...' : editingOutlet ? 'Save Changes' : 'Create Food Outlet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
