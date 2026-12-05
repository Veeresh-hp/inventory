import React, { useEffect, useState } from 'react';
import { Plus, Search, Eye, Pencil, Trash2, Package, Sparkles } from 'lucide-react';
import { apiRequest, assetUrl } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import Modal from '../components/Modal.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Badge from '../components/Badge.jsx';
import BestDealsModal from '../components/BestDealsModal.jsx';

const emptyForm = {
  name: '',
  sku: '',
  category_id: '',
  description: '',
  purchase_price: '',
  selling_price: '',
  available_quantity: '0',
  minimum_stock_level: '5',
  status: 'Active',
  image_url: '',
};

export default function ProductsPage() {
  const { isAdmin } = useAuth();
  const { formatCurrency } = useSettings();
  const toast = useToast();

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [saving, setSaving] = useState(false);

  const [viewProduct, setViewProduct] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [dealsTarget, setDealsTarget] = useState(null);

  const fetchProducts = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (categoryFilter) params.set('category_id', categoryFilter);
      if (statusFilter) params.set('status', statusFilter);
      const data = await apiRequest(`/api/products?${params.toString()}`);
      setProducts(data);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    apiRequest('/api/categories')
      .then(setCategories)
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchProducts();
  }, [search, categoryFilter, statusFilter]);

  const openAddModal = () => {
    setEditing(null);
    setForm({
      ...emptyForm,
      category_id: categories[0]?.id ? String(categories[0].id) : '',
    });
    setImageFile(null);
    setImagePreview('');
    setModalOpen(true);
  };

  const openEditModal = (product) => {
    setEditing(product);
    setForm({
      name: product.name,
      sku: product.sku,
      category_id: String(product.category_id),
      description: product.description || '',
      purchase_price: String(product.purchase_price),
      selling_price: String(product.selling_price),
      available_quantity: String(product.available_quantity),
      minimum_stock_level: String(product.minimum_stock_level),
      status: product.status,
      image_url: product.image_url || '',
    });
    setImageFile(null);
    setImagePreview(assetUrl(product.image_url || ''));
    setModalOpen(true);
  };

  const handleImageChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setImageFile(file);
      setImagePreview(URL.createObjectURL(file));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('name', form.name.trim());
      fd.append('sku', form.sku.trim());
      fd.append('category_id', form.category_id);
      fd.append('description', form.description.trim());
      fd.append('purchase_price', form.purchase_price);
      fd.append('selling_price', form.selling_price);
      fd.append('available_quantity', form.available_quantity);
      fd.append('minimum_stock_level', form.minimum_stock_level);
      fd.append('status', form.status);
      if (imageFile) {
        fd.append('image', imageFile);
      } else {
        fd.append('image_url', form.image_url);
      }

      if (editing) {
        await apiRequest(`/api/products/${editing.id}`, {
          method: 'PUT',
          body: fd,
          isFormData: true,
        });
        toast.success('Product updated successfully.');
      } else {
        await apiRequest('/api/products', {
          method: 'POST',
          body: fd,
          isFormData: true,
        });
        toast.success('Product added successfully.');
      }
      setModalOpen(false);
      fetchProducts();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/products/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Product deleted successfully.');
      setDeleteTarget(null);
      fetchProducts();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Product Management</h2>
          <p className="text-sm text-slate-500">
            Manage warehouse products, SKUs, pricing, and stock thresholds
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-xs"
          >
            <Plus className="w-4 h-4" />
            Add New Product
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product name or SKU..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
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
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">All Status</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-400">
            Loading products...
          </div>
        ) : products.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-400">
            No products found.
          </div>
        ) : (
          products.map((p) => (
            <div key={p.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {p.image_url ? (
                    <img
                      src={assetUrl(p.image_url)}
                      alt={p.name}
                      className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center shrink-0">
                      <Package className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{p.name}</div>
                    <div className="text-xs font-mono text-slate-500">{p.sku} · {p.category_name}</div>
                  </div>
                </div>
                <Badge value={p.status} />
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 rounded-lg p-2.5 border border-slate-200/70">
                <div>
                  <span className="text-slate-500 block">Buy</span>
                  <span className="font-medium text-slate-800">{formatCurrency(p.purchase_price)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Sell</span>
                  <span className="font-medium text-slate-900">{formatCurrency(p.selling_price)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Stock / Min</span>
                  <span className="font-bold text-slate-900">
                    {p.available_quantity} / {p.minimum_stock_level}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setViewProduct(p)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700"
                >
                  <Eye className="w-3.5 h-3.5" /> View
                </button>
                {isAdmin && (
                  <>
                    {(p.stock_status === 'Low Stock' || p.stock_status === 'Out of Stock') && (
                      <button
                        type="button"
                        onClick={() => setDealsTarget({ id: p.id, name: p.name })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium"
                      >
                        <Sparkles className="w-3.5 h-3.5" /> Deals
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditModal(p)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 text-xs font-medium text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
              <tr>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Purchase Price</th>
                <th className="py-3 px-4">Selling Price</th>
                <th className="py-3 px-4">Available Qty</th>
                <th className="py-3 px-4">Min Level</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    Loading products...
                  </td>
                </tr>
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    No products found.
                  </td>
                </tr>
              ) : (
                products.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        {p.image_url ? (
                          <img
                            src={assetUrl(p.image_url)}
                            alt={p.name}
                            className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center shrink-0">
                            <Package className="w-5 h-5" />
                          </div>
                        )}
                        <div>
                          <div className="font-medium text-slate-900">{p.name}</div>
                          {p.description && (
                            <div className="text-xs text-slate-500 max-w-[200px] truncate">
                              {p.description}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">{p.sku}</td>
                    <td className="py-3 px-4 text-slate-600">{p.category_name}</td>
                    <td className="py-3 px-4 text-slate-700">{formatCurrency(p.purchase_price)}</td>
                    <td className="py-3 px-4 text-slate-900 font-medium">
                      {formatCurrency(p.selling_price)}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {p.available_quantity}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{p.minimum_stock_level}</td>
                    <td className="py-3 px-4">
                      <Badge value={p.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewProduct(p)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50"
                          title="View Details"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {isAdmin && (
                          <>
                            {(p.stock_status === 'Low Stock' || p.stock_status === 'Out of Stock') && (
                              <button
                                type="button"
                                onClick={() => setDealsTarget({ id: p.id, name: p.name })}
                                className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50"
                                title="Find Best Restock Deals"
                              >
                                <Sparkles className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50"
                              title="Edit Product"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(p)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                              title="Delete Product"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Product' : 'Add New Product'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Product Name *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Wireless Barcode Scanner"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Product ID / SKU *
              </label>
              <input
                type="text"
                required
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                placeholder="e.g. ELEC-001"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Category *</label>
              <select
                required
                value={form.category_id}
                onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Select Category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Product Status
              </label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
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
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Selling Price *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.selling_price}
                onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
                placeholder="0.00"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Available Quantity *
              </label>
              <input
                type="number"
                min="0"
                step="1"
                required
                value={form.available_quantity}
                onChange={(e) => setForm({ ...form, available_quantity: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Minimum Stock Level *
              </label>
              <input
                type="number"
                min="0"
                step="1"
                required
                value={form.minimum_stock_level}
                onChange={(e) => setForm({ ...form, minimum_stock_level: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Product Image
            </label>
            <div className="flex items-center gap-4">
              {imagePreview && (
                <img
                  src={imagePreview}
                  alt="Preview"
                  className="w-14 h-14 rounded-lg object-cover border border-slate-200"
                />
              )}
              <input
                type="file"
                accept="image/*"
                onChange={handleImageChange}
                className="text-sm text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Optional product description..."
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
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Update Product' : 'Save Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* View Product Details Modal */}
      <Modal
        open={Boolean(viewProduct)}
        onClose={() => setViewProduct(null)}
        title="Product Details"
        maxWidth="max-w-lg"
      >
        {viewProduct && (
          <div className="space-y-4">
            <div className="flex items-start gap-4">
              {viewProduct.image_url ? (
                <img
                  src={assetUrl(viewProduct.image_url)}
                  alt={viewProduct.name}
                  className="w-20 h-20 rounded-xl object-cover border border-slate-200"
                />
              ) : (
                <div className="w-20 h-20 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center">
                  <Package className="w-8 h-8" />
                </div>
              )}
              <div>
                <h4 className="text-lg font-semibold text-slate-900">{viewProduct.name}</h4>
                <p className="text-xs font-mono text-slate-500 mt-0.5">SKU: {viewProduct.sku}</p>
                <div className="flex items-center gap-2 mt-2">
                  <Badge value={viewProduct.status} />
                  <Badge value={viewProduct.stock_status} />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div>
                <span className="text-slate-500 block text-xs">Category</span>
                <span className="font-medium text-slate-900">{viewProduct.category_name}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-xs">Available Quantity</span>
                <span className="font-semibold text-slate-900">
                  {viewProduct.available_quantity}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block text-xs">Purchase Price</span>
                <span className="font-medium text-slate-900">
                  {formatCurrency(viewProduct.purchase_price)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block text-xs">Selling Price</span>
                <span className="font-medium text-slate-900">
                  {formatCurrency(viewProduct.selling_price)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block text-xs">Minimum Stock Level</span>
                <span className="font-medium text-slate-900">
                  {viewProduct.minimum_stock_level}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block text-xs">Inward / Outward</span>
                <span className="font-medium text-slate-900">
                  +{viewProduct.stock_inward || 0} / -{viewProduct.stock_outward || 0}
                </span>
              </div>
            </div>

            {viewProduct.description && (
              <div>
                <div className="text-xs font-medium text-slate-500 mb-1">Description</div>
                <p className="text-sm text-slate-700">{viewProduct.description}</p>
              </div>
            )}

            {isAdmin && (
              <div className="pt-2 flex justify-end border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    const target = { id: viewProduct.id, name: viewProduct.name };
                    setViewProduct(null);
                    setDealsTarget(target);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium"
                >
                  <Sparkles className="w-4 h-4" />
                  Find Best Vendor & Market Deals
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      <BestDealsModal
        open={Boolean(dealsTarget)}
        onClose={() => setDealsTarget(null)}
        productId={dealsTarget?.id}
        productName={dealsTarget?.name}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Delete Product"
        message={`Are you sure you want to delete "${deleteTarget?.name}" (${deleteTarget?.sku})?`}
      />
    </div>
  );
}
