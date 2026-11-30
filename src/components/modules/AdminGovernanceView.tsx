import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  FileSpreadsheet,
  Lock,
  Plug,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { CreateTeamAccountModal } from '../CreateTeamAccountModal';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  DEPARTMENTS,
  DepartmentName,
  ModuleKey,
  ROLE_ALLOWED_MODULES,
  USER_ROLES,
  UserRole,
} from '../../types/erp';
import { exportToCSV, exportToPDF, formatGBP, formatNumber, formatUKDate, formatUKDateTime } from '../../lib/formatters';
import { calculateReorderQuantity } from '../../lib/scoring';
import { ModuleHeader } from '../ui/ModuleHeader';
import { DataTable, ColumnDef } from '../ui/DataTable';
import { StatusText } from '../ui/StatusText';
import { Modal } from '../ui/Modal';

// ============================================================================
// 1. REPORTS & BUSINESS INTELLIGENCE (17 Categories + Date Filter + CSV/PDF)
// ============================================================================
const REPORT_CATEGORIES = [
  'Sales Report',
  'Product Profitability Report',
  'Inventory Valuation & Ageing Report',
  'Low Stock & Reorder Report',
  'Supplier Performance Report',
  'Purchase Order Spend Report',
  'Amazon Performance Report',
  'Website & SEO Performance Report',
  'Marketing ROAS & ACoS Report',
  'Social Media Engagement Report',
  'Influencer ROI Report',
  'Customer Lifetime Value & Segmentation Report',
  'Monthly Profit & Loss Report',
  'Task & Department Performance Report',
  'Project Milestone Progress Report',
  'Compliance & Document Expiry Report',
  'Executive Summary Report',
] as const;

