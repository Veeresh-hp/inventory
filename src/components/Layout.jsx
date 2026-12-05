import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ClipboardList,
  ShieldCheck,
  Package,
  Tags,
  Boxes,
  ArrowDownToLine,
  ArrowUpFromLine,
  Truck,
  Users,
  UserCog,
  FileBarChart2,
  Bell,
  Settings,
  LogOut,
  Menu,
  X,
  Warehouse,
  UserCircle,
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { apiRequest, assetUrl } from '../api/client.js';

const navItems = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard, roles: ['Admin', 'Manager', 'Staff'] },
  { label: 'Product Orders', to: '/orders', icon: ClipboardList, roles: ['Admin', 'Manager'] },
  { label: 'Purchase Approvals', to: '/approvals', icon: ShieldCheck, roles: ['Admin', 'Manager'] },
  { label: 'Products', to: '/products', icon: Package, roles: ['Admin', 'Manager', 'Staff'] },
  { label: 'Categories', to: '/categories', icon: Tags, roles: ['Admin'] },
  { label: 'Inventory', to: '/inventory', icon: Boxes, roles: ['Admin', 'Manager', 'Staff'] },
  { label: 'Stock Inward', to: '/stock-inward', icon: ArrowDownToLine, roles: ['Admin', 'Manager', 'Staff'] },
  { label: 'Stock Outward', to: '/stock-outward', icon: ArrowUpFromLine, roles: ['Admin', 'Manager', 'Staff'] },
  { label: 'Suppliers', to: '/suppliers', icon: Truck, roles: ['Admin', 'Manager'] },
  { label: 'Customers', to: '/customers', icon: Users, roles: ['Admin'] },
  { label: 'User Accounts', to: '/accounts', icon: UserCog, roles: ['Admin'] },
  { label: 'Reports', to: '/reports', icon: FileBarChart2, roles: ['Admin'] },
  { label: 'Notifications', to: '/notifications', icon: Bell, roles: ['Admin', 'Manager', 'Staff'] },
  { label: 'Settings', to: '/settings', icon: Settings, roles: ['Admin'] },
];

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const mainScrollRef = useRef(null);

  const visibleItems = navItems.filter((item) => item.roles.includes(user?.role));

  useEffect(() => {
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, [location.pathname]);

  useEffect(() => {
    let active = true;
    async function loadUnread() {
      try {
        const data = await apiRequest('/api/notifications');
        if (active) setUnreadCount(data.unreadCount || 0);
      } catch {
        // ignore
      }
    }
    loadUnread();
    const timer = setInterval(loadUnread, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [location.pathname]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const activeTitle =
    location.pathname === '/profile'
      ? 'My Profile'
      : navItems.find((item) => item.to === location.pathname)?.label || 'Warehouse Inventory';

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-200">
        {settings.company_logo ? (
          <img
            src={assetUrl(settings.company_logo)}
            alt={settings.company_name}
            className="w-9 h-9 rounded-lg object-cover border border-slate-200 bg-white"
          />
        ) : (
          <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Warehouse className="w-5 h-5" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold text-slate-900 truncate">
            {settings.company_name || 'StockFlow Warehouse'}
          </div>
          <div className="text-[11px] text-slate-500">Inventory & Procurement</div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1 text-slate-500 hover:text-slate-700"
          aria-label="Close sidebar"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              <span className="flex items-center gap-3">
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {item.to === '/notifications' && unreadCount > 0 && (
                <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-rose-500 text-white">
                  {unreadCount}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200">
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-rose-600 hover:bg-rose-50 transition-colors"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="h-dvh overflow-hidden flex bg-slate-50 print:h-auto print:overflow-visible print:block">
      <aside className="no-print hidden lg:block w-64 shrink-0 h-full">
        <SidebarContent />
      </aside>

      {sidebarOpen && (
        <div className="no-print fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-50 w-64 max-w-[80vw] h-full">
            <SidebarContent />
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0 h-full print:h-auto print:block">
        <header className="no-print shrink-0 relative z-30 bg-white border-b border-slate-200 px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-xl font-semibold text-slate-900 truncate">
              {activeTitle}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/notifications')}
              className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
              title="Notifications"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-white" />
              )}
            </button>

            <div className="relative pl-3 border-l border-slate-200">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-slate-100 transition-colors"
                title="Open profile menu"
              >
                <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 font-semibold text-sm flex items-center justify-center">
                  {user?.name?.[0]?.toUpperCase() || 'U'}
                </div>
                <div className="hidden sm:block text-left leading-tight">
                  <div className="text-sm font-medium text-slate-900">{user?.name}</div>
                  <div className="text-xs text-slate-500">
                    {user?.role}
                    {user?.department ? ` · ${user.department}` : ''}
                  </div>
                </div>
                <ChevronDown className="w-4 h-4 text-slate-400 hidden sm:block" />
              </button>

              {profileMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setProfileMenuOpen(false)}
                  />
                  <div className="absolute right-0 mt-2 w-52 bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 z-40">
                    <div className="px-3.5 py-2 border-b border-slate-100 sm:hidden">
                      <div className="text-sm font-semibold text-slate-900">{user?.name}</div>
                      <div className="text-xs text-slate-500">{user?.role}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        navigate('/profile');
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <UserCircle className="w-4 h-4 text-slate-500" />
                      My Profile
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        handleLogout();
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-rose-600 hover:bg-rose-50"
                    >
                      <LogOut className="w-4 h-4" />
                      Logout
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <div
          ref={mainScrollRef}
          className="flex-1 overflow-y-auto overflow-x-clip print:overflow-visible print:h-auto"
        >
          <main className="p-3 sm:p-6 max-w-7xl w-full mx-auto">{children}</main>
        </div>
      </div>
    </div>
  );
}
