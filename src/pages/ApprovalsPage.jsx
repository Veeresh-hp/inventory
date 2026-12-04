import React, { useEffect, useState } from 'react';
import { CheckCircle2, XCircle, ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import Modal from '../components/Modal.jsx';
import Badge from '../components/Badge.jsx';

export default function ApprovalsPage() {
  const { isAdmin } = useAuth();
  const { formatCurrency } = useSettings();
  const toast = useToast();

  const [reports, setReports] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [decisionTarget, setDecisionTarget] = useState(null);
  const [decisionType, setDecisionType] = useState('Approved');
  const [adminRemarks, setAdminRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadApprovals = async () => {
    setLoading(true);
    try {
      const params = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const data = await apiRequest(`/api/approvals${params}`);
      setReports(data);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadApprovals();
  }, [statusFilter]);

  const openDecision = (report, decision) => {
    setDecisionTarget(report);
    setDecisionType(decision);
    setAdminRemarks('');
  };

  const handleDecision = async (e) => {
    e.preventDefault();
    if (!decisionTarget) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/approvals/${decisionTarget.id}/decision`, {
        method: 'POST',
        body: { decision: decisionType, admin_remarks: adminRemarks.trim() },
      });
      toast.success(`Purchase comparison report ${decisionType.toLowerCase()}.`);
      setDecisionTarget(null);
      loadApprovals();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Purchase Approvals</h2>
          <p className="text-sm text-slate-500">
            Review Manager price comparison reports across existing vendors and e-commerce platforms
          </p>
        </div>
        <button
          type="button"
          onClick={loadApprovals}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: '', label: 'All Reports' },
          { id: 'Pending Admin Approval', label: 'Pending Approval' },
          { id: 'Approved', label: 'Approved' },
          { id: 'Rejected', label: 'Rejected' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`px-3.5 py-2 rounded-lg text-sm font-medium ${
              statusFilter === tab.id
                ? 'bg-blue-600 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 py-12 text-center text-sm text-slate-400">
            Loading comparison reports...
          </div>
        ) : reports.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 py-12 text-center text-sm text-slate-400 flex flex-col items-center gap-2">
            <ShieldCheck className="w-8 h-8 text-slate-300" />
            <span>No purchase comparison reports found.</span>
          </div>
        ) : (
          reports.map((rep) => (
            <div
              key={rep.id}
              className="bg-white rounded-xl border border-slate-200 p-5 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="font-mono text-sm font-bold text-slate-900">
                      {rep.report_number}
                    </span>
                    <span className="text-xs text-slate-400">for Order</span>
                    <span className="font-mono text-xs font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                      {rep.order_number}
                    </span>
                    <Badge value={rep.status} />
                  </div>
                  <div className="text-sm font-semibold text-slate-900 mt-1">
                    {rep.product_name} ({rep.sku}) — Shortage Qty:{' '}
                    <span className="text-rose-700">{rep.shortage_quantity}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Submitted by <strong>{rep.submitted_by_name}</strong> · Ordered By:{' '}
                    <strong>{rep.boss_name}</strong> · {rep.created_at}
                  </div>
                </div>

                {isAdmin && rep.status === 'Pending Admin Approval' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openDecision(rep, 'Rejected')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-medium"
                    >
                      <XCircle className="w-4 h-4" />
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => openDecision(rep, 'Approved')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium shadow-xs"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Approve Purchase
                    </button>
                  </div>
                )}
              </div>

              {rep.manager_notes && (
                <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-3 text-slate-700">
                  <strong>Manager Justification:</strong> {rep.manager_notes}
                </div>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                    <tr>
                      <th className="py-2.5 px-3">Option</th>
                      <th className="py-2.5 px-3">Type</th>
                      <th className="py-2.5 px-3">Vendor / Platform</th>
                      <th className="py-2.5 px-3">Product Name</th>
                      <th className="py-2.5 px-3">Avail Qty</th>
                      <th className="py-2.5 px-3">Unit Price</th>
                      <th className="py-2.5 px-3">Delivery Fee</th>
                      <th className="py-2.5 px-3">Total Price</th>
                      <th className="py-2.5 px-3">Est. Delivery</th>
                      <th className="py-2.5 px-3 text-right">Link</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rep.options.map((opt, idx) => {
                      const isRec = idx === rep.recommended_option_index;
                      return (
                        <tr
                          key={idx}
                          className={isRec ? 'bg-blue-50/50 font-medium' : 'hover:bg-slate-50/50'}
                        >
                          <td className="py-2.5 px-3">
                            {isRec ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-600 text-white">
                                RECOMMENDED
                              </span>
                            ) : (
                              `Option ${idx + 1}`
                            )}
                          </td>
                          <td className="py-2.5 px-3 uppercase">{opt.source_type}</td>
                          <td className="py-2.5 px-3 text-slate-900 font-semibold">
                            {opt.vendor_name}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">{opt.product_name}</td>
                          <td className="py-2.5 px-3 text-slate-700">{opt.available_quantity}</td>
                          <td className="py-2.5 px-3 text-slate-800">
                            {formatCurrency(opt.unit_price)}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">
                            {formatCurrency(opt.delivery_charge)}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-slate-900">
                            {formatCurrency(opt.total_price)}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">{opt.delivery_time}</td>
                          <td className="py-2.5 px-3 text-right">
                            {opt.link ? (
                              <a
                                href={opt.link}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                              >
                                View <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {rep.admin_remarks && (
                <div className="text-xs text-slate-600 pt-1">
                  <strong>Admin Review ({rep.reviewed_by_name}):</strong> {rep.admin_remarks}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <Modal
        open={Boolean(decisionTarget)}
        onClose={() => setDecisionTarget(null)}
        title={`${decisionType === 'Approved' ? 'Approve' : 'Reject'} Purchase Report`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleDecision} className="space-y-4">
          <div className="text-sm text-slate-600">
            Report <strong>{decisionTarget?.report_number}</strong> recommends purchasing{' '}
            <strong>{decisionTarget?.shortage_quantity}</strong> unit(s) from{' '}
            <strong>{decisionTarget?.recommended_vendor_name}</strong> for total{' '}
            <strong>{formatCurrency(decisionTarget?.recommended_total_price)}</strong>.
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Admin Remarks {decisionType === 'Rejected' ? '*' : '(Optional)'}
            </label>
            <textarea
              rows={3}
              required={decisionType === 'Rejected'}
              value={adminRemarks}
              onChange={(e) => setAdminRemarks(e.target.value)}
              placeholder={
                decisionType === 'Approved'
                  ? 'Approved. Proceed with purchase and stock inward.'
                  : 'Reason for rejection or instructions to re-compare...'
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDecisionTarget(null)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`px-4 py-2 rounded-lg text-white text-sm font-medium disabled:opacity-60 ${
                decisionType === 'Approved'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {submitting
                ? 'Submitting...'
                : decisionType === 'Approved'
                ? 'Confirm Approval'
                : 'Confirm Rejection'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
