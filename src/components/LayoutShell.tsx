import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Bot,
  Box,
  Calendar,
  CheckSquare,
  ChevronDown,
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
  Star,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  InventoryPayload,
  ModuleKey,
  OrderPayload,
  USER_ROLES,
  UserRole,
} from '../types/erp';
import { formatUKDateTime } from '../lib/formatters';

interface NavItemDef {
  key: ModuleKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  label: string;
  items: NavItemDef[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { key: 'dashboard', label: 'Executive Overview', icon: LayoutDashboard },
      { key: 'approvals', label: 'Approvals & Alerts', icon: ClipboardCheck },
      { key: 'team-tasks', label: 'Tasks & Projects', icon: CheckSquare },
    ],
  },
  {
    label: 'CRM & Revenue',
    items: [
      { key: 'customers', label: 'Customer CRM', icon: Users },
      { key: 'orders', label: 'Orders & Pipeline', icon: ShoppingCart },
      { key: 'marketing', label: 'Campaigns & Ads', icon: Megaphone },
      { key: 'social', label: 'Social Channels', icon: Calendar },
      { key: 'influencers', label: 'Creator Partners', icon: Sparkles },
    ],
  },
  {
    label: 'Commerce & Stock',
    items: [
      { key: 'amazon', label: 'Amazon UK', icon: ShoppingBag },
      { key: 'website', label: 'Website & Shopify', icon: Globe },
      { key: 'inventory', label: 'Inventory & SKUs', icon: Box },
      { key: 'purchase-orders', label: 'Purchase Orders', icon: Layers },
    ],
  },
  {
    label: 'Product & Supply',
    items: [
      { key: 'product-research', label: 'Product Research', icon: FlaskConical },
      { key: 'competitors', label: 'Competitor Intel', icon: Activity },
      { key: 'suppliers', label: 'Suppliers & Quotes', icon: Truck },
      { key: 'product-dev', label: 'R&D & Formulas', icon: Factory },
      { key: 'packaging', label: 'Packaging Studio', icon: Package },
    ],
  },
  {
    label: 'Finance & Admin',
    items: [
      { key: 'finance', label: 'Finance & P&L', icon: DollarSign },
      { key: 'compliance', label: 'UK Compliance', icon: ShieldCheck },
      { key: 'documents', label: 'Document Vault', icon: FileText },
      { key: 'reports', label: 'Reports & BI', icon: BarChart3 },
      { key: 'ai-centre', label: 'AI Operations', icon: Bot },
      { key: 'integrations', label: 'Integrations', icon: Plug },
      { key: 'settings', label: 'Settings & RBAC', icon: Settings },
    ],
  },
];

