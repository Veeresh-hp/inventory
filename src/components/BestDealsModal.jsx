import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  RefreshCw,
  ExternalLink,
  ShoppingBag,
  Building2,
  Star,
  Truck,
  ArrowDownToLine,
  TrendingDown,
  Phone,
  Mail,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import Modal from './Modal.jsx';
import Badge from './Badge.jsx';
import { apiRequest } from '../api/client.js';
import { useSettings } from '../context/SettingsContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

export default function BestDealsModal({ open, onClose, productId, productName }) {
  const { formatCurrency } = useSettings();
  const toast = useToast();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [queryInput, setQueryInput] = useState('');
  const [activeTab, setActiveTab] = useState('ecommerce');

  const fetchDeals = async ({ q = '', refresh = false } = {}) => {
    if (!productId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (refresh) params.set('refresh', '1');
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await apiRequest(`/api/deals/${productId}${qs}`);
      setData(res);
      setQueryInput(res.searchQuery || '');
    } catch (err) {
      toast.error(err.message || 'Failed to load best deals.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && productId) {
      setData(null);
      setActiveTab('ecommerce');
      setQueryInput(productName || '');
      fetchDeals({ q: productName || '' });
    }
  }, [open, productId]);

  const handleSearch = (e) => {
    e.preventDefault();
    fetchDeals({ q: queryInput });
  };

  const handleUseForInward = ({ supplierId = '', supplierName = '', price = '' }) => {
    if (!data?.product) return;
    const params = new URLSearchParams({
      add: '1',
      productId: String(data.product.id),
      qty: String(data.recommendedReorderQty || 10),
    });
    if (supplierId) params.set('supplierId', String(supplierId));
    if (supplierName) params.set('supplierName', supplierName);
    if (price !== '' && price !== null && price !== undefined) {
      params.set('price', String(price));
    }
    onClose();
    navigate(`/stock-inward?${params.toString()}`);
  };

  const product = data?.product;
  const vendors = data?.vendors || [];
  const ecommerceDeals = data?.ecommerceDeals || [];
  const bestVendor = data?.bestVendorDeal;
  const bestMarket = data?.bestMarketDeal;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Best Restock Deals & Vendor Comparison"
      maxWidth="max-w-5xl"
    >
      <div className="space-y-5">
        {/* Product Summary Banner */}
        {product ? (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h4 className="text-base font-semibold text-slate-900">{product.name}</h4>
                <span className="text-xs font-mono px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                  {product.sku}
                </span>
                <Badge value={product.stock_status} />
              </div>
              <div className="text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  Available: <strong className="text-slate-900">{product.available_quantity}</strong>{' '}
                  / Min Level: <strong>{product.minimum_stock_level}</strong>
                </span>
                <span>
                  Current Purchase Price:{' '}
                  <strong className="text-slate-900">
                    {formatCurrency(product.purchase_price)}
                  </strong>
                </span>
                <span>
                  Suggested Reorder:{' '}
                  <strong className="text-blue-700">{data.recommendedReorderQty} units</strong>
                </span>
              </div>
            </div>

            <form onSubmit={handleSearch} className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder="Refine product search..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60"
              >
                Search
              </button>
              <button
                type="button"
                onClick={() => fetchDeals({ q: queryInput, refresh: true })}
                disabled={loading}
                title="Refresh live e-commerce deals"
                className="p-2 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </form>
          </div>
        ) : (
          <div className="py-8 text-center text-sm text-slate-500">
            Loading product & vendor details...
          </div>
        )}

        {/* Top Comparison Highlights */}
        {product && !loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                    <Sparkles className="w-3.5 h-3.5" /> Best E-Commerce Deal
                  </span>
                  {bestMarket ? (
                    <>
                      <div className="text-sm font-semibold text-slate-900 mt-1 line-clamp-1">
                        {bestMarket.title}
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5">
                        Store: <strong>{bestMarket.source}</strong>
                        {bestMarket.delivery ? ` · ${bestMarket.delivery}` : ''}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-500 mt-1">
                      No live e-commerce deals found for this query.
                    </div>
                  )}
                </div>
                {bestMarket && (
                  <div className="text-right shrink-0">
                    <div className="text-lg font-bold text-emerald-700">
                      {formatCurrency(bestMarket.extracted_price)}
                    </div>
                    {bestMarket.savings_vs_current > 0 && (
                      <div className="text-[11px] font-semibold text-emerald-700">
                        Save {formatCurrency(bestMarket.savings_vs_current)} (
                        {bestMarket.savings_percent}%)
                      </div>
                    )}
                  </div>
                )}
              </div>
              {bestMarket && (
                <div className="flex items-center gap-2 pt-1">
                  {bestMarket.link && (
                    <a
                      href={bestMarket.link}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 bg-white text-xs font-medium text-emerald-800 hover:bg-emerald-50"
                    >
                      View Deal <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      handleUseForInward({
                        supplierName: bestMarket.source,
                        price: bestMarket.extracted_price,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                    Use for Stock Inward
                  </button>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                    <Building2 className="w-3.5 h-3.5" /> Best Warehouse Vendor
                  </span>
                  {bestVendor ? (
                    <>
                      <div className="text-sm font-semibold text-slate-900 mt-1">
                        {bestVendor.supplier_name}
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5">
                        Supplied {bestVendor.total_supplied} units · Last:{' '}
                        {bestVendor.last_received_date}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-500 mt-1">
                      No prior purchase history for this SKU.{' '}
                      {vendors.length > 0
                        ? `${vendors.length} registered vendor(s) available in Vendors tab.`
                        : 'Add suppliers in Supplier Management.'}
                    </div>
                  )}
                </div>
                {bestVendor && (
                  <div className="text-right shrink-0">
                    <div className="text-lg font-bold text-blue-700">
                      {formatCurrency(bestVendor.lowest_price)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Last: {formatCurrency(bestVendor.last_price)}
                    </div>
                  </div>
                )}
              </div>
              {bestVendor && (
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      handleUseForInward({
                        supplierId: bestVendor.supplier_id || '',
                        supplierName: bestVendor.supplier_name,
                        price: bestVendor.lowest_price,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                    Reorder from Vendor
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex items-center justify-between border-b border-slate-200">
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('ecommerce')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                activeTab === 'ecommerce'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
              E-Commerce Websites ({ecommerceDeals.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('vendors')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                activeTab === 'vendors'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Building2 className="w-4 h-4" />
              Available Vendors ({vendors.length})
            </button>
          </div>
          {data?.fromCache && (
            <span className="text-[11px] text-slate-400 hidden sm:inline">
              Cached live results · Click refresh for latest prices
            </span>
          )}
        </div>

        {/* Content */}
        {loading ? (
          <div className="py-14 text-center text-sm text-slate-500">
            Searching live e-commerce websites & comparing warehouse vendors...
          </div>
        ) : activeTab === 'ecommerce' ? (
          <div className="space-y-3">
            {data?.serpError && (
              <div className="flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-800">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Live market lookup notice: {data.serpError}</span>
              </div>
            )}
            {ecommerceDeals.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">
                No e-commerce listings found. Try refining the search keywords above.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {ecommerceDeals.map((deal, idx) => (
                  <div
                    key={`${deal.id}-${idx}`}
                    className={`rounded-xl border p-4 flex gap-3.5 bg-white transition-colors ${
                      idx === 0 ? 'border-emerald-300 ring-1 ring-emerald-200' : 'border-slate-200'
                    }`}
                  >
                    {deal.thumbnail ? (
                      <img
                        src={deal.thumbnail}
                        alt={deal.title}
                        className="w-16 h-16 rounded-lg object-contain border border-slate-100 bg-white shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center shrink-0">
                        <ShoppingBag className="w-6 h-6" />
                      </div>
                    )}

                    <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h5 className="text-sm font-semibold text-slate-900 line-clamp-2">
                            {deal.title}
                          </h5>
                          {idx === 0 && (
                            <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              BEST DEAL
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-600">
                          <span className="font-medium text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                            {deal.source}
                          </span>
                          {deal.rating && (
                            <span className="inline-flex items-center gap-0.5 text-amber-600 font-medium">
                              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                              {deal.rating}
                              {deal.reviews ? ` (${deal.reviews})` : ''}
                            </span>
                          )}
                          {deal.delivery && (
                            <span className="inline-flex items-center gap-1 text-slate-500">
                              <Truck className="w-3 h-3" /> {deal.delivery}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                        <div>
                          <div className="flex items-baseline gap-2">
                            <span className="text-base font-bold text-slate-900">
                              {formatCurrency(deal.extracted_price)}
                            </span>
                            {deal.old_price && (
                              <span className="text-xs text-slate-400 line-through">
                                {deal.old_price}
                              </span>
                            )}
                          </div>
                          {deal.savings_vs_current > 0 ? (
                            <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                              <TrendingDown className="w-3 h-3" />
                              Save {formatCurrency(deal.savings_vs_current)} ({deal.savings_percent}
                              %) vs current
                            </div>
                          ) : product?.purchase_price > 0 && deal.savings_vs_current < 0 ? (
                            <div className="text-[11px] text-slate-400">
                              +{formatCurrency(Math.abs(deal.savings_vs_current))} above current
                              cost
                            </div>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {deal.link && (
                            <a
                              href={deal.link}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Visit <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              handleUseForInward({
                                supplierName: deal.source,
                                price: deal.extracted_price,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                          >
                            <ArrowDownToLine className="w-3 h-3" />
                            Inward
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div>
            {vendors.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">
                No warehouse vendors found. Add vendors under Supplier Management.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                    <tr>
                      <th className="py-3 px-4">Vendor</th>
                      <th className="py-3 px-4">Contact</th>
                      <th className="py-3 px-4">Lowest Price</th>
                      <th className="py-3 px-4">Last Price</th>
                      <th className="py-3 px-4">Supplied</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {vendors.map((v) => (
                      <tr key={v.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{v.supplier_name}</div>
                          {v.company_name && (
                            <div className="text-xs text-slate-500">{v.company_name}</div>
                          )}
                          <span
                            className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${
                              v.has_supplied_before
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {v.has_supplied_before
                              ? 'Previous Supplier for SKU'
                              : 'Registered Vendor'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 space-y-0.5">
                          {v.phone && (
                            <div className="flex items-center gap-1">
                              <Phone className="w-3 h-3 text-slate-400" /> {v.phone}
                            </div>
                          )}
                          {v.email && (
                            <div className="flex items-center gap-1">
                              <Mail className="w-3 h-3 text-slate-400" /> {v.email}
                            </div>
                          )}
                          {!v.phone && !v.email && '—'}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          {v.lowest_price !== null ? formatCurrency(v.lowest_price) : '—'}
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          {v.last_price !== null ? formatCurrency(v.last_price) : '—'}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {v.has_supplied_before ? (
                            <>
                              <div>{v.total_supplied} units</div>
                              <div className="text-slate-400">Last: {v.last_received_date}</div>
                            </>
                          ) : (
                            'No prior orders'
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              handleUseForInward({
                                supplierId: v.supplier_id || '',
                                supplierName: v.company_name
                                  ? `${v.supplier_name} (${v.company_name})`
                                  : v.supplier_name,
                                price: v.lowest_price ?? product?.purchase_price ?? '',
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                          >
                            <ArrowDownToLine className="w-3.5 h-3.5" />
                            Use for Inward
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
