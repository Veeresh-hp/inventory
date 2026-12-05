import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Printer, Search, BarChart3 } from 'lucide-react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { apiRequest } from '../api/client.js';
import { useSettings } from '../context/SettingsContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import Badge from '../components/Badge.jsx';

const REPORT_TYPES = [
  { id: 'products', label: 'Total Product Report' },
  { id: 'stock', label: 'Current Stock Report' },
  { id: 'inward', label: 'Stock Inward Report' },
  { id: 'outward', label: 'Stock Outward Report' },
  { id: 'low_stock', label: 'Low Stock Report' },
];

export default function ReportsPage() {
  const { settings, formatCurrency } = useSettings();
  const toast = useToast();

  const [reportType, setReportType] = useState('products');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [productId, setProductId] = useState('');
  const [search, setSearch] = useState('');
  const [products, setProducts] = useState([]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest('/api/products').then(setProducts).catch(() => {});
  }, []);

  const loadReport = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ type: reportType });
      if (fromDate) params.set('from_date', fromDate);
      if (toDate) params.set('to_date', toDate);
      if (productId) params.set('product_id', productId);
      if (search.trim()) params.set('search', search.trim());
      const data = await apiRequest(`/api/reports?${params.toString()}`);
      setRows(data.rows || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [reportType, fromDate, toDate, productId, search]);

  const activeTitle =
    REPORT_TYPES.find((r) => r.id === reportType)?.label || 'Warehouse Report';

  const pdfMoney = (val) => {
    const sym = settings.currency === '₹' ? 'Rs. ' : `${settings.currency || ''} `;
    return `${sym}${(Number(val) || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const columns = useMemo(() => {
    switch (reportType) {
      case 'products':
        return [
          { header: 'Product Name', key: 'name' },
          { header: 'SKU', key: 'sku' },
          { header: 'Category', key: 'category_name' },
          { header: 'Purchase Price', key: 'purchase_price', money: true },
          { header: 'Selling Price', key: 'selling_price', money: true },
          { header: 'Available Qty', key: 'available_quantity' },
          { header: 'Min Level', key: 'minimum_stock_level' },
          { header: 'Status', key: 'status', badge: true },
        ];
      case 'stock':
        return [
          { header: 'Product Name', key: 'product_name' },
          { header: 'SKU', key: 'sku' },
          { header: 'Category', key: 'category_name' },
          { header: 'Total Stock', key: 'total_stock' },
          { header: 'Inward', key: 'stock_inward' },
          { header: 'Outward', key: 'stock_outward' },
          { header: 'Available', key: 'available_quantity' },
          { header: 'Min Level', key: 'minimum_stock_level' },
          { header: 'Status', key: 'stock_status', badge: true },
        ];
      case 'inward':
        return [
          { header: 'Invoice #', key: 'invoice_number' },
          { header: 'Product Name', key: 'product_name' },
          { header: 'SKU', key: 'sku' },
          { header: 'Quantity', key: 'quantity' },
          { header: 'Supplier', key: 'supplier_name' },
          { header: 'Purchase Price', key: 'purchase_price', money: true },
          { header: 'Total Cost', key: 'total_cost', money: true },
          { header: 'Received Date', key: 'received_date' },
        ];
      case 'outward':
        return [
          { header: 'Reference #', key: 'reference_number' },
          { header: 'Product Name', key: 'product_name' },
          { header: 'SKU', key: 'sku' },
          { header: 'Quantity', key: 'quantity' },
          { header: 'Customer', key: 'customer_name' },
          { header: 'Dispatch Date', key: 'dispatch_date' },
          { header: 'Remarks', key: 'remarks' },
        ];
      case 'low_stock':
        return [
          { header: 'Product Name', key: 'product_name' },
          { header: 'SKU', key: 'sku' },
          { header: 'Category', key: 'category_name' },
          { header: 'Available Qty', key: 'available_quantity' },
          { header: 'Min Level', key: 'minimum_stock_level' },
          { header: 'Status', key: 'stock_status', badge: true },
        ];
      default:
        return [];
    }
  }, [reportType]);

  const handleExportExcel = () => {
    if (!rows.length) {
      toast.error('No records available to export.');
      return;
    }
    const exportData = rows.map((row) => {
      const obj = {};
      for (const col of columns) {
        obj[col.header] = col.money ? formatCurrency(row[col.key]) : row[col.key] ?? '';
      }
      return obj;
    });
    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Report');
    XLSX.writeFile(workbook, `${reportType}-report-${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.success('Excel report downloaded.');
  };

  const handleExportPDF = () => {
    if (!rows.length) {
      toast.error('No records available to export.');
      return;
    }
    const doc = new jsPDF({ orientation: columns.length > 7 ? 'landscape' : 'portrait' });
    doc.setFontSize(16);
    doc.text(settings.company_name || 'Warehouse Inventory Management', 14, 16);
    doc.setFontSize(12);
    doc.text(activeTitle, 14, 24);
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(`Generated on: ${new Date().toLocaleString()}`, 14, 30);

    autoTable(doc, {
      startY: 35,
      head: [columns.map((c) => c.header)],
      body: rows.map((row) =>
        columns.map((c) => (c.money ? pdfMoney(row[c.key]) : String(row[c.key] ?? '—')))
      ),
      styles: { fontSize: 8.5, cellPadding: 2.5 },
      headStyles: { fillColor: [37, 99, 235] },
    });

    doc.save(`${reportType}-report-${new Date().toISOString().slice(0, 10)}.pdf`);
    toast.success('PDF report downloaded.');
  };

  const handlePrint = () => {
    window.print();
  };

  const clearFilters = () => {
    setFromDate('');
    setToDate('');
    setProductId('');
    setSearch('');
  };

  const chartItems = useMemo(() => {
    if (!rows.length) return [];
    const grouped = new Map();
    for (const r of rows) {
      const label = r.product_name || r.name || 'Item';
      const qty =
        reportType === 'inward' || reportType === 'outward'
          ? Number(r.quantity) || 0
          : Number(r.available_quantity) || 0;
      grouped.set(label, (grouped.get(label) || 0) + qty);
    }
    return Array.from(grouped.entries())
      .map(([label, value]) => ({ label, value }))
      .slice(0, 10);
  }, [rows, reportType]);

  const chartMax = Math.max(1, ...chartItems.map((c) => c.value));

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Reports</h2>
          <p className="text-sm text-slate-500">
            Generate, filter, print, and export warehouse reports
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-emerald-700 hover:bg-emerald-50"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Export to Excel
          </button>
          <button
            type="button"
            onClick={handleExportPDF}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-rose-700 hover:bg-rose-50"
          >
            <Download className="w-4 h-4" />
            Export to PDF
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-xs"
          >
            <Printer className="w-4 h-4" />
            Print Report
          </button>
        </div>
      </div>

      {/* Report Type Tabs */}
      <div className="no-print flex flex-wrap gap-2">
        {REPORT_TYPES.map((rt) => (
          <button
            key={rt.id}
            type="button"
            onClick={() => setReportType(rt.id)}
            className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
              reportType === rt.id
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {rt.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="no-print bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Search</label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search keyword..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Product Filter</label>
          <select
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">All Products</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.sku})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">From Date</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">To Date</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div>
          <button
            type="button"
            onClick={clearFilters}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Clear Filters
          </button>
        </div>
      </div>

      {/* Report Visual Bar Chart */}
      {!loading && chartItems.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                {activeTitle} — Quantity Bar Chart
              </h3>
            </div>
            <span className="text-xs text-slate-500">Top {chartItems.length} item(s)</span>
          </div>
          <div className="space-y-2.5">
            {chartItems.map((item) => (
              <div key={item.label} className="flex items-center gap-3 text-xs">
                <div className="w-28 sm:w-48 truncate font-medium text-slate-700" title={item.label}>
                  {item.label}
                </div>
                <div className="flex-1 h-4 rounded-md bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-md transition-all ${
                      reportType === 'low_stock'
                        ? 'bg-amber-500'
                        : reportType === 'outward'
                        ? 'bg-indigo-600'
                        : 'bg-blue-600'
                    }`}
                    style={{
                      width: `${item.value > 0 ? Math.max((item.value / chartMax) * 100, 3) : 0}%`,
                    }}
                  />
                </div>
                <div className="w-14 text-right font-bold text-slate-900">{item.value}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Printable Report Area */}
      <div className="print-container bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="hidden print-only p-6 border-b border-slate-200">
          <h1 className="text-xl font-bold">{settings.company_name}</h1>
          {settings.company_address && (
            <p className="text-xs text-slate-600">{settings.company_address}</p>
          )}
          <div className="mt-3 flex items-center justify-between">
            <h2 className="text-base font-semibold">{activeTitle}</h2>
            <span className="text-xs text-slate-500">
              Printed: {new Date().toLocaleString()}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
              <tr>
                {columns.map((c) => (
                  <th key={c.key} className="py-3 px-4 whitespace-nowrap">
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={columns.length} className="py-10 text-center text-slate-400">
                    Loading report...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="py-10 text-center text-slate-400">
                    No records match the selected filters.
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => (
                  <tr key={row.id || `${row.sku}-${idx}`} className="hover:bg-slate-50/70">
                    {columns.map((c) => (
                      <td key={c.key} className="py-3 px-4 text-slate-700">
                        {c.badge ? (
                          <Badge value={row[c.key]} />
                        ) : c.money ? (
                          formatCurrency(row[c.key])
                        ) : (
                          row[c.key] ?? '—'
                        )}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
