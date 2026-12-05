import React, { useEffect, useState } from 'react';
import { Search, RefreshCw, Sparkles } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import Badge from '../components/Badge.jsx';
import BestDealsModal from '../components/BestDealsModal.jsx';

export default function InventoryPage() {
  const { isAdmin, isManager } = useAuth();
  const canCompare = isAdmin || isManager;
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dealsTarget, setDealsTarget] = useState(null);

  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [stockStatus, setStockStatus] = useState('');

  const loadInventory = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (categoryId) params.set('category_id', categoryId);
      if (stockStatus) params.set('stock_status', stockStatus);
      const data = await apiRequest(`/api/inventory?${params.toString()}`);
      setRows(data);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    apiRequest('/api/categories').then(setCategories).catch(() => {});
  }, []);

  useEffect(() => {
    loadInventory();
  }, [search, categoryId, stockStatus]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Inventory Management</h2>
          <p className="text-sm text-slate-500">
            Real-time warehouse stock levels updated automatically on every inward and outward entry
          </p>
        </div>
        <button
          type="button"
          onClick={loadInventory}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product, SKU, or category..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={stockStatus}
          onChange={(e) => setStockStatus(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">All Stock Status</option>
          <option value="In Stock">In Stock</option>
          <option value="Low Stock">Low Stock</option>
          <option value="Out of Stock">Out of Stock</option>
        </select>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-400">
            Loading inventory...
          </div>
        ) : rows.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-400">
            No inventory records found.
          </div>
        ) : (
          rows.map((row) => {
            const isLowOrOut =
              row.stock_status === 'Low Stock' || row.stock_status === 'Out of Stock';
            return (
              <div key={row.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{row.product_name}</div>
                    <div className="text-xs font-mono text-slate-500">
                      {row.sku} · {row.category_name}
                    </div>
                  </div>
                  <Badge value={row.stock_status} />
                </div>
                <div className="grid grid-cols-4 gap-2 text-center text-xs bg-slate-50 rounded-lg p-2.5 border border-slate-200/70">
                  <div>
                    <span className="text-slate-500 block">Total</span>
                    <span className="font-semibold text-slate-800">{row.total_stock}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">In</span>
                    <span className="font-semibold text-emerald-700">+{row.stock_inward}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Out</span>
                    <span className="font-semibold text-amber-700">-{row.stock_outward}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Avail</span>
                    <span className="font-bold text-slate-900">{row.available_quantity}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Min Level: {row.minimum_stock_level}</span>
                  {canCompare && (
                    <button
                      type="button"
                      onClick={() => setDealsTarget({ id: row.product_id, name: row.product_name })}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium ${
                        isLowOrOut
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-300 text-slate-700'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Find Best Deals
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="hidden md:block bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
              <tr>
                <th className="py-3 px-4">Product Name</th>
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Total Stock</th>
                <th className="py-3 px-4">Stock Inward</th>
                <th className="py-3 px-4">Stock Outward</th>
                <th className="py-3 px-4">Available Quantity</th>
                <th className="py-3 px-4">Minimum Stock Level</th>
                <th className="py-3 px-4">Stock Status</th>
                {canCompare && <th className="py-3 px-4 text-right">Restock Deals</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={canCompare ? 10 : 9} className="py-10 text-center text-slate-400">
                    Loading inventory...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={canCompare ? 10 : 9} className="py-10 text-center text-slate-400">
                    No inventory records found.
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const isLowOrOut =
                    row.stock_status === 'Low Stock' || row.stock_status === 'Out of Stock';
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-medium text-slate-900">{row.product_name}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700">{row.sku}</td>
                      <td className="py-3 px-4 text-slate-600">{row.category_name}</td>
                      <td className="py-3 px-4 text-slate-700">{row.total_stock}</td>
                      <td className="py-3 px-4 text-emerald-700 font-medium">
                        +{row.stock_inward}
                      </td>
                      <td className="py-3 px-4 text-amber-700 font-medium">
                        -{row.stock_outward}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        {row.available_quantity}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{row.minimum_stock_level}</td>
                      <td className="py-3 px-4">
                        <Badge value={row.stock_status} />
                      </td>
                      {canCompare && (
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setDealsTarget({ id: row.product_id, name: row.product_name })
                            }
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                              isLowOrOut
                                ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs'
                                : 'border border-slate-300 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            Find Best Deals
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <BestDealsModal
        open={Boolean(dealsTarget)}
        onClose={() => setDealsTarget(null)}
        productId={dealsTarget?.id}
        productName={dealsTarget?.name}
      />
    </div>
  );
}
