import React, { useEffect, useState } from 'react';
import { Plus, Search, ArrowUpFromLine, AlertCircle } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import Modal from '../components/Modal.jsx';

const todayStr = () => new Date().toISOString().slice(0, 10);

export default function StockOutwardPage() {
  const toast = useToast();

  const [records, setRecords] = useState([]);
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    product_id: '',
    quantity: '',
    customer_id: '',
    customer_name: '',
    dispatch_date: todayStr(),
    reference_number: '',
    remarks: '',
  });

  const selectedProduct = products.find((p) => String(p.id) === String(form.product_id));
  const availableStock = selectedProduct ? Number(selectedProduct.available_quantity) : null;
  const requestedQty = Number(form.quantity) || 0;
  const exceedsStock = availableStock !== null && requestedQty > availableStock;

  const loadRecords = async () => {
    setLoading(true);
    try {
      const params = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const data = await apiRequest(`/api/stock-outward${params}`);
      setRecords(data);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadLookups = async () => {
    try {
      const [prods, custs] = await Promise.all([
        apiRequest('/api/products'),
        apiRequest('/api/customers'),
      ]);
      setProducts(prods);
      setCustomers(custs);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadLookups();
  }, []);

  useEffect(() => {
    loadRecords();
  }, [search]);

  const openAdd = () => {
    setForm({
      product_id: '',
      quantity: '',
      customer_id: '',
      customer_name: '',
      dispatch_date: todayStr(),
      reference_number: '',
      remarks: '',
    });
    setModalOpen(true);
  };

  const handleCustomerSelect = (cid) => {
    const cust = customers.find((c) => String(c.id) === String(cid));
    setForm((prev) => ({
      ...prev,
      customer_id: cid,
      customer_name: cust ? cust.customer_name : '',
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (exceedsStock) {
      toast.error(
        `Cannot dispatch ${requestedQty} units. Only ${availableStock} unit(s) available.`
      );
      return;
    }
    setSaving(true);
    try {
      await apiRequest('/api/stock-outward', {
        method: 'POST',
        body: {
          product_id: Number(form.product_id),
          quantity: Number(form.quantity),
          customer_id: form.customer_id ? Number(form.customer_id) : null,
          customer_name: form.customer_name.trim(),
          dispatch_date: form.dispatch_date,
          reference_number: form.reference_number.trim(),
          remarks: form.remarks.trim(),
        },
      });
      toast.success('Stock outward recorded and inventory updated.');
      setModalOpen(false);
      loadRecords();
      loadLookups();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Stock Outward</h2>
          <p className="text-sm text-slate-500">
            Dispatch outgoing stock to customers with strict negative-inventory protection
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-xs"
        >
          <Plus className="w-4 h-4" />
          Add Outgoing Stock
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product, SKU, customer, or reference number..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-400">
            Loading stock outward records...
          </div>
        ) : records.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-400">
            No stock outward records found.
          </div>
        ) : (
          records.map((r) => (
            <div key={r.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">{r.product_name}</div>
                  <div className="text-xs font-mono text-slate-500">
                    {r.reference_number} · {r.dispatch_date}
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                  -{r.quantity}
                </span>
              </div>
              <div className="text-xs text-slate-600">
                Customer: <strong className="text-slate-800">{r.customer_name}</strong>
              </div>
              {r.remarks && <div className="text-xs text-slate-500">{r.remarks}</div>}
            </div>
          ))
        )}
      </div>

      <div className="hidden md:block bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
              <tr>
                <th className="py-3 px-4">Reference #</th>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">Quantity</th>
                <th className="py-3 px-4">Customer Name</th>
                <th className="py-3 px-4">Dispatch Date</th>
                <th className="py-3 px-4">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Loading stock outward records...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No stock outward records found.
                  </td>
                </tr>
              ) : (
                records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-800">
                      {r.reference_number}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{r.product_name}</div>
                      <div className="text-xs text-slate-500">{r.sku}</div>
                    </td>
                    <td className="py-3 px-4 font-semibold text-amber-700">-{r.quantity}</td>
                    <td className="py-3 px-4 text-slate-700">{r.customer_name}</td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {r.dispatch_date}
                    </td>
                    <td className="py-3 px-4 text-slate-500">{r.remarks || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Dispatch Stock Outward"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Select Product *
            </label>
            <select
              required
              value={form.product_id}
              onChange={(e) => setForm({ ...form, product_id: e.target.value })}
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Available Stock
              </label>
              <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                {availableStock !== null ? `${availableStock} unit(s)` : 'Select a product'}
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Outgoing Quantity *
              </label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                placeholder="e.g. 5"
                className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                  exceedsStock
                    ? 'border-rose-400 focus:ring-rose-500 bg-rose-50/40'
                    : 'border-slate-300 focus:ring-blue-500'
                }`}
              />
            </div>
          </div>

          {exceedsStock && (
            <div className="flex items-center gap-2 rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              Outgoing quantity ({requestedQty}) exceeds available stock ({availableStock}).
            </div>
          )}

          {customers.length > 0 && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Select Saved Customer (Optional)
              </label>
              <select
                value={form.customer_id}
                onChange={(e) => handleCustomerSelect(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">-- Select or type manually below --</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.customer_name} ({c.phone})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Customer Name *
            </label>
            <input
              type="text"
              required
              value={form.customer_name}
              onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
              placeholder="Enter customer name"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Dispatch Date *
              </label>
              <input
                type="date"
                required
                value={form.dispatch_date}
                onChange={(e) => setForm({ ...form, dispatch_date: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Reference Number *
              </label>
              <input
                type="text"
                required
                value={form.reference_number}
                onChange={(e) => setForm({ ...form, reference_number: e.target.value })}
                placeholder="e.g. OUT-2026-001"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Remarks</label>
            <textarea
              rows={2}
              value={form.remarks}
              onChange={(e) => setForm({ ...form, remarks: e.target.value })}
              placeholder="Optional dispatch notes..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || exceedsStock || availableStock === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60"
            >
              <ArrowUpFromLine className="w-4 h-4" />
              {saving ? 'Dispatching...' : 'Submit Stock Outward'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
