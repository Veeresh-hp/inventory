import React, { useEffect, useState } from 'react';
import { Plus, Search, Pencil, Trash2, Shield, Activity } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import Modal from '../components/Modal.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Badge from '../components/Badge.jsx';

const PERMISSION_LABELS = [
  { key: 'can_place_orders', label: 'Place Product Orders' },
  { key: 'can_verify_orders', label: 'Verify Order Stock' },
  { key: 'can_compare_prices', label: 'Compare Vendor & E-Commerce Prices' },
  { key: 'can_approve_purchases', label: 'Approve / Reject Purchases' },
  { key: 'can_dispatch_orders', label: 'Dispatch Orders to Admin' },
  { key: 'can_allocate_orders', label: 'Allocate Orders to Accounts' },
  { key: 'can_manage_products', label: 'Manage Products (Add/Edit/Delete)' },
  { key: 'can_manage_inward', label: 'Record Stock Inward' },
  { key: 'can_manage_outward', label: 'Record Stock Outward' },
  { key: 'can_manage_suppliers', label: 'Manage Suppliers' },
  { key: 'can_view_reports', label: 'View & Export Reports' },
];

export default function AccountsPage() {
  const { user: currentUser } = useAuth();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState('accounts');
  const [accounts, setAccounts] = useState([]);
  const [roleDefaults, setRoleDefaults] = useState({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');

  const [activityLogs, setActivityLogs] = useState([]);
  const [activityUserId, setActivityUserId] = useState('');
  const [activitySearch, setActivitySearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    username: '',
    email: '',
    phone: '',
    department: '',
    role: 'Manager',
    password: '',
    status: 'Active',
    permissions: {},
  });

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadAccounts = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (roleFilter) params.set('role', roleFilter);
      const [rows, assignable] = await Promise.all([
        apiRequest(`/api/accounts?${params.toString()}`),
        apiRequest('/api/accounts/assignable'),
      ]);
      setAccounts(rows);
      setRoleDefaults(assignable.roleDefaults || {});
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadActivity = async () => {
    try {
      const params = new URLSearchParams();
      if (activityUserId) params.set('user_id', activityUserId);
      if (activitySearch.trim()) params.set('search', activitySearch.trim());
      const rows = await apiRequest(`/api/accounts/activity/logs?${params.toString()}`);
      setActivityLogs(rows);
    } catch (err) {
      toast.error(err.message);
    }
  };

  useEffect(() => {
    loadAccounts();
  }, [search, roleFilter]);

  useEffect(() => {
    if (activeTab === 'activity') {
      loadActivity();
    }
  }, [activeTab, activityUserId, activitySearch]);

  const openAdd = () => {
    const defaultRole = 'Manager';
    setEditing(null);
    setForm({
      name: '',
      username: '',
      email: '',
      phone: '',
      department: '',
      role: defaultRole,
      password: '',
      status: 'Active',
      permissions: { ...(roleDefaults[defaultRole] || {}) },
    });
    setModalOpen(true);
  };

  const openEdit = (acc) => {
    setEditing(acc);
    setForm({
      name: acc.name,
      username: acc.username,
      email: acc.email,
      phone: acc.phone || '',
      department: acc.department || '',
      role: acc.role,
      password: '',
      status: acc.status,
      permissions: { ...(acc.permissions || {}) },
    });
    setModalOpen(true);
  };

  const handleRoleChange = (newRole) => {
    setForm((prev) => ({
      ...prev,
      role: newRole,
      permissions: { ...(roleDefaults[newRole] || prev.permissions) },
    }));
  };

  const togglePerm = (key) => {
    setForm((prev) => ({
      ...prev,
      permissions: {
        ...prev.permissions,
        [key]: !prev.permissions?.[key],
      },
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await apiRequest(`/api/accounts/${editing.id}`, {
          method: 'PUT',
          body: form,
        });
        toast.success('Account updated successfully.');
      } else {
        await apiRequest('/api/accounts', {
          method: 'POST',
          body: form,
        });
        toast.success('New user account created successfully.');
      }
      setModalOpen(false);
      loadAccounts();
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
      await apiRequest(`/api/accounts/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Account deleted.');
      setDeleteTarget(null);
      loadAccounts();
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
          <h2 className="text-lg font-semibold text-slate-900">
            Dynamic User Accounts & Activity
          </h2>
          <p className="text-sm text-slate-500">
            Create independent Admin, Manager, and Staff accounts with custom permissions
          </p>
        </div>
        {activeTab === 'accounts' && (
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-xs"
          >
            <Plus className="w-4 h-4" />
            Create User Account
          </button>
        )}
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('accounts')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium ${
            activeTab === 'accounts'
              ? 'bg-blue-600 text-white'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Shield className="w-4 h-4" />
          Accounts & Roles ({accounts.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('activity')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium ${
            activeTab === 'activity'
              ? 'bg-blue-600 text-white'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Activity className="w-4 h-4" />
          User Activity Logs
        </button>
      </div>

      {activeTab === 'accounts' ? (
        <>
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, username, email, or department..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Roles</option>
              <option value="Admin">Admin</option>
              <option value="Manager">Manager</option>
              <option value="Staff">Staff</option>
            </select>
          </div>

          <div className="md:hidden space-y-3">
            {loading ? (
              <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-400">
                Loading accounts...
              </div>
            ) : accounts.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-400">
                No accounts found.
              </div>
            ) : (
              accounts.map((acc) => (
                <div key={acc.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{acc.name}</div>
                      <div className="text-xs text-slate-500 truncate">
                        @{acc.username} · {acc.email}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge value={acc.role} />
                      <Badge value={acc.status} />
                    </div>
                  </div>
                  <div className="text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                    <span>Dept: {acc.department || '—'}</span>
                    <span>Phone: {acc.phone || '—'}</span>
                  </div>
                  <div className="flex justify-end gap-2 pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => openEdit(acc)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </button>
                    {acc.id !== currentUser?.id && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(acc)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 text-xs font-medium text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                  <tr>
                    <th className="py-3 px-4">Account</th>
                    <th className="py-3 px-4">Username</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4">Phone</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        Loading accounts...
                      </td>
                    </tr>
                  ) : accounts.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        No accounts found.
                      </td>
                    </tr>
                  ) : (
                    accounts.map((acc) => (
                      <tr key={acc.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{acc.name}</div>
                          <div className="text-xs text-slate-500">{acc.email}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-700">
                          @{acc.username}
                        </td>
                        <td className="py-3 px-4">
                          <Badge value={acc.role} />
                        </td>
                        <td className="py-3 px-4 text-slate-600">{acc.department || '—'}</td>
                        <td className="py-3 px-4 text-slate-600">{acc.phone || '—'}</td>
                        <td className="py-3 px-4">
                          <Badge value={acc.status} />
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(acc)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50"
                              title="Edit Account & Permissions"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {acc.id !== currentUser?.id && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(acc)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                                title="Delete Account"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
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
        </>
      ) : (
        <>
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={activitySearch}
                onChange={(e) => setActivitySearch(e.target.value)}
                placeholder="Search action or details..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <select
              value={activityUserId}
              onChange={(e) => setActivityUserId(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Users</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.role})
                </option>
              ))}
            </select>
          </div>

          <div className="md:hidden space-y-3">
            {activityLogs.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-400">
                No activity logs found.
              </div>
            ) : (
              activityLogs.map((log) => (
                <div key={log.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-900">{log.user_name}</span>
                    <Badge value={log.user_role} />
                  </div>
                  <div className="text-xs font-medium text-blue-700">{log.action}</div>
                  {log.details && <div className="text-xs text-slate-600">{log.details}</div>}
                  <div className="text-[11px] text-slate-400">{log.created_at}</div>
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                  <tr>
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activityLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        No activity logs found.
                      </td>
                    </tr>
                  ) : (
                    activityLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                          {log.created_at}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900">{log.user_name}</td>
                        <td className="py-3 px-4">
                          <Badge value={log.user_role} />
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-800">{log.action}</td>
                        <td className="py-3 px-4 text-slate-600 text-xs">{log.details || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Account & Permissions' : 'Create Dynamic User Account'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Username *</label>
              <input
                type="text"
                required
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email *</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Role *</label>
              <select
                value={form.role}
                onChange={(e) => handleRoleChange(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="Manager">Manager (Stock Verify, Price Compare & Dispatch)</option>
                <option value="Staff">Staff (Warehouse Inward/Outward)</option>
                <option value="Admin">Admin (Order Placement, Approvals & Full Control)</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Department</label>
              <input
                type="text"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                placeholder="e.g. Executive, Procurement, Warehouse"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {editing ? 'New Password (optional)' : 'Password *'}
              </label>
              <input
                type="password"
                required={!editing}
                minLength={6}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder={editing ? 'Leave blank to keep current' : 'Minimum 6 characters'}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-3">
            <div className="text-sm font-semibold text-slate-800 mb-2">
              Granular Account Permissions
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PERMISSION_LABELS.map((perm) => (
                <label
                  key={perm.key}
                  className="flex items-center gap-2.5 p-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer text-xs text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(form.permissions?.[perm.key])}
                    onChange={() => togglePerm(perm.key)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>{perm.label}</span>
                </label>
              ))}
            </div>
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
              {saving ? 'Saving...' : editing ? 'Update Account' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Delete User Account"
        message={`Are you sure you want to delete "${deleteTarget?.name}" (@${deleteTarget?.username})?`}
      />
    </div>
  );
}