type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export function ReportsView() {
  const { records, customers, approvals } = useWorkspace();
  const [selectedReport, setSelectedReport] = useState<ReportCategory>('Executive Summary Report');
  const [dateWindow, setDateWindow] = useState<'all' | '7d' | '30d' | '90d' | 'year'>('all');

  const isWithinWindow = (dateStr?: string) => {
    if (dateWindow === 'all' || !dateStr) return true;
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return true;
    const now = new Date();
    const diffDays = (now.getTime() - d.getTime()) / 86_400_000;
    if (dateWindow === '7d') return diffDays <= 7;
    if (dateWindow === '30d') return diffDays <= 30;
    if (dateWindow === '90d') return diffDays <= 90;
    return d.getFullYear() === now.getFullYear();
  };

  const reportData = useMemo(() => {
    const orders = records.orders.filter((o) => isWithinWindow(String(o.payload?.orderDate || '')));
    const tx = records.financial_transactions.filter((f) => isWithinWindow(String(f.payload?.txDate || '')));

    switch (selectedReport) {
      case 'Sales Report':
        return {
          headers: ['Order Ref', 'Date', 'Channel', 'SKU', 'Qty', 'Gross (£)', 'VAT (£)', 'Net Profit (£)'],
          rows: orders.map((o) => [
            String(o.payload?.orderRef || o.title),
            formatUKDate(String(o.payload?.orderDate || '')),
            String(o.payload?.channel || ''),
            String(o.payload?.sku || ''),
            Number(o.payload?.quantity ?? 0),
            formatGBP(Number(o.payload?.grossAmountGbp ?? 0)),
            formatGBP(Number(o.payload?.vatAmountGbp ?? 0)),
            formatGBP(Number(o.payload?.netProfitGbp ?? 0)),
          ]),
        };

      case 'Product Profitability Report':
        return {
          headers: ['Product', 'Category', 'Score', 'Selling Price (£)', 'Est. Landed (£)', 'Est. Margin (%)', 'Status'],
          rows: records.product_research.map((p) => {
            const sp = Number(p.payload?.sellingPriceGbp ?? 0);
            const lc = Number(p.payload?.estLandedCostGbp ?? 0);
            const margin = sp > 0 ? (((sp / 1.2 - lc) / (sp / 1.2)) * 100).toFixed(1) : '0.0';
            return [
              p.title,
              String(p.payload?.category || ''),
              Number(p.payload?.opportunityScore ?? 0),
              formatGBP(sp),
              formatGBP(lc),
              `${margin}%`,
              p.status,
            ];
          }),
        };

      case 'Inventory Valuation & Ageing Report':
        return {
          headers: ['SKU', 'Product', 'Available', 'FBA', 'Warehouse', 'Unit Cost (£)', 'Total Value (£)', 'Expiry Date'],
          rows: records.inventory.map((i) => {
            const avail = Number(i.payload?.availableStock ?? 0);
            const cost = Number(i.payload?.unitCostGbp ?? 0);
            return [
              String(i.payload?.sku || ''),
              i.title,
              avail,
              Number(i.payload?.fbaStock ?? 0),
              Number(i.payload?.warehouseStock ?? 0),
              formatGBP(cost),
              formatGBP(avail * cost),
              formatUKDate(String(i.payload?.expiryDate || '')),
            ];
          }),
        };

      case 'Low Stock & Reorder Report':
        return {
          headers: ['SKU', 'Product', 'Available', 'Incoming', 'Safety Stock', 'Lead Time (d)', 'Recommended Reorder Qty'],
          rows: records.inventory.map((i) => {
            const recQty = calculateReorderQuantity({
              availableStock: Number(i.payload?.availableStock ?? 0),
              incomingStock: Number(i.payload?.incomingStock ?? 0),
              safetyStock: Number(i.payload?.safetyStock ?? 0),
              leadTimeDays: Number(i.payload?.leadTimeDays ?? 30),
              forecastDailyDemand: Number(i.payload?.forecastDailyDemand ?? 0),
            });
            return [
              String(i.payload?.sku || ''),
              i.title,
              Number(i.payload?.availableStock ?? 0),
              Number(i.payload?.incomingStock ?? 0),
              Number(i.payload?.safetyStock ?? 0),
              Number(i.payload?.leadTimeDays ?? 0),
              `${recQty.reorderQuantity} (${recQty.status})`,
            ];
          }),
        };

      case 'Supplier Performance Report':
        return {
          headers: ['Supplier', 'Country', 'MOQ', 'Lead Time (d)', 'Base Cost (£)', 'Verification Status'],
          rows: records.suppliers.map((s) => [
            s.title,
            String(s.payload?.country || ''),
            Number(s.payload?.moq ?? 0),
            Number(s.payload?.leadTimeDays ?? 0),
            formatGBP(Number(s.payload?.manufacturingPriceGbp ?? 0)),
            String(s.payload?.verificationStatus || s.status),
          ]),
        };

      case 'Purchase Order Spend Report':
        return {
          headers: ['PO Number', 'Supplier', 'SKU', 'Qty', 'Total Cost (£)', 'Deposit Paid (£)', 'Balance Due (£)', 'Status'],
          rows: records.purchase_orders.map((po) => [
            String(po.payload?.poNumber || po.title),
            String(po.payload?.supplierName || ''),
            String(po.payload?.sku || ''),
            Number(po.payload?.quantity ?? 0),
            formatGBP(Number(po.payload?.totalCostGbp ?? 0)),
            formatGBP(Number(po.payload?.depositPaidGbp ?? 0)),
            formatGBP(Number(po.payload?.balanceDueGbp ?? 0)),
            po.status,
          ]),
        };

      case 'Amazon Performance Report':
        return {
          headers: ['Listing Title', 'SKU', 'ASIN', 'Price (£)', 'FBA Stock', '30d Sessions', 'CVR %', 'Status'],
          rows: records.amazon_listings.map((a) => [
            a.title,
            String(a.payload?.sku || ''),
            String(a.payload?.asin || ''),
            formatGBP(Number(a.payload?.priceGbp ?? 0)),
            Number(a.payload?.fbaStock ?? 0),
            Number(a.payload?.sessions30d ?? 0),
            `${Number(a.payload?.conversionRatePct ?? 0)}%`,
            a.status,
          ]),
        };

      case 'Website & SEO Performance Report':
        return {
          headers: ['Page Title', 'Slug', 'Type', 'Target Keyword', 'Organic Traffic', 'Rank', 'SEO Score', 'Status'],
          rows: records.website_pages.map((w) => [
            w.title,
            String(w.payload?.slug || ''),
            String(w.payload?.type || ''),
            String(w.payload?.targetKeyword || ''),
            Number(w.payload?.organicTraffic ?? 0),
            Number(w.payload?.keywordRank ?? 0),
            Number(w.payload?.seoScore ?? 0),
            w.status,
          ]),
        };

      case 'Marketing ROAS & ACoS Report':
        return {
          headers: ['Campaign', 'Platform', 'Spend (£)', 'Attributed Rev (£)', 'ROAS', 'ACoS %', 'Conversions'],
          rows: records.marketing_campaigns.map((m) => {
            const spend = Number(m.payload?.spendGbp ?? 0);
            const rev = Number(m.payload?.revenueAttributedGbp ?? 0);
            const roas = spend > 0 ? (rev / spend).toFixed(2) : '0.00';
            const acos = rev > 0 ? ((spend / rev) * 100).toFixed(1) : '0.0';
            return [
              m.title,
              String(m.payload?.platform || ''),
              formatGBP(spend),
              formatGBP(rev),
              `${roas}x`,
              `${acos}%`,
              Number(m.payload?.conversions ?? 0),
            ];
          }),
        };

      case 'Social Media Engagement Report':
        return {
          headers: ['Post Title', 'Platform', 'Format', 'Scheduled Date', 'Reach', 'Engagement', 'Clicks', 'Status'],
          rows: records.social_posts.map((s) => [
            s.title,
            String(s.payload?.platform || ''),
            String(s.payload?.contentType || ''),
            formatUKDate(String(s.payload?.scheduledDate || '')),
            Number(s.payload?.reach ?? 0),
            Number(s.payload?.engagement ?? 0),
            Number(s.payload?.clicks ?? 0),
            s.status,
          ]),
        };

      case 'Influencer ROI Report':
        return {
          headers: ['Creator', 'Platform', 'Audience', 'Eng %', 'Agreed Fee (£)', 'Discount Code', 'Attributed Sales (£)', 'Status'],
          rows: records.influencers.map((i) => [
            i.title,
            String(i.payload?.platform || ''),
            formatNumber(Number(i.payload?.audienceSize ?? 0)),
            `${Number(i.payload?.engagementRatePct ?? 0)}%`,
            formatGBP(Number(i.payload?.agreedFeeGbp ?? 0)),
            String(i.payload?.discountCode || ''),
            formatGBP(Number(i.payload?.attributedSalesGbp ?? 0)),
            i.status,
          ]),
        };

      case 'Customer Lifetime Value & Segmentation Report':
        return {
          headers: ['Customer', 'Segment', 'Orders', 'Total Spend (£)', 'LTV (£)', 'Marketing Consent', 'Support Status'],
          rows: customers.map((c) => [
            c.fullName,
            c.segment,
            c.totalOrders,
            formatGBP(c.totalSpendGbp),
            formatGBP(c.ltvGbp),
            c.marketingConsent ? 'Opted In' : 'No',
            c.supportStatus,
          ]),
        };

      case 'Monthly Profit & Loss Report':
        return {
          headers: ['Date', 'Type', 'Category', 'Description', 'Channel', 'VAT Treatment', 'Amount (£)'],
          rows: tx.map((t) => [
            formatUKDate(String(t.payload?.txDate || '')),
            String(t.payload?.type || ''),
            String(t.payload?.category || ''),
            t.title,
            String(t.payload?.channel || ''),
            String(t.payload?.vatTreatment || ''),
            formatGBP(Number(t.payload?.amountGbp ?? 0)),
          ]),
        };

      case 'Task & Department Performance Report':
        return {
          headers: ['Task', 'Department', 'Assignee', 'Priority', 'Deadline', 'Est (h)', 'Actual (h)', 'Status'],
          rows: records.tasks.map((t) => [
            t.title,
            String(t.payload?.department || ''),
            String(t.payload?.assignedTo || ''),
            String(t.payload?.priority || ''),
            formatUKDate(String(t.payload?.deadline || '')),
            Number(t.payload?.estimatedHours ?? 0),
            Number(t.payload?.actualHours ?? 0),
            t.status,
          ]),
        };

      case 'Project Milestone Progress Report': {
        const launch = records.projects[0];
        const milestones = (launch?.payload?.milestones as Array<Record<string, unknown>>) || [];
        return {
          headers: ['Milestone', 'Window', 'Owner', 'Start', 'End', 'Progress %', 'Status'],
          rows: milestones.map((m) => [
            String(m.name || ''),
            String(m.windowLabel || ''),
            String(m.owner || ''),
            formatUKDate(String(m.startDate || '')),
            formatUKDate(String(m.endDate || '')),
            `${Number(m.progressPct ?? 0)}%`,
            String(m.status || ''),
          ]),
        };
      }

      case 'Compliance & Document Expiry Report':
        return {
          headers: ['Requirement / Document', 'Category', 'SKU / Scope', 'Owner', 'Expiry Date', 'Status'],
          rows: [
            ...records.compliance_records.map((c) => [
              c.title,
              String(c.payload?.category || ''),
              String(c.payload?.sku || ''),
              String(c.payload?.responsiblePerson || ''),
              formatUKDate(String(c.payload?.expiryDate || '')),
              c.status,
            ]),
            ...records.documents.map((d) => [
              d.title,
              String(d.payload?.category || ''),
              String(d.payload?.linkedEntity || ''),
              String(d.payload?.uploadedBy || ''),
              formatUKDate(String(d.payload?.expiryDate || '')),
              d.status,
            ]),
          ],
        };

      case 'Executive Summary Report':
      default: {
        const income = tx
          .filter((t) => t.payload?.type === 'Income')
          .reduce((acc, t) => acc + Number(t.payload?.amountGbp ?? 0), 0);
        const expenses = tx
          .filter((t) => t.payload?.type === 'Expense')
          .reduce((acc, t) => acc + Number(t.payload?.amountGbp ?? 0), 0);
        return {
          headers: ['Operational Domain', 'Active Records', 'Key Metric / Status'],
          rows: [
            ['Product Research Pipeline', records.product_research.length, `${records.product_research.filter((p) => Number(p.payload?.opportunityScore ?? 0) >= 80).length} high-scoring candidates`],
            ['Competitor Intelligence', records.competitors.length, '8 UK benchmark brands tracked'],
            ['Supplier Leads & Quotes', records.suppliers.length, `${records.quotations.length} multi-tier quotes logged`],
            ['Inventory SKUs', records.inventory.length, `${records.inventory.filter((i) => i.status === 'Low Stock').length} low-stock alerts`],
            ['Orders Ledger', orders.length, formatGBP(orders.reduce((s, o) => s + Number(o.payload?.grossAmountGbp ?? 0), 0)) + ' gross'],
            ['Finance P&L', tx.length, `Income ${formatGBP(income)} · Expenses ${formatGBP(expenses)} · Net ${formatGBP(income - expenses)}`],
            ['UK Compliance Items', records.compliance_records.length, `${records.compliance_records.filter((c) => c.status === 'Approved').length} approved`],
            ['Pending Approvals', approvals.filter((a) => a.currentStatus === 'Pending').length, 'Awaiting management sign-off'],
            ['Tasks & Launch Milestones', records.tasks.length, `${records.tasks.filter((t) => t.status === 'Completed').length} completed`],
          ],
        };
      }
    }
  }, [selectedReport, dateWindow, records, customers, approvals]);

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Reports & Business Intelligence"
        description="17 structured operational and financial reports computed directly from live INHIRE PRODUCTS records with CSV & PDF export."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={dateWindow}
              onChange={(e) => setDateWindow(e.target.value as typeof dateWindow)}
              className="px-3 py-2 text-xs bg-white border border-[#E5E8EE] rounded-md text-[#14263D]"
            >
              <option value="all">All Dates</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="90d">Last 90 Days</option>
              <option value="year">This Year</option>
            </select>
            <button
              type="button"
              onClick={() =>
                exportToCSV(
                  `inhire_${selectedReport.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
                  reportData.headers,
                  reportData.rows
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E5E8EE] rounded-md hover:bg-[#F7F8FA] text-[#14263D]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#176B68]" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportToPDF(
                  `inhire_${selectedReport.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
                  selectedReport,
                  `Filter: ${dateWindow.toUpperCase()}`,
                  reportData.headers,
                  reportData.rows
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#14263D] text-white rounded-md hover:bg-[#1e3757]"
            >
              <Download className="w-3.5 h-3.5 text-[#C6A66B]" />
              <span>Export PDF</span>
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white border border-[#E5E8EE] rounded-lg p-4">
          <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
            17 Report Categories
          </h2>
          <div className="space-y-1 max-h-[560px] overflow-y-auto pr-1">
            {REPORT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedReport(cat)}
                className={`w-full text-left px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                  selectedReport === cat
                    ? 'bg-[#14263D] text-white'
                    : 'text-[#14263D] hover:bg-[#F5F1E8]/60'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 bg-white border border-[#E5E8EE] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E8EE] flex items-center justify-between bg-[#F7F8FA]">
            <div>
              <h3 className="text-sm font-semibold text-[#14263D]">{selectedReport}</h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{reportData.rows.length} rows ready for export</p>
            </div>
          </div>

          {reportData.rows.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500">
              No records found for this report and date window.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F7F8FA] border-b border-[#E5E8EE]">
                    {reportData.headers.map((h) => (
                      <th key={h} className="px-4 py-2.5 text-xs font-semibold text-slate-600 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E8EE]">
                  {reportData.rows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-[#F5F1E8]/40">
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-4 py-2.5 text-xs text-[#14263D] tabular-nums">
                          {String(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 2. APPROVALS INBOX & NOTIFICATION CENTRE
// ============================================================================
export function ApprovalsAlertsView({ onNavigate }: { onNavigate: (m: ModuleKey) => void }) {
  const { effectiveRole } = useAuth();
  const { approvals, notifications, decideApproval, markNotificationRead, pushNotification, updateRecord } = useWorkspace();

  const [tab, setTab] = useState<'approvals' | 'notifications'>('approvals');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Pending' | 'Approved' | 'Rejected'>('All');
  const [decisionNote, setDecisionNote] = useState<Record<string, string>>({});
  const [announceOpen, setAnnounceOpen] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annMsg, setAnnMsg] = useState('');
  const [annDept, setAnnDept] = useState<DepartmentName>('Management');

  const canDecide = effectiveRole === 'Super Admin' || effectiveRole === 'Business Manager';

  const filteredApprovals = useMemo(() => {
    const list = statusFilter === 'All' ? approvals : approvals.filter((a) => a.currentStatus === statusFilter);
    return list;
  }, [approvals, statusFilter]);

  const handleDecision = async (approval: typeof approvals[number], decision: 'Approved' | 'Rejected') => {
    const note = (decisionNote[approval.id] || '').trim() || `${decision} via Approvals Inbox`;
    await decideApproval(approval.id, decision, note);

    // Sync target entity status when applicable
    const colMap: Record<string, any> = {
      product_research: 'product_research',
      purchase_orders: 'purchase_orders',
      packaging_projects: 'packaging_projects',
      compliance_records: 'compliance_records',
    };
    const targetCol = colMap[approval.entityType];
    if (targetCol && approval.entityId) {
      try {
        await updateRecord(targetCol, approval.entityId, {
          status: decision === 'Approved' ? approval.requestedStatus : approval.previousStatus,
        });
      } catch {
        // Entity may have been removed independently
      }
    }

    await pushNotification({
      title: `Approval ${decision}: ${approval.title}`,
      message: `${approval.entityType} transition (${approval.previousStatus} -> ${approval.requestedStatus}) was ${decision.toLowerCase()}. Note: ${note}`,
      type: 'Approval Decision',
      department: approval.department,
      linkModule: 'approvals',
    });
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annMsg.trim()) return;
    await pushNotification({
      title: annTitle.trim(),
      message: annMsg.trim(),
      type: 'Announcement',
      department: annDept,
      linkModule: 'dashboard',
    });
    setAnnTitle('');
    setAnnMsg('');
    setAnnounceOpen(false);
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Approvals Inbox & Notification Centre"
        description="Central governance queue for product approvals, purchase orders, compliance sign-off, and team alerts with full audit trail."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('approvals')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border ${
                tab === 'approvals' ? 'bg-[#14263D] text-white border-[#14263D]' : 'bg-white text-[#14263D] border-[#E5E8EE]'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Approvals ({approvals.filter((a) => a.currentStatus === 'Pending').length} Pending)</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('notifications')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border ${
                tab === 'notifications' ? 'bg-[#14263D] text-white border-[#14263D]' : 'bg-white text-[#14263D] border-[#E5E8EE]'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Notifications ({notifications.filter((n) => !n.isRead).length} Unread)</span>
            </button>
          </div>
        }
      />

      {tab === 'approvals' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {(['All', 'Pending', 'Approved', 'Rejected'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
                    statusFilter === s ? 'bg-[#14263D] text-white border-[#14263D]' : 'bg-white text-[#14263D] border-[#E5E8EE]'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            {!canDecide && (
              <span className="text-xs text-amber-700 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                Only Super Admin or Business Manager can record final approval decisions.
              </span>
            )}
          </div>

          {filteredApprovals.length === 0 ? (
            <div className="bg-white border border-[#E5E8EE] rounded-lg p-12 text-center text-xs text-slate-500">
              No approval requests matching "{statusFilter}". Submit items from Product Research, Packaging, Purchase Orders, or Compliance.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredApprovals.map((app) => (
                <div key={app.id} className="bg-white border border-[#E5E8EE] rounded-lg p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-3">
                        <h3 className="text-sm font-semibold text-[#14263D]">{app.title}</h3>
                        <StatusText status={app.currentStatus} />
                      </div>
                      <div className="mt-1.5 text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                        <span>Dept: <strong className="text-[#14263D]">{app.department}</strong></span>
                        <span>Entity: <strong className="text-[#14263D]">{app.entityType}</strong></span>
                        <span>Transition: <span className="font-mono">{app.previousStatus} → {app.requestedStatus}</span></span>
                        <span>Requested by: <strong className="text-[#14263D]">{app.requestedBy}</strong></span>
                        <span className="tabular-nums">Submitted: {formatUKDateTime(app.createdAt)}</span>
                      </div>
                      {app.decidedBy && (
                        <div className="mt-2 text-xs text-[#176B68] bg-[#F5F1E8]/60 px-3 py-1.5 rounded border border-[#C6A66B]/30">
                          Decision logged by <strong>{app.decidedBy}</strong> · {formatUKDateTime(app.updatedAt)} — "{app.decisionNote}"
                        </div>
                      )}
                    </div>

                    {app.currentStatus === 'Pending' && canDecide && (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <input
                          type="text"
                          value={decisionNote[app.id] || ''}
                          onChange={(e) => setDecisionNote((p) => ({ ...p, [app.id]: e.target.value }))}
                          placeholder="Optional audit note..."
                          className="px-3 py-1.5 text-xs border border-[#E5E8EE] rounded-md min-w-[200px]"
                        />
                        <button
                          type="button"
                          onClick={() => void handleDecision(app, 'Approved')}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#176B68] text-white rounded-md hover:bg-[#135956]"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDecision(app, 'Rejected')}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-rose-700 text-white rounded-md hover:bg-rose-800"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'notifications' && (
        <div className="space-y-4">
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                notifications.filter((n) => !n.isRead).forEach((n) => void markNotificationRead(n.id));
              }}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E8EE] rounded-md text-[#14263D] hover:bg-[#F7F8FA]"
            >
              Mark All Read
            </button>
            <button
              type="button"
              onClick={() => setAnnounceOpen(true)}
              className="px-3 py-1.5 text-xs font-medium bg-[#14263D] text-white rounded-md"
            >
              Post Team Alert
            </button>
          </div>

          <div className="bg-white border border-[#E5E8EE] rounded-lg divide-y divide-[#E5E8EE]">
            {notifications.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-500">No notifications recorded yet.</div>
            ) : (
              notifications.map((n) => (
                <div key={n.id} className={`p-4 flex items-start justify-between gap-4 ${!n.isRead ? 'bg-[#F5F1E8]/35' : ''}`}>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#14263D]">{n.title}</span>
                      <span className="text-[11px] font-mono text-slate-500">{n.type}</span>
                      {!n.isRead && <span className="text-[11px] font-mono text-[#176B68]">Unread</span>}
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{n.message}</p>
                    <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                      {n.department} · {formatUKDateTime(n.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {n.linkModule && (
                      <button
                        type="button"
                        onClick={() => onNavigate(n.linkModule as ModuleKey)}
                        className="px-2.5 py-1 text-xs border border-[#E5E8EE] rounded hover:bg-[#F7F8FA]"
                      >
                        Open Module
                      </button>
                    )}
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => void markNotificationRead(n.id)}
                        className="px-2.5 py-1 text-xs text-[#176B68] border border-[#176B68]/30 rounded hover:bg-[#176B68]/10"
                      >
                        Mark Read
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <Modal isOpen={announceOpen} onClose={() => setAnnounceOpen(false)} title="Post Team Notification">
        <form onSubmit={handleSendAnnouncement} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#14263D] mb-1">Title</label>
            <input
              type="text"
              required
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#14263D] mb-1">Department</label>
            <select
              value={annDept}
              onChange={(e) => setAnnDept(e.target.value as DepartmentName)}
              className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
            >
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#14263D] mb-1">Message</label>
            <textarea
              rows={3}
              required
              value={annMsg}
              onChange={(e) => setAnnMsg(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAnnounceOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Send Alert
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ============================================================================
// 3. INTEGRATIONS HUB (13 Platform Connectors — Honest Server-Verified Status)
// ============================================================================
export function IntegrationsView() {
  const { getIdToken } = useAuth();
  const { records, updateRecord } = useWorkspace();
  const [serverStatuses, setServerStatuses] = useState<Record<string, boolean>>({});
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const checkServerStatus = async () => {
    setChecking(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const resp = await fetch('/api/integrations/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.ok) {
        const data = (await resp.json()) as { checkedAt: string; connectors: Record<string, boolean> };
        setServerStatuses(data.connectors || {});
        setCheckedAt(data.checkedAt);
      }
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    void checkServerStatus();
  }, []);

  const resolveConnectorBool = (title: string): boolean => {
    if (title in serverStatuses) return serverStatuses[title];
    if (title.includes('Meta Business')) return Boolean(serverStatuses['Meta Business']);
    if (title.includes('TikTok')) return Boolean(serverStatuses['TikTok Business']);
    if (title.includes('n8n')) return Boolean(serverStatuses['n8n Automation']);
    if (title.includes('Email Service')) return Boolean(serverStatuses['Transactional Email Service']);
    return false;
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Platform Integrations"
        description="Honest server-verified connector status across 13 marketplace, analytics, advertising, AI, and automation endpoints."
        actions={
          <button
            type="button"
            disabled={checking}
            onClick={() => void checkServerStatus()}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#14263D] text-white text-xs font-medium rounded-md hover:bg-[#1e3757] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Verifying Server Keys...' : 'Verify Connectors'}</span>
          </button>
        }
      />

      <div className="bg-[#F5F1E8] border border-[#C6A66B]/40 rounded-lg px-4 py-3 text-xs text-[#14263D] flex flex-wrap items-center justify-between gap-2">
        <span>
          Disconnected platforms never display fabricated live metrics. Use CSV imports in Competitor Intel, Amazon UK, Inventory, or Orders until official server credentials are configured.
        </span>
        {checkedAt && <span className="font-mono text-[11px]">Verified {formatUKDateTime(checkedAt)}</span>}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {records.integrations.map((item) => {
          const serverConnected = resolveConnectorBool(item.title);
          const displayStatus = serverConnected ? 'Connected' : 'Disconnected';
          return (
            <div key={item.id} className="bg-white border border-[#E5E8EE] rounded-lg p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Plug className={`w-4 h-4 ${serverConnected ? 'text-[#176B68]' : 'text-slate-400'}`} />
                    <h3 className="text-sm font-semibold text-[#14263D]">{item.title}</h3>
                  </div>
                  <StatusText status={displayStatus} />
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {String(item.payload?.category || '')} · {String(item.payload?.syncMode || '')}
                </p>
                <div className="mt-3 text-xs text-slate-600">
                  <span className="font-medium text-[#14263D]">Scope: </span>
                  {String(item.payload?.requiredPermissions || '')}
                </div>
                <div className="mt-2 text-[11px] text-slate-500">
                  {serverConnected
                    ? 'Server credential detected and active.'
                    : String(item.payload?.errorMessage || 'Server secret not configured.')}
                </div>
              </div>
              <div className="pt-3 border-t border-[#E5E8EE] flex items-center justify-between text-[11px] text-slate-500">
                <span className="tabular-nums">Last check: {checkedAt ? formatUKDateTime(checkedAt) : '—'}</span>
                {item.status !== displayStatus && (
                  <button
                    type="button"
                    onClick={() =>
                      void updateRecord('integrations', item.id, {
                        status: displayStatus,
                        payload: {
                          ...item.payload,
                          health: serverConnected ? 'Healthy' : 'Not Configured',
                          lastSyncAt: checkedAt || new Date().toISOString(),
                        },
                      })
                    }
                    className="text-[#176B68] font-medium hover:underline"
                  >
                    Sync Record
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================================
// 4. SETTINGS, 8-ROLE RBAC MATRIX & DEMO DATA GOVERNANCE
// ============================================================================
export function SettingsRbacView() {
  const { profile, effectiveRole } = useAuth();
  const {
    usersList,
    updateUserRole,
    updateUserStatus,
    hasDemoData,
    isSeeding,
    handleLoadDemoData,
    handlePurgeDemoData,
  } = useWorkspace();

  const [purgeNotice, setPurgeNotice] = useState<string | null>(null);
  const [createAccountOpen, setCreateAccountOpen] = useState(false);
  const canManageRoles = profile?.role === 'Super Admin' || profile?.role === 'Business Manager';
  const isSuperAdmin = effectiveRole === 'Super Admin' && profile?.role === 'Super Admin';

  const userRows = useMemo(() => usersList.map((u) => ({ ...u, id: u.uid })), [usersList]);

  const userColumns: ColumnDef<typeof userRows[number]>[] = [
    {
      key: 'name',
      header: 'Team Member',
      sortValue: (u) => u.fullName,
      render: (u) => (
        <div>
          <div className="font-medium text-[#14263D]">{u.fullName}</div>
          <div className="text-xs text-slate-500">{u.email}</div>
        </div>
      ),
    },
    {
      key: 'dept',
      header: 'Department',
      render: (u) =>
        canManageRoles ? (
          <select
            value={u.department}
            onChange={(e) => void updateUserRole(u.uid, u.role, e.target.value)}
            className="px-2 py-1 text-xs border border-[#E5E8EE] rounded bg-white"
          >
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-xs">{u.department}</span>
        ),
    },
    {
      key: 'role',
      header: 'Assigned Role & Scope',
      render: (u) => {
        const modCount = (ROLE_ALLOWED_MODULES[u.role] || []).length;
        return canManageRoles ? (
          <div className="flex items-center gap-2">
            <select
              value={u.role}
              onChange={(e) => void updateUserRole(u.uid, e.target.value as UserRole, u.department)}
              className="px-2 py-1 text-xs border border-[#E5E8EE] rounded bg-white font-medium text-[#14263D]"
            >
              {USER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <span className="text-[11px] font-mono text-slate-500 tabular-nums">{modCount} modules</span>
          </div>
        ) : (
          <span className="text-xs font-medium">{u.role} ({modCount} modules)</span>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (u) =>
        isSuperAdmin && u.uid !== profile?.uid ? (
          <select
            value={u.status}
            onChange={(e) => void updateUserStatus(u.uid, e.target.value as 'Active' | 'Suspended')}
            className={`px-2 py-1 text-xs border border-[#E5E8EE] rounded bg-white font-medium ${
              u.status === 'Active' ? 'text-[#176B68]' : 'text-rose-700'
            }`}
          >
            <option value="Active">Active</option>
            <option value="Suspended">Suspended</option>
          </select>
        ) : (
          <StatusText status={u.status} />
        ),
    },
  ];

  const keyModules: Array<{ key: ModuleKey; label: string }> = [
    { key: 'dashboard', label: 'Dashboard' },
    { key: 'product-research', label: 'Research' },
    { key: 'suppliers', label: 'Suppliers' },
    { key: 'product-dev', label: 'R&D / QC' },
    { key: 'amazon', label: 'Amazon UK' },
    { key: 'inventory', label: 'Inventory' },
    { key: 'purchase-orders', label: 'POs' },
    { key: 'marketing', label: 'Marketing' },
    { key: 'customers', label: 'Customers' },
    { key: 'finance', label: 'Finance P&L' },
    { key: 'compliance', label: 'Compliance' },
    { key: 'approvals', label: 'Approvals' },
    { key: 'settings', label: 'Settings' },
  ];

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Settings, RBAC & Data Governance"
        description="Manage INHIRE PRODUCTS UK operational standards, role-based access control across 8 roles, and sample demo dataset lifecycle."
      />

      {/* UK Company Profile + Demo Data Governance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E5E8EE] rounded-lg p-6 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#14263D]">
            <Shield className="w-4 h-4 text-[#C6A66B]" />
            <span>INHIRE PRODUCTS — UK Configuration</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs pt-2">
            <div className="p-3 bg-[#F7F8FA] rounded border border-[#E5E8EE]">
              <span className="text-slate-500 block">Primary Market</span>
              <span className="font-semibold text-[#14263D] mt-0.5 block">United Kingdom (GBP £)</span>
            </div>
            <div className="p-3 bg-[#F7F8FA] rounded border border-[#E5E8EE]">
              <span className="text-slate-500 block">Timezone & Date Format</span>
              <span className="font-semibold text-[#14263D] mt-0.5 block">Europe/London · DD/MM/YYYY</span>
            </div>
            <div className="p-3 bg-[#F7F8FA] rounded border border-[#E5E8EE]">
              <span className="text-slate-500 block">Super Admin Accounts</span>
              <span className="font-semibold text-[#14263D] mt-0.5 block truncate">abdul.cute33@gmail.com</span>
              <span className="text-[11px] text-slate-500 block truncate">surreyoaklandscapes@gmail.com</span>
            </div>
            <div className="p-3 bg-[#F7F8FA] rounded border border-[#E5E8EE]">
              <span className="text-slate-500 block">AI & Compliance Gate</span>
              <span className="font-semibold text-[#176B68] mt-0.5 block">Human Sign-Off Enforced</span>
            </div>
          </div>
        </div>

        <div className="bg-white border border-[#E5E8EE] rounded-lg p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-[#14263D]">
              <Database className="w-4 h-4 text-[#176B68]" />
              <span>Sample Demo Dataset Control</span>
            </div>
            <p className="text-xs text-slate-600 mt-2 leading-relaxed">
              Load sample operational entries (orders, P&amp;L transactions, inventory batches, demo customer &amp; campaigns) clearly tagged <strong className="font-mono">DEMO DATA</strong>, or remove all demo records in one click while keeping your 6 initial Product Research items, 8 Competitors, 5 Supplier Leads, and 90-Day Launch Project.
            </p>
            {purgeNotice && (
              <div className="mt-3 p-2.5 bg-[#F5F1E8] border border-[#C6A66B]/40 rounded text-xs text-[#14263D]">
                {purgeNotice}
              </div>
            )}
          </div>

          <div className="mt-4 pt-4 border-t border-[#E5E8EE] flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={isSeeding || !canManageRoles}
              onClick={async () => {
                await handleLoadDemoData();
                setPurgeNotice('Sample DEMO DATA records loaded and tagged.');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#14263D] text-white rounded-md hover:bg-[#1e3757] disabled:opacity-50"
            >
              <Database className="w-3.5 h-3.5 text-[#C6A66B]" />
              <span>{hasDemoData ? 'Re-Seed Sample Demo Dataset' : 'Load Sample Demo Dataset'}</span>
            </button>

            {hasDemoData && (
              <button
                type="button"
                disabled={isSeeding || !canManageRoles}
                onClick={async () => {
                  const deleted = await handlePurgeDemoData();
                  setPurgeNotice(`Purged ${deleted} DEMO DATA records cleanly.`);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-rose-300 text-rose-800 bg-rose-50 rounded-md hover:bg-rose-100 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove All Demo Data</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Team Users Role Assignment */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#14263D]" />
            <h2 className="text-base font-semibold text-[#14263D]">User Accounts &amp; Role Assignment</h2>
          </div>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setCreateAccountOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#14263D] text-white rounded-md hover:bg-[#1e3757]"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#C6A66B]" />
              <span>Create Team Account</span>
            </button>
          )}
        </div>
        <DataTable
          data={userRows}
          columns={userColumns}
          searchPlaceholder="Filter team members..."
          searchFilter={(u, term) => u.fullName.toLowerCase().includes(term) || u.email.toLowerCase().includes(term)}
          emptyTitle="No user profiles loaded"
          emptyDescription="Authenticated workspace users appear here for RBAC assignment."
        />
      </div>

      <CreateTeamAccountModal isOpen={createAccountOpen} onClose={() => setCreateAccountOpen(false)} />

      {/* 8-Role RBAC Matrix */}
      <div className="bg-white border border-[#E5E8EE] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5E8EE] bg-[#F7F8FA] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#14263D]">8-Role RBAC Permission Matrix</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enforced in navigation, route guards, and Firestore security rules. Super Admins can preview any role from the top bar.
            </p>
          </div>
          <AlertTriangle className="w-4 h-4 text-[#C6A66B]" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F7F8FA] border-b border-[#E5E8EE]">
                <th className="px-4 py-2.5 font-semibold text-slate-600">Role</th>
                {keyModules.map((m) => (
                  <th key={m.key} className="px-3 py-2.5 font-semibold text-slate-600 text-center whitespace-nowrap">
                    {m.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E8EE]">
              {USER_ROLES.map((role) => {
                const allowed = ROLE_ALLOWED_MODULES[role];
                return (
                  <tr key={role} className="hover:bg-[#F5F1E8]/40">
                    <td className="px-4 py-2.5 font-semibold text-[#14263D] whitespace-nowrap">{role}</td>
                    {keyModules.map((m) => (
                      <td key={m.key} className="px-3 py-2.5 text-center">
                        {allowed.includes(m.key) ? (
                          <span className="text-[#176B68] font-semibold">✓</span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
