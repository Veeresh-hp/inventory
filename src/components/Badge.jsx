import React from 'react';

const styles = {
  Active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Inactive: 'bg-slate-100 text-slate-600 border-slate-200',
  'In Stock': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Low Stock': 'bg-amber-50 text-amber-700 border-amber-200',
  'Out of Stock': 'bg-rose-50 text-rose-700 border-rose-200',
  Admin: 'bg-blue-50 text-blue-700 border-blue-200',
  Manager: 'bg-teal-50 text-teal-700 border-teal-200',
  Staff: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  inward: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  outward: 'bg-blue-50 text-blue-700 border-blue-200',
  'Pending Verification': 'bg-slate-100 text-slate-700 border-slate-300',
  'Stock Sufficient - Ready for Dispatch': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Shortage Detected - Comparing Prices': 'bg-amber-50 text-amber-700 border-amber-200',
  'Pending Admin Approval': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  'Approved for Purchase': 'bg-cyan-50 text-cyan-700 border-cyan-200',
  'Purchase Rejected': 'bg-rose-50 text-rose-700 border-rose-200',
  'Stock Received - Ready for Dispatch': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Dispatched: 'bg-blue-50 text-blue-700 border-blue-200',
  Cancelled: 'bg-slate-100 text-slate-500 border-slate-200',
  Approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Rejected: 'bg-rose-50 text-rose-700 border-rose-200',
};

export default function Badge({ value, label }) {
  const cls = styles[value] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${cls}`}
    >
      {label || value}
    </span>
  );
}
