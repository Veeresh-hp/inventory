import React, { useEffect, useState } from 'react';
import {
  Bell,
  AlertTriangle,
  XCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCheck,
  Trash2,
  Sparkles,
  ClipboardList,
  ShieldCheck,
  UserCheck,
  Send,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import BestDealsModal from '../components/BestDealsModal.jsx';

const typeMeta = {
  low_stock: {
    label: 'Low Stock',
    icon: AlertTriangle,
    bg: 'bg-amber-50 text-amber-600 border-amber-200',
  },
  out_of_stock: {
    label: 'Out of Stock',
    icon: XCircle,
    bg: 'bg-rose-50 text-rose-600 border-rose-200',
  },
  stock_inward: {
    label: 'Stock Inward',
    icon: ArrowDownToLine,
    bg: 'bg-emerald-50 text-emerald-600 border-emerald-200',
  },
  stock_outward: {
    label: 'Stock Outward',
    icon: ArrowUpFromLine,
    bg: 'bg-blue-50 text-blue-600 border-blue-200',
  },
  order_created: {
    label: 'Order Update',
    icon: ClipboardList,
    bg: 'bg-purple-50 text-purple-600 border-purple-200',
  },
  order_allocated: {
    label: 'Order Allocated',
    icon: UserCheck,
    bg: 'bg-teal-50 text-teal-600 border-teal-200',
  },
  approval_request: {
    label: 'Approval Needed',
    icon: ShieldCheck,
    bg: 'bg-indigo-50 text-indigo-600 border-indigo-200',
  },
  approval_decision: {
    label: 'Approval Decision',
    icon: ShieldCheck,
    bg: 'bg-cyan-50 text-cyan-600 border-cyan-200',
  },
  order_dispatched: {
    label: 'Order Dispatched',
    icon: Send,
    bg: 'bg-emerald-50 text-emerald-600 border-emerald-200',
  },
};

export default function NotificationsPage() {
  const { isAdmin, isManager } = useAuth();
  const toast = useToast();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filterType, setFilterType] = useState('');
  const [loading, setLoading] = useState(true);
  const [dealsTarget, setDealsTarget] = useState(null);

  const loadNotifications = async () => {
    setLoading(true);
    try {
      const params = filterType ? `?type=${filterType}` : '';
      const data = await apiRequest(`/api/notifications${params}`);
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
  }, [filterType]);

  const markRead = async (id) => {
    try {
      await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
      loadNotifications();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const markAllRead = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'PATCH' });
      toast.success('All notifications marked as read.');
      loadNotifications();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const deleteNotification = async (id) => {
    try {
      await apiRequest(`/api/notifications/${id}`, { method: 'DELETE' });
      loadNotifications();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Notifications</h2>
          <p className="text-sm text-slate-500">
            Alerts for low stock, out-of-stock products, inward receipts, and outward dispatches
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-xs"
          >
            <CheckCheck className="w-4 h-4" />
            Mark All Read ({unreadCount})
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: '', label: 'All' },
          { id: 'low_stock', label: 'Low Stock' },
          { id: 'out_of_stock', label: 'Out of Stock' },
          { id: 'stock_inward', label: 'New Stock Inward' },
          { id: 'stock_outward', label: 'New Stock Outward' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterType(tab.id)}
            className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
              filterType === tab.id
                ? 'bg-blue-600 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-400">Loading notifications...</div>
        ) : notifications.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400 flex flex-col items-center gap-2">
            <Bell className="w-8 h-8 text-slate-300" />
            <span>No notifications found.</span>
          </div>
        ) : (
          notifications.map((n) => {
            const meta = typeMeta[n.type] || typeMeta.stock_inward;
            const Icon = meta.icon;
            return (
              <div
                key={n.id}
                className={`p-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-4 ${
                  n.is_read ? 'bg-white' : 'bg-blue-50/40'
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${meta.bg}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">{n.title}</span>
                      {!n.is_read && (
                        <span className="w-2 h-2 rounded-full bg-blue-600 inline-block" />
                      )}
                    </div>
                    <p className="text-sm text-slate-600 mt-0.5">{n.message}</p>
                    <div className="text-xs text-slate-400 mt-1">{n.created_at}</div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {n.order_id && (isAdmin || isManager) && (
                    <Link
                      to="/orders"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-medium"
                    >
                      View Order
                    </Link>
                  )}
                  {(isAdmin || isManager) &&
                    n.product_id &&
                    (n.type === 'low_stock' || n.type === 'out_of_stock') && (
                      <button
                        type="button"
                        onClick={() =>
                          setDealsTarget({ id: n.product_id, name: n.product_name || '' })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Find Best Deals
                      </button>
                    )}
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={() => markRead(n.id)}
                      className="text-xs font-medium text-blue-600 hover:underline px-2 py-1"
                    >
                      Mark read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteNotification(n.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    title="Delete notification"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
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
