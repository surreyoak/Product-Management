import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Bot,
  Box,
  Calendar,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Database,
  DollarSign,
  Factory,
  FileText,
  FlaskConical,
  Globe,
  Layers,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Package,
  Plug,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { ModuleKey, USER_ROLES, UserRole } from '../types/erp';
import { formatUKDateTime } from '../lib/formatters';

interface NavGroup {
  label: string;
  items: Array<{ key: ModuleKey; label: string; icon: React.ComponentType<{ className?: string }> }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Executive',
    items: [
      { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { key: 'approvals', label: 'Approvals & Alerts', icon: ClipboardCheck },
    ],
  },
  {
    label: 'Product & Supply',
    items: [
      { key: 'product-research', label: 'Product Research', icon: FlaskConical },
      { key: 'competitors', label: 'Competitor Intel', icon: Activity },
      { key: 'suppliers', label: 'Suppliers & Quotes', icon: Truck },
      { key: 'product-dev', label: 'R&D & Manufacturing', icon: Factory },
      { key: 'packaging', label: 'Packaging Studio', icon: Package },
    ],
  },
  {
    label: 'Commerce & Stock',
    items: [
      { key: 'amazon', label: 'Amazon UK', icon: ShoppingBag },
      { key: 'website', label: 'Website & Shopify', icon: Globe },
      { key: 'orders', label: 'Orders', icon: ShoppingCart },
      { key: 'inventory', label: 'Inventory', icon: Box },
      { key: 'purchase-orders', label: 'Purchase Orders', icon: Layers },
    ],
  },
  {
    label: 'Growth & CRM',
    items: [
      { key: 'marketing', label: 'Marketing & Ads', icon: Megaphone },
      { key: 'social', label: 'Social Media', icon: Calendar },
      { key: 'influencers', label: 'Influencers', icon: Sparkles },
      { key: 'customers', label: 'Customer CRM', icon: Users },
    ],
  },
  {
    label: 'Finance & Compliance',
    items: [
      { key: 'finance', label: 'Finance & P&L', icon: DollarSign },
      { key: 'compliance', label: 'UK Compliance', icon: ShieldCheck },
      { key: 'documents', label: 'Documents', icon: FileText },
      { key: 'team-tasks', label: 'Team & Tasks', icon: CheckSquare },
    ],
  },
  {
    label: 'AI & Governance',
    items: [
      { key: 'ai-centre', label: 'AI & Automation', icon: Bot },
      { key: 'reports', label: 'Reports & BI', icon: BarChart3 },
      { key: 'integrations', label: 'Integrations', icon: Plug },
      { key: 'settings', label: 'Settings & RBAC', icon: Settings },
    ],
  },
];

interface LayoutShellProps {
  activeModule: ModuleKey;
  onSelectModule: (key: ModuleKey) => void;
  children: React.ReactNode;
}

