import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Search, ArrowDownToLine } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useSettings } from '../context/SettingsContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import Modal from '../components/Modal.jsx';

const todayStr = () => new Date().toISOString().slice(0, 10);

export default function StockInwardPage() {
  const { formatCurrency } = useSettings();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [records, setRecords] = useState([]);
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    product_id: '',
    quantity: '',
    supplier_id: '',
    supplier_name: '',
    purchase_price: '',
    received_date: todayStr(),
    invoice_number: '',
    remarks: '',
  });

  const loadRecords = async () => {
    setLoading(true);
    try {
      const params = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const data = await apiRequest(`/api/stock-inward${params}`);
      setRecords(data);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadLookups = async () => {
    try {
      const [prods, sups] = await Promise.all([
        apiRequest('/api/products'),
        apiRequest('/api/suppliers'),
      ]);
      setProducts(prods);
      setSuppliers(sups);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadLookups();
  }, []);

  useEffect(() => {
    if (searchParams.get('add') === '1') {
      const productId = searchParams.get('productId') || '';
      const supplierId = searchParams.get('supplierId') || '';
      const supplierName = searchParams.get('supplierName') || '';
      const price = searchParams.get('price') || '';
      const qty = searchParams.get('qty') || '';
      setForm({
        product_id: productId,
        quantity: qty,
        supplier_id: supplierId,
        supplier_name: supplierName,
        purchase_price: price,
        received_date: todayStr(),
        invoice_number: '',
        remarks: supplierName ? `Restock via Best Deals (${supplierName})` : '',
      });
      setModalOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    loadRecords();
  }, [search]);

  const openAdd = () => {
    setForm({
      product_id: '',
      quantity: '',
      supplier_id: '',
      supplier_name: '',
      purchase_price: '',
      received_date: todayStr(),
      invoice_number: '',
      remarks: '',
    });
    setModalOpen(true);
  };

  const handleProductChange = (pid) => {
    const prod = products.find((p) => String(p.id) === String(pid));
    setForm((prev) => ({
      ...prev,
      product_id: pid,
      purchase_price: prod ? String(prod.purchase_price) : prev.purchase_price,
    }));
  };

  const handleSupplierSelect = (sid) => {
    const sup = suppliers.find((s) => String(s.id) === String(sid));
    setForm((prev) => ({
      ...prev,
      supplier_id: sid,
      supplier_name: sup
        ? sup.company_name
          ? `${sup.supplier_name} (${sup.company_name})`
          : sup.supplier_name
        : '',
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/stock-inward', {
        method: 'POST',
        body: {
          product_id: Number(form.product_id),
          quantity: Number(form.quantity),
          supplier_id: form.supplier_id ? Number(form.supplier_id) : null,
          supplier_name: form.supplier_name.trim(),
          purchase_price: Number(form.purchase_price),
          received_date: form.received_date,
          invoice_number: form.invoice_number.trim(),
          remarks: form.remarks.trim(),
        },
      });
      toast.success('Stock inward recorded and product inventory updated.');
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
          <h2 className="text-lg font-semibold text-slate-900">Stock Inward</h2>
          <p className="text-sm text-slate-500">
            Record incoming stock shipments and automatically update warehouse stock
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-xs"
        >
          <Plus className="w-4 h-4" />
          Add Incoming Stock
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product, SKU, supplier, or invoice number..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-400">
            Loading stock inward records...
          </div>
        ) : records.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-400">
            No stock inward records found.
          </div>
        ) : (
          records.map((r) => (
            <div key={r.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">{r.product_name}</div>
                  <div className="text-xs font-mono text-slate-500">
                    {r.invoice_number} · {r.received_date}
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                  +{r.quantity}
                </span>
              </div>
              <div className="text-xs text-slate-600 flex justify-between">
                <span>Supplier: <strong className="text-slate-800">{r.supplier_name}</strong></span>
                <span className="font-semibold text-slate-900">{formatCurrency(r.purchase_price)}</span>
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
                <th className="py-3 px-4">Invoice #</th>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">Quantity</th>
                <th className="py-3 px-4">Supplier Name</th>
                <th className="py-3 px-4">Purchase Price</th>
                <th className="py-3 px-4">Received Date</th>
                <th className="py-3 px-4">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Loading stock inward records...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No stock inward records found.
                  </td>
                </tr>
              ) : (
                records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-800">
                      {r.invoice_number}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{r.product_name}</div>
                      <div className="text-xs text-slate-500">{r.sku}</div>
                    </td>
                    <td className="py-3 px-4 font-semibold text-emerald-700">+{r.quantity}</td>
                    <td className="py-3 px-4 text-slate-700">{r.supplier_name}</td>
                    <td className="py-3 px-4 text-slate-700">
                      {formatCurrency(r.purchase_price)}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {r.received_date}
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
        title="Add Incoming Stock"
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
              onChange={(e) => handleProductChange(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">-- Choose Product --</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku}) — Current Stock: {p.available_quantity}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Quantity *</label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                placeholder="e.g. 25"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Purchase Price *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.purchase_price}
                onChange={(e) => setForm({ ...form, purchase_price: e.target.value })}
                placeholder="0.00"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {suppliers.length > 0 && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Select Saved Supplier (Optional)
              </label>
              <select
                value={form.supplier_id}
                onChange={(e) => handleSupplierSelect(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">-- Select or type manually below --</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.supplier_name} {s.company_name ? `(${s.company_name})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Supplier Name *
            </label>
            <input
              type="text"
              required
              value={form.supplier_name}
              onChange={(e) => setForm({ ...form, supplier_name: e.target.value })}
              placeholder="Enter supplier name"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Received Date *
              </label>
              <input
                type="date"
                required
                value={form.received_date}
                onChange={(e) => setForm({ ...form, received_date: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Invoice Number *
              </label>
              <input
                type="text"
                required
                value={form.invoice_number}
                onChange={(e) => setForm({ ...form, invoice_number: e.target.value })}
                placeholder="e.g. INV-2026-001"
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
              placeholder="Optional delivery notes..."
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
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60"
            >
              <ArrowDownToLine className="w-4 h-4" />
              {saving ? 'Recording...' : 'Submit Stock Inward'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
