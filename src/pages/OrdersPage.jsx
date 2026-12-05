import React, { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Eye,
  CheckCircle2,
  Scale,
  ArrowDownToLine,
  Send,
  UserCheck,
  ExternalLink,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import Modal from '../components/Modal.jsx';
import Badge from '../components/Badge.jsx';

const todayStr = () => new Date().toISOString().slice(0, 10);

export default function OrdersPage() {
  const { user, isAdmin, isManager, hasPermission } = useAuth();
  const { formatCurrency } = useSettings();
  const toast = useToast();

  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [assignable, setAssignable] = useState({ managers: [], admins: [] });
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [allocatedFilter, setAllocatedFilter] = useState('');

  // Place Order Modal
  const [placeOpen, setPlaceOpen] = useState(false);
  const [placeSaving, setPlaceSaving] = useState(false);
  const [orderForm, setOrderForm] = useState({
    product_id: '',
    requested_quantity: '1',
    boss_id: '',
    allocated_to_user_id: '',
    notes: '',
  });

  // Allocate Modal (Admin)
  const [allocateOrder, setAllocateOrder] = useState(null);
  const [allocateUserId, setAllocateUserId] = useState('');
  const [allocating, setAllocating] = useState(false);

  // Price Comparison Modal (Manager / Admin)
  const [compareOrder, setCompareOrder] = useState(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareOptions, setCompareOptions] = useState([]);
  const [ecommerceCatalog, setEcommerceCatalog] = useState([]);
  const [recIndex, setRecIndex] = useState(0);
  const [managerNotes, setManagerNotes] = useState('');
  const [submittingComp, setSubmittingComp] = useState(false);

  // Receive Stock Modal (Approved Purchase)
  const [receiveOrder, setReceiveOrder] = useState(null);
  const [receiveForm, setReceiveForm] = useState({
    quantity: '',
    unit_price: '',
    supplier_name: '',
    supplier_id: '',
    invoice_number: '',
    received_date: todayStr(),
    remarks: '',
  });
  const [receiving, setReceiving] = useState(false);

  // Final Dispatch Modal
  const [dispatchOrder, setDispatchOrder] = useState(null);
  const [dispatchForm, setDispatchForm] = useState({
    reference_number: '',
    dispatch_date: todayStr(),
    remarks: '',
  });
  const [dispatching, setDispatching] = useState(false);

  // Order Details Modal
  const [viewOrder, setViewOrder] = useState(null);

  const loadOrders = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter) params.set('status', statusFilter);
      if (allocatedFilter) params.set('allocated', allocatedFilter);
      const data = await apiRequest(`/api/orders?${params.toString()}`);
      setOrders(data);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadLookups = async () => {
    try {
      const prods = await apiRequest('/api/products');
      setProducts(prods);
      if (isAdmin) {
        const ass = await apiRequest('/api/accounts/assignable');
        setAssignable({ managers: ass.managers || [], admins: ass.admins || [] });
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadLookups();
  }, [isAdmin]);

  useEffect(() => {
    loadOrders();
  }, [search, statusFilter, allocatedFilter]);

  const openPlaceModal = () => {
    setOrderForm({
      product_id: products[0]?.id ? String(products[0].id) : '',
      requested_quantity: '1',
      boss_id: isAdmin ? String(user.id) : '',
      allocated_to_user_id: '',
      notes: '',
    });
    setPlaceOpen(true);
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    setPlaceSaving(true);
    try {
      await apiRequest('/api/orders', {
        method: 'POST',
        body: {
          product_id: Number(orderForm.product_id),
          requested_quantity: Number(orderForm.requested_quantity),
          boss_id: orderForm.boss_id ? Number(orderForm.boss_id) : undefined,
          allocated_to_user_id: orderForm.allocated_to_user_id
            ? Number(orderForm.allocated_to_user_id)
            : undefined,
          notes: orderForm.notes.trim(),
        },
      });
      toast.success('Product order placed and forwarded for verification.');
      setPlaceOpen(false);
      loadOrders();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPlaceSaving(false);
    }
  };

  const handleAllocateSubmit = async (e) => {
    e.preventDefault();
    if (!allocateOrder) return;
    setAllocating(true);
    try {
      await apiRequest(`/api/orders/${allocateOrder.id}/allocate`, {
        method: 'PATCH',
        body: { allocated_to_user_id: allocateUserId ? Number(allocateUserId) : null },
      });
      toast.success('Order allocation updated.');
      setAllocateOrder(null);
      loadOrders();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setAllocating(false);
    }
  };

  const handleVerifyStock = async (ord) => {
    try {
      const updated = await apiRequest(`/api/orders/${ord.id}/verify`, { method: 'POST' });
      toast.success(`Stock verified: ${updated.status}`);
      loadOrders();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openComparisonBuilder = async (ord) => {
    setCompareOrder(ord);
    setCompareLoading(true);
    setRecIndex(0);
    setManagerNotes('');
    try {
      const deals = await apiRequest(`/api/deals/${ord.product_id}`);
      const shortage = Math.max(
        1,
        ord.requested_quantity - (ord.current_available_quantity ?? ord.available_at_order)
      );

      const vendorOpts = (deals.vendors || []).slice(0, 5).map((v) => {
        const unit = Number(v.lowest_price ?? ord.purchase_price) || 0;
        return {
          source_type: 'vendor',
          vendor_name: v.company_name ? `${v.supplier_name} (${v.company_name})` : v.supplier_name,
          supplier_id: v.supplier_id || '',
          product_name: ord.product_name,
          available_quantity: shortage,
          unit_price: unit,
          delivery_charge: 0,
          delivery_time: v.has_supplied_before ? '2-3 days' : '3-5 days',
          link: '',
          notes: v.has_supplied_before ? 'Existing SKU vendor' : 'Registered supplier',
        };
      });

      const ecomList = deals.ecommerceDeals || [];
      setEcommerceCatalog(ecomList);

      const topEcomOpts = ecomList.slice(0, 4).map((d) => ({
        source_type: 'ecommerce',
        vendor_name: d.source,
        supplier_id: '',
        product_name: d.title,
        available_quantity: shortage,
        unit_price: Number(d.extracted_price) || 0,
        delivery_charge: d.delivery?.toLowerCase().includes('free') ? 0 : 0,
        delivery_time: d.delivery || '3-5 business days',
        link: d.link || '',
        notes: d.rating ? `Rating ${d.rating}/5` : '',
      }));

      const combined = [...vendorOpts, ...topEcomOpts];
      // Default recommend the lowest total price
      let bestIdx = 0;
      let bestTotal = Infinity;
      combined.forEach((opt, i) => {
        const tot = opt.unit_price * shortage + opt.delivery_charge;
        if (tot < bestTotal) {
          bestTotal = tot;
          bestIdx = i;
        }
      });

      setCompareOptions(combined);
      setRecIndex(bestIdx);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCompareLoading(false);
    }
  };

  const updateOptionField = (idx, field, value) => {
    setCompareOptions((prev) =>
      prev.map((opt, i) => (i === idx ? { ...opt, [field]: value } : opt))
    );
  };

  const addCustomVendorOption = () => {
    setCompareOptions((prev) => [
      ...prev,
      {
        source_type: 'vendor',
        vendor_name: '',
        supplier_id: '',
        product_name: compareOrder?.product_name || '',
        available_quantity: compareShortage,
        unit_price: compareOrder?.purchase_price || 0,
        delivery_charge: 0,
        delivery_time: '2-4 days',
        link: '',
        notes: 'Custom vendor quote',
      },
    ]);
  };

  const addEcommerceOption = (deal) => {
    setCompareOptions((prev) => [
      ...prev,
      {
        source_type: 'ecommerce',
        vendor_name: deal.source,
        supplier_id: '',
        product_name: deal.title,
        available_quantity: compareShortage,
        unit_price: Number(deal.extracted_price) || 0,
        delivery_charge: 0,
        delivery_time: deal.delivery || '3-5 business days',
        link: deal.link || '',
        notes: 'Added from live market search',
      },
    ]);
    toast.success(`Added ${deal.source} to comparison table.`);
  };

  const removeOption = (idx) => {
    setCompareOptions((prev) => prev.filter((_, i) => i !== idx));
    if (recIndex >= idx && recIndex > 0) setRecIndex((r) => r - 1);
  };

  const compareShortage = compareOrder
    ? Math.max(
        1,
        compareOrder.requested_quantity -
          (compareOrder.current_available_quantity ?? compareOrder.available_at_order)
      )
    : 1;

  const handleSubmitComparison = async (e) => {
    e.preventDefault();
    if (!compareOrder || compareOptions.length === 0) return;
    setSubmittingComp(true);
    try {
      await apiRequest(`/api/orders/${compareOrder.id}/comparison`, {
        method: 'POST',
        body: {
          options: compareOptions,
          recommended_option_index: recIndex,
          manager_notes: managerNotes.trim(),
        },
      });
      toast.success('Price comparison report submitted to Admin for approval.');
      setCompareOrder(null);
      loadOrders();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmittingComp(false);
    }
  };

  const openReceiveModal = (ord) => {
    const comp = ord.latest_comparison;
    const shortage = Math.max(
      1,
      ord.requested_quantity - (ord.current_available_quantity ?? 0)
    );
    setReceiveOrder(ord);
    setReceiveForm({
      quantity: String(shortage),
      unit_price: comp ? String(comp.recommended_unit_price) : String(ord.purchase_price),
      supplier_name: comp ? comp.recommended_vendor_name : '',
      supplier_id: comp?.recommended_supplier_id ? String(comp.recommended_supplier_id) : '',
      invoice_number: '',
      received_date: todayStr(),
      remarks: comp ? `Approved ${comp.report_number}` : '',
    });
  };

  const handleReceiveStock = async (e) => {
    e.preventDefault();
    if (!receiveOrder) return;
    setReceiving(true);
    try {
      await apiRequest(`/api/orders/${receiveOrder.id}/receive-stock`, {
        method: 'POST',
        body: {
          quantity: Number(receiveForm.quantity),
          unit_price: Number(receiveForm.unit_price),
          supplier_name: receiveForm.supplier_name.trim(),
          supplier_id: receiveForm.supplier_id ? Number(receiveForm.supplier_id) : null,
          invoice_number: receiveForm.invoice_number.trim(),
          received_date: receiveForm.received_date,
          remarks: receiveForm.remarks.trim(),
        },
      });
      toast.success('Purchased stock received and warehouse inventory updated!');
      setReceiveOrder(null);
      loadOrders();
      loadLookups();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setReceiving(false);
    }
  };

  const openDispatchModal = (ord) => {
    setDispatchOrder(ord);
    setDispatchForm({
      reference_number: `DISP-${ord.order_number}`,
      dispatch_date: todayStr(),
      remarks: `Exact order fulfillment for ${ord.boss_name}`,
    });
  };

  const handleDispatch = async (e) => {
    e.preventDefault();
    if (!dispatchOrder) return;
    setDispatching(true);
    try {
      await apiRequest(`/api/orders/${dispatchOrder.id}/dispatch`, {
        method: 'POST',
        body: dispatchForm,
      });
      toast.success(`Dispatched exact quantity to ${dispatchOrder.boss_name}!`);
      setDispatchOrder(null);
      loadOrders();
      loadLookups();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Product Orders & Procurement Workflow
          </h2>
          <p className="text-sm text-slate-500">
            End-to-end ordering, stock verification, price comparison, Admin approval, and dispatch
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadOrders}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {hasPermission('can_place_orders') && (
            <button
              type="button"
              onClick={openPlaceModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Place Product Order
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order #, product, SKU, or Admin..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">All Statuses</option>
          <option value="Pending Verification">Pending Verification</option>
          <option value="Stock Sufficient - Ready for Dispatch">Stock Sufficient - Ready</option>
          <option value="Shortage Detected - Comparing Prices">Shortage - Comparing Prices</option>
          <option value="Pending Admin Approval">Pending Admin Approval</option>
          <option value="Approved for Purchase">Approved for Purchase</option>
          <option value="Purchase Rejected">Purchase Rejected</option>
          <option value="Stock Received - Ready for Dispatch">Stock Received - Ready</option>
          <option value="Dispatched">Dispatched</option>
        </select>
        {(isAdmin || isManager) && (
          <select
            value={allocatedFilter}
            onChange={(e) => setAllocatedFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">All Allocations</option>
            <option value="me">Allocated to Me</option>
            <option value="unallocated">Open / Unallocated</option>
          </select>
        )}
      </div>

      {/* Mobile Order Cards */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-400">
            Loading orders...
          </div>
        ) : orders.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-400">
            No product orders found.
          </div>
        ) : (
          orders.map((ord) => {
            const canProcess = isAdmin || isManager;
            const canVerify =
              canProcess &&
              hasPermission('can_verify_orders') &&
              ord.status === 'Pending Verification';
            const canCompare =
              canProcess &&
              hasPermission('can_compare_prices') &&
              ['Shortage Detected - Comparing Prices', 'Purchase Rejected'].includes(ord.status);
            const canReceive =
              canProcess &&
              hasPermission('can_manage_inward') &&
              ord.status === 'Approved for Purchase';
            const canDispatch =
              canProcess &&
              hasPermission('can_dispatch_orders') &&
              [
                'Stock Sufficient - Ready for Dispatch',
                'Stock Received - Ready for Dispatch',
              ].includes(ord.status);

            return (
              <div key={ord.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-bold text-blue-700">
                      {ord.order_number}
                    </div>
                    <div className="font-semibold text-slate-900 truncate mt-0.5">
                      {ord.product_name}
                    </div>
                    <div className="text-xs text-slate-500">
                      {ord.sku} · By {ord.boss_name}
                    </div>
                  </div>
                  <Badge value={ord.status} />
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 rounded-lg p-2.5 border border-slate-200/70">
                  <div>
                    <span className="text-slate-500 block">Requested</span>
                    <span className="font-bold text-slate-900">{ord.requested_quantity}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Available</span>
                    <span className="font-semibold text-slate-800">
                      {ord.current_available_quantity}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Allocated</span>
                    <span className="font-medium text-slate-800 truncate block">
                      {ord.allocated_to_name || 'Open'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1 border-t border-slate-100">
                  {isAdmin && ord.status !== 'Dispatched' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAllocateOrder(ord);
                        setAllocateUserId(
                          ord.allocated_to_user_id ? String(ord.allocated_to_user_id) : ''
                        );
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      Allocate
                    </button>
                  )}
                  {canVerify && (
                    <button
                      type="button"
                      onClick={() => handleVerifyStock(ord)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verify Stock
                    </button>
                  )}
                  {canCompare && (
                    <button
                      type="button"
                      onClick={() => openComparisonBuilder(ord)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-medium"
                    >
                      <Scale className="w-3.5 h-3.5" />
                      Compare & Report
                    </button>
                  )}
                  {canReceive && (
                    <button
                      type="button"
                      onClick={() => openReceiveModal(ord)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-600 text-white text-xs font-medium"
                    >
                      <ArrowDownToLine className="w-3.5 h-3.5" />
                      Receive Stock
                    </button>
                  )}
                  {canDispatch && (
                    <button
                      type="button"
                      onClick={() => openDispatchModal(ord)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Dispatch Exact
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setViewOrder(ord)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Details
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Orders Table */}
      <div className="hidden md:block bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
              <tr>
                <th className="py-3 px-4">Order #</th>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">Requested</th>
                <th className="py-3 px-4">Available</th>
                <th className="py-3 px-4">Ordered By (Admin)</th>
                <th className="py-3 px-4">Allocated To</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Workflow Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Loading orders...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No product orders found.
                  </td>
                </tr>
              ) : (
                orders.map((ord) => {
                  const canProcess = isAdmin || isManager;
                  const canVerify =
                    canProcess &&
                    hasPermission('can_verify_orders') &&
                    ord.status === 'Pending Verification';
                  const canCompare =
                    canProcess &&
                    hasPermission('can_compare_prices') &&
                    ['Shortage Detected - Comparing Prices', 'Purchase Rejected'].includes(
                      ord.status
                    );
                  const canReceive =
                    canProcess &&
                    hasPermission('can_manage_inward') &&
                    ord.status === 'Approved for Purchase';
                  const canDispatch =
                    canProcess &&
                    hasPermission('can_dispatch_orders') &&
                    [
                      'Stock Sufficient - Ready for Dispatch',
                      'Stock Received - Ready for Dispatch',
                    ].includes(ord.status);

                  return (
                    <tr key={ord.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-800">
                        {ord.order_number}
                        <div className="text-[11px] font-sans font-normal text-slate-400">
                          {ord.created_at?.slice(0, 10)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{ord.product_name}</div>
                        <div className="text-xs text-slate-500">{ord.sku}</div>
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        {ord.requested_quantity}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-slate-800">
                          {ord.current_available_quantity}
                        </span>
                        {ord.shortage_quantity > 0 && ord.status !== 'Dispatched' && (
                          <div className="text-[11px] font-semibold text-rose-600">
                            Short: {ord.shortage_quantity}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-700">{ord.boss_name}</td>
                      <td className="py-3 px-4">
                        {ord.allocated_to_name ? (
                          <span className="text-xs font-medium text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full border border-teal-200">
                            {ord.allocated_to_name}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">Open Queue</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <Badge value={ord.status} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                          {isAdmin && ord.status !== 'Dispatched' && (
                            <button
                              type="button"
                              onClick={() => {
                                setAllocateOrder(ord);
                                setAllocateUserId(
                                  ord.allocated_to_user_id ? String(ord.allocated_to_user_id) : ''
                                );
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              title="Allocate Order to Account"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              Allocate
                            </button>
                          )}

                          {canVerify && (
                            <button
                              type="button"
                              onClick={() => handleVerifyStock(ord)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Verify Stock
                            </button>
                          )}

                          {canCompare && (
                            <button
                              type="button"
                              onClick={() => openComparisonBuilder(ord)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium"
                            >
                              <Scale className="w-3.5 h-3.5" />
                              Compare & Report
                            </button>
                          )}

                          {canReceive && (
                            <button
                              type="button"
                              onClick={() => openReceiveModal(ord)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-medium"
                            >
                              <ArrowDownToLine className="w-3.5 h-3.5" />
                              Receive Stock
                            </button>
                          )}

                          {canDispatch && (
                            <button
                              type="button"
                              onClick={() => openDispatchModal(ord)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Dispatch Exact Qty
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setViewOrder(ord)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50"
                            title="View Order Timeline & Comparison"
                          >
                            <Eye className="w-4 h-4" />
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

      {/* Place Order Modal */}
      <Modal
        open={placeOpen}
        onClose={() => setPlaceOpen(false)}
        title="Place Product Order"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handlePlaceOrder} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Select Product *
            </label>
            <select
              required
              value={orderForm.product_id}
              onChange={(e) => setOrderForm({ ...orderForm, product_id: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">-- Choose Product --</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku}) — Available: {p.available_quantity}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Exact Quantity Required *
            </label>
            <input
              type="number"
              min="1"
              step="1"
              required
              value={orderForm.requested_quantity}
              onChange={(e) => setOrderForm({ ...orderForm, requested_quantity: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {isAdmin && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Order Owner (Admin Account)
                </label>
                <select
                  value={orderForm.boss_id}
                  onChange={(e) => setOrderForm({ ...orderForm, boss_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {assignable.admins.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.role})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Allocate to Manager (Optional)
                </label>
                <select
                  value={orderForm.allocated_to_user_id}
                  onChange={(e) =>
                    setOrderForm({ ...orderForm, allocated_to_user_id: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Open Manager Queue</option>
                  {assignable.managers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.role})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Order Notes</label>
            <textarea
              rows={2}
              value={orderForm.notes}
              onChange={(e) => setOrderForm({ ...orderForm, notes: e.target.value })}
              placeholder="Optional delivery priority or instructions..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setPlaceOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={placeSaving}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60"
            >
              {placeSaving ? 'Submitting...' : 'Submit Order'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Admin Allocate Order Modal */}
      <Modal
        open={Boolean(allocateOrder)}
        onClose={() => setAllocateOrder(null)}
        title={`Allocate Order ${allocateOrder?.order_number || ''}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAllocateSubmit} className="space-y-4">
          <p className="text-sm text-slate-600">
            Assign <strong>{allocateOrder?.order_number}</strong> ({allocateOrder?.requested_quantity}{' '}
            × {allocateOrder?.product_name}) to a specific Manager or Admin account.
          </p>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Target Account
            </label>
            <select
              value={allocateUserId}
              onChange={(e) => setAllocateUserId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Open Queue (Unassigned)</option>
              {assignable.managers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} (@{m.username}) — {m.role}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAllocateOrder(null)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={allocating}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60"
            >
              {allocating ? 'Saving...' : 'Save Allocation'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Manager Price Comparison Builder Modal */}
      <Modal
        open={Boolean(compareOrder)}
        onClose={() => setCompareOrder(null)}
        title={`Price Comparison Report — ${compareOrder?.order_number || ''}`}
        maxWidth="max-w-6xl"
      >
        {compareLoading ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Loading existing vendors & live e-commerce prices via SerpApi...
          </div>
        ) : (
          <form onSubmit={handleSubmitComparison} className="space-y-5">
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
              <div>
                <div className="font-semibold text-slate-900">
                  {compareOrder?.product_name} ({compareOrder?.sku})
                </div>
                <div className="text-xs text-slate-600 mt-0.5">
                  Requested: <strong>{compareOrder?.requested_quantity}</strong> · Available:{' '}
                  <strong>{compareOrder?.current_available_quantity}</strong> ·{' '}
                  <span className="text-rose-700 font-semibold">
                    Shortage to Procure: {compareShortage} unit(s)
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={addCustomVendorOption}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" /> Add Custom Vendor Quote
              </button>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600 uppercase">
                  <tr>
                    <th className="py-2.5 px-3">Recommend</th>
                    <th className="py-2.5 px-3">Source</th>
                    <th className="py-2.5 px-3">Vendor / Platform</th>
                    <th className="py-2.5 px-3">Product Name</th>
                    <th className="py-2.5 px-3">Avail Qty</th>
                    <th className="py-2.5 px-3">Unit Price</th>
                    <th className="py-2.5 px-3">Delivery Fee</th>
                    <th className="py-2.5 px-3">Total ({compareShortage}u)</th>
                    <th className="py-2.5 px-3">Est. Delivery</th>
                    <th className="py-2.5 px-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {compareOptions.map((opt, idx) => {
                    const total =
                      (Number(opt.unit_price) || 0) * compareShortage +
                      (Number(opt.delivery_charge) || 0);
                    return (
                      <tr
                        key={idx}
                        className={recIndex === idx ? 'bg-blue-50/50' : 'hover:bg-slate-50/60'}
                      >
                        <td className="py-2 px-3 text-center">
                          <input
                            type="radio"
                            name="recommendedOption"
                            checked={recIndex === idx}
                            onChange={() => setRecIndex(idx)}
                            className="text-blue-600 focus:ring-blue-500"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                              opt.source_type === 'ecommerce'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-blue-50 text-blue-700 border border-blue-200'
                            }`}
                          >
                            {opt.source_type}
                          </span>
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            required
                            value={opt.vendor_name}
                            onChange={(e) =>
                              updateOptionField(idx, 'vendor_name', e.target.value)
                            }
                            className="w-36 px-2 py-1 rounded border border-slate-300 text-xs"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            required
                            value={opt.product_name}
                            onChange={(e) =>
                              updateOptionField(idx, 'product_name', e.target.value)
                            }
                            className="w-44 px-2 py-1 rounded border border-slate-300 text-xs"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            min="1"
                            value={opt.available_quantity}
                            onChange={(e) =>
                              updateOptionField(idx, 'available_quantity', e.target.value)
                            }
                            className="w-16 px-2 py-1 rounded border border-slate-300 text-xs"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            value={opt.unit_price}
                            onChange={(e) => updateOptionField(idx, 'unit_price', e.target.value)}
                            className="w-24 px-2 py-1 rounded border border-slate-300 text-xs"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={opt.delivery_charge}
                            onChange={(e) =>
                              updateOptionField(idx, 'delivery_charge', e.target.value)
                            }
                            className="w-20 px-2 py-1 rounded border border-slate-300 text-xs"
                          />
                        </td>
                        <td className="py-2 px-3 font-bold text-slate-900 whitespace-nowrap">
                          {formatCurrency(total)}
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={opt.delivery_time}
                            onChange={(e) =>
                              updateOptionField(idx, 'delivery_time', e.target.value)
                            }
                            className="w-28 px-2 py-1 rounded border border-slate-300 text-xs"
                          />
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          {opt.link && (
                            <a
                              href={opt.link}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-block p-1 text-blue-600 hover:underline mr-1"
                              title="Open listing"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          {compareOptions.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeOption(idx)}
                              className="p-1 text-slate-400 hover:text-rose-600"
                              title="Remove row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {ecommerceCatalog.length > 4 && (
              <div>
                <div className="text-xs font-semibold text-slate-600 mb-2">
                  More Live E-Commerce Options Found (Click to Add to Comparison):
                </div>
                <div className="flex flex-wrap gap-2 max-h-28 overflow-y-auto">
                  {ecommerceCatalog.slice(4, 12).map((d, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => addEcommerceOption(d)}
                      className="text-xs px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-slate-700"
                    >
                      + {d.source}: {formatCurrency(d.extracted_price)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Manager Recommendation Remarks
              </label>
              <textarea
                rows={2}
                value={managerNotes}
                onChange={(e) => setManagerNotes(e.target.value)}
                placeholder="Explain why the recommended vendor or e-commerce platform offers the best deal..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setCompareOrder(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingComp || compareOptions.length === 0}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60"
              >
                {submittingComp ? 'Submitting...' : 'Submit Report to Admin for Approval'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Receive Purchased Stock Modal */}
      <Modal
        open={Boolean(receiveOrder)}
        onClose={() => setReceiveOrder(null)}
        title={`Purchase & Receive Stock — ${receiveOrder?.order_number || ''}`}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleReceiveStock} className="space-y-4">
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800">
            Admin Approved: <strong>{receiveOrder?.latest_comparison?.recommended_vendor_name}</strong>{' '}
            ({receiveOrder?.latest_comparison?.report_number})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Vendor / Platform *
              </label>
              <input
                type="text"
                required
                value={receiveForm.supplier_name}
                onChange={(e) =>
                  setReceiveForm({ ...receiveForm, supplier_name: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Quantity Received *
              </label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={receiveForm.quantity}
                onChange={(e) => setReceiveForm({ ...receiveForm, quantity: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Unit Purchase Price *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={receiveForm.unit_price}
                onChange={(e) => setReceiveForm({ ...receiveForm, unit_price: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Received Date *
              </label>
              <input
                type="date"
                required
                value={receiveForm.received_date}
                onChange={(e) =>
                  setReceiveForm({ ...receiveForm, received_date: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Invoice / Order Number *
            </label>
            <input
              type="text"
              required
              value={receiveForm.invoice_number}
              onChange={(e) =>
                setReceiveForm({ ...receiveForm, invoice_number: e.target.value })
              }
              placeholder="e.g. INV-PROC-001"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Remarks</label>
            <input
              type="text"
              value={receiveForm.remarks}
              onChange={(e) => setReceiveForm({ ...receiveForm, remarks: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setReceiveOrder(null)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={receiving}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60"
            >
              {receiving ? 'Updating Inventory...' : 'Confirm Stock Received'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Final Dispatch Modal */}
      <Modal
        open={Boolean(dispatchOrder)}
        onClose={() => setDispatchOrder(null)}
        title={`Final Dispatch — ${dispatchOrder?.order_number || ''}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleDispatch} className="space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1.5 text-sm">
            <div>
              <span className="text-slate-500 text-xs block">Product</span>
              <span className="font-semibold text-slate-900">
                {dispatchOrder?.product_name} ({dispatchOrder?.sku})
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <span className="text-slate-500 text-xs block">Exact Dispatch Qty</span>
                <span className="font-bold text-blue-700">
                  {dispatchOrder?.requested_quantity} unit(s)
                </span>
              </div>
              <div>
                <span className="text-slate-500 text-xs block">Recipient (Admin)</span>
                <span className="font-semibold text-slate-900">{dispatchOrder?.boss_name}</span>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Dispatch Reference Number *
            </label>
            <input
              type="text"
              required
              value={dispatchForm.reference_number}
              onChange={(e) =>
                setDispatchForm({ ...dispatchForm, reference_number: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Dispatch Date *
            </label>
            <input
              type="date"
              required
              value={dispatchForm.dispatch_date}
              onChange={(e) =>
                setDispatchForm({ ...dispatchForm, dispatch_date: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Remarks</label>
            <input
              type="text"
              value={dispatchForm.remarks}
              onChange={(e) => setDispatchForm({ ...dispatchForm, remarks: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setDispatchOrder(null)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={dispatching}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium disabled:opacity-60"
            >
              {dispatching ? 'Dispatching...' : 'Confirm Exact Dispatch'}
            </button>
          </div>
        </form>
      </Modal>

      {/* View Order Timeline & Comparison Details Modal */}
      <Modal
        open={Boolean(viewOrder)}
        onClose={() => setViewOrder(null)}
        title={`Order Details — ${viewOrder?.order_number || ''}`}
        maxWidth="max-w-3xl"
      >
        {viewOrder && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div>
                <span className="text-xs text-slate-500 block">Product</span>
                <span className="font-semibold text-slate-900">{viewOrder.product_name}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Requested Qty</span>
                <span className="font-bold text-slate-900">{viewOrder.requested_quantity}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Ordered By</span>
                <span className="font-medium text-slate-800">{viewOrder.boss_name}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Status</span>
                <Badge value={viewOrder.status} />
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Allocated To</span>
                <span className="text-slate-800">{viewOrder.allocated_to_name || 'Open Queue'}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Verified By</span>
                <span className="text-slate-800">{viewOrder.verified_by_name || 'Pending'}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Dispatched To</span>
                <span className="text-slate-800">{viewOrder.dispatched_to_name || '—'}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Dispatched At</span>
                <span className="text-slate-800">{viewOrder.dispatched_at || '—'}</span>
              </div>
            </div>

            {viewOrder.notes && (
              <div className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg p-3">
                <strong>Order Notes:</strong> {viewOrder.notes}
              </div>
            )}

            {viewOrder.comparisons?.length > 0 && (
              <div className="space-y-3">
                <h4 className="font-semibold text-slate-900">
                  Submitted Price Comparison Reports
                </h4>
                {viewOrder.comparisons.map((pc) => (
                  <div key={pc.id} className="border border-slate-200 rounded-xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs">
                        <strong className="font-mono text-slate-900">{pc.report_number}</strong> ·
                        Submitted by {pc.submitted_by_name} · Recommended:{' '}
                        <strong>{pc.recommended_vendor_name}</strong> (
                        {formatCurrency(pc.recommended_total_price)})
                      </div>
                      <Badge value={pc.status} />
                    </div>
                    {pc.admin_remarks && (
                      <div className="text-xs bg-slate-50 p-2.5 rounded-lg text-slate-700">
                        <strong>Admin Remarks:</strong> {pc.admin_remarks}
                      </div>
                    )}
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 text-slate-500 uppercase">
                          <tr>
                            <th className="py-2 px-2">Vendor/Platform</th>
                            <th className="py-2 px-2">Source</th>
                            <th className="py-2 px-2">Unit Price</th>
                            <th className="py-2 px-2">Delivery</th>
                            <th className="py-2 px-2">Total</th>
                            <th className="py-2 px-2">Est. Time</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {pc.options.map((opt, idx) => (
                            <tr
                              key={idx}
                              className={
                                idx === pc.recommended_option_index ? 'bg-blue-50/40 font-semibold' : ''
                              }
                            >
                              <td className="py-1.5 px-2">
                                {opt.vendor_name}
                                {idx === pc.recommended_option_index && (
                                  <span className="ml-1.5 text-[10px] text-blue-700">(Recommended)</span>
                                )}
                              </td>
                              <td className="py-1.5 px-2 uppercase">{opt.source_type}</td>
                              <td className="py-1.5 px-2">{formatCurrency(opt.unit_price)}</td>
                              <td className="py-1.5 px-2">{formatCurrency(opt.delivery_charge)}</td>
                              <td className="py-1.5 px-2">{formatCurrency(opt.total_price)}</td>
                              <td className="py-1.5 px-2">{opt.delivery_time}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
