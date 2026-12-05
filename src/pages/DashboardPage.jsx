import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Package,
  Boxes,
  ArrowDownToLine,
  ArrowUpFromLine,
  AlertTriangle,
  Tags,
  RefreshCw,
  Sparkles,
  ClipboardList,
  ShieldCheck,
  UserCog,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import Badge from '../components/Badge.jsx';
import StockChart from '../components/StockChart.jsx';
import {
  StockStatusDonutChart,
  CategoryBarChart,
  ProductStockBarChart,
  OrderPipelineChart,
} from '../components/AnalyticsCharts.jsx';
import BestDealsModal from '../components/BestDealsModal.jsx';

export default function DashboardPage() {
  const { user, isAdmin, isManager } = useAuth();
  const { formatCurrency } = useSettings();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dealsTarget, setDealsTarget] = useState(null);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/api/dashboard');
      setData(res);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center h-64 text-slate-500 text-sm">
        Loading dashboard...
      </div>
    );
  }

  const summary = data?.summary || {
    totalProducts: 0,
    totalStockAvailable: 0,
    totalStockInward: 0,
    totalStockOutward: 0,
    lowStockProducts: 0,
    totalCategories: 0,
  };
  const roleSummary = data?.roleSummary || {};
  const roleOrders = data?.roleOrders || [];
  const myActivity = data?.myActivity || [];

  const warehouseCards = [
    {
      label: 'Total Products',
      value: summary.totalProducts,
      icon: Package,
      color: 'bg-blue-50 text-blue-600',
      to: '/products',
    },
    {
      label: 'Total Stock Available',
      value: summary.totalStockAvailable,
      icon: Boxes,
      color: 'bg-emerald-50 text-emerald-600',
      to: '/inventory',
    },
    {
      label: 'Total Stock Inward',
      value: summary.totalStockInward,
      icon: ArrowDownToLine,
      color: 'bg-indigo-50 text-indigo-600',
      to: '/stock-inward',
    },
    {
      label: 'Total Stock Outward',
      value: summary.totalStockOutward,
      icon: ArrowUpFromLine,
      color: 'bg-amber-50 text-amber-600',
      to: '/stock-outward',
    },
    {
      label: 'Low Stock Products',
      value: summary.lowStockProducts,
      icon: AlertTriangle,
      color: 'bg-rose-50 text-rose-600',
      to: '/inventory',
    },
    {
      label: 'Total Categories',
      value: summary.totalCategories,
      icon: Tags,
      color: 'bg-slate-100 text-slate-700',
      to: isAdmin ? '/categories' : '/products',
    },
  ];

  const roleCards = isManager
    ? [
        {
          label: 'Allocated to Me',
          value: roleSummary.assignedToMe || 0,
          icon: ClipboardList,
          color: 'bg-teal-50 text-teal-600',
          to: '/orders',
        },
        {
          label: 'Pending Verification',
          value: roleSummary.pendingVerification || 0,
          icon: Clock,
          color: 'bg-amber-50 text-amber-600',
          to: '/orders',
        },
        {
          label: 'Approved to Receive',
          value: roleSummary.approvedToReceive || 0,
          icon: ArrowDownToLine,
          color: 'bg-cyan-50 text-cyan-600',
          to: '/orders',
        },
        {
          label: 'Ready for Dispatch',
          value: roleSummary.readyToDispatch || 0,
          icon: CheckCircle2,
          color: 'bg-emerald-50 text-emerald-600',
          to: '/orders',
        },
      ]
    : isAdmin
    ? [
        {
          label: 'Total Orders',
          value: roleSummary.totalOrders || 0,
          icon: ClipboardList,
          color: 'bg-blue-50 text-blue-600',
          to: '/orders',
        },
        {
          label: 'Pending Admin Approvals',
          value: roleSummary.pendingApprovals || 0,
          icon: ShieldCheck,
          color: 'bg-indigo-50 text-indigo-600',
          to: '/approvals',
        },
        {
          label: 'Unallocated Orders',
          value: roleSummary.unallocatedOrders || 0,
          icon: Clock,
          color: 'bg-amber-50 text-amber-600',
          to: '/orders',
        },
        {
          label: 'Active Accounts',
          value: roleSummary.activeAccounts || 0,
          icon: UserCog,
          color: 'bg-emerald-50 text-emerald-600',
          to: '/accounts',
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Welcome, {user?.name} ({user?.role})
          </h2>
          <p className="text-sm text-slate-500">
            Real-time warehouse stock, procurement orders, and activity summary
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <Link
              to="/orders"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-xs"
            >
              <ClipboardList className="w-4 h-4" />
              Place Product Order
            </Link>
          )}
          <button
            type="button"
            onClick={loadDashboard}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Role Workflow Summary Cards */}
      {roleCards.length > 0 && (
        <div
          className={`grid grid-cols-1 sm:grid-cols-2 ${
            roleCards.length >= 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
          } gap-4`}
        >
          {roleCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.label}
                to={card.to}
                className="bg-white rounded-xl border border-slate-200 p-4 hover:border-blue-300 transition-colors flex items-center justify-between"
              >
                <div>
                  <div className="text-xs font-medium text-slate-500">{card.label}</div>
                  <div className="text-2xl font-bold text-slate-900 mt-1">
                    {Number(card.value).toLocaleString('en-IN')}
                  </div>
                </div>
                <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${card.color}`}>
                  <Icon className="w-5 h-5" />
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* 6 Warehouse Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {warehouseCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              to={card.to}
              className="bg-white rounded-xl border border-slate-200 p-5 hover:border-blue-300 transition-colors flex items-center justify-between"
            >
              <div>
                <div className="text-sm font-medium text-slate-500">{card.label}</div>
                <div className="text-2xl font-bold text-slate-900 mt-1">
                  {Number(card.value).toLocaleString('en-IN')}
                </div>
              </div>
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${card.color}`}>
                <Icon className="w-6 h-6" />
              </div>
            </Link>
          );
        })}
      </div>

      {/* Role Orders + Personal Activity */}
      {(isAdmin || isManager) && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-900">
                {isManager
                  ? 'Orders Queue (Allocated & Open)'
                  : 'Recent Procurement Orders'}
              </h3>
              <Link to="/orders" className="text-xs font-medium text-blue-600 hover:underline">
                Manage Orders
              </Link>
            </div>
            {roleOrders.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-slate-500 uppercase bg-slate-50 border-y border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Order #</th>
                      <th className="py-2.5 px-3">Product</th>
                      <th className="py-2.5 px-3">Qty</th>
                      <th className="py-2.5 px-3">Ordered By</th>
                      <th className="py-2.5 px-3">Allocated To</th>
                      <th className="py-2.5 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {roleOrders.map((ord) => (
                      <tr key={ord.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-mono text-xs font-semibold text-slate-800">
                          {ord.order_number}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900">{ord.product_name}</div>
                          <div className="text-xs text-slate-500">{ord.sku}</div>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">
                          {ord.requested_quantity}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">{ord.boss_name || '—'}</td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {ord.allocated_to_name || (
                            <span className="text-xs text-slate-400">Open Queue</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <Badge value={ord.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-sm text-slate-400 text-center py-10">
                No product orders found yet.
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-900">My Activity Log</h3>
              {isAdmin && (
                <Link to="/accounts" className="text-xs font-medium text-blue-600 hover:underline">
                  All Activity
                </Link>
              )}
            </div>
            <div className="flex-1 space-y-2.5 overflow-y-auto max-h-72">
              {myActivity.length ? (
                myActivity.map((act) => (
                  <div
                    key={act.id}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200/70 text-xs"
                  >
                    <div className="font-semibold text-slate-800">{act.action}</div>
                    {act.details && <div className="text-slate-600 mt-0.5">{act.details}</div>}
                    <div className="text-slate-400 mt-1">{act.created_at}</div>
                  </div>
                ))
              ) : (
                <div className="text-sm text-slate-400 text-center py-10">
                  No activity recorded for this account yet.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Chart + Low Stock */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Stock Inward vs Outward Bar Chart
              </h3>
              <p className="text-xs text-slate-500">Units received and dispatched by date</p>
            </div>
          </div>
          <StockChart data={data?.chartSeries || []} />
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Stock Health Breakdown</h3>
              <p className="text-xs text-slate-500">In Stock vs Low Stock vs Out of Stock</p>
            </div>
            <Link to="/inventory" className="text-xs font-medium text-blue-600 hover:underline">
              Inventory
            </Link>
          </div>
          <div className="flex-1 flex items-center">
            <div className="w-full">
              <StockStatusDonutChart data={data?.stockStatusBreakdown || []} />
            </div>
          </div>
        </div>
      </div>

      {/* Product Stock Bar Chart + Category Stock Bar Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Product Available Qty vs Minimum Level
              </h3>
              <p className="text-xs text-slate-500">
                Highlights products near or below reorder threshold
              </p>
            </div>
            <Link to="/products" className="text-xs font-medium text-blue-600 hover:underline">
              Products
            </Link>
          </div>
          <ProductStockBarChart data={data?.productStockChart || []} />
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Category Stock & Movement Bar Chart
              </h3>
              <p className="text-xs text-slate-500">
                Available units, inward, and outward by category
              </p>
            </div>
            {isAdmin && (
              <Link to="/categories" className="text-xs font-medium text-blue-600 hover:underline">
                Categories
              </Link>
            )}
          </div>
          <CategoryBarChart data={data?.categoryStockChart || []} />
        </div>
      </div>

      {/* Order Pipeline + Low Stock List */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {(isAdmin || isManager) && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Order Pipeline Chart
                </h3>
                <p className="text-xs text-slate-500">Orders by procurement stage</p>
              </div>
              <Link to="/orders" className="text-xs font-medium text-blue-600 hover:underline">
                Orders
              </Link>
            </div>
            <OrderPipelineChart data={data?.orderStatusChart || []} />
          </div>
        )}

        <div
          className={`${
            isAdmin || isManager ? 'lg:col-span-2' : 'lg:col-span-3'
          } bg-white rounded-xl border border-slate-200 p-5 flex flex-col`}
        >
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-900">Low Stock Products</h3>
            <Link to="/inventory" className="text-xs font-medium text-blue-600 hover:underline">
              View All
            </Link>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto max-h-72">
            {data?.lowStockList?.length ? (
              data.lowStockList.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200/80"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{item.name}</div>
                    <div className="text-xs text-slate-500">
                      SKU: {item.sku} · Min: {item.minimum_stock_level}
                    </div>
                  </div>
                  <div className="text-right shrink-0 flex flex-col items-end gap-1">
                    <div className="text-sm font-bold text-slate-900">
                      {item.available_quantity} left
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge value={item.stock_status} />
                      {(isAdmin || isManager) && (
                        <button
                          type="button"
                          onClick={() => setDealsTarget({ id: item.id, name: item.name })}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium"
                          title="Find best vendor & e-commerce deals"
                        >
                          <Sparkles className="w-3 h-3" />
                          Best Deals
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-sm text-slate-400 text-center py-10">
                No low stock or out-of-stock products.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Activities + Recent Added Products */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-900">Recent Stock Activities</h3>
            <div className="flex gap-3 text-xs font-medium">
              <Link to="/stock-inward" className="text-blue-600 hover:underline">
                Inward
              </Link>
              <Link to="/stock-outward" className="text-blue-600 hover:underline">
                Outward
              </Link>
            </div>
          </div>
          {data?.recentActivities?.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-500 uppercase bg-slate-50 border-y border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Product</th>
                    <th className="py-2.5 px-3">Qty</th>
                    <th className="py-2.5 px-3">Party</th>
                    <th className="py-2.5 px-3">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.recentActivities.map((act, idx) => (
                    <tr key={`${act.type}-${act.id}-${idx}`} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3">
                        <Badge
                          value={act.type}
                          label={act.type === 'inward' ? 'Inward' : 'Outward'}
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">{act.product_name}</div>
                        <div className="text-xs text-slate-500">{act.reference_no}</div>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-800">
                        {act.type === 'inward' ? `+${act.quantity}` : `-${act.quantity}`}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{act.party_name}</td>
                      <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                        {act.activity_date}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-sm text-slate-400 text-center py-10">
              No stock transactions recorded yet.
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-900">Recent Added Products</h3>
            <Link to="/products" className="text-xs font-medium text-blue-600 hover:underline">
              View All
            </Link>
          </div>
          {data?.recentProducts?.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-500 uppercase bg-slate-50 border-y border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Product</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3">Price</th>
                    <th className="py-2.5 px-3">Qty</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.recentProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">{p.name}</div>
                        <div className="text-xs text-slate-500">{p.sku}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{p.category_name}</td>
                      <td className="py-2.5 px-3 text-slate-700">
                        {formatCurrency(p.selling_price)}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        {p.available_quantity}
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge value={p.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-sm text-slate-400 text-center py-10">
              No products added yet.
            </div>
          )}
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
