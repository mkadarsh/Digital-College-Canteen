import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '../../api/client';
import { Category, MenuItem } from '../../types';
import { AdminNavTabs } from '../../components/common/AdminNavTabs';
import {
  Utensils,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  Search,
  X,
  IndianRupee,
  AlertTriangle,
  RotateCcw,
  Eye,
  EyeOff,
  Package,
  Layers,
  ShieldCheck,
  Sparkles,
  Check,
} from 'lucide-react';
import { getFoodFallbackImage, FALLBACK_FOOD_IMAGES } from '../../utils/imageFallbacks';

const DEFAULT_FOOD_IMAGE = FALLBACK_FOOD_IMAGES.default;

// Sample quick-pick food images for rapid additions
const SAMPLE_IMAGE_PRESETS = [
  { label: 'Idli / Sambar', url: 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=800&auto=format&fit=crop&q=80' },
  { label: 'Crispy Dosa', url: 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?w=800&auto=format&fit=crop&q=80' },
  { label: 'Kerala Meals', url: 'https://images.unsplash.com/photo-1610057099443-fde8c4d50f91?w=800&auto=format&fit=crop&q=80' },
  { label: 'Biriyani', url: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=800&auto=format&fit=crop&q=80' },
  { label: 'Samosa / Snacks', url: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?w=800&auto=format&fit=crop&q=80' },
  { label: 'Tea / Coffee', url: 'https://images.unsplash.com/photo-1576092768241-dec231879fc3?w=800&auto=format&fit=crop&q=80' },
  { label: 'Fresh Juice', url: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=800&auto=format&fit=crop&q=80' },
];

export const MenuManagementPage: React.FC = () => {
  const [items, setItems] = useState<any[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'disabled' | 'low_stock' | 'sold_out' | 'archived'>('all');
  const [showArchived, setShowArchived] = useState(true);
  const [isLoading, setIsLoading] = useState(true);

  // Edit / Create Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<any | null>(null);
  const [formData, setFormData] = useState({
    categoryId: '',
    name: '',
    description: '',
    price: 40,
    imageUrl: DEFAULT_FOOD_IMAGE,
    isVegetarian: true,
    availableQuantity: 40,
    lowStockThreshold: 10,
    dailyRestockQuantity: 40,
    autoRestockEnabled: true,
  });

  // Delete / Soft-Delete confirmation state
  const [itemToDelete, setItemToDelete] = useState<any | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Action Feedback state
  const [actionFeedback, setActionFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchMenu = useCallback(async () => {
    try {
      setErrorMessage(null);
      const [menuRes, catRes] = await Promise.all([
        api.getAdminMenu(showArchived),
        api.getCategories(),
      ]);
      if (menuRes.success) setItems(menuRes.data);
      if (catRes.success) setCategories(catRes.data);
    } catch (err: any) {
      console.error('Failed to load menu data:', err);
      setErrorMessage(err?.message || 'Unable to connect to the canteen server.');
    } finally {
      setIsLoading(false);
    }
  }, [showArchived]);

  useEffect(() => {
    fetchMenu();
  }, [fetchMenu]);

  // Auto-dismiss feedback after 4 seconds
  useEffect(() => {
    if (!actionFeedback) return;
    const timer = setTimeout(() => setActionFeedback(null), 4000);
    return () => clearTimeout(timer);
  }, [actionFeedback]);

  const openCreateModal = () => {
    setEditingItem(null);
    setFormData({
      categoryId: categories[0]?.id || 'cat_breakfast',
      name: '',
      description: '',
      price: 40,
      imageUrl: DEFAULT_FOOD_IMAGE,
      isVegetarian: true,
      availableQuantity: 40,
      lowStockThreshold: 10,
      dailyRestockQuantity: 40,
      autoRestockEnabled: true,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (item: any) => {
    setEditingItem(item);
    setFormData({
      categoryId: item.categoryId,
      name: item.name,
      description: item.description || '',
      price: item.price,
      imageUrl: item.imageUrl || DEFAULT_FOOD_IMAGE,
      isVegetarian: Boolean(item.isVegetarian),
      availableQuantity: item.availableQuantity,
      lowStockThreshold: item.lowStockThreshold || 10,
      dailyRestockQuantity: item.dailyRestockQuantity ?? (item.availableQuantity || 40),
      autoRestockEnabled: item.autoRestockEnabled ?? true,
    });
    setIsModalOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setActionFeedback({ type: 'error', message: 'Item name is required.' });
      return;
    }
    if (formData.price <= 0) {
      setActionFeedback({ type: 'error', message: 'Price must be greater than zero.' });
      return;
    }

    try {
      if (editingItem) {
        await api.updateMenuItem(editingItem.id, formData);
        setActionFeedback({ type: 'success', message: `"${formData.name}" updated successfully.` });
      } else {
        await api.createMenuItem(formData);
        setActionFeedback({ type: 'success', message: `"${formData.name}" added to menu catalog.` });
      }
      setIsModalOpen(false);
      await fetchMenu();
    } catch (err: any) {
      setActionFeedback({ type: 'error', message: err.message || 'Failed to save menu item.' });
    }
  };

  const handleToggle = async (itemId: string, itemName: string, currentStatus: boolean) => {
    try {
      await api.toggleMenuItem(itemId);
      setActionFeedback({
        type: 'success',
        message: `"${itemName}" is now ${!currentStatus ? 'ACTIVE and visible to students' : 'DISABLED'}`,
      });
      await fetchMenu();
    } catch (err: any) {
      setActionFeedback({ type: 'error', message: err.message || 'Failed to toggle item availability.' });
    }
  };

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    setIsDeleting(true);
    try {
      const res = await api.deleteMenuItem(itemToDelete.id);
      setActionFeedback({
        type: 'success',
        message: res.message || `"${itemToDelete.name}" soft-deleted. Past order history remains preserved.`,
      });
      setItemToDelete(null);
      await fetchMenu();
    } catch (err: any) {
      setActionFeedback({
        type: 'error',
        message: err.message || 'Failed to remove menu item.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRestoreItem = async (item: any) => {
    try {
      const res = await api.restoreMenuItem(item.id);
      setActionFeedback({
        type: 'success',
        message: res.message || `"${item.name}" restored and reactivated on the menu.`,
      });
      await fetchMenu();
    } catch (err: any) {
      setActionFeedback({
        type: 'error',
        message: err.message || 'Failed to restore menu item.',
      });
    }
  };

  // Compute Catalog Statistics
  const stats = useMemo(() => {
    const activeItems = items.filter((i) => i.isActive !== false);
    const inStock = activeItems.filter((i) => i.availableQuantity > 0 && i.isAvailable);
    const lowStock = activeItems.filter((i) => i.availableQuantity > 0 && i.availableQuantity <= (i.lowStockThreshold || 10));
    const soldOut = activeItems.filter((i) => i.availableQuantity <= 0 || !i.isAvailable);
    const archived = items.filter((i) => i.isActive === false);
    const avgPrice = activeItems.length > 0
      ? activeItems.reduce((acc, it) => acc + (it.price || 0), 0) / activeItems.length
      : 0;

    return {
      totalActive: activeItems.length,
      inStock: inStock.length,
      lowStock: lowStock.length,
      soldOut: soldOut.length,
      archived: archived.length,
      avgPrice: Math.round(avgPrice),
    };
  }, [items]);

  // Filter Items
  const filteredItems = useMemo(() => {
    return items.filter((it) => {
      // Category filter
      if (selectedCategory !== 'all' && it.categoryId !== selectedCategory) return false;

      // Search query
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesName = it.name.toLowerCase().includes(q);
        const matchesDesc = (it.description || '').toLowerCase().includes(q);
        const matchesCat = (it.categoryName || '').toLowerCase().includes(q);
        if (!matchesName && !matchesDesc && !matchesCat) return false;
      }

      // Status filter
      const isArchived = it.isActive === false;
      if (statusFilter === 'archived' && !isArchived) return false;
      if (statusFilter === 'active' && (isArchived || !it.isAvailable || it.availableQuantity <= 0)) return false;
      if (statusFilter === 'disabled' && (isArchived || it.isAvailable)) return false;
      if (statusFilter === 'low_stock' && (isArchived || it.availableQuantity <= 0 || it.availableQuantity > (it.lowStockThreshold || 10))) return false;
      if (statusFilter === 'sold_out' && (isArchived || it.availableQuantity > 0)) return false;

      if (!showArchived && isArchived) return false;

      return true;
    });
  }, [items, selectedCategory, search, statusFilter, showArchived]);

  return (
    <>
      <AdminNavTabs />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <Utensils className="w-6 h-6 text-purple-600" />
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              Menu Management & Food Catalog
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Add, update pricing, toggle daily availability, and manage items with historical order safety.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <button
            id="add-menu-item-btn"
            onClick={openCreateModal}
            className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 active:bg-purple-800 text-white font-bold text-xs shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            <span>Add Menu Item</span>
          </button>
        </div>
      </div>

      {/* Action Feedback Banner */}
      {errorMessage && (
        <div className="flex items-center justify-between p-4 rounded-2xl border border-rose-200 bg-rose-50 text-xs font-medium text-rose-800 animate-in fade-in duration-150">
          <div className="flex items-center space-x-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            onClick={() => {
              setIsLoading(true);
              fetchMenu();
            }}
            className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {actionFeedback && (
        <div
          className={`flex items-center justify-between p-3.5 rounded-2xl border text-xs font-medium animate-in fade-in duration-150 ${
            actionFeedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          <div className="flex items-center space-x-2">
            {actionFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{actionFeedback.message}</span>
          </div>
          <button
            onClick={() => setActionFeedback(null)}
            className="text-slate-400 hover:text-slate-600"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Overview Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs flex items-center space-x-3">
          <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500">Active Catalog</div>
            <div className="text-base font-black text-slate-900 font-mono">{stats.totalActive} Items</div>
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs flex items-center space-x-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500">In Stock</div>
            <div className="text-base font-black text-emerald-700 font-mono">{stats.inStock} Items</div>
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs flex items-center space-x-3">
          <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500">Low / Sold Out</div>
            <div className="text-base font-black text-amber-700 font-mono">{stats.lowStock + stats.soldOut} Items</div>
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs flex items-center space-x-3">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <IndianRupee className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500">Avg Dish Price</div>
            <div className="text-base font-black text-blue-700 font-mono">₹{stats.avgPrice}</div>
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs flex items-center space-x-3 col-span-2 sm:col-span-1">
          <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500">Soft-Deleted</div>
            <div className="text-base font-black text-slate-700 font-mono">{stats.archived} Items</div>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              id="menu-search-input"
              type="text"
              placeholder="Search by dish name, description, or category..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Category Dropdown */}
            <select
              id="category-filter-select"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl font-medium focus:outline-hidden text-slate-700"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.prefix})
                </option>
              ))}
            </select>

            {/* Status Dropdown */}
            <select
              id="status-filter-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl font-medium focus:outline-hidden text-slate-700"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active & In Stock</option>
              <option value="low_stock">Low Stock (≤10)</option>
              <option value="sold_out">Sold Out (0)</option>
              <option value="disabled">Disabled</option>
              <option value="archived">Soft-Deleted / Archived</option>
            </select>

            {/* Include Archived Toggle */}
            <label className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="w-3.5 h-3.5 text-purple-600 rounded"
              />
              <span>Show Archived</span>
            </label>
          </div>
        </div>

        {/* Quick Category Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
          <button
            onClick={() => setSelectedCategory('all')}
            className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
              selectedCategory === 'all'
                ? 'bg-purple-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            All ({items.length})
          </button>
          {categories.map((cat) => {
            const catItemCount = items.filter((it) => it.categoryId === cat.id && (showArchived || it.isActive !== false)).length;
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 ${
                  isSelected
                    ? 'bg-purple-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <span>{cat.name}</span>
                <span className={`px-1.5 py-0.2 rounded text-[10px] ${isSelected ? 'bg-purple-700 text-purple-100' : 'bg-slate-200 text-slate-600'}`}>
                  {catItemCount}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Menu Catalog Table */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
              <tr>
                <th className="p-4">Dish & Details</th>
                <th className="p-4">Category</th>
                <th className="p-4">Price (₹)</th>
                <th className="p-4">Diet</th>
                <th className="p-4">Stock & Daily Baseline</th>
                <th className="p-4">Visibility / Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredItems.map((item) => {
                const isArchived = item.isActive === false;
                const isSoldOut = item.availableQuantity <= 0;
                const isLowStock = !isSoldOut && item.availableQuantity <= (item.lowStockThreshold || 10);

                return (
                  <tr
                    key={item.id}
                    className={`hover:bg-slate-50 transition ${
                      isArchived ? 'bg-slate-50/70 opacity-75' : ''
                    }`}
                  >
                    {/* Item Image & Name */}
                    <td className="p-4">
                      <div className="flex items-center space-x-3">
                        <div className="relative shrink-0">
                          <img
                            src={item.imageUrl && item.imageUrl.trim() !== '' ? item.imageUrl : getFoodFallbackImage(item.categoryName || item.name)}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src = getFoodFallbackImage(item.categoryName || item.name);
                            }}
                            className={`w-12 h-12 rounded-xl object-cover border border-slate-200 ${
                              isArchived ? 'grayscale' : ''
                            }`}
                          />
                          {isArchived && (
                            <span className="absolute inset-0 bg-slate-900/40 rounded-xl flex items-center justify-center text-[10px] text-white font-bold">
                              Archived
                            </span>
                          )}
                        </div>
                        <div>
                          <div className="flex items-center space-x-2">
                            <span className="font-bold text-slate-900 text-sm">{item.name}</span>
                            {isArchived && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-700">
                                Soft-Deleted
                              </span>
                            )}
                          </div>
                          <div className="text-slate-400 text-[11px] max-w-xs truncate">
                            {item.description || 'Authentic campus canteen preparation'}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Category */}
                    <td className="p-4">
                      <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold text-[11px]">
                        <span className="font-mono font-bold text-purple-600">[{item.categoryPrefix || (item.categoryId === 'cat_lunch' ? 'L' : item.categoryId === 'cat_breakfast' ? 'B' : item.categoryId === 'cat_snacks' ? 'S' : 'D')}]</span>
                        <span>{item.categoryName || 'General'}</span>
                      </span>
                    </td>

                    {/* Price */}
                    <td className="p-4">
                      <div className="font-mono font-black text-slate-900 text-sm flex items-center space-x-0.5">
                        <span>₹{(item.price ?? 0).toFixed(2)}</span>
                      </div>
                    </td>

                    {/* Diet Veg / Non-Veg */}
                    <td className="p-4">
                      <span
                        className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                          item.isVegetarian
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : 'bg-rose-100 text-rose-800 border border-rose-200'
                        }`}
                      >
                        <span>{item.isVegetarian ? '🌱 VEG' : '🍗 NON-VEG'}</span>
                      </span>
                    </td>

                    {/* Stock & Baseline */}
                    <td className="p-4">
                      <div>
                        <div className="flex items-center space-x-2">
                          <span
                            className={`font-mono font-bold text-xs ${
                              isSoldOut
                                ? 'text-rose-600'
                                : isLowStock
                                ? 'text-amber-600'
                                : 'text-slate-800'
                            }`}
                          >
                            {item.availableQuantity} in stock
                          </span>
                          {isSoldOut && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-rose-100 text-rose-700">
                              SOLD OUT
                            </span>
                          )}
                          {isLowStock && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-100 text-amber-700">
                              LOW
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Daily Reset: {item.dailyRestockQuantity ?? item.availableQuantity ?? 40} qty
                        </div>
                      </div>
                    </td>

                    {/* Visibility & Toggle */}
                    <td className="p-4">
                      {isArchived ? (
                        <button
                          onClick={() => handleRestoreItem(item)}
                          className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-purple-100 text-purple-800 hover:bg-purple-200 transition"
                          title="Restore and reactivate this item on the menu"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Restore Item</span>
                        </button>
                      ) : (
                        <button
                          id={`toggle-item-${item.id}`}
                          onClick={() => handleToggle(item.id, item.name, item.isAvailable)}
                          className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold transition ${
                            item.isAvailable
                              ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                              : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                          }`}
                        >
                          {item.isAvailable ? (
                            <>
                              <Eye className="w-3 h-3 text-emerald-600" />
                              <span>ACTIVE</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3 h-3 text-slate-500" />
                              <span>DISABLED</span>
                            </>
                          )}
                        </button>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end space-x-1">
                        {!isArchived && (
                          <>
                            <button
                              id={`edit-item-${item.id}`}
                              onClick={() => openEditModal(item)}
                              className="p-2 text-slate-500 hover:text-purple-600 hover:bg-purple-50 rounded-lg transition"
                              title="Edit Item & Pricing"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              id={`delete-item-${item.id}`}
                              onClick={() => setItemToDelete(item)}
                              className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                              title="Remove / Soft-Delete from Menu"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        {isArchived && (
                          <button
                            onClick={() => handleRestoreItem(item)}
                            className="p-2 text-purple-600 hover:bg-purple-50 rounded-lg transition"
                            title="Reactivate Item"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredItems.length === 0 && !isLoading && (
                <tr>
                  <td colSpan={7} className="p-12 text-center text-slate-400 text-xs">
                    <div className="max-w-xs mx-auto space-y-2">
                      <Package className="w-8 h-8 mx-auto text-slate-300" />
                      <div className="font-bold text-slate-700 text-sm">No Menu Items Found</div>
                      <p className="text-slate-400">
                        {search || selectedCategory !== 'all' || statusFilter !== 'all'
                          ? 'Try clearing the search query or status filters.'
                          : 'Click "Add Menu Item" to create your first canteen dish.'}
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Remove / Soft-Delete Confirmation Modal */}
      {itemToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-100 flex items-center justify-center text-rose-600 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900">Remove Menu Item</h3>
                <p className="text-xs text-slate-500">Soft-delete protection for historical order records</p>
              </div>
            </div>

            {/* Item Summary Preview */}
            <div className="flex items-center space-x-3 p-3 bg-slate-50 rounded-2xl border border-slate-200">
              <img
                src={itemToDelete.imageUrl && itemToDelete.imageUrl.trim() !== '' ? itemToDelete.imageUrl : DEFAULT_FOOD_IMAGE}
                alt={itemToDelete.name}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = DEFAULT_FOOD_IMAGE;
                }}
                className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="font-bold text-slate-900 text-xs truncate">{itemToDelete.name}</div>
                <div className="flex items-center space-x-2 mt-0.5">
                  <span className="text-[11px] font-mono font-bold text-slate-700">₹{Number(itemToDelete.price).toFixed(2)}</span>
                  <span className="text-[10px] text-slate-400">•</span>
                  <span className="text-[10px] text-slate-500">{itemToDelete.categoryName || 'General'}</span>
                </div>
              </div>
            </div>

            {/* Audit & Integrity Notice */}
            <div className="p-3 bg-purple-50 rounded-2xl border border-purple-100 flex items-start space-x-2 text-[11px] text-purple-900">
              <ShieldCheck className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Audit Safety:</span> Removing this dish will hide it from future customer ordering while keeping all past tokens, receipts, and financial analytics intact.
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Are you sure you want to remove <span className="font-bold text-slate-900">{itemToDelete.name}</span> from the active menu?
            </p>

            <div className="pt-2 flex justify-end space-x-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setItemToDelete(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition"
              >
                Cancel
              </button>
              <button
                id="confirm-delete-btn"
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center space-x-1.5 px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 active:bg-rose-800 rounded-xl transition shadow-xs disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeleting ? 'Removing...' : 'Confirm Removal'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit / Create Item Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  {editingItem ? 'Edit Menu Item & Dynamic Price' : 'Add New Menu Item'}
                </h3>
                <p className="text-xs text-slate-500">Configure catalog details, pricing, and daily stock</p>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="space-y-4 text-xs">
              {/* Category */}
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Category</label>
                <select
                  id="form-category"
                  value={formData.categoryId}
                  onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
                  required
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-purple-500 focus:outline-hidden"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.prefix} Token Prefix)
                    </option>
                  ))}
                </select>
              </div>

              {/* Item Name */}
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Dish Name</label>
                <input
                  id="form-name"
                  type="text"
                  placeholder="e.g. Masala Dosa, Chicken Biriyani"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-purple-500 focus:outline-hidden font-medium"
                />
              </div>

              {/* Description */}
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Description / Ingredients</label>
                <textarea
                  id="form-description"
                  placeholder="Describe the dish ingredients and preparation..."
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  rows={2}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-purple-500 focus:outline-hidden"
                />
              </div>

              {/* Price and Stock Grid */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Price (₹ INR)</label>
                  <div className="relative">
                    <IndianRupee className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      id="form-price"
                      type="number"
                      value={formData.price}
                      onChange={(e) => setFormData({ ...formData, price: Number(e.target.value) })}
                      required
                      min={1}
                      step="0.5"
                      className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-xl font-mono font-black text-slate-900 focus:ring-2 focus:ring-purple-500 focus:outline-hidden"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Current Stock Qty</label>
                  <input
                    id="form-stock"
                    type="number"
                    value={formData.availableQuantity}
                    onChange={(e) => setFormData({ ...formData, availableQuantity: Number(e.target.value) })}
                    required
                    min={0}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono font-bold text-slate-800 focus:ring-2 focus:ring-purple-500 focus:outline-hidden"
                  />
                </div>
              </div>

              {/* Daily Restock & Low Stock Threshold */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Daily Restock Baseline</label>
                  <input
                    type="number"
                    value={formData.dailyRestockQuantity}
                    onChange={(e) => setFormData({ ...formData, dailyRestockQuantity: Number(e.target.value) })}
                    min={0}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono text-slate-700 focus:ring-2 focus:ring-purple-500 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Low Stock Alert (≤ Qty)</label>
                  <input
                    type="number"
                    value={formData.lowStockThreshold}
                    onChange={(e) => setFormData({ ...formData, lowStockThreshold: Number(e.target.value) })}
                    min={1}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono text-slate-700 focus:ring-2 focus:ring-purple-500 focus:outline-hidden"
                  />
                </div>
              </div>

              {/* Image URL & Quick Picker */}
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Dish Image URL</label>
                <div className="flex items-center space-x-2">
                  <input
                    id="form-image"
                    type="url"
                    value={formData.imageUrl}
                    onChange={(e) => setFormData({ ...formData, imageUrl: e.target.value })}
                    required
                    className="flex-1 px-3 py-2 border border-slate-200 rounded-xl font-mono text-[11px] focus:ring-2 focus:ring-purple-500 focus:outline-hidden"
                  />
                  <img
                    src={formData.imageUrl || DEFAULT_FOOD_IMAGE}
                    alt="Preview"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = DEFAULT_FOOD_IMAGE;
                    }}
                    className="w-9 h-9 rounded-xl object-cover border border-slate-200 shrink-0"
                  />
                </div>

                {/* Quick Presets */}
                <div className="mt-2">
                  <div className="text-[10px] text-slate-400 mb-1 flex items-center space-x-1">
                    <Sparkles className="w-3 h-3 text-purple-500" />
                    <span>Quick presets:</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {SAMPLE_IMAGE_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setFormData({ ...formData, imageUrl: preset.url })}
                        className="px-2 py-0.5 rounded bg-slate-100 hover:bg-purple-50 hover:text-purple-700 text-slate-600 text-[10px] font-medium transition"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Vegetarian Checkbox */}
              <div className="flex items-center space-x-2 pt-1">
                <input
                  type="checkbox"
                  id="form-is-vegetarian"
                  checked={formData.isVegetarian}
                  onChange={(e) => setFormData({ ...formData, isVegetarian: e.target.checked })}
                  className="w-4 h-4 text-emerald-600 rounded"
                />
                <label htmlFor="form-is-vegetarian" className="font-semibold text-slate-700 cursor-pointer">
                  Vegetarian Dish 🌱
                </label>
              </div>

              {/* Live Preview Card */}
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                  Student Catalog Preview
                </div>
                <div className="flex items-center space-x-3 bg-white p-2.5 rounded-xl border border-slate-200">
                  <img
                    src={formData.imageUrl || DEFAULT_FOOD_IMAGE}
                    alt="Preview"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = DEFAULT_FOOD_IMAGE;
                    }}
                    className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center space-x-2">
                      <span className="font-bold text-slate-900 text-xs truncate">
                        {formData.name || 'Dish Name'}
                      </span>
                      <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${formData.isVegetarian ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                        {formData.isVegetarian ? 'VEG' : 'NON-VEG'}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">
                      {formData.description || 'Description will appear here'}
                    </div>
                    <div className="font-mono font-black text-slate-900 text-xs mt-0.5">
                      ₹{Number(formData.price || 0).toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Form Buttons */}
              <div className="pt-3 flex justify-end space-x-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-slate-600 hover:bg-slate-50 font-semibold"
                >
                  Cancel
                </button>
                <button
                  id="save-menu-item-submit"
                  type="submit"
                  className="inline-flex items-center space-x-1.5 px-5 py-2 bg-purple-600 hover:bg-purple-700 active:bg-purple-800 text-white rounded-xl font-bold shadow-xs"
                >
                  <Check className="w-4 h-4" />
                  <span>{editingItem ? 'Save Changes' : 'Create Item'}</span>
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
