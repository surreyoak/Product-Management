import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Filter,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import {
  DailyStandupPayload,
  DEPARTMENTS,
  DepartmentName,
  FinancialTxPayload,
  InventoryPayload,
  ModuleKey,
  OrderPayload,
  ProductResearchPayload,
  ProjectMilestone,
  ProjectPayload,
  TaskPayload,
  WorkspaceRecord,
} from '../../types/erp';
import {
  exportToCSV,
  formatGBP,
  formatNumber,
  formatUKDate,
  formatUKDateTime,
} from '../../lib/formatters';
import { StatusText } from '../ui/StatusText';
import { Modal } from '../ui/Modal';
import { calculateReorderQuantity } from '../../lib/scoring';
import { SocialPostPayload, SocialTaskTracker } from './SocialTaskTracker';
import { DailyStandupSection } from './DailyStandupSection';
import { buildTeamRoster, isTaskAssignedToUser } from '../../lib/teamRoster';
import {
  getExplicitTaskDependencies,
  isTaskStartBlocked,
  validateStatusAgainstDependencies,
} from '../../lib/taskDependencies';

type DatePreset = 'Today' | '7D' | '30D' | '90D' | 'This Month' | 'This Year' | 'All Time' | 'Custom';
type ChartGranularity = 'monthly' | 'daily';
type ChartStyle = 'bar' | 'area';
type ProductMetric = 'revenue' | 'units';
type ResearchSort = 'score' | 'demand';
type TaskQuickFilter = 'all' | 'mine' | 'due7' | 'overdue';
type QuickEntryTab = 'order' | 'transaction' | 'task';

const CHANNEL_COLORS = ['#14263D', '#176B68', '#C6A66B', '#475569'];

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseLocalDate(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    const d = new Date(y, m, day, 12, 0, 0, 0);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(dateStr);
  return Number.isNaN(d.getTime()) ? null : d;
}

function matchesChannel(recordChannel: string | undefined, selectedChannel: string): boolean {
  if (selectedChannel === 'All') return true;
  if (!recordChannel) return false;
  const normRec = recordChannel.toLowerCase();
  const normSel = selectedChannel.toLowerCase();
  if (normRec === normSel) return true;
  if (normSel.includes('amazon') && normRec.includes('amazon')) return true;
  if (normSel.includes('shopify') && (normRec.includes('shopify') || normRec.includes('meta') || normRec.includes('google'))) {
    return true;
  }
  if (normSel.includes('tiktok') && normRec.includes('tiktok')) return true;
  return false;
}

function formatDeltaLabel(current: number, previous: number, hasBaseline: boolean): { text: string; tone: 'positive' | 'negative' | 'neutral' } {
  if (!hasBaseline) return { text: 'Full history scope', tone: 'neutral' };
  if (previous === 0) {
    if (current === 0) return { text: '0.0% vs prior period', tone: 'neutral' };
    return { text: 'New activity vs prior period', tone: 'positive' };
  }
  const pct = ((current - previous) / Math.abs(previous)) * 100;
  const sign = pct >= 0 ? '+' : '';
  return {
    text: `${sign}${pct.toFixed(1)}% vs prior period`,
    tone: pct > 0.05 ? 'positive' : pct < -0.05 ? 'negative' : 'neutral',
  };
}