export function LayoutShell({ activeModule, onSelectModule, children }: LayoutShellProps) {
  const { profile, effectiveRole, previewRole, setPreviewRole, canAccessModule, signOut } = useAuth();
  const {
    records,
    customers,
    approvals,
    notifications,
    markNotificationRead,
    hasDemoData,
    isSeeding,
    handleLoadDemoData,
    handlePurgeDemoData,
  } = useWorkspace();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);

  const pendingApprovalsCount = approvals.filter((a) => a.currentStatus === 'Pending').length;
  const unreadNotifCount = notifications.filter((n) => !n.isRead).length;

  // Global search results across workspace modules
  const searchResults = useMemo(() => {
    const term = globalSearch.trim().toLowerCase();
    if (term.length < 2) return [];
    const results: Array<{ title: string; subtitle: string; module: ModuleKey }> = [];

    const checkCol = (list: Array<{ title: string; status: string }>, mod: ModuleKey, label: string) => {
      if (!canAccessModule(mod)) return;
      for (const item of list) {
        if (item.title.toLowerCase().includes(term) || item.status.toLowerCase().includes(term)) {
          results.push({ title: item.title, subtitle: `${label} · ${item.status}`, module: mod });
        }
      }
    };

    checkCol(records.product_research, 'product-research', 'Product Research');
    checkCol(records.suppliers, 'suppliers', 'Supplier');
    checkCol(records.competitors, 'competitors', 'Competitor');
    checkCol(records.inventory, 'inventory', 'Inventory');
    checkCol(records.orders, 'orders', 'Order');
    checkCol(records.tasks, 'team-tasks', 'Task');
    checkCol(records.documents, 'documents', 'Document');
    checkCol(records.compliance_records, 'compliance', 'UK Compliance');

    if (canAccessModule('customers')) {
      for (const c of customers) {
        if (c.fullName.toLowerCase().includes(term) || c.email.toLowerCase().includes(term)) {
          results.push({ title: c.fullName, subtitle: `Customer · ${c.segment}`, module: 'customers' });
        }
      }
    }
    return results.slice(0, 8);
  }, [globalSearch, records, customers, canAccessModule]);

  const handleNav = (key: ModuleKey) => {
    onSelectModule(key);
    setMobileMenuOpen(false);
    setGlobalSearch('');
  };

  const renderNavContent = (collapsed: boolean) => (
    <div className="flex flex-col h-full">
      {/* Brand Header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
        {!collapsed ? (
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded bg-[#C6A66B] text-[#14263D] font-bold text-sm flex items-center justify-center shrink-0">
                I
              </div>
              <span className="font-semibold text-sm text-white tracking-tight truncate">
                INHIRE PRODUCTS
              </span>
            </div>
          </div>
        ) : (
          <div className="w-8 h-8 rounded bg-[#C6A66B] text-[#14263D] font-bold text-sm flex items-center justify-center mx-auto">
            I
          </div>
        )}
        <button
          type="button"
          onClick={() => setSidebarCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:inline-flex p-1.5 rounded text-white/70 hover:text-white hover:bg-white/10 transition-colors"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto py-4 px-2.5 space-y-5">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((i) => canAccessModule(i.key));
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.label}>
              {!collapsed && (
                <div className="px-2.5 mb-1.5 text-[11px] font-medium text-[#F5F1E8]/55 tracking-wide">
                  {group.label}
                </div>
              )}
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleNav(item.key)}
                      title={collapsed ? item.label : undefined}
                      className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#C6A66B]/15 text-[#C6A66B] border border-[#C6A66B]/30'
                          : 'text-[#F5F1E8]/80 hover:text-white hover:bg-white/5 border border-transparent'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#C6A66B]' : 'text-[#F5F1E8]/70'}`} />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                      {!collapsed && item.key === 'approvals' && pendingApprovalsCount > 0 && (
                        <span className="ml-auto text-[11px] font-mono text-[#C6A66B] tabular-nums">
                          {pendingApprovalsCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Bottom Workspace Info */}
      {!collapsed && (
        <div className="p-3.5 border-t border-white/10 text-[11px] text-[#F5F1E8]/65 shrink-0">
          <div className="font-medium text-[#F5F1E8]">UK Operations · GBP (£)</div>
          <div className="mt-0.5">Europe/London · DD/MM/YYYY</div>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex text-[#14263D]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col bg-[#14263D] shrink-0 transition-all duration-200 ${
          sidebarCollapsed ? 'w-[70px]' : 'w-[252px]'
        }`}
      >
        {renderNavContent(sidebarCollapsed)}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[264px] bg-[#14263D] h-full flex flex-col">
            <div className="flex justify-end p-2 border-b border-white/10">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-white/80 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderNavContent(false)}
          </div>
          <div className="flex-1 bg-black/40" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (Clean 3-Zone Enterprise Contract) */}
        <header className="h-16 bg-white border-b border-[#E5E8EE] px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0 sticky top-0 z-30">
          <div className="flex items-center gap-3 flex-1 max-w-xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-md text-[#14263D] hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search products, suppliers, orders, tasks, compliance..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-[#F7F8FA] border border-[#E5E8EE] rounded-md text-[#14263D] placeholder:text-slate-400 focus:outline-none focus:border-[#14263D]"
              />
              {searchResults.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-[#E5E8EE] rounded-lg shadow-lg z-40 divide-y divide-[#E5E8EE] max-h-80 overflow-y-auto">
                  {searchResults.map((res, i) => (
                    <button
                      key={`${res.module}-${i}`}
                      type="button"
                      onClick={() => handleNav(res.module)}
                      className="w-full px-4 py-2.5 text-left hover:bg-[#F5F1E8]/60 transition-colors"
                    >
                      <div className="text-sm font-medium text-[#14263D] truncate">{res.title}</div>
                      <div className="text-xs text-slate-500">{res.subtitle}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Super Admin Role Preview Selector */}
            {profile?.role === 'Super Admin' && (
              <select
                aria-label="Preview role view"
                value={previewRole || 'Super Admin'}
                onChange={(e) => {
                  const val = e.target.value as UserRole;
                  setPreviewRole(val === 'Super Admin' ? null : val);
                }}
                className="hidden md:block text-xs border border-[#E5E8EE] bg-[#F7F8FA] rounded-md px-2.5 py-1.5 text-[#14263D] focus:outline-none"
              >
                {USER_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r === 'Super Admin' ? 'Role: Super Admin' : `Preview: ${r}`}
                  </option>
                ))}
              </select>
            )}

            {/* Notifications Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="relative p-2 rounded-md border border-[#E5E8EE] text-[#14263D] hover:bg-[#F7F8FA] transition-colors"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 px-1.5 py-0.2 bg-[#14263D] text-[#C6A66B] text-[10px] font-mono rounded-full tabular-nums">
                    {unreadNotifCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-[#E5E8EE] rounded-lg shadow-xl z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#E5E8EE] flex items-center justify-between bg-[#F7F8FA]">
                    <span className="text-xs font-semibold text-[#14263D]">Notification Centre</span>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        if (canAccessModule('approvals')) handleNav('approvals');
                      }}
                      className="text-xs text-[#176B68] hover:underline font-medium"
                    >
                      Open Inbox
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#E5E8EE]">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500 text-center">No notifications yet.</div>
                    ) : (
                      notifications.slice(0, 8).map((n) => (
                        <div
                          key={n.id}
                          onClick={() => {
                            if (!n.isRead) void markNotificationRead(n.id);
                            if (n.linkModule) handleNav(n.linkModule as ModuleKey);
                            setNotifOpen(false);
                          }}
                          className={`p-3 cursor-pointer hover:bg-[#F5F1E8]/50 transition-colors ${
                            !n.isRead ? 'bg-[#F5F1E8]/30' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#14263D] truncate">{n.title}</span>
                            {!n.isRead && <span className="text-[10px] font-mono text-[#176B68]">New</span>}
                          </div>
                          <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{n.message}</p>
                          <span className="text-[11px] text-slate-400 mt-1 block tabular-nums">
                            {n.department} · {formatUKDateTime(n.createdAt)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile & Sign Out */}
            <div className="flex items-center gap-2.5 pl-2 border-l border-[#E5E8EE]">
              <div className="hidden sm:block text-right">
                <div className="text-xs font-semibold text-[#14263D] leading-tight truncate max-w-[140px]">
                  {profile?.fullName || profile?.email}
                </div>
                <div className="text-[11px] text-slate-500 leading-tight">{effectiveRole}</div>
              </div>
              <button
                type="button"
                onClick={signOut}
                title="Sign out"
                aria-label="Sign out"
                className="p-2 rounded-md border border-[#E5E8EE] text-slate-600 hover:text-rose-700 hover:border-rose-200 transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Demo Data Awareness Banner (Transparent & Reversible) */}
        <div className="bg-[#F5F1E8] border-b border-[#C6A66B]/30 px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
          {hasDemoData ? (
            <>
              <div className="flex items-center gap-2 text-[#14263D]">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>
                  Sample operational records labeled <strong>DEMO DATA</strong> are active for walkthrough testing.
                  Initial Research, Supplier Leads, and Launch Milestones remain untouched.
                </span>
              </div>
              {profile?.role === 'Super Admin' && (
                <button
                  type="button"
                  disabled={isSeeding}
                  onClick={() => void handlePurgeDemoData()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-[#14263D]/20 rounded text-xs font-medium text-[#14263D] hover:bg-rose-50 hover:text-rose-800 hover:border-rose-300 transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isSeeding ? 'Removing...' : 'Remove All Demo Data'}</span>
                </button>
              )}
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 text-[#14263D]">
                <Database className="w-3.5 h-3.5 text-[#176B68] shrink-0" />
                <span>
                  Live workspace mode active — all metrics reflect real database entries only.
                </span>
              </div>
              {profile?.role === 'Super Admin' && (
                <button
                  type="button"
                  disabled={isSeeding}
                  onClick={() => void handleLoadDemoData()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-[#14263D]/20 rounded text-xs font-medium text-[#14263D] hover:bg-[#14263D] hover:text-white transition-colors whitespace-nowrap"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>{isSeeding ? 'Loading...' : 'Load Sample Demo Dataset'}</span>
                </button>
              )}
            </>
          )}
        </div>

        {/* Module Viewport */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