const DEFAULT_PINNED_MODULES: ModuleKey[] = ['dashboard', 'customers', 'orders', 'team-tasks'];
const PINNED_STORAGE_KEY = 'inhire_crm_pinned_modules_v1';
const COLLAPSED_GROUPS_STORAGE_KEY = 'inhire_crm_collapsed_groups_v1';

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

  const desktopNavRef = useRef<HTMLElement>(null);
  const mobileNavRef = useRef<HTMLElement>(null);
  const sidebarSearchRef = useRef<HTMLInputElement>(null);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarFilter, setSidebarFilter] = useState('');
  const [globalSearch, setGlobalSearch] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);

  const [pinnedModules, setPinnedModules] = useState<ModuleKey[]>(() => {
    try {
      const raw = localStorage.getItem(PINNED_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as ModuleKey[];
      }
    } catch {
      // Ignore storage access errors
    }
    return DEFAULT_PINNED_MODULES;
  });

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(COLLAPSED_GROUPS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed as Record<string, boolean>;
      }
    } catch {
      // Ignore storage access errors
    }
    return {};
  });

  useEffect(() => {
    try {
      localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(pinnedModules));
    } catch {
      // Ignore storage write errors
    }
  }, [pinnedModules]);

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSED_GROUPS_STORAGE_KEY, JSON.stringify(collapsedGroups));
    } catch {
      // Ignore storage write errors
    }
  }, [collapsedGroups]);

  const pendingApprovalsCount = approvals.filter((a) => a.currentStatus === 'Pending').length;
  const unreadNotifCount = notifications.filter((n) => !n.isRead).length;

  const crmMetrics = useMemo(() => {
    const openTicketsCount = customers.filter(
      (c) => c.supportStatus === 'Open' || c.supportStatus === 'In Progress' || c.supportStatus === 'Escalated'
    ).length;
    const openTasksCount = records.tasks.filter(
      (t) => t.status !== 'Completed' && t.status !== 'Cancelled'
    ).length;
    const activeOrdersCount = records.orders.filter((o) => {
      const p = o.payload as OrderPayload;
      const st = (o.status || '').toLowerCase();
      return st !== 'cancelled' && st !== 'refunded' && p.paymentStatus !== 'Refunded';
    }).length;
    const lowStockCount = records.inventory.filter((inv) => {
      const p = inv.payload as InventoryPayload;
      return Number(p.availableStock ?? 0) <= Number(p.safetyStock ?? 0);
    }).length;
    const openPoCount = records.purchase_orders.filter(
      (po) => po.status !== 'Completed' && po.status !== 'Cancelled'
    ).length;

    return {
      totalCustomers: customers.length,
      openTicketsCount,
      openTasksCount,
      activeOrdersCount,
      lowStockCount,
      totalSkus: records.inventory.length,
      openPoCount,
    };
  }, [customers, records.tasks, records.orders, records.inventory, records.purchase_orders]);

  const navBadgeMeta = useMemo<
    Partial<Record<ModuleKey, { text: string; alert?: boolean; title: string }>>
  >(() => {
    return {
      approvals:
        pendingApprovalsCount > 0
          ? {
              text: String(pendingApprovalsCount),
              alert: true,
              title: `${pendingApprovalsCount} pending approvals`,
            }
          : undefined,
      'team-tasks':
        crmMetrics.openTasksCount > 0
          ? {
              text: String(crmMetrics.openTasksCount),
              title: `${crmMetrics.openTasksCount} open tasks`,
            }
          : undefined,
      customers:
        crmMetrics.openTicketsCount > 0
          ? {
              text: `${crmMetrics.openTicketsCount} open`,
              alert: true,
              title: `${crmMetrics.totalCustomers} customers · ${crmMetrics.openTicketsCount} open support tickets`,
            }
          : crmMetrics.totalCustomers > 0
            ? {
                text: String(crmMetrics.totalCustomers),
                title: `${crmMetrics.totalCustomers} customer records`,
              }
            : undefined,
      orders:
        crmMetrics.activeOrdersCount > 0
          ? {
              text: String(crmMetrics.activeOrdersCount),
              title: `${crmMetrics.activeOrdersCount} active orders`,
            }
          : undefined,
      inventory:
        crmMetrics.lowStockCount > 0
          ? {
              text: `${crmMetrics.lowStockCount} low`,
              alert: true,
              title: `${crmMetrics.lowStockCount} SKUs at or below reorder level`,
            }
          : crmMetrics.totalSkus > 0
            ? {
                text: String(crmMetrics.totalSkus),
                title: `${crmMetrics.totalSkus} inventory SKUs`,
              }
            : undefined,
      'purchase-orders':
        crmMetrics.openPoCount > 0
          ? {
              text: String(crmMetrics.openPoCount),
              title: `${crmMetrics.openPoCount} active purchase orders`,
            }
          : undefined,
    };
  }, [pendingApprovalsCount, crmMetrics]);

  const itemByKey = useMemo(() => {
    const map = new Map<ModuleKey, NavItemDef>();
    for (const grp of NAV_GROUPS) {
      for (const item of grp.items) map.set(item.key, item);
    }
    return map;
  }, []);

  const visiblePinnedItems = useMemo(
    () =>
      pinnedModules
        .map((key) => itemByKey.get(key))
        .filter((item): item is NavItemDef => Boolean(item))
        .filter((item) => canAccessModule(item.key)),
    [pinnedModules, itemByKey, canAccessModule]
  );

  const togglePinModule = (key: ModuleKey) => {
    setPinnedModules((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const toggleGroupCollapse = (label: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [label]: !prev[label] }));
  };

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

  // Route mouse wheel scrolling anywhere in the dark sidebar region cleanly into its nav scroller
  const handleDarkSidebarWheel = (e: React.WheelEvent<HTMLElement>, navEl: HTMLElement | null) => {
    if (!navEl) return;
    const canScroll = navEl.scrollHeight > navEl.clientHeight;
    if (!canScroll) return;
    const targetNode = e.target as Node | null;
    if (!targetNode || !navEl.contains(targetNode)) {
      navEl.scrollTop += e.deltaY;
    }
  };

  const userInitials = useMemo(() => {
    const source = (profile?.fullName || profile?.email || 'IN').trim();
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return source.slice(0, 2).toUpperCase();
  }, [profile?.fullName, profile?.email]);

  const renderNavItem = (item: NavItemDef, collapsed: boolean, showPinControl = true) => {
    const Icon = item.icon;
    const active = activeModule === item.key;
    const isPinned = pinnedModules.includes(item.key);
    const meta = navBadgeMeta[item.key];

    return (
      <div key={item.key} className="group relative flex items-center">
        <button
          type="button"
          onClick={() => handleNav(item.key)}
          title={collapsed ? `${item.label}${meta ? ` (${meta.text})` : ''}` : meta?.title}
          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
            collapsed ? 'justify-center' : ''
          } ${
            active
              ? 'bg-[#C6A66B]/18 text-[#C6A66B] border border-[#C6A66B]/35'
              : 'text-[#F5F1E8]/80 hover:text-white hover:bg-white/[0.06] border border-transparent'
          }`}
        >
          <Icon
            className={`w-4 h-4 shrink-0 ${
              active ? 'text-[#C6A66B]' : 'text-[#F5F1E8]/70 group-hover:text-white'
            }`}
          />
          {!collapsed && <span className="truncate flex-1 text-left">{item.label}</span>}
          {!collapsed && meta && (
            <span
              className={`ml-auto text-[11px] font-mono tabular-nums shrink-0 ${
                showPinControl ? 'group-hover:hidden' : ''
              } ${
                active
                  ? 'text-[#C6A66B]'
                  : meta.alert
                    ? 'text-[#C6A66B] font-semibold'
                    : 'text-[#F5F1E8]/50'
              }`}
            >
              {meta.text}
            </span>
          )}
        </button>
        {!collapsed && showPinControl && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              togglePinModule(item.key);
            }}
            aria-label={isPinned ? `Unpin ${item.label}` : `Pin ${item.label} to favorites`}
            title={isPinned ? 'Unpin from favorites' : 'Pin to favorites'}
            className={`absolute right-2 p-1 rounded transition-opacity ${
              isPinned
                ? 'opacity-0 group-hover:opacity-100 text-[#C6A66B] hover:bg-white/10'
                : 'opacity-0 group-hover:opacity-100 text-[#F5F1E8]/45 hover:text-[#C6A66B] hover:bg-white/10'
            }`}
          >
            <Star className={`w-3 h-3 ${isPinned ? 'fill-[#C6A66B]' : ''}`} />
          </button>
        )}
      </div>
    );
  };

  const renderNavContent = (collapsed: boolean, navRef: React.RefObject<HTMLElement | null>) => {
    const term = sidebarFilter.trim().toLowerCase();
    const filteredGroups = NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter(
        (i) =>
          canAccessModule(i.key) &&
          (!term || i.label.toLowerCase().includes(term) || group.label.toLowerCase().includes(term))
      ),
    })).filter((g) => g.items.length > 0);

    return (
      <div className="flex flex-col h-full min-h-0 select-none">
        {/* Brand Header */}
        <div className="h-16 px-3.5 flex items-center justify-between border-b border-white/10 shrink-0">
          {!collapsed ? (
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded bg-[#C6A66B] text-[#14263D] font-bold text-sm flex items-center justify-center shrink-0">
                  I
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-white tracking-tight truncate">
                    INHIRE CRM
                  </div>
                  <div className="text-[10px] text-[#F5F1E8]/55 truncate">
                    UK Operations Suite
                  </div>
                </div>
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
            className="hidden lg:inline-flex p-1.5 rounded text-white/70 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* CRM Quick Module Jump */}
        <div className="px-2.5 pt-3 pb-2 border-b border-white/[0.08] shrink-0">
          {!collapsed ? (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#F5F1E8]/45 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={sidebarSearchRef}
                type="text"
                value={sidebarFilter}
                onChange={(e) => setSidebarFilter(e.target.value)}
                aria-label="Filter CRM modules"
                placeholder="Quick jump module..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white/[0.07] border border-white/10 rounded-md text-[#F5F1E8] placeholder:text-[#F5F1E8]/45 focus:outline-none focus:border-[#C6A66B]/60 focus:bg-white/[0.1]"
              />
              {sidebarFilter && (
                <button
                  type="button"
                  onClick={() => setSidebarFilter('')}
                  aria-label="Clear module filter"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#F5F1E8]/50 hover:text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSidebarCollapsed(false);
                setTimeout(() => sidebarSearchRef.current?.focus(), 60);
              }}
              title="Search CRM modules"
              aria-label="Search CRM modules"
              className="w-full flex items-center justify-center py-1.5 rounded-md text-[#F5F1E8]/70 hover:text-white hover:bg-white/10 transition-colors"
            >
              <Search className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Independent Scrollable Navigation Rail */}
        <nav
          ref={navRef}
          aria-label="CRM Workspace Navigation"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain sidebar-dark-scroll py-3 px-2.5 space-y-4"
        >
          {/* Pinned CRM Views */}
          {!term && visiblePinnedItems.length > 0 && (
            <div>
              {!collapsed && (
                <div className="px-2.5 mb-1 flex items-center justify-between text-[11px] font-medium text-[#C6A66B]/85 tracking-wide">
                  <span>Pinned Views</span>
                  <span className="font-mono text-[10px] text-[#F5F1E8]/45 tabular-nums">
                    {visiblePinnedItems.length}
                  </span>
                </div>
              )}
              <div className="space-y-0.5">
                {visiblePinnedItems.map((item) => renderNavItem(item, collapsed, true))}
              </div>
              <div className="mt-3 border-b border-white/10" />
            </div>
          )}

          {/* Collapsible CRM Module Groups */}
          {filteredGroups.length === 0 ? (
            !collapsed && (
              <div className="px-2.5 py-4 text-xs text-[#F5F1E8]/55 text-center space-y-2">
                <div>No modules match &ldquo;{sidebarFilter}&rdquo;</div>
                <button
                  type="button"
                  onClick={() => setSidebarFilter('')}
                  className="text-[#C6A66B] hover:underline font-medium"
                >
                  Reset filter
                </button>
              </div>
            )
          ) : (
            filteredGroups.map((group) => {
              const hasActiveChild = group.items.some((i) => i.key === activeModule);
              const isGroupCollapsed =
                !collapsed && !term && !hasActiveChild && Boolean(collapsedGroups[group.label]);

              return (
                <div key={group.label}>
                  {!collapsed && (
                    <button
                      type="button"
                      onClick={() => toggleGroupCollapse(group.label)}
                      className="w-full px-2.5 mb-1 flex items-center justify-between text-[11px] font-medium text-[#F5F1E8]/55 hover:text-[#F5F1E8]/90 tracking-wide transition-colors"
                    >
                      <span>{group.label}</span>
                      {isGroupCollapsed ? (
                        <ChevronRight className="w-3 h-3 text-[#F5F1E8]/40" />
                      ) : (
                        <ChevronDown className="w-3 h-3 text-[#F5F1E8]/40" />
                      )}
                    </button>
                  )}
                  {!isGroupCollapsed && (
                    <div className="space-y-0.5">
                      {group.items.map((item) => renderNavItem(item, collapsed, true))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </nav>

        {/* Bottom CRM Snapshot & Profile Card */}
        {!collapsed ? (
          <div className="border-t border-white/10 shrink-0 bg-[#101F33]">
            {canAccessModule('customers') && (
              <button
                type="button"
                onClick={() => handleNav('customers')}
                className="w-full px-3.5 py-2.5 border-b border-white/10 text-left hover:bg-white/[0.05] transition-colors flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#F5F1E8]/90 truncate">
                    CRM Desk · {crmMetrics.totalCustomers} Accounts
                  </div>
                  <div className="text-[10px] font-mono tabular-nums text-[#C6A66B] mt-0.5">
                    {crmMetrics.openTicketsCount} open tickets · {crmMetrics.activeOrdersCount} orders
                  </div>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-[#F5F1E8]/45 shrink-0" />
              </button>
            )}

            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded bg-[#C6A66B]/20 border border-[#C6A66B]/40 text-[#C6A66B] text-[11px] font-semibold flex items-center justify-center shrink-0">
                  {userInitials}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white truncate">
                    {profile?.fullName || profile?.email || 'Team Member'}
                  </div>
                  <div className="text-[10px] text-[#F5F1E8]/55 truncate">
                    {effectiveRole} · GBP (£)
                  </div>
                </div>
              </div>
              {canAccessModule('settings') && (
                <button
                  type="button"
                  onClick={() => handleNav('settings')}
                  title="Workspace Settings & RBAC"
                  aria-label="Workspace Settings & RBAC"
                  className="p-1.5 rounded text-[#F5F1E8]/60 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="p-2.5 border-t border-white/10 flex flex-col items-center gap-2 shrink-0 bg-[#101F33]">
            <div
              title={`${profile?.fullName || profile?.email} (${effectiveRole})`}
              className="w-8 h-8 rounded bg-[#C6A66B]/20 border border-[#C6A66B]/40 text-[#C6A66B] text-[11px] font-semibold flex items-center justify-center"
            >
              {userInitials}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex text-[#14263D]">
      {/* Desktop Sticky Viewport-Locked Dark CRM Sidebar */}
      <aside
        onWheel={(e) => handleDarkSidebarWheel(e, desktopNavRef.current)}
        className={`hidden lg:flex flex-col sticky top-0 h-screen overflow-hidden overscroll-contain bg-[#14263D] border-r border-white/10 shrink-0 transition-all duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[258px]'
        }`}
      >
        {renderNavContent(sidebarCollapsed, desktopNavRef)}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            onWheel={(e) => handleDarkSidebarWheel(e, mobileNavRef.current)}
            className="w-[268px] bg-[#14263D] h-full flex flex-col overflow-hidden overscroll-contain"
          >
            <div className="flex justify-end p-2 border-b border-white/10 shrink-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-white/80 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0">
              {renderNavContent(false, mobileNavRef)}
            </div>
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