export function DashboardView({ onNavigate }: { onNavigate: (m: ModuleKey) => void }) {
  const {
    records,
    customers,
    approvals,
    notifications,
    usersList,
    isLoading,
    hasDemoData,
    lastSyncAt,
    createRecord,
    updateRecord,
    decideApproval,
    markNotificationRead,
    pushNotification,
  } = useWorkspace();
  const { getIdToken, profile, firebaseUser, effectiveRole, canAccessModule } = useAuth();

  const [preset, setPreset] = useState<DatePreset>('90D');
  const [customStart, setCustomStart] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 90);
    return toIsoDate(d);
  });
  const [customEnd, setCustomEnd] = useState<string>(() => toIsoDate(new Date()));
  const [channelFilter, setChannelFilter] = useState<string>('All');
  const [liveOnly, setLiveOnly] = useState<boolean>(false);

  // Interactive chart & widget states
  const [chartGranularity, setChartGranularity] = useState<ChartGranularity>('monthly');
  const [chartStyle, setChartStyle] = useState<ChartStyle>('bar');
  const [productMetric, setProductMetric] = useState<ProductMetric>('revenue');
  const [selectedProductFilter, setSelectedProductFilter] = useState<string>('All');
  const [researchStatusFilter, setResearchStatusFilter] = useState<string>('All');
  const [researchSort, setResearchSort] = useState<ResearchSort>('score');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('All');
  const [taskFilter, setTaskFilter] = useState<TaskQuickFilter>('all');
  const [milestonesExpanded, setMilestonesExpanded] = useState<boolean>(false);

  // Drawers & Modals
  const [aiBrief, setAiBrief] = useState<string | null>(null);
  const [aiBriefScope, setAiBriefScope] = useState<string>('');
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [quickModalOpen, setQuickModalOpen] = useState<boolean>(false);
  const [quickTab, setQuickTab] = useState<QuickEntryTab>('order');
  const [quickSaving, setQuickSaving] = useState<boolean>(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [dashboardTaskError, setDashboardTaskError] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<WorkspaceRecord<OrderPayload> | null>(null);
  const [queueModalOpen, setQueueModalOpen] = useState<boolean>(false);
  const [approvalBusyId, setApprovalBusyId] = useState<string | null>(null);

  // Live SKU catalog options merged from Inventory, Amazon Listings, and Product Dev
  const liveProductCatalog = useMemo(() => {
    const map = new Map<
      string,
      { sku: string; productName: string; priceGbp: number; unitCostGbp: number }
    >();
    records.inventory.forEach((inv) => {
      const p = inv.payload as InventoryPayload;
      if (!p?.sku) return;
      map.set(p.sku, {
        sku: p.sku,
        productName: inv.title,
        priceGbp: 0,
        unitCostGbp: Number(p.unitCostGbp || 0),
      });
    });
    records.amazon_listings.forEach((lst) => {
      const p = lst.payload as { sku?: string; priceGbp?: number };
      if (!p?.sku) return;
      const existing = map.get(p.sku);
      map.set(p.sku, {
        sku: p.sku,
        productName: existing?.productName || lst.title,
        priceGbp: Number(p.priceGbp || existing?.priceGbp || 0),
        unitCostGbp: existing?.unitCostGbp || 0,
      });
    });
    records.product_development.forEach((pd) => {
      const p = pd.payload as { sku?: string; targetSellingPriceGbp?: number; targetCostGbp?: number };
      if (!p?.sku) return;
      const existing = map.get(p.sku);
      map.set(p.sku, {
        sku: p.sku,
        productName: existing?.productName || pd.title,
        priceGbp: existing?.priceGbp || Number(p.targetSellingPriceGbp || 0),
        unitCostGbp: existing?.unitCostGbp || Number(p.targetCostGbp || 0),
      });
    });
    return Array.from(map.values());
  }, [records.inventory, records.amazon_listings, records.product_development]);

  // Quick Entry Form States (hydrated dynamically on modal open)
  const [orderForm, setOrderForm] = useState({
    orderRef: `ORD-${Math.floor(100000 + Math.random() * 900000)}`,
    channel: 'Amazon UK FBA' as OrderPayload['channel'],
    customerName: '',
    sku: '',
    productName: '',
    quantity: 1,
    grossAmountGbp: 0,
    platformFeeGbp: 0,
    fulfilmentFeeGbp: 0,
    cogsGbp: 0,
    vatRatePct: 20,
    orderDate: toIsoDate(new Date()),
    paymentStatus: 'Paid' as OrderPayload['paymentStatus'],
  });

  const [txForm, setTxForm] = useState<FinancialTxPayload>({
    txDate: toIsoDate(new Date()),
    category: 'Sales Revenue',
    type: 'Income',
    description: '',
    channel: 'Amazon UK FBA',
    sku: '',
    amountGbp: 0,
    vatTreatment: 'Standard 20%',
    reference: '',
  });

  const [taskForm, setTaskForm] = useState<{
    title: string;
    department: DepartmentName;
    assignedTo: string;
    assignedToUid?: string;
    assignedToRole?: string;
    projectId: string;
    priority: TaskPayload['priority'];
    deadline: string;
    description: string;
  }>({
    title: '',
    department: (profile?.department as DepartmentName) || 'Management',
    assignedTo: profile?.fullName || 'Team Member',
    assignedToUid: profile?.uid,
    assignedToRole: profile?.role,
    projectId: '',
    priority: 'High',
    deadline: toIsoDate(new Date(Date.now() + 5 * 86400000)),
    description: '',
  });

  // Dynamic date bounds & prior comparison bounds
  const { dateBounds, prevBounds } = useMemo(() => {
    const now = new Date();
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    let start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

    if (preset === 'Today') {
      // start already today 00:00
    } else if (preset === '7D') {
      start.setDate(start.getDate() - 6);
    } else if (preset === '30D') {
      start.setDate(start.getDate() - 29);
    } else if (preset === '90D') {
      start.setDate(start.getDate() - 89);
    } else if (preset === 'This Month') {
      start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    } else if (preset === 'This Year') {
      start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
    } else if (preset === 'All Time') {
      start = new Date(2020, 0, 1, 0, 0, 0, 0);
      return {
        dateBounds: { start, end },
        prevBounds: null as { start: Date; end: Date } | null,
      };
    } else {
      const cStart = parseLocalDate(customStart) || new Date(now.getFullYear(), now.getMonth(), now.getDate() - 89);
      cStart.setHours(0, 0, 0, 0);
      const cEnd = parseLocalDate(customEnd) || new Date(now);
      cEnd.setHours(23, 59, 59, 999);
      const spanMs = Math.max(86400000, cEnd.getTime() - cStart.getTime());
      const pEnd = new Date(cStart.getTime() - 1);
      const pStart = new Date(pEnd.getTime() - spanMs);
      return {
        dateBounds: { start: cStart, end: cEnd },
        prevBounds: { start: pStart, end: pEnd },
      };
    }

    const spanMs = Math.max(86400000, end.getTime() - start.getTime());
    const pEnd = new Date(start.getTime() - 1);
    const pStart = new Date(pEnd.getTime() - spanMs);
    return {
      dateBounds: { start, end },
      prevBounds: { start: pStart, end: pEnd },
    };
  }, [preset, customStart, customEnd]);

  const inRange = (dateStr: string | undefined, bounds: { start: Date; end: Date }) => {
    const parsed = parseLocalDate(dateStr);
    if (!parsed) return preset === 'All Time';
    return parsed >= bounds.start && parsed <= bounds.end;
  };

  // Scope records by Live-Only toggle if requested
  const scoped = useMemo(() => {
    const pick = <T,>(arr: WorkspaceRecord<T>[]) =>
      liveOnly ? arr.filter((r) => !r.isDemoData) : arr;
    return {
      orders: pick(records.orders),
      transactions: pick(records.financial_transactions),
      inventory: pick(records.inventory),
      campaigns: pick(records.marketing_campaigns),
      amazonListings: pick(records.amazon_listings),
      productResearch: pick(records.product_research),
      purchaseOrders: pick(records.purchase_orders),
      quotations: pick(records.quotations),
      tasks: pick(records.tasks),
      compliance: pick(records.compliance_records),
      projects: pick(records.projects),
      suppliers: pick(records.suppliers),
      socialPosts: pick(records.social_posts),
      customers: liveOnly ? customers.filter((c) => !c.isDemoData) : customers,
    };
  }, [records, customers, liveOnly]);

  // Discover all channels dynamically from live records
  const availableChannels = useMemo(() => {
    const set = new Set<string>();
    scoped.orders.forEach((o) => {
      const ch = (o.payload as OrderPayload).channel;
      if (ch) set.add(ch);
    });
    scoped.transactions.forEach((t) => {
      const ch = (t.payload as FinancialTxPayload).channel;
      if (ch && ch !== 'Operations') set.add(ch);
    });
    return ['All', ...Array.from(set)];
  }, [scoped.orders, scoped.transactions]);

  // Filtered Orders & Financial Ledger for current period + channel (+ optional product drilldown)
  const filteredOrders = useMemo(() => {
    return scoped.orders
      .filter((o) => {
        const p = o.payload as OrderPayload;
        if (!inRange(p.orderDate, dateBounds)) return false;
        if (!matchesChannel(p.channel, channelFilter)) return false;
        if (selectedProductFilter !== 'All' && p.productName !== selectedProductFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const da = (a.payload as OrderPayload).orderDate || '';
        const dbDate = (b.payload as OrderPayload).orderDate || '';
        return dbDate.localeCompare(da);
      });
  }, [scoped.orders, dateBounds, channelFilter, selectedProductFilter, preset]);

  const filteredTx = useMemo(() => {
    return scoped.transactions
      .filter((t) => {
        const p = t.payload as FinancialTxPayload;
        if (!inRange(p.txDate, dateBounds)) return false;
        if (!matchesChannel(p.channel, channelFilter)) return false;
        return true;
      })
      .sort((a, b) => {
        const da = (a.payload as FinancialTxPayload).txDate || '';
        const dbDate = (b.payload as FinancialTxPayload).txDate || '';
        return dbDate.localeCompare(da);
      });
  }, [scoped.transactions, dateBounds, channelFilter, preset]);

  // Filter Marketing Campaigns overlapping active date window & selected channel
  const filteredCampaigns = useMemo(() => {
    return scoped.campaigns.filter((c) => {
      const p = c.payload as {
        platform?: string;
        startDate?: string;
        endDate?: string;
      };
      if (!matchesChannel(p.platform, channelFilter)) return false;
      const cStart = parseLocalDate(p.startDate);
      const cEnd = parseLocalDate(p.endDate);
      if (cStart && cStart > dateBounds.end) return false;
      if (cEnd && cEnd < dateBounds.start) return false;
      return true;
    });
  }, [scoped.campaigns, dateBounds, channelFilter]);

  // Compute Prior-Period Metrics for true period-over-period comparisons
  const priorMetrics = useMemo(() => {
    if (!prevBounds) {
      return { revenue: 0, netProfit: 0, orders: 0, aov: 0, hasBaseline: false };
    }
    const pOrders = scoped.orders.filter((o) => {
      const p = o.payload as OrderPayload;
      if (!inRange(p.orderDate, prevBounds)) return false;
      if (!matchesChannel(p.channel, channelFilter)) return false;
      if (selectedProductFilter !== 'All' && p.productName !== selectedProductFilter) return false;
      return true;
    });
    const pTx = scoped.transactions.filter((t) => {
      const p = t.payload as FinancialTxPayload;
      if (!inRange(p.txDate, prevBounds)) return false;
      if (!matchesChannel(p.channel, channelFilter)) return false;
      return true;
    });

    const pOrderRev = pOrders.reduce((s, o) => s + Number((o.payload as OrderPayload).grossAmountGbp || 0), 0);
    const pLedgerInc = pTx
      .filter((t) => (t.payload as FinancialTxPayload).type === 'Income')
      .reduce((s, t) => s + Number((t.payload as FinancialTxPayload).amountGbp || 0), 0);
    const pExp = pTx
      .filter((t) => (t.payload as FinancialTxPayload).type === 'Expense')
      .reduce((s, t) => s + Number((t.payload as FinancialTxPayload).amountGbp || 0), 0);

    const revenue = pLedgerInc > 0 ? pLedgerInc : pOrderRev;
    const netProfit =
      pExp > 0
        ? revenue - pExp
        : pOrders.reduce((s, o) => s + Number((o.payload as OrderPayload).netProfitGbp || 0), 0);
    const orders = pOrders.length;
    const aov = orders > 0 ? pOrderRev / orders : 0;

    return { revenue, netProfit, orders, aov, hasBaseline: true };
  }, [prevBounds, scoped.orders, scoped.transactions, channelFilter, selectedProductFilter]);

  // Consolidated Live KPI Engine
  const kpis = useMemo(() => {
    const orderRevenue = filteredOrders.reduce((s, o) => s + Number((o.payload as OrderPayload).grossAmountGbp || 0), 0);
    const orderVat = filteredOrders.reduce((s, o) => s + Number((o.payload as OrderPayload).vatAmountGbp || 0), 0);
    const orderFees = filteredOrders.reduce(
      (s, o) =>
        s +
        Number((o.payload as OrderPayload).platformFeeGbp || 0) +
        Number((o.payload as OrderPayload).fulfilmentFeeGbp || 0),
      0
    );
    const ledgerIncome = filteredTx
      .filter((t) => (t.payload as FinancialTxPayload).type === 'Income')
      .reduce((s, t) => s + Number((t.payload as FinancialTxPayload).amountGbp || 0), 0);

    const totalRevenue = ledgerIncome > 0 && selectedProductFilter === 'All' ? ledgerIncome : orderRevenue;

    const ledgerExpenses =
      selectedProductFilter === 'All'
        ? filteredTx
            .filter((t) => (t.payload as FinancialTxPayload).type === 'Expense')
            .reduce((s, t) => s + Number((t.payload as FinancialTxPayload).amountGbp || 0), 0)
        : 0;

    const cogsFromOrders = filteredOrders.reduce((s, o) => s + Number((o.payload as OrderPayload).cogsGbp || 0), 0);
    const cogsFromLedger =
      selectedProductFilter === 'All'
        ? filteredTx
            .filter((t) =>
              ['Product Manufacturing', 'Packaging', 'Import Costs'].includes(
                (t.payload as FinancialTxPayload).category
              )
            )
            .reduce((s, t) => s + Number((t.payload as FinancialTxPayload).amountGbp || 0), 0)
        : 0;
    const cogs = cogsFromLedger > 0 ? cogsFromLedger : cogsFromOrders;
    const totalExpenses = ledgerExpenses > 0 ? ledgerExpenses : cogs + orderFees + orderVat;

    const grossProfit = totalRevenue - cogs;
    const netProfit =
      ledgerExpenses > 0
        ? totalRevenue - totalExpenses
        : filteredOrders.reduce((s, o) => s + Number((o.payload as OrderPayload).netProfitGbp || 0), 0);
    const netMarginPct = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;
    const grossMarginPct = totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;

    const totalOrders = filteredOrders.length;
    const productsSold = filteredOrders.reduce((s, o) => s + Number((o.payload as OrderPayload).quantity || 0), 0);
    const aov = totalOrders > 0 ? orderRevenue / totalOrders : 0;

    const inventoryUnits = scoped.inventory.reduce(
      (s, i) => s + Number((i.payload as InventoryPayload).availableStock || 0),
      0
    );
    const inventoryValue = scoped.inventory.reduce((s, i) => {
      const p = i.payload as InventoryPayload;
      return s + Number(p.availableStock || 0) * Number(p.unitCostGbp || 0);
    }, 0);

    const campaignSpend = filteredCampaigns.reduce((s, c) => s + Number(c.payload.spendGbp || 0), 0);
    const ledgerAdSpend = filteredTx
      .filter((t) => (t.payload as FinancialTxPayload).category === 'Advertising')
      .reduce((s, t) => s + Number((t.payload as FinancialTxPayload).amountGbp || 0), 0);
    const adSpend = campaignSpend > 0 ? campaignSpend : ledgerAdSpend;
    const adRevenue = filteredCampaigns.reduce((s, c) => s + Number(c.payload.revenueAttributedGbp || 0), 0);
    const roas = adSpend > 0 ? (adRevenue > 0 ? adRevenue : totalRevenue) / adSpend : 0;

    const totalSessions =
      channelFilter === 'All' || channelFilter.includes('Amazon')
        ? scoped.amazonListings.reduce((s, l) => s + Number(l.payload.sessions30d || 0), 0)
        : 0;
    const campaignConversions = filteredCampaigns.reduce((s, c) => s + Number(c.payload.conversions || 0), 0);
    const totalConversions = campaignConversions > 0 ? campaignConversions : totalOrders;
    const conversionRate = totalSessions > 0 ? (totalConversions / totalSessions) * 100 : 0;

    const uniqueCustomerNames = new Set(
      filteredOrders.map((o) => (o.payload as OrderPayload).customerName).filter(Boolean)
    ).size;
    const customerDenominator = uniqueCustomerNames || scoped.customers.length || totalOrders;
    const cac = customerDenominator > 0 && adSpend > 0 ? adSpend / customerDenominator : 0;

    return {
      totalRevenue,
      netProfit,
      netMarginPct,
      grossProfit,
      grossMarginPct,
      totalExpenses,
      orderVat,
      totalOrders,
      productsSold,
      aov,
      inventoryUnits,
      inventoryValue,
      adSpend,
      roas,
      conversionRate,
      cac,
      usingOrdersFallback: ledgerIncome === 0 && orderRevenue > 0,
    };
  }, [
    filteredOrders,
    filteredTx,
    filteredCampaigns,
    scoped.inventory,
    scoped.amazonListings,
    scoped.customers.length,
    channelFilter,
    selectedProductFilter,
  ]);

  // Dynamic Financial Performance Series (Ledger primary, Order fallback, Daily or Monthly)
  const { financialChartData, financialChartSource } = useMemo(() => {
    const map = new Map<string, { period: string; revenue: number; expenses: number; profit: number }>();
    const sliceLen = chartGranularity === 'daily' ? 10 : 7;

    if (filteredTx.length > 0 && selectedProductFilter === 'All') {
      for (const tx of filteredTx) {
        const p = tx.payload as FinancialTxPayload;
        const key = (p.txDate || '').slice(0, sliceLen);
        if (!key) continue;
        if (!map.has(key)) map.set(key, { period: key, revenue: 0, expenses: 0, profit: 0 });
        const entry = map.get(key)!;
        if (p.type === 'Income') entry.revenue += Number(p.amountGbp || 0);
        else entry.expenses += Number(p.amountGbp || 0);
        entry.profit = Number((entry.revenue - entry.expenses).toFixed(2));
      }
      return {
        financialChartData: Array.from(map.values()).sort((a, b) => a.period.localeCompare(b.period)),
        financialChartSource: 'Financial Ledger',
      };
    }

    for (const o of filteredOrders) {
      const p = o.payload as OrderPayload;
      const key = (p.orderDate || '').slice(0, sliceLen);
      if (!key) continue;
      if (!map.has(key)) map.set(key, { period: key, revenue: 0, expenses: 0, profit: 0 });
      const entry = map.get(key)!;
      const costs =
        Number(p.cogsGbp || 0) +
        Number(p.platformFeeGbp || 0) +
        Number(p.fulfilmentFeeGbp || 0) +
        Number(p.vatAmountGbp || 0);
      entry.revenue += Number(p.grossAmountGbp || 0);
      entry.expenses += costs;
      entry.profit += Number(p.netProfitGbp || 0);
    }

    return {
      financialChartData: Array.from(map.values())
        .map((e) => ({
          ...e,
          revenue: Number(e.revenue.toFixed(2)),
          expenses: Number(e.expenses.toFixed(2)),
          profit: Number(e.profit.toFixed(2)),
        }))
        .sort((a, b) => a.period.localeCompare(b.period)),
      financialChartSource: 'Orders Breakdown',
    };
  }, [filteredTx, filteredOrders, chartGranularity, selectedProductFilter]);

  // Channel Revenue Mix (always reflects active date range across channels for interactive cross-filtering)
  const channelComparison = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of scoped.orders) {
      const p = o.payload as OrderPayload;
      if (!inRange(p.orderDate, dateBounds)) continue;
      if (selectedProductFilter !== 'All' && p.productName !== selectedProductFilter) continue;
      map.set(p.channel, (map.get(p.channel) || 0) + Number(p.grossAmountGbp || 0));
    }
    const total = Array.from(map.values()).reduce((s, v) => s + v, 0);
    return Array.from(map.entries())
      .map(([name, value]) => ({
        name,
        value: Number(value.toFixed(2)),
        sharePct: total > 0 ? Math.round((value / total) * 100) : 0,
      }))
      .sort((a, b) => b.value - a.value);
  }, [scoped.orders, dateBounds, selectedProductFilter, preset]);

  // Sales by Product (dynamic metric & sorted)
  const salesByProduct = useMemo(() => {
    const map = new Map<string, { product: string; revenue: number; units: number }>();
    for (const o of scoped.orders) {
      const p = o.payload as OrderPayload;
      if (!inRange(p.orderDate, dateBounds)) continue;
      if (!matchesChannel(p.channel, channelFilter)) continue;
      const cur = map.get(p.productName) || { product: p.productName, revenue: 0, units: 0 };
      cur.revenue = Number((cur.revenue + Number(p.grossAmountGbp || 0)).toFixed(2));
      cur.units += Number(p.quantity || 0);
      map.set(p.productName, cur);
    }
    return Array.from(map.values()).sort((a, b) =>
      productMetric === 'revenue' ? b.revenue - a.revenue : b.units - a.units
    );
  }, [scoped.orders, dateBounds, channelFilter, productMetric, preset]);

  // Product Research Opportunities (filterable & sortable)
  const researchStatuses = useMemo(() => {
    const set = new Set<string>(['All']);
    scoped.productResearch.forEach((r) => {
      if (r.status) set.add(r.status);
    });
    return Array.from(set);
  }, [scoped.productResearch]);

  const researchChartData = useMemo(() => {
    return scoped.productResearch
      .filter((r) => researchStatusFilter === 'All' || r.status === researchStatusFilter)
      .map((r) => ({
        name: r.title.replace(' Gummies', '').replace(' Products', ''),
        fullTitle: r.title,
        status: r.status,
        score: Number((r.payload as ProductResearchPayload).opportunityScore || 0),
        estDemand: Number((r.payload as ProductResearchPayload).estMonthlySales || 0),
      }))
      .sort((a, b) => (researchSort === 'score' ? b.score - a.score : b.estDemand - a.estDemand));
  }, [scoped.productResearch, researchStatusFilter, researchSort]);

  // Inventory Reorder Alerts
  const lowStockAlerts = useMemo(() => {
    return scoped.inventory
      .map((inv) => {
        const p = inv.payload as InventoryPayload;
        const calc = calculateReorderQuantity({
          forecastDailyDemand: Number(p.forecastDailyDemand || 0),
          leadTimeDays: Number(p.leadTimeDays || 30),
          safetyStock: Number(p.safetyStock || 0),
          availableStock: Number(p.availableStock || 0),
          incomingStock: Number(p.incomingStock || 0),
        });
        return { inv, p, calc };
      })
      .filter((x) => x.calc.status !== 'Healthy');
  }, [scoped.inventory]);

  const launchProjectRecord = scoped.projects[0] as WorkspaceRecord<ProjectPayload> | undefined;
  const launchProject = launchProjectRecord?.payload;
  const computedLaunchProgress = useMemo(() => {
    const ms = launchProject?.milestones || [];
    if (ms.length === 0) return Number(launchProject?.progressPct ?? 0);
    return Math.round(ms.reduce((s, m) => s + Number(m.progressPct || 0), 0) / ms.length);
  }, [launchProject]);

  const pendingQuotes = scoped.quotations.filter((q) => q.status !== 'Selected' && q.status !== 'Rejected');
  const researchAwaitingApproval = scoped.productResearch.filter(
    (r) => r.status === 'Pending Approval' || r.status === 'Researching'
  );
  const upcomingPOs = scoped.purchaseOrders.filter((po) => po.status !== 'Completed' && po.status !== 'Cancelled');
  const activeCampaigns = filteredCampaigns.filter((c) => c.status === 'Active');
  const pendingApprovals = approvals.filter((a) => a.currentStatus === 'Pending');
  const openTasks = scoped.tasks.filter((t) => t.status !== 'Completed' && t.status !== 'Cancelled');
  const unapprovedCompliance = scoped.compliance.filter((c) => c.status !== 'Approved');
  const unreadNotifs = notifications.filter((n) => !n.isRead);

  const socialPostsStats = useMemo(() => {
    const byManager: Record<string, { posts: number; reels: number; published: number; created: number }> = {};
    let posts = 0;
    let reels = 0;
    let published = 0;
    for (const item of scoped.socialPosts) {
      const sp = item.payload as SocialPostPayload;
      const fmt =
        sp.contentFormat ||
        ((sp.contentType || '').toLowerCase().includes('reel') ? 'Reel' : 'Post');
      const mgr = (sp.assignedTo || 'Unassigned').trim();
      const creator = (sp.createdByName || mgr).trim();
      if (!byManager[mgr]) byManager[mgr] = { posts: 0, reels: 0, published: 0, created: 0 };
      if (!byManager[creator]) byManager[creator] = { posts: 0, reels: 0, published: 0, created: 0 };
      if (fmt === 'Reel') {
        reels += 1;
        byManager[mgr].reels += 1;
      } else {
        posts += 1;
        byManager[mgr].posts += 1;
      }
      if (item.status === 'Published') {
        published += 1;
        byManager[mgr].published += 1;
      }
      byManager[creator].created += 1;
    }
    return {
      total: scoped.socialPosts.length,
      posts,
      reels,
      published,
      byManager,
    };
  }, [scoped.socialPosts]);

  // Recent Orders filtered by Payment Status chip
  const displayedRecentOrders = useMemo(() => {
    return filteredOrders.filter((o) => {
      if (orderStatusFilter === 'All') return true;
      return (o.payload as OrderPayload).paymentStatus === orderStatusFilter;
    });
  }, [filteredOrders, orderStatusFilter]);

  // Tasks filtered by My Tasks / Due Soon / Overdue
  const displayedTasks = useMemo(() => {
    const todayIso = toIsoDate(new Date());
    const in7Iso = toIsoDate(new Date(Date.now() + 7 * 86400000));
    return [...openTasks]
      .filter((t) => {
        const tp = t.payload as TaskPayload;
        const deadline = tp.deadline || '';
        if (taskFilter === 'mine') return isTaskAssignedToUser(tp, profile);
        if (taskFilter === 'overdue') return Boolean(deadline) && deadline < todayIso;
        if (taskFilter === 'due7') return Boolean(deadline) && deadline >= todayIso && deadline <= in7Iso;
        return true;
      })
      .sort((a, b) =>
        ((a.payload as TaskPayload).deadline || '9999-12-31').localeCompare(
          (b.payload as TaskPayload).deadline || '9999-12-31'
        )
      );
  }, [openTasks, taskFilter, profile]);

  const teamRoster = useMemo(
    () => buildTeamRoster(usersList, records.employees, profile),
    [usersList, records.employees, profile]
  );

  const todayStandupSummary = useMemo(() => {
    const todayIso = toIsoDate(new Date());
    const todayEntries = (records.daily_standups as WorkspaceRecord<DailyStandupPayload>[]).filter(
      (s) => s.payload?.standupDate === todayIso
    );
    const checkedInNames = new Set(
      todayEntries.map((s) => (s.payload?.authorName || '').trim().toLowerCase()).filter(Boolean)
    );
    const checkedInUids = new Set(
      todayEntries.map((s) => s.payload?.authorUid).filter(Boolean)
    );
    const checkedIn = teamRoster.filter(
      (m) =>
        (m.uid && checkedInUids.has(m.uid)) ||
        checkedInNames.has(m.name.trim().toLowerCase())
    ).length;
    const blockers = todayEntries.filter(
      (s) => s.payload?.alignmentStatus !== 'On Track' || Boolean(s.payload?.blockers?.trim())
    ).length;

    return {
      date: todayIso,
      totalTeam: teamRoster.length,
      checkedIn,
      blockers,
      highlights: todayEntries.slice(0, 6).map((s) => ({
        name: s.payload?.authorName,
        department: s.payload?.department,
        status: s.payload?.alignmentStatus,
        todayFocus: s.payload?.todayFocus,
        blockers: s.payload?.blockers || '',
      })),
    };
  }, [records.daily_standups, teamRoster]);

  const activeFiltersCount =
    (channelFilter !== 'All' ? 1 : 0) +
    (selectedProductFilter !== 'All' ? 1 : 0) +
    (liveOnly ? 1 : 0);

  const resetFilters = () => {
    setChannelFilter('All');
    setSelectedProductFilter('All');
    setLiveOnly(false);
    setPreset('90D');
  };

  // Interactive handlers backed by Firestore
  const handleMilestoneProgressChange = async (milestoneId: string, nextPct: number) => {
    if (!launchProjectRecord || !launchProject) return;
    const nextMilestones: ProjectMilestone[] = launchProject.milestones.map((m) =>
      m.id === milestoneId
        ? {
            ...m,
            progressPct: nextPct,
            status: nextPct >= 100 ? 'Completed' : nextPct > 0 ? 'In Progress' : 'Not Started',
          }
        : m
    );
    const avg = Math.round(
      nextMilestones.reduce((s, m) => s + Number(m.progressPct || 0), 0) / Math.max(1, nextMilestones.length)
    );
    await updateRecord('projects', launchProjectRecord.id, {
      status: avg >= 100 ? 'Completed' : 'In Progress',
      payload: {
        ...launchProject,
        milestones: nextMilestones,
        progressPct: avg,
      },
    });
  };

  const openQuickModal = (preferredTab?: QuickEntryTab) => {
    const resolvedTab: QuickEntryTab =
      preferredTab ||
      (!canAccessModule('orders') && !canAccessModule('finance') ? 'task' : 'order');
    const firstItem = liveProductCatalog[0];
    setQuickError(null);
    setQuickTab(resolvedTab);
    if (firstItem) {
      setOrderForm((prev) => ({
        ...prev,
        sku: prev.sku || firstItem.sku,
        productName: prev.productName || firstItem.productName,
        grossAmountGbp: prev.grossAmountGbp || firstItem.priceGbp || 18.99,
        cogsGbp: prev.cogsGbp || firstItem.unitCostGbp || 0,
      }));
      setTxForm((prev) => ({
        ...prev,
        sku: prev.sku || firstItem.sku,
      }));
    }
    const defaultMember =
      teamRoster.find((m) => m.isCurrentUser) ||
      teamRoster[0];
    setTaskForm((prev) => ({
      ...prev,
      assignedTo: defaultMember?.name || profile?.fullName || prev.assignedTo,
      assignedToUid: defaultMember?.uid || profile?.uid,
      assignedToRole: defaultMember?.role || profile?.role,
      department:
        defaultMember && (DEPARTMENTS as string[]).includes(String(defaultMember.department))
          ? (defaultMember.department as DepartmentName)
          : prev.department,
      projectId: prev.projectId || launchProjectRecord?.id || records.projects[0]?.id || '',
    }));
    setQuickModalOpen(true);
  };

  const handleToggleTaskComplete = async (task: WorkspaceRecord<TaskPayload>) => {
    const nextStatus = task.status === 'Completed' ? 'In Progress' : 'Completed';
    const depCheck = validateStatusAgainstDependencies(
      task.title,
      nextStatus,
      getExplicitTaskDependencies(task),
      records.tasks,
      (item) => item.status
    );
    if (!depCheck.allowed) {
      setDashboardTaskError(depCheck.reason);
      return;
    }
    setDashboardTaskError(null);
    const prevStatus = task.status;
    await updateRecord('tasks', task.id, { status: nextStatus });

    const p = task.payload as TaskPayload;
    const actorName = profile?.fullName || profile?.email || 'Team Member';
    await pushNotification({
      title: `Status Changed: ${task.title}`,
      message: `Assigned to ${p.assignedTo} · ${actorName} updated status from ${prevStatus} to ${nextStatus}.`,
      type: 'Task Status Change',
      department: p.department,
      linkModule: 'team-tasks',
    });

    if (nextStatus === 'Completed') {
      const statusLookup = (item: WorkspaceRecord<TaskPayload>) =>
        item.id === task.id ? 'Completed' : item.status;
      const unblockedDownstream = records.tasks.filter((candidate) => {
        if (candidate.id === task.id) return false;
        if (candidate.status === 'Completed' || candidate.status === 'Cancelled') return false;
        const deps = getExplicitTaskDependencies(candidate);
        if (!deps.some((d) => d.predecessorTaskId === task.id && d.enforceBlocking !== false)) {
          return false;
        }
        return !isTaskStartBlocked(candidate, records.tasks, statusLookup);
      });
      for (const downstream of unblockedDownstream) {
        const dp = downstream.payload as TaskPayload;
        await pushNotification({
          title: `Task Unblocked: ${downstream.title}`,
          message: `Assigned to ${dp.assignedTo} · Predecessor "${task.title}" completed — ready to start.`,
          type: 'Task Status Change',
          department: dp.department,
          linkModule: 'team-tasks',
        });
      }
    }
  };

  const handleQuickApprovalDecision = async (id: string, decision: 'Approved' | 'Rejected') => {
    setApprovalBusyId(id);
    try {
      await decideApproval(id, decision, `${decision} from Executive Business Overview`);
    } finally {
      setApprovalBusyId(null);
    }
  };

  const handleQuickEntrySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickSaving(true);
    setQuickError(null);
    try {
      if (quickTab === 'order') {
        const gross = Number(orderForm.grossAmountGbp || 0);
        const vat = Number(((gross * orderForm.vatRatePct) / (100 + orderForm.vatRatePct)).toFixed(2));
        const net = Number(
          (
            gross -
            vat -
            Number(orderForm.platformFeeGbp || 0) -
            Number(orderForm.fulfilmentFeeGbp || 0) -
            Number(orderForm.cogsGbp || 0)
          ).toFixed(2)
        );
        const payload: OrderPayload = {
          orderRef: orderForm.orderRef.trim(),
          channel: orderForm.channel,
          customerName: orderForm.customerName.trim() || 'Direct UK Customer',
          sku: orderForm.sku.trim(),
          productName: orderForm.productName.trim(),
          quantity: Number(orderForm.quantity || 1),
          grossAmountGbp: gross,
          vatAmountGbp: vat,
          platformFeeGbp: Number(orderForm.platformFeeGbp || 0),
          fulfilmentFeeGbp: Number(orderForm.fulfilmentFeeGbp || 0),
          cogsGbp: Number(orderForm.cogsGbp || 0),
          netProfitGbp: net,
          orderDate: orderForm.orderDate,
          paymentStatus: orderForm.paymentStatus,
        };
        await createRecord(
          'orders',
          `${payload.orderRef} · ${payload.productName}`,
          'orders',
          payload.paymentStatus,
          payload as unknown as Record<string, unknown>,
          false
        );
      } else if (quickTab === 'transaction') {
        if (!txForm.description.trim()) {
          setQuickError('Transaction description is required.');
          setQuickSaving(false);
          return;
        }
        await createRecord(
          'financial_transactions',
          txForm.description.trim(),
          'finance',
          'Posted',
          txForm as unknown as Record<string, unknown>,
          false
        );
      } else {
        if (!taskForm.title.trim()) {
          setQuickError('Task title is required.');
          setQuickSaving(false);
          return;
        }
        const matchedMember = teamRoster.find((m) => m.name === taskForm.assignedTo);
        const payload: TaskPayload = {
          description: taskForm.description.trim() || 'Logged from Executive Business Overview',
          department: taskForm.department,
          assignedTo: taskForm.assignedTo,
          assignedToUid: taskForm.assignedToUid || matchedMember?.uid,
          assignedToRole: taskForm.assignedToRole || matchedMember?.role,
          createdBy: profile?.fullName || profile?.email || 'Executive',
          createdByUid: firebaseUser?.uid || profile?.uid,
          projectId: taskForm.projectId || launchProjectRecord?.id || records.projects[0]?.id || 'inhire-uk-launch-2026-2027',
          priority: taskForm.priority,
          startDate: toIsoDate(new Date()),
          deadline: taskForm.deadline,
          estimatedHours: 4,
          actualHours: 0,
          checklist: [],
          comments: [],
        };
        await createRecord(
          'tasks',
          taskForm.title.trim(),
          'tasks',
          'To Do',
          payload as unknown as Record<string, unknown>,
          false
        );
        const isSelf =
          (payload.assignedToUid && payload.assignedToUid === profile?.uid) ||
          payload.assignedTo.trim().toLowerCase() === (profile?.fullName || '').trim().toLowerCase();
        if (!isSelf) {
          await pushNotification({
            title: `Task Assigned: ${taskForm.title.trim()}`,
            message: `${profile?.fullName || 'Super Admin'} assigned a ${payload.department} task to ${payload.assignedTo} (due ${formatUKDate(payload.deadline)}).`,
            type: 'Task Assignment',
            department: payload.department,
            linkModule: 'team-tasks',
          });
        }
      }
      setQuickModalOpen(false);
      setOrderForm((prev) => ({
        ...prev,
        orderRef: `ORD-${Math.floor(100000 + Math.random() * 900000)}`,
        customerName: '',
      }));
      setTxForm((prev) => ({ ...prev, description: '', amountGbp: 0, reference: '' }));
      setTaskForm((prev) => ({ ...prev, title: '', description: '' }));
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : 'Could not save entry.');
    } finally {
      setQuickSaving(false);
    }
  };

  const generateExecutiveBrief = async () => {
    setAiLoading(true);
    const scopeSummary = `${preset}${channelFilter !== 'All' ? ` · ${channelFilter}` : ''}${
      selectedProductFilter !== 'All' ? ` · ${selectedProductFilter}` : ''
    }${liveOnly ? ' · Live Only' : ''}`;
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/ai/agent', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          agentName: 'Business Executive Agent',
          prompt: `Provide a concise UK executive operational briefing for INHIRE PRODUCTS scoped strictly to (${scopeSummary}) covering revenue/profitability vs prior period, inventory reorder alerts, pending approvals, and top actions right now.`,
          dataAsOf: new Date().toISOString(),
          businessContext: {
            activeScope: scopeSummary,
            dateRange: {
              start: formatUKDate(dateBounds.start),
              end: formatUKDate(dateBounds.end),
            },
            kpis,
            priorMetrics,
            channelComparison,
            lowStockSkus: lowStockAlerts.map((a) => ({
              title: a.inv.title,
              available: a.p.availableStock,
              reorderQty: a.calc.reorderQuantity,
            })),
            pendingApprovalsCount: pendingApprovals.length,
            openTasksCount: openTasks.length,
            launchProgressPct: computedLaunchProgress,
            researchOpportunities: researchChartData.slice(0, 6),
            suppliersCount: scoped.suppliers.length,
            socialMediaDeliverables: socialPostsStats,
            dailyStandupToday: todayStandupSummary,
          },
        }),
      });
      const json = (await resp.json()) as { answer?: string; error?: string };
      setAiBrief(json.answer || json.error || 'No briefing generated.');
      setAiBriefScope(scopeSummary);
    } catch (err) {
      setAiBrief(err instanceof Error ? err.message : 'Unable to generate AI executive briefing.');
      setAiBriefScope(scopeSummary);
    } finally {
      setAiLoading(false);
    }
  };

  const revDelta = formatDeltaLabel(kpis.totalRevenue, priorMetrics.revenue, priorMetrics.hasBaseline);
  const profitDelta = formatDeltaLabel(kpis.netProfit, priorMetrics.netProfit, priorMetrics.hasBaseline);
  const ordersDelta = formatDeltaLabel(kpis.totalOrders, priorMetrics.orders, priorMetrics.hasBaseline);
  const aovDelta = formatDeltaLabel(kpis.aov, priorMetrics.aov, priorMetrics.hasBaseline);

  const secondaryTelemetry: Array<{
    label: string;
    value: string;
    sub: string;
    target: ModuleKey;
  }> = [
    {
      label: 'Total Orders',
      value: formatNumber(kpis.totalOrders),
      sub: ordersDelta.text,
      target: 'orders',
    },
    {
      label: 'Products Sold',
      value: formatNumber(kpis.productsSold),
      sub: `${channelFilter === 'All' ? 'All active channels' : channelFilter}`,
      target: 'orders',
    },
    {
      label: 'Average Order Value',
      value: formatGBP(kpis.aov),
      sub: aovDelta.text,
      target: 'orders',
    },
    {
      label: 'Inventory Value',
      value: formatGBP(kpis.inventoryValue),
      sub: `${formatNumber(kpis.inventoryUnits)} available units`,
      target: 'inventory',
    },
    {
      label: 'Advertising Spend',
      value: formatGBP(kpis.adSpend),
      sub: `${activeCampaigns.length} active campaigns`,
      target: 'marketing',
    },
    {
      label: 'Blended ROAS',
      value: `${kpis.roas.toFixed(2)}x`,
      sub: 'Attributed ad return',
      target: 'marketing',
    },
    {
      label: 'Conversion Rate',
      value: `${kpis.conversionRate.toFixed(1)}%`,
      sub: 'Sessions to orders',
      target: 'amazon',
    },
    {
      label: 'Customer Acquisition Cost',
      value: formatGBP(kpis.cac),
      sub: 'Ad spend per customer',
      target: 'customers',
    },
  ];

  const allKpiExportRows = [
    ['Scope', `${preset} | Channel: ${channelFilter} | Product: ${selectedProductFilter} | ${liveOnly ? 'Live Only' : 'All Records'}`, `${formatUKDate(dateBounds.start)} - ${formatUKDate(dateBounds.end)}`],
    ['Total Revenue', formatGBP(kpis.totalRevenue), revDelta.text],
    ['Net Profit', formatGBP(kpis.netProfit), profitDelta.text],
    ['Gross Profit', formatGBP(kpis.grossProfit), `${kpis.grossMarginPct.toFixed(1)}% gross margin`],
    ['Total Expenses', formatGBP(kpis.totalExpenses), `Includes ${formatGBP(kpis.orderVat)} order VAT`],
    ...secondaryTelemetry.map((s) => [s.label, s.value, s.sub]),
  ];

  if (isLoading && records.orders.length === 0 && records.projects.length === 0) {
    return (
      <div className="space-y-6">
        <div className="pb-5 border-b border-[#E5E8EE] flex justify-between items-end">
          <div className="space-y-2">
            <div className="h-3 w-56 bg-slate-200 rounded animate-pulse" />
            <div className="h-8 w-80 bg-slate-200 rounded animate-pulse" />
          </div>
          <div className="h-9 w-52 bg-slate-200 rounded animate-pulse" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 h-64 bg-[#14263D]/90 rounded-lg animate-pulse" />
          <div className="lg:col-span-4 h-64 bg-white border border-[#E5E8EE] rounded-lg animate-pulse" />
        </div>
        <div className="h-28 bg-white border border-[#E5E8EE] rounded-lg animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Editorial Executive Header + Quick Log & AI Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#E5E8EE]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#176B68]">
            <span>INHIRE PRODUCTS UK</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>GBP (£)</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="text-slate-500 font-normal tabular-nums">
              Synced {formatUKDateTime(lastSyncAt)}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#14263D] tracking-tight mt-1">
            Executive Business Overview
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">
            Real-time financial performance, cross-channel UK commerce, launch milestones, and live operational actions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => openQuickModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#176B68]/30 bg-[#176B68]/5 rounded-md text-xs font-medium text-[#176B68] hover:bg-[#176B68]/10 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{canAccessModule('orders') ? 'Quick Log' : 'Add My Task'}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              exportToCSV('inhire-executive-kpis', ['Metric', 'Value', 'Comparison / Scope'], allKpiExportRows)
            }
            className="inline-flex items-center gap-2 px-3.5 py-2 border border-[#E5E8EE] bg-white rounded-md text-xs font-medium text-[#14263D] hover:bg-[#F7F8FA] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Export KPI CSV</span>
          </button>
          <button
            type="button"
            onClick={generateExecutiveBrief}
            disabled={aiLoading}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <Bot className="w-3.5 h-3.5 text-[#C6A66B]" />
            <span>{aiLoading ? 'Synthesising Briefing...' : 'Generate AI Executive Brief'}</span>
          </button>
        </div>
      </div>

      {/* Dynamic Multi-Dimensional Filter Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E5E8EE] rounded-lg">
          <span className="inline-flex items-center gap-1.5 px-2.5 text-xs text-slate-500">
            <Calendar className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Period</span>
          </span>
          {(['Today', '7D', '30D', '90D', 'This Month', 'This Year', 'All Time', 'Custom'] as DatePreset[]).map(
            (p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPreset(p)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  preset === p
                    ? 'bg-[#14263D] text-white'
                    : 'text-slate-600 hover:text-[#14263D] hover:bg-[#F7F8FA]'
                }`}
              >
                {p === '7D' ? '7 Days' : p === '30D' ? '30 Days' : p === '90D' ? '90 Days' : p}
              </button>
            )
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Dynamic Channel Selector */}
          <div className="inline-flex items-center gap-1.5 bg-white border border-[#E5E8EE] rounded-md px-2.5 py-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              aria-label="Filter by channel"
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="text-xs font-medium text-[#14263D] bg-transparent focus:outline-none pr-1"
            >
              {availableChannels.map((ch) => (
                <option key={ch} value={ch}>
                  {ch === 'All' ? 'All Channels' : ch}
                </option>
              ))}
            </select>
          </div>

          {/* Live vs All Records Toggle (when Demo records are present) */}
          {hasDemoData && (
            <div className="inline-flex items-center p-0.5 bg-white border border-[#E5E8EE] rounded-md text-xs">
              <button
                type="button"
                onClick={() => setLiveOnly(false)}
                className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                  !liveOnly ? 'bg-[#14263D] text-white' : 'text-slate-600 hover:text-[#14263D]'
                }`}
              >
                All Records
              </button>
              <button
                type="button"
                onClick={() => setLiveOnly(true)}
                className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                  liveOnly ? 'bg-[#176B68] text-white' : 'text-slate-600 hover:text-[#14263D]'
                }`}
              >
                Live Only
              </button>
            </div>
          )}

          {activeFiltersCount > 0 && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-[#14263D] bg-white border border-[#E5E8EE] rounded-md whitespace-nowrap"
            >
              <X className="w-3 h-3" />
              <span>Reset ({activeFiltersCount})</span>
            </button>
          )}

          {preset === 'Custom' ? (
            <div className="flex items-center gap-2 text-xs bg-white border border-[#E5E8EE] rounded-md px-3 py-1">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="border border-[#E5E8EE] rounded px-2 py-1 text-xs font-mono"
              />
              <span className="text-slate-400">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="border border-[#E5E8EE] rounded px-2 py-1 text-xs font-mono"
              />
            </div>
          ) : (
            <div className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
              {preset === 'All Time'
                ? 'All historical records'
                : `${formatUKDate(dateBounds.start)} — ${formatUKDate(dateBounds.end)}`}
            </div>
          )}
        </div>
      </div>

      {/* Active Drilldown Strip (only appears when user clicks a product or channel filter) */}
      {(channelFilter !== 'All' || selectedProductFilter !== 'All') && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#F5F1E8] border border-[#C6A66B]/40 rounded-lg text-xs text-[#14263D]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-medium">Active Dashboard Slice:</span>
            {channelFilter !== 'All' && (
              <button
                type="button"
                onClick={() => setChannelFilter('All')}
                className="inline-flex items-center gap-1 font-mono bg-white border border-[#C6A66B]/50 px-2 py-0.5 rounded hover:bg-slate-50"
              >
                <span>Channel: {channelFilter}</span>
                <X className="w-3 h-3 text-slate-500" />
              </button>
            )}
            {selectedProductFilter !== 'All' && (
              <button
                type="button"
                onClick={() => setSelectedProductFilter('All')}
                className="inline-flex items-center gap-1 font-mono bg-white border border-[#C6A66B]/50 px-2 py-0.5 rounded hover:bg-slate-50"
              >
                <span>Product: {selectedProductFilter}</span>
                <X className="w-3 h-3 text-slate-500" />
              </button>
            )}
          </div>
          <button type="button" onClick={resetFilters} className="text-xs font-medium text-[#176B68] hover:underline">
            Clear Slice
          </button>
        </div>
      )}

      {/* AI Executive Brief Drawer (dynamically scoped to current filters) */}
      {aiBrief && (
        <div className="bg-[#F5F1E8] border border-[#C6A66B]/50 rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-[#C6A66B]/30">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#14263D]">
              <Bot className="w-4 h-4 text-[#176B68]" />
              <span>Business Executive Agent Briefing</span>
              {aiBriefScope && (
                <>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="font-normal text-slate-600">{aiBriefScope}</span>
                </>
              )}
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={generateExecutiveBrief}
                disabled={aiLoading}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#176B68] hover:underline"
              >
                <RefreshCw className={`w-3 h-3 ${aiLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => setAiBrief(null)}
                className="text-xs font-medium text-slate-600 hover:text-[#14263D]"
              >
                Dismiss
              </button>
            </div>
          </div>
          <div className="text-sm text-[#14263D] whitespace-pre-wrap leading-relaxed">{aiBrief}</div>
        </div>
      )}

      {/* FOCAL ANCHOR: Financial Command Strip (Left 8) + Governance Queue (Right 4) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Hero Financial Summary Surface */}
        <div className="lg:col-span-8 bg-[#14263D] text-white rounded-lg p-6 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
            <div>
              <div className="text-xs text-[#C6A66B] font-medium">
                Financial Position · {channelFilter === 'All' ? 'All Channels' : channelFilter}
              </div>
              <div className="text-sm text-[#F5F1E8]/80 mt-0.5">
                {kpis.usingOrdersFallback
                  ? 'Derived live from filtered UK orders (no matching ledger income in scope)'
                  : 'Consolidated GBP performance across Operating Ledger & UK Orders'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C6A66B] hover:text-white transition-colors whitespace-nowrap"
            >
              <span>Open Finance &amp; P&amp;L</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 py-6">
            <div>
              <div className="text-xs text-[#F5F1E8]/70">Total Revenue</div>
              <div className="text-2xl sm:text-3xl font-semibold text-white mt-1.5 font-mono tabular-nums tracking-tight">
                {formatGBP(kpis.totalRevenue)}
              </div>
              <div
                className={`text-[11px] mt-1 font-mono tabular-nums ${
                  revDelta.tone === 'positive'
                    ? 'text-[#C6A66B]'
                    : revDelta.tone === 'negative'
                      ? 'text-rose-300'
                      : 'text-[#F5F1E8]/60'
                }`}
              >
                {revDelta.text}
              </div>
            </div>

            <div>
              <div className="text-xs text-[#F5F1E8]/70">Net Profit</div>
              <div
                className={`text-2xl sm:text-3xl font-semibold mt-1.5 font-mono tabular-nums tracking-tight ${
                  kpis.netProfit >= 0 ? 'text-[#C6A66B]' : 'text-rose-300'
                }`}
              >
                {formatGBP(kpis.netProfit)}
              </div>
              <div className="text-[11px] text-[#F5F1E8]/70 mt-1 font-mono tabular-nums">
                {kpis.netMarginPct.toFixed(1)}% margin · {profitDelta.text}
              </div>
            </div>

            <div>
              <div className="text-xs text-[#F5F1E8]/70">Gross Profit</div>
              <div className="text-2xl sm:text-3xl font-semibold text-white mt-1.5 font-mono tabular-nums tracking-tight">
                {formatGBP(kpis.grossProfit)}
              </div>
              <div className="text-[11px] text-[#F5F1E8]/60 mt-1 font-mono tabular-nums">
                {kpis.grossMarginPct.toFixed(1)}% after COGS
              </div>
            </div>

            <div>
              <div className="text-xs text-[#F5F1E8]/70">Total Expenses</div>
              <div className="text-2xl sm:text-3xl font-semibold text-[#F5F1E8] mt-1.5 font-mono tabular-nums tracking-tight">
                {formatGBP(kpis.totalExpenses)}
              </div>
              <div className="text-[11px] text-[#F5F1E8]/60 mt-1 font-mono tabular-nums">
                Includes {formatGBP(kpis.orderVat)} order VAT
              </div>
            </div>
          </div>

          {/* Interactive 90-Day UK Launch Readiness Bar */}
          <div className="pt-4 border-t border-white/10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-[#F5F1E8]/90 font-medium truncate">
                    {launchProjectRecord?.title || 'INHIRE PRODUCTS – UK E-commerce Launch 2026–2027'}
                  </span>
                  <span className="font-mono text-[#C6A66B] tabular-nums ml-2 shrink-0">
                    {computedLaunchProgress}%
                  </span>
                </div>
                <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#C6A66B] rounded-full transition-all duration-200"
                    style={{ width: `${Math.min(100, Math.max(0, computedLaunchProgress))}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {launchProject?.milestones && launchProject.milestones.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setMilestonesExpanded((v) => !v)}
                    className="text-xs text-[#C6A66B] hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <span>{milestonesExpanded ? 'Hide Milestones' : 'Update Milestones'}</span>
                    {milestonesExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('team-tasks')}
                  className="text-xs text-[#F5F1E8]/80 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <span>Project Board</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>

            {milestonesExpanded && launchProject?.milestones && (
              <div className="mt-4 pt-4 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {launchProject.milestones.map((m) => (
                  <div key={m.id} className="bg-white/5 border border-white/10 rounded-md p-3">
                    <div className="flex items-center justify-between text-[11px] text-[#C6A66B]">
                      <span>{m.windowLabel}</span>
                      <span className="font-mono tabular-nums">{m.progressPct}%</span>
                    </div>
                    <div className="text-xs font-medium text-white mt-0.5 truncate">{m.name}</div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={m.progressPct}
                      aria-label={`Update ${m.name} progress`}
                      onChange={(e) => void handleMilestoneProgressChange(m.id, Number(e.target.value))}
                      className="w-full mt-2 accent-[#C6A66B] cursor-pointer"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Governance & Live Action Queue */}
        <div className="lg:col-span-4 bg-white border border-[#E5E8EE] rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E5E8EE]">
              <h2 className="text-sm font-semibold text-[#14263D]">Executive Attention Queue</h2>
              <button
                type="button"
                onClick={() => setQueueModalOpen(true)}
                className="text-xs font-mono text-[#176B68] hover:underline tabular-nums whitespace-nowrap"
              >
                {unreadNotifs.length} unread · Triage
              </button>
            </div>

            <div className="divide-y divide-[#E5E8EE] text-xs mt-1">
              <button
                type="button"
                onClick={() => (pendingApprovals.length > 0 ? setQueueModalOpen(true) : onNavigate('approvals'))}
                className="w-full py-3 flex items-center justify-between gap-2 text-left hover:bg-[#F7F8FA] transition-colors px-1 rounded"
              >
                <div>
                  <div className="font-medium text-[#14263D]">Management Approvals</div>
                  <div className="text-slate-500">
                    {pendingApprovals.length > 0 ? 'Click to review & decide inline' : 'Products, POs & artwork sign-off'}
                  </div>
                </div>
                <span className="font-mono font-semibold text-sm text-[#14263D] tabular-nums">
                  {pendingApprovals.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="w-full py-3 flex items-center justify-between gap-2 text-left hover:bg-[#F7F8FA] transition-colors px-1 rounded"
              >
                <div>
                  <div className="font-medium text-[#14263D]">Stock Reorder Alerts</div>
                  <div className="text-slate-500">SKUs at or below safety stock</div>
                </div>
                <span
                  className={`font-mono font-semibold text-sm tabular-nums ${
                    lowStockAlerts.length > 0 ? 'text-amber-700' : 'text-[#176B68]'
                  }`}
                >
                  {lowStockAlerts.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('compliance')}
                className="w-full py-3 flex items-center justify-between gap-2 text-left hover:bg-[#F7F8FA] transition-colors px-1 rounded"
              >
                <div>
                  <div className="font-medium text-[#14263D]">UK Compliance Sign-Offs</div>
                  <div className="text-slate-500">Mandatory human regulatory gates</div>
                </div>
                <span
                  className={`font-mono font-semibold text-sm tabular-nums ${
                    unapprovedCompliance.length > 0 ? 'text-amber-700' : 'text-[#176B68]'
                  }`}
                >
                  {unapprovedCompliance.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('team-tasks')}
                className="w-full py-3 flex items-center justify-between gap-2 text-left hover:bg-[#F7F8FA] transition-colors px-1 rounded"
              >
                <div>
                  <div className="font-medium text-[#14263D]">Open Operational Tasks</div>
                  <div className="text-slate-500">Across 12 departments</div>
                </div>
                <span className="font-mono font-semibold text-sm text-[#14263D] tabular-nums">
                  {openTasks.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById('social-task-tracker');
                  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="w-full py-3 flex items-center justify-between gap-2 text-left hover:bg-[#F7F8FA] transition-colors px-1 rounded"
              >
                <div>
                  <div className="font-medium text-[#14263D]">Social Posts &amp; Reels</div>
                  <div className="text-slate-500">
                    {socialPostsStats.posts} Posts · {socialPostsStats.reels} Reels ({socialPostsStats.published} Pub)
                  </div>
                </div>
                <span className="font-mono font-semibold text-sm text-[#176B68] tabular-nums">
                  {socialPostsStats.total}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById('daily-standup');
                  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="w-full py-3 flex items-center justify-between gap-2 text-left hover:bg-[#F7F8FA] transition-colors px-1 rounded"
              >
                <div>
                  <div className="font-medium text-[#14263D]">Daily Standup Check-ins</div>
                  <div className="text-slate-500">
                    {todayStandupSummary.blockers > 0
                      ? `${todayStandupSummary.blockers} blocker / risk flagged today`
                      : 'Yesterday & today team alignment'}
                  </div>
                </div>
                <span
                  className={`font-mono font-semibold text-sm tabular-nums ${
                    todayStandupSummary.blockers > 0 ? 'text-amber-700' : 'text-[#176B68]'
                  }`}
                >
                  {todayStandupSummary.checkedIn}/{todayStandupSummary.totalTeam}
                </span>
              </button>
            </div>
          </div>

          <div className="pt-3 mt-2 border-t border-[#E5E8EE] flex items-center justify-between text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#176B68]" />
              <span>Human sign-off active</span>
            </span>
            <span className="font-mono tabular-nums">{researchAwaitingApproval.length} in R&amp;D queue</span>
          </div>
        </div>
      </div>

      {/* Unified 8-Cell Commerce & Growth Telemetry Strip */}
      <div className="bg-white border border-[#E5E8EE] rounded-lg overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y divide-[#E5E8EE]">
          {secondaryTelemetry.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.target)}
              className="p-4 sm:p-5 text-left hover:bg-[#F5F1E8]/40 transition-colors group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">{item.label}</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#176B68] transition-colors shrink-0" />
              </div>
              <div className="text-xl font-semibold text-[#14263D] mt-1.5 font-mono tabular-nums">
                {item.value}
              </div>
              <div className="text-[11px] text-slate-500 mt-1 truncate font-mono tabular-nums">{item.sub}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Primary Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white border border-[#E5E8EE] rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#14263D]">Revenue, Expenses &amp; Net Profit</h2>
              <p className="text-xs text-slate-500">
                Source: {financialChartSource} · {chartGranularity === 'monthly' ? 'Monthly' : 'Daily'} aggregation
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-0.5 bg-[#F7F8FA] border border-[#E5E8EE] rounded text-[11px]">
                <button
                  type="button"
                  onClick={() => setChartGranularity('monthly')}
                  className={`px-2 py-1 rounded font-medium ${
                    chartGranularity === 'monthly' ? 'bg-white text-[#14263D] shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setChartGranularity('daily')}
                  className={`px-2 py-1 rounded font-medium ${
                    chartGranularity === 'daily' ? 'bg-white text-[#14263D] shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Daily
                </button>
              </div>
              <div className="inline-flex p-0.5 bg-[#F7F8FA] border border-[#E5E8EE] rounded text-[11px]">
                <button
                  type="button"
                  onClick={() => setChartStyle('bar')}
                  className={`px-2 py-1 rounded font-medium ${
                    chartStyle === 'bar' ? 'bg-white text-[#14263D] shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Bars
                </button>
                <button
                  type="button"
                  onClick={() => setChartStyle('area')}
                  className={`px-2 py-1 rounded font-medium ${
                    chartStyle === 'area' ? 'bg-white text-[#14263D] shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Trend
                </button>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="text-xs font-medium text-[#176B68] hover:underline whitespace-nowrap ml-1"
              >
                Ledger
              </button>
            </div>
          </div>
          <div className="h-68">
            {financialChartData.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center gap-3">
                <p className="text-xs text-slate-500">
                  No financial entries or orders match the selected filters.
                </p>
                <button
                  type="button"
                  onClick={() => openQuickModal('transaction')}
                  className="px-3.5 py-2 text-xs font-medium bg-[#14263D] text-white rounded-md"
                >
                  Log Financial Entry Now
                </button>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                {chartStyle === 'bar' ? (
                  <BarChart data={financialChartData} barGap={6}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E8EE" vertical={false} />
                    <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v: number) => `£${v}`}
                    />
                    <Tooltip
                      formatter={(val: unknown) => formatGBP(Number(val))}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E5E8EE',
                        borderRadius: '6px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="revenue" name="Revenue" fill="#14263D" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="expenses" name="Expenses" fill="#C6A66B" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="profit" name="Net Profit" fill="#176B68" radius={[3, 3, 0, 0]} />
                  </BarChart>
                ) : (
                  <AreaChart data={financialChartData}>
                    <defs>
                      <linearGradient id="inhireRevGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#14263D" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#14263D" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="inhireProfitGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#176B68" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#176B68" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E8EE" vertical={false} />
                    <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v: number) => `£${v}`}
                    />
                    <Tooltip
                      formatter={(val: unknown) => formatGBP(Number(val))}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E5E8EE',
                        borderRadius: '6px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Area type="monotone" dataKey="revenue" name="Revenue" stroke="#14263D" strokeWidth={2} fill="url(#inhireRevGrad)" />
                    <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#C6A66B" strokeWidth={2} fillOpacity={0} />
                    <Area type="monotone" dataKey="profit" name="Net Profit" stroke="#176B68" strokeWidth={2} fill="url(#inhireProfitGrad)" />
                  </AreaChart>
                )}
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Interactive Channel Mix Pie (Click slice to filter entire dashboard) */}
        <div className="lg:col-span-4 bg-white border border-[#E5E8EE] rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#14263D]">Channel Revenue Mix</h2>
              <p className="text-xs text-slate-500">Click any slice to filter dashboard</p>
            </div>
            {channelFilter !== 'All' ? (
              <button
                type="button"
                onClick={() => setChannelFilter('All')}
                className="text-xs font-medium text-[#176B68] hover:underline whitespace-nowrap"
              >
                All Channels
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('orders')}
                className="text-xs font-medium text-[#176B68] hover:underline whitespace-nowrap"
              >
                Orders
              </button>
            )}
          </div>
          <div className="h-64 flex-1">
            {channelComparison.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center gap-3">
                <p className="text-xs text-slate-500">No orders recorded in selected date window.</p>
                <button
                  type="button"
                  onClick={() => openQuickModal('order')}
                  className="px-3.5 py-2 text-xs font-medium border border-[#E5E8EE] text-[#14263D] rounded-md hover:bg-[#F7F8FA]"
                >
                  Log First Order
                </button>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={channelComparison}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="46%"
                    innerRadius={50}
                    outerRadius={78}
                    paddingAngle={3}
                    onClick={(entry: { name?: string }) => {
                      if (!entry?.name) return;
                      setChannelFilter((prev) => (prev === entry.name ? 'All' : entry.name!));
                    }}
                    className="cursor-pointer"
                  >
                    {channelComparison.map((entry, i) => {
                      const dimmed = channelFilter !== 'All' && entry.name !== channelFilter;
                      return (
                        <Cell
                          key={entry.name}
                          fill={CHANNEL_COLORS[i % CHANNEL_COLORS.length]}
                          fillOpacity={dimmed ? 0.25 : 1}
                        />
                      );
                    })}
                  </Pie>
                  <Tooltip
                    formatter={(val: unknown) => formatGBP(Number(val))}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E5E8EE',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Secondary Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#E5E8EE] rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#14263D]">
                {productMetric === 'revenue' ? 'Sales by Product (GBP)' : 'Units Sold by Product'}
              </h2>
              <p className="text-xs text-slate-500">Click any bar to slice dashboard by SKU</p>
            </div>
            <div className="inline-flex p-0.5 bg-[#F7F8FA] border border-[#E5E8EE] rounded text-[11px]">
              <button
                type="button"
                onClick={() => setProductMetric('revenue')}
                className={`px-2 py-1 rounded font-medium ${
                  productMetric === 'revenue' ? 'bg-white text-[#14263D] shadow-xs' : 'text-slate-500'
                }`}
              >
                Revenue (£)
              </button>
              <button
                type="button"
                onClick={() => setProductMetric('units')}
                className={`px-2 py-1 rounded font-medium ${
                  productMetric === 'units' ? 'bg-white text-[#14263D] shadow-xs' : 'text-slate-500'
                }`}
              >
                Units
              </button>
            </div>
          </div>
          <div className="h-56">
            {salesByProduct.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No product sales in selected range.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={salesByProduct} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E8EE" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => (productMetric === 'revenue' ? `£${v}` : `${v}`)}
                  />
                  <YAxis
                    dataKey="product"
                    type="category"
                    width={150}
                    tick={{ fontSize: 11, fill: '#14263D' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: unknown) =>
                      productMetric === 'revenue' ? formatGBP(Number(val)) : `${formatNumber(Number(val))} units`
                    }
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E5E8EE',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey={productMetric}
                    name={productMetric === 'revenue' ? 'Revenue' : 'Units'}
                    radius={[0, 3, 3, 0]}
                    className="cursor-pointer"
                    onClick={(_barData, index) => {
                      const item = salesByProduct[index];
                      if (!item?.product) return;
                      setSelectedProductFilter((prev) => (prev === item.product ? 'All' : item.product));
                    }}
                  >
                    {salesByProduct.map((entry) => (
                      <Cell
                        key={entry.product}
                        fill={
                          selectedProductFilter === 'All' || selectedProductFilter === entry.product
                            ? '#176B68'
                            : '#CBD5E1'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white border border-[#E5E8EE] rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#14263D]">Product Research Opportunity Pipeline</h2>
              <p className="text-xs text-slate-500">Live UK shortlist evaluation ({researchChartData.length} products)</p>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Filter research status"
                value={researchStatusFilter}
                onChange={(e) => setResearchStatusFilter(e.target.value)}
                className="text-[11px] border border-[#E5E8EE] rounded px-2 py-1 bg-[#F7F8FA] text-[#14263D]"
              >
                {researchStatuses.map((st) => (
                  <option key={st} value={st}>
                    {st === 'All' ? 'All Stages' : st}
                  </option>
                ))}
              </select>
              <div className="inline-flex p-0.5 bg-[#F7F8FA] border border-[#E5E8EE] rounded text-[11px]">
                <button
                  type="button"
                  onClick={() => setResearchSort('score')}
                  className={`px-2 py-1 rounded font-medium ${
                    researchSort === 'score' ? 'bg-white text-[#14263D] shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Score
                </button>
                <button
                  type="button"
                  onClick={() => setResearchSort('demand')}
                  className={`px-2 py-1 rounded font-medium ${
                    researchSort === 'demand' ? 'bg-white text-[#14263D] shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Demand
                </button>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('product-research')}
                className="text-xs font-medium text-[#176B68] hover:underline whitespace-nowrap"
              >
                Scorecard
              </button>
            </div>
          </div>
          <div className="h-56">
            {researchChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No product research opportunities match this filter.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={researchChartData}>
                  <defs>
                    <linearGradient id="inhireScoreGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#C6A66B" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#C6A66B" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E8EE" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis
                    domain={researchSort === 'score' ? [0, 100] : [0, 'auto']}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: unknown) =>
                      researchSort === 'score' ? `${val}/100` : `${formatNumber(Number(val))} est./mo`
                    }
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E5E8EE',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey={researchSort === 'score' ? 'score' : 'estDemand'}
                    name={researchSort === 'score' ? 'Opportunity Score' : 'Est. Monthly Sales'}
                    stroke="#14263D"
                    strokeWidth={2}
                    fill="url(#inhireScoreGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Daily Standup & Business-Wide Alignment */}
      <DailyStandupSection />

      {/* Asana-Style Social Media Posts & Reels Task Tracker */}
      <div id="social-task-tracker">
        <SocialTaskTracker
          dateStart={dateBounds.start}
          dateEnd={dateBounds.end}
          filterByDate={preset !== 'All Time'}
          liveOnly={liveOnly}
          onOpenStudio={() => onNavigate('social')}
        />
      </div>

      {/* Live Operational Widgets Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Recent Orders with Live Status Filter & Click-to-Inspect Margin */}
        <div className="bg-white border border-[#E5E8EE] rounded-lg p-5">
          <div className="flex items-center justify-between pb-3 border-b border-[#E5E8EE] gap-2">
            <h3 className="text-sm font-semibold text-[#14263D]">Recent Orders</h3>
            <div className="flex items-center gap-2">
              <select
                aria-label="Filter recent order status"
                value={orderStatusFilter}
                onChange={(e) => setOrderStatusFilter(e.target.value)}
                className="text-[11px] border border-[#E5E8EE] rounded px-1.5 py-0.5 bg-[#F7F8FA] text-[#14263D]"
              >
                <option value="All">All</option>
                <option value="Paid">Paid</option>
                <option value="Pending">Pending</option>
                <option value="Refunded">Refunded</option>
              </select>
              <button
                type="button"
                onClick={() => onNavigate('orders')}
                className="text-xs text-[#176B68] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                View all <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
          {displayedRecentOrders.length === 0 ? (
            <div className="py-6 text-center space-y-2">
              <p className="text-xs text-slate-400">No orders match this filter.</p>
              <button
                type="button"
                onClick={() => openQuickModal('order')}
                className="text-xs font-medium text-[#176B68] hover:underline"
              >
                + Log Order
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E5E8EE]">
              {displayedRecentOrders.slice(0, 5).map((o) => {
                const p = o.payload as OrderPayload;
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setSelectedOrder(o as WorkspaceRecord<OrderPayload>)}
                    className="w-full py-2.5 flex items-center justify-between gap-2 text-xs text-left hover:bg-[#F7F8FA] px-1 rounded transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#14263D] truncate">{p.orderRef}</div>
                      <div className="text-slate-500 truncate">
                        {p.channel} · {formatUKDate(p.orderDate)} · {p.paymentStatus}
                      </div>
                    </div>
                    <div className="text-right tabular-nums font-mono shrink-0">
                      <div className="font-medium text-[#14263D]">{formatGBP(p.grossAmountGbp)}</div>
                      <div className="text-[11px] text-[#176B68]">Net {formatGBP(p.netProfitGbp)}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Low Stock & Procurement Pipeline */}
        <div className="bg-white border border-[#E5E8EE] rounded-lg p-5">
          <div className="flex items-center justify-between pb-3 border-b border-[#E5E8EE]">
            <h3 className="text-sm font-semibold text-[#14263D]">Inventory &amp; Procurement</h3>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs text-[#176B68] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              Manage <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="divide-y divide-[#E5E8EE] text-xs">
            {lowStockAlerts.length === 0 ? (
              <div className="py-4 text-slate-500">All tracked SKUs are above safety stock thresholds.</div>
            ) : (
              lowStockAlerts.slice(0, 3).map(({ inv, p, calc }) => (
                <div key={inv.id} className="py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#14263D] truncate">{inv.title}</span>
                    <StatusText status={calc.status} />
                  </div>
                  <div className="text-slate-500 mt-0.5 tabular-nums font-mono">
                    Available: {p.availableStock} · Suggested Reorder: {calc.reorderQuantity} units
                  </div>
                </div>
              ))
            )}
            <button
              type="button"
              onClick={() => onNavigate('purchase-orders')}
              className="w-full py-2.5 flex items-center justify-between text-slate-600 hover:text-[#14263D]"
            >
              <span>Active Purchase Orders</span>
              <span className="font-mono font-semibold tabular-nums text-[#14263D]">{upcomingPOs.length}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('suppliers')}
              className="w-full py-2.5 flex items-center justify-between text-slate-600 hover:text-[#14263D]"
            >
              <span>Open Supplier Quotations</span>
              <span className="font-mono font-semibold tabular-nums text-[#14263D]">{pendingQuotes.length}</span>
            </button>
          </div>
        </div>

        {/* Upcoming Task Deadlines with Interactive One-Click Completion */}
        <div className="bg-white border border-[#E5E8EE] rounded-lg p-5">
          <div className="flex items-center justify-between pb-3 border-b border-[#E5E8EE] gap-2">
            <h3 className="text-sm font-semibold text-[#14263D]">Upcoming Task Deadlines</h3>
            <div className="flex items-center gap-2">
              <select
                aria-label="Filter upcoming tasks"
                value={taskFilter}
                onChange={(e) => setTaskFilter(e.target.value as TaskQuickFilter)}
                className="text-[11px] border border-[#E5E8EE] rounded px-1.5 py-0.5 bg-[#F7F8FA] text-[#14263D]"
              >
                <option value="all">All Open</option>
                <option value="mine">My Tasks</option>
                <option value="due7">Due 7d</option>
                <option value="overdue">Overdue</option>
              </select>
              <button
                type="button"
                onClick={() => openQuickModal('task')}
                className="text-xs font-medium text-[#14263D] hover:text-[#176B68] inline-flex items-center gap-0.5 whitespace-nowrap"
              >
                <Plus className="w-3 h-3" />
                <span>Task</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('team-tasks')}
                className="text-xs text-[#176B68] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                Board <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
          {dashboardTaskError && (
            <div className="mt-2.5 p-2 rounded bg-amber-50 border border-amber-300 text-[11px] text-amber-900 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="w-3 h-3 shrink-0" />
                <span>{dashboardTaskError}</span>
              </span>
              <button
                type="button"
                onClick={() => setDashboardTaskError(null)}
                className="font-medium hover:underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}
          {displayedTasks.length === 0 ? (
            <div className="py-6 text-center space-y-2">
              <p className="text-xs text-slate-400">No tasks match this deadline filter.</p>
              <button
                type="button"
                onClick={() => openQuickModal('task')}
                className="text-xs font-medium text-[#176B68] hover:underline"
              >
                + Assign Task
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E5E8EE] text-xs">
              {displayedTasks.slice(0, 5).map((t) => {
                const tp = t.payload as TaskPayload;
                const isOverdue = Boolean(tp.deadline) && tp.deadline < toIsoDate(new Date());
                const isBlocked = isTaskStartBlocked(t, records.tasks, (item) => item.status);
                return (
                  <div key={t.id} className="py-2.5 flex items-center justify-between gap-2.5">
                    <button
                      type="button"
                      onClick={() => void handleToggleTaskComplete(t as WorkspaceRecord<TaskPayload>)}
                      title={isBlocked ? 'Blocked by incomplete predecessor task' : 'Mark task completed'}
                      aria-label={`Complete ${t.title}`}
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                        isBlocked
                          ? 'border-amber-400 bg-amber-50 text-amber-700'
                          : 'border-slate-300 hover:border-[#176B68] text-transparent hover:text-[#176B68]'
                      }`}
                    >
                      {isBlocked ? <Lock className="w-2.5 h-2.5" /> : <Check className="w-3 h-3" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-[#14263D] truncate">{t.title}</div>
                      <div className="text-slate-500 truncate">
                        {tp.department} · {tp.assignedTo}
                        {isBlocked ? ' · Blocked by predecessor' : ''}
                      </div>
                    </div>
                    <span
                      className={`tabular-nums font-mono text-[11px] shrink-0 ${
                        isOverdue ? 'text-rose-700 font-semibold' : 'text-slate-600'
                      }`}
                    >
                      {formatUKDate(tp.deadline)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Quick Log Modal (Order / Financial Transaction / Team Task) */}
      <Modal
        isOpen={quickModalOpen}
        onClose={() => setQuickModalOpen(false)}
        title="Quick Log Live Workspace Record"
        subtitle="Writes directly to Firestore and updates Executive KPIs in real time"
        maxWidth="lg"
      >
        <div className="flex gap-2 mb-5 pb-3 border-b border-[#E5E8EE]">
          {(
            [
              ...(canAccessModule('orders') ? ([['order', 'Log Order']] as const) : []),
              ...(canAccessModule('finance') ? ([['transaction', 'Post Ledger Entry']] as const) : []),
              ['task', effectiveRole === 'Super Admin' || effectiveRole === 'Business Manager' ? 'Assign Team Task' : 'Add My Task'] as const,
            ]
          ).map(([tabKey, label]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => {
                setQuickTab(tabKey);
                setQuickError(null);
              }}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                quickTab === tabKey ? 'bg-[#14263D] text-white' : 'bg-[#F7F8FA] text-slate-600 hover:text-[#14263D]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {quickError && (
          <div className="mb-4 p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {quickError}
          </div>
        )}

        <form onSubmit={handleQuickEntrySubmit} className="space-y-4">
          {quickTab === 'order' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Order Ref *</label>
                <input
                  required
                  value={orderForm.orderRef}
                  onChange={(e) => setOrderForm({ ...orderForm, orderRef: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Sales Channel</label>
                <select
                  value={orderForm.channel}
                  onChange={(e) => setOrderForm({ ...orderForm, channel: e.target.value as OrderPayload['channel'] })}
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
                >
                  <option value="Amazon UK FBA">Amazon UK FBA</option>
                  <option value="Shopify UK">Shopify UK</option>
                  <option value="TikTok Shop">TikTok Shop</option>
                </select>
              </div>
              {liveProductCatalog.length > 0 && (
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">Select Live Product SKU</label>
                  <select
                    value={
                      liveProductCatalog.some((c) => c.sku === orderForm.sku) ? orderForm.sku : '__custom__'
                    }
                    onChange={(e) => {
                      const picked = liveProductCatalog.find((c) => c.sku === e.target.value);
                      if (!picked) return;
                      const qty = Math.max(1, Number(orderForm.quantity || 1));
                      setOrderForm((prev) => ({
                        ...prev,
                        sku: picked.sku,
                        productName: picked.productName,
                        grossAmountGbp: picked.priceGbp > 0 ? Number((picked.priceGbp * qty).toFixed(2)) : prev.grossAmountGbp,
                        cogsGbp: picked.unitCostGbp > 0 ? Number((picked.unitCostGbp * qty).toFixed(2)) : prev.cogsGbp,
                      }));
                    }}
                    className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md bg-white text-[#14263D]"
                  >
                    <option value="__custom__">Custom Product / Manual Entry</option>
                    {liveProductCatalog.map((item) => (
                      <option key={item.sku} value={item.sku}>
                        {item.sku} — {item.productName}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">Product Name *</label>
                <input
                  required
                  value={orderForm.productName}
                  onChange={(e) => setOrderForm({ ...orderForm, productName: e.target.value })}
                  placeholder="Enter SKU product title..."
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Customer Name</label>
                <input
                  value={orderForm.customerName}
                  onChange={(e) => setOrderForm({ ...orderForm, customerName: e.target.value })}
                  placeholder="e.g. Oliver Hughes"
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Quantity</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={orderForm.quantity}
                  onChange={(e) => setOrderForm({ ...orderForm, quantity: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Gross Amount (£)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={orderForm.grossAmountGbp}
                  onChange={(e) => setOrderForm({ ...orderForm, grossAmountGbp: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">COGS (£)</label>
                <input
                  type="number"
                  step="0.01"
                  value={orderForm.cogsGbp}
                  onChange={(e) => setOrderForm({ ...orderForm, cogsGbp: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Order Date</label>
                <input
                  type="date"
                  value={orderForm.orderDate}
                  onChange={(e) => setOrderForm({ ...orderForm, orderDate: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md font-mono"
                />
              </div>
            </div>
          )}

          {quickTab === 'transaction' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Description *</label>
                <input
                  required
                  value={txForm.description}
                  onChange={(e) => setTxForm({ ...txForm, description: e.target.value })}
                  placeholder="e.g. Amazon UK Settlement Batch"
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Type</label>
                <select
                  value={txForm.type}
                  onChange={(e) => setTxForm({ ...txForm, type: e.target.value as 'Income' | 'Expense' })}
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
                >
                  <option value="Income">Income</option>
                  <option value="Expense">Expense</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={txForm.category}
                  onChange={(e) =>
                    setTxForm({ ...txForm, category: e.target.value as FinancialTxPayload['category'] })
                  }
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
                >
                  <option value="Sales Revenue">Sales Revenue</option>
                  <option value="Product Manufacturing">Product Manufacturing</option>
                  <option value="Packaging">Packaging</option>
                  <option value="Advertising">Advertising</option>
                  <option value="Amazon Fees">Amazon Fees</option>
                  <option value="FBA Fees">FBA Fees</option>
                  <option value="Shipping">Shipping</option>
                  <option value="Software Subscriptions">Software Subscriptions</option>
                  <option value="Other Expenses">Other Expenses</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Channel</label>
                <select
                  value={txForm.channel}
                  onChange={(e) => setTxForm({ ...txForm, channel: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
                >
                  <option value="Amazon UK FBA">Amazon UK FBA</option>
                  <option value="Shopify UK">Shopify UK</option>
                  <option value="TikTok Shop">TikTok Shop</option>
                  <option value="Operations">Operations</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Amount (£)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={txForm.amountGbp}
                  onChange={(e) => setTxForm({ ...txForm, amountGbp: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Date</label>
                <input
                  type="date"
                  value={txForm.txDate}
                  onChange={(e) => setTxForm({ ...txForm, txDate: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">UK VAT Treatment</label>
                <select
                  value={txForm.vatTreatment}
                  onChange={(e) =>
                    setTxForm({ ...txForm, vatTreatment: e.target.value as FinancialTxPayload['vatTreatment'] })
                  }
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
                >
                  <option value="Standard 20%">Standard 20%</option>
                  <option value="Zero-Rated 0%">Zero-Rated 0%</option>
                  <option value="Exempt">Exempt</option>
                </select>
              </div>
            </div>
          )}

          {quickTab === 'task' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Task Title *</label>
                <input
                  required
                  value={taskForm.title}
                  onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                  placeholder="e.g. Confirm UK NRV panel review for Magnesium Gummies"
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Department</label>
                <select
                  value={taskForm.department}
                  onChange={(e) => setTaskForm({ ...taskForm, department: e.target.value as DepartmentName })}
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-medium text-slate-700">Assigned Team Member</label>
                  {profile?.fullName && (
                    <button
                      type="button"
                      onClick={() =>
                        setTaskForm((prev) => ({
                          ...prev,
                          assignedTo: profile.fullName,
                          assignedToUid: profile.uid,
                          assignedToRole: profile.role,
                          department: (DEPARTMENTS as string[]).includes(profile.department)
                            ? profile.department
                            : prev.department,
                        }))
                      }
                      className="text-[11px] font-medium text-[#176B68] hover:underline"
                    >
                      Myself
                    </button>
                  )}
                </div>
                <select
                  value={taskForm.assignedTo}
                  onChange={(e) => {
                    const chosen = teamRoster.find((m) => m.name === e.target.value);
                    setTaskForm((prev) => ({
                      ...prev,
                      assignedTo: e.target.value,
                      assignedToUid: chosen?.uid,
                      assignedToRole: chosen?.role,
                      department:
                        chosen && (DEPARTMENTS as string[]).includes(String(chosen.department))
                          ? (chosen.department as DepartmentName)
                          : prev.department,
                    }));
                  }}
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md bg-white text-[#14263D]"
                >
                  {teamRoster.map((m) => (
                    <option key={m.uid || m.name} value={m.name}>
                      {m.name} — {m.role} ({m.department})
                    </option>
                  ))}
                  {!teamRoster.some((m) => m.name === taskForm.assignedTo) && taskForm.assignedTo && (
                    <option value={taskForm.assignedTo}>{taskForm.assignedTo}</option>
                  )}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Priority</label>
                <select
                  value={taskForm.priority}
                  onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value as TaskPayload['priority'] })}
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Critical">Critical</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Deadline</label>
                <input
                  type="date"
                  value={taskForm.deadline}
                  onChange={(e) => setTaskForm({ ...taskForm, deadline: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md font-mono"
                />
              </div>
              {records.projects.length > 0 && (
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">Project</label>
                  <select
                    value={taskForm.projectId || records.projects[0]?.id || ''}
                    onChange={(e) => setTaskForm({ ...taskForm, projectId: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md bg-white text-[#14263D]"
                  >
                    {records.projects.map((proj) => (
                      <option key={proj.id} value={proj.id}>
                        {proj.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Task Brief / Notes</label>
                <textarea
                  rows={2}
                  value={taskForm.description}
                  onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                  placeholder="Optional instructions or deliverables..."
                  className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button
              type="button"
              onClick={() => setQuickModalOpen(false)}
              className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={quickSaving}
              className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md font-medium disabled:opacity-60"
            >
              {quickSaving ? 'Saving...' : 'Save Record'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Order Margin Breakdown Inspector Modal */}
      <Modal
        isOpen={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        title={selectedOrder ? `Order ${selectedOrder.payload.orderRef}` : 'Order Details'}
        subtitle={
          selectedOrder
            ? `${selectedOrder.payload.channel} · ${formatUKDate(selectedOrder.payload.orderDate)}`
            : undefined
        }
        maxWidth="md"
      >
        {selectedOrder && (
          <div className="space-y-4 text-xs">
            <div className="flex justify-between py-2 border-b border-[#E5E8EE]">
              <span className="text-slate-500">Product &amp; SKU</span>
              <span className="font-medium text-[#14263D] text-right">
                {selectedOrder.payload.productName} ({selectedOrder.payload.sku})
              </span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#E5E8EE]">
              <span className="text-slate-500">Customer &amp; Quantity</span>
              <span className="font-medium text-[#14263D]">
                {selectedOrder.payload.customerName} · {selectedOrder.payload.quantity} units
              </span>
            </div>
            <div className="space-y-2 py-2 border-b border-[#E5E8EE] font-mono tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-600 font-sans">Gross Amount</span>
                <span>{formatGBP(selectedOrder.payload.grossAmountGbp)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600 font-sans">UK VAT</span>
                <span>−{formatGBP(selectedOrder.payload.vatAmountGbp)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600 font-sans">Platform &amp; Fulfilment Fees</span>
                <span>
                  −{formatGBP(Number(selectedOrder.payload.platformFeeGbp || 0) + Number(selectedOrder.payload.fulfilmentFeeGbp || 0))}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600 font-sans">COGS</span>
                <span>−{formatGBP(selectedOrder.payload.cogsGbp)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#E5E8EE] font-semibold text-[#176B68] text-sm">
                <span className="font-sans">Net Profit</span>
                <span>{formatGBP(selectedOrder.payload.netProfitGbp)}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedOrder(null);
                  onNavigate('orders');
                }}
                className="px-3.5 py-2 bg-[#14263D] text-white rounded-md font-medium"
              >
                Open Orders Ledger
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Executive Queue Triage Modal (Approvals + Notifications) */}
      <Modal
        isOpen={queueModalOpen}
        onClose={() => setQueueModalOpen(false)}
        title="Executive Queue & Alert Triage"
        subtitle="Decide pending approvals or acknowledge unread workspace alerts"
        maxWidth="lg"
      >
        <div className="space-y-6">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-semibold text-[#14263D]">
                Pending Management Approvals ({pendingApprovals.length})
              </h4>
              {canAccessModule('approvals') && (
                <button
                  type="button"
                  onClick={() => {
                    setQueueModalOpen(false);
                    onNavigate('approvals');
                  }}
                  className="text-xs text-[#176B68] hover:underline"
                >
                  Open Full Inbox
                </button>
              )}
            </div>
            {pendingApprovals.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">No pending approvals.</p>
            ) : (
              <div className="divide-y divide-[#E5E8EE] border border-[#E5E8EE] rounded-md">
                {pendingApprovals.map((app) => (
                  <div key={app.id} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-[#14263D] truncate">{app.title}</div>
                      <div className="text-slate-500">
                        {app.department} · Requested by {app.requestedBy} ({app.previousStatus} → {app.requestedStatus})
                      </div>
                    </div>
                    {(effectiveRole === 'Super Admin' || effectiveRole === 'Business Manager') && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={approvalBusyId === app.id}
                          onClick={() => void handleQuickApprovalDecision(app.id, 'Approved')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#176B68] text-white rounded text-xs font-medium disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={approvalBusyId === app.id}
                          onClick={() => void handleQuickApprovalDecision(app.id, 'Rejected')}
                          className="px-2.5 py-1 border border-rose-200 text-rose-700 rounded text-xs font-medium hover:bg-rose-50 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h4 className="text-xs font-semibold text-[#14263D] mb-2">
              Unread Workspace Notifications ({unreadNotifs.length})
            </h4>
            {unreadNotifs.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">All workspace notifications have been read.</p>
            ) : (
              <div className="divide-y divide-[#E5E8EE] border border-[#E5E8EE] rounded-md max-h-60 overflow-y-auto">
                {unreadNotifs.map((n) => (
                  <div key={n.id} className="p-3 flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-[#14263D]">{n.title}</div>
                      <p className="text-slate-600 mt-0.5">{n.message}</p>
                      <span className="text-[11px] text-slate-400 font-mono">
                        {n.department} · {formatUKDateTime(n.createdAt)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void markNotificationRead(n.id)}
                      className="text-xs font-medium text-[#176B68] hover:underline whitespace-nowrap shrink-0"
                    >
                      Mark Read
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
