import React, { useMemo, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  History,
  Play,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Workflow,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { DEPARTMENTS, DepartmentName } from '../../types/erp';
import { exportToCSV, formatUKDateTime } from '../../lib/formatters';
import { calculateReorderQuantity } from '../../lib/scoring';
import { ModuleHeader } from '../ui/ModuleHeader';
import { DataTable, ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

interface AgentMeta {
  name: string;
  department: string;
  description: string;
  samplePrompt: string;
}

const AI_AGENTS: AgentMeta[] = [
  {
    name: 'Business Executive Agent',
    department: 'Management',
    description: 'Cross-departmental executive briefings, launch blockers, overdue tasks & pending approvals.',
    samplePrompt: 'Provide an executive brief of launch progress, overdue tasks, pending approvals, and financial status.',
  },
  {
    name: 'Product Research Agent',
    department: 'Product Research',
    description: 'UK wellness opportunity scoring, demand/margin evaluation & research gaps.',
    samplePrompt: 'Which product should we research next based on our scored UK opportunity records?',
  },
  {
    name: 'Competitor Research Agent',
    department: 'Product Research',
    description: 'Amazon UK competitor benchmarks, pricing shifts, review pain points & differentiation.',
    samplePrompt: 'Which competitor has reduced prices or shows packaging/formulation weaknesses we can exploit?',
  },
  {
    name: 'Supplier Management Agent',
    department: 'Supplier & Procurement',
    description: 'MOQ tier quote comparison (500/1000/3000/5000), lead times & missing GMP/HACCP/BRCGS verification.',
    samplePrompt: 'Which supplier has the best quotation across MOQ tiers and what certifications still require verification?',
  },
  {
    name: 'Amazon SEO Agent',
    department: 'Amazon Operations',
    description: 'UK keyword priorities, backend search terms, BSR strategy & organic ranking gaps.',
    samplePrompt: 'Audit our Amazon UK listings and recommend UK search term and SEO optimisations.',
  },
  {
    name: 'Listing Content Agent',
    department: 'Amazon Operations',
    description: 'Compliant UK Amazon titles, 5 benefit-led bullets & clean A+ copy (respecting GB health claims).',
    samplePrompt: 'Draft UK-compliant bullet point improvements for our Adult Multivitamin Gummies listing.',
  },
  {
    name: 'Advertising Agent',
    department: 'Marketing',
    description: 'Campaign ROAS, ACoS, CPC & CTR evaluation across Amazon, Meta, Google & TikTok.',
    samplePrompt: 'Which Amazon or paid campaigns are underperforming or losing money, and what should we review?',
  },
  {
    name: 'Inventory Agent',
    department: 'Inventory & Logistics',
    description: 'FBA vs warehouse balance, expiry watch & Reorder Qty calculation (never places POs automatically).',
    samplePrompt: 'Which products need restocking now based on forecast demand, lead time, and safety stock?',
  },
  {
    name: 'Marketing Agent',
    department: 'Marketing',
    description: 'UK launch campaigns, social calendar priorities & UK GDPR compliant retention flows.',
    samplePrompt: 'What should our marketing team do this week across social, influencers, and paid acquisition?',
  },
  {
    name: 'Customer Support Agent',
    department: 'Customer Support',
    description: 'Ticket triage, urgent complaint flags & empathetic UK-English customer response drafts.',
    samplePrompt: 'Summarise open or urgent customer support tickets and draft resolution templates.',
  },
  {
    name: 'Finance Reporting Agent',
    department: 'Finance & Accounts',
    description: 'GBP revenue, COGS, platform fees, net profit & UK VAT awareness.',
    samplePrompt: 'What is our monthly profit, and which products are most profitable after VAT and fees?',
  },
];

const QUICK_EXECUTIVE_QUESTIONS: Array<{ label: string; agent: string; prompt: string }> = [
  {
    label: 'Which product should we research next?',
    agent: 'Product Research Agent',
    prompt: 'Which product should we research next based on our UK opportunity scores, competition, and margins?',
  },
  {
    label: 'Which supplier has the best quotation?',
    agent: 'Supplier Management Agent',
    prompt: 'Which supplier has the best quotation across our 500/1000/3000/5000 unit tiers, and what verification is still pending?',
  },
  {
    label: 'Which products are most profitable?',
    agent: 'Finance Reporting Agent',
    prompt: 'Which products are most profitable based on our recorded orders, COGS, fees, and research estimates?',
  },
  {
    label: 'Which Amazon campaigns are losing money?',
    agent: 'Advertising Agent',
    prompt: 'Which Amazon or marketing campaigns have high ACoS / low ROAS or are losing money, and what budget changes do you advise?',
  },
  {
    label: 'Which products need restocking?',
    agent: 'Inventory Agent',
    prompt: 'Which products need restocking based on Available Stock, Incoming Stock, Safety Stock, Lead Time, and Forecast Demand?',
  },
  {
    label: 'What tasks are overdue?',
    agent: 'Business Executive Agent',
    prompt: 'What tasks are overdue or urgent across our 12 departments and 90-day UK launch milestones?',
  },
  {
    label: 'What is our monthly profit?',
    agent: 'Finance Reporting Agent',
    prompt: 'What is our monthly income, expenses, and net profit in GBP from our recorded financial ledger?',
  },
  {
    label: 'Which competitor has reduced prices?',
    agent: 'Competitor Research Agent',
    prompt: 'Which UK Amazon competitors have low prices or specific weaknesses INHIRE PRODUCTS can differentiate against?',
  },
  {
    label: 'What should our marketing team do this week?',
    agent: 'Marketing Agent',
    prompt: 'What should our marketing team do this week based on active campaigns, social schedule, and influencer performance?',
  },
];

export function AICentreView() {
  const { profile, getIdToken } = useAuth();
  const {
    records,
    customers,
    approvals,
    lastSyncAt,
    createRecord,
    updateRecord,
    pushNotification,
  } = useWorkspace();

  const [activeTab, setActiveTab] = useState<'agents' | 'automations' | 'logs'>('agents');
  const [selectedAgent, setSelectedAgent] = useState<string>('Business Executive Agent');
  const [prompt, setPrompt] = useState<string>(AI_AGENTS[0].samplePrompt);
  const [isRunning, setIsRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{
    agentName: string;
    answer: string;
    generatedAt: string;
    dataAsOf: string;
  } | null>(null);

  const [newRuleOpen, setNewRuleOpen] = useState(false);
  const [ruleTitle, setRuleTitle] = useState('');
  const [ruleTrigger, setRuleTrigger] = useState('');
  const [ruleAction, setRuleAction] = useState('');
  const [ruleDept, setRuleDept] = useState<DepartmentName>('Management');
  const [ruleRequiresApproval, setRuleRequiresApproval] = useState(true);

  const selectedAgentMeta = AI_AGENTS.find((a) => a.name === selectedAgent) || AI_AGENTS[0];

  // Build concise, grounded live snapshot from Firestore collections
  const buildGroundedContext = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const overdueTasks = records.tasks
      .filter((t) => t.status !== 'Completed' && t.payload?.deadline && String(t.payload.deadline) < today)
      .map((t) => ({ title: t.title, deadline: t.payload.deadline, dept: t.payload.department, priority: t.payload.priority, isDemo: Boolean(t.isDemoData) }));

    const reorderQueue = records.inventory.map((inv) => {
      const qty = calculateReorderQuantity({
        availableStock: Number(inv.payload?.availableStock ?? 0),
        incomingStock: Number(inv.payload?.incomingStock ?? 0),
        safetyStock: Number(inv.payload?.safetyStock ?? 0),
        leadTimeDays: Number(inv.payload?.leadTimeDays ?? 30),
        forecastDailyDemand: Number(inv.payload?.forecastDailyDemand ?? 0),
      });
      return {
        sku: inv.payload?.sku,
        title: inv.title,
        available: inv.payload?.availableStock,
        incoming: inv.payload?.incomingStock,
        safetyStock: inv.payload?.safetyStock,
        recommendedReorderQty: qty.reorderQuantity,
        reorderStatus: qty.status,
        isDemo: Boolean(inv.isDemoData),
      };
    });

    return {
      workspace: 'INHIRE PRODUCTS UK (GBP £, Europe/London)',
      today,
      counts: {
        productResearch: records.product_research.length,
        competitors: records.competitors.length,
        suppliers: records.suppliers.length,
        quotations: records.quotations.length,
        productDev: records.product_development.length,
        inventoryItems: records.inventory.length,
        purchaseOrders: records.purchase_orders.length,
        orders: records.orders.length,
        financialTransactions: records.financial_transactions.length,
        campaigns: records.marketing_campaigns.length,
        tasks: records.tasks.length,
        overdueTasks: overdueTasks.length,
        pendingApprovals: approvals.filter((a) => a.currentStatus === 'Pending').length,
        customers: customers.length,
      },
      productResearch: records.product_research.map((r) => ({
        title: r.title,
        category: r.payload?.category,
        score: r.payload?.opportunityScore,
        classification: r.payload?.classification,
        sellingPriceGbp: r.payload?.sellingPriceGbp,
        estLandedCostGbp: r.payload?.estLandedCostGbp,
        estMonthlySales: r.payload?.estMonthlySales,
        status: r.status,
        note: 'Research Estimate',
      })),
      competitors: records.competitors.map((c) => ({
        brand: c.payload?.brand,
        category: c.payload?.category,
        priceGbp: c.payload?.sellingPriceGbp,
        rating: c.payload?.rating,
        reviews: c.payload?.reviewCount,
        bsr: c.payload?.bsr,
        weaknesses: c.payload?.weaknesses,
      })),
      suppliers: records.suppliers.map((s) => ({
        companyName: s.payload?.companyName,
        country: s.payload?.country,
        moq: s.payload?.moq,
        leadTimeDays: s.payload?.leadTimeDays,
        verificationStatus: s.payload?.verificationStatus,
        hasGmp: s.payload?.hasGmp,
        hasHaccp: s.payload?.hasHaccp,
      })),
      quotations: records.quotations.map((q) => ({
        supplierName: q.payload?.supplierName,
        productName: q.payload?.productName,
        unitPrice500: q.payload?.unitPrice500,
        unitPrice1000: q.payload?.unitPrice1000,
        unitPrice3000: q.payload?.unitPrice3000,
        unitPrice5000: q.payload?.unitPrice5000,
        deliveryDays: q.payload?.deliveryDays,
        isPreferred: q.payload?.isPreferred,
        isDemo: Boolean(q.isDemoData),
      })),
      inventorySummary: reorderQueue,
      ordersSummary: records.orders.map((o) => ({
        orderRef: o.payload?.orderRef,
        channel: o.payload?.channel,
        sku: o.payload?.sku,
        grossGbp: o.payload?.grossAmountGbp,
        netProfitGbp: o.payload?.netProfitGbp,
        date: o.payload?.orderDate,
        isDemo: Boolean(o.isDemoData),
      })),
      financialLedger: records.financial_transactions.map((f) => ({
        date: f.payload?.txDate,
        type: f.payload?.type,
        category: f.payload?.category,
        amountGbp: f.payload?.amountGbp,
        isDemo: Boolean(f.isDemoData),
      })),
      campaigns: records.marketing_campaigns.map((m) => ({
        title: m.title,
        platform: m.payload?.platform,
        spendGbp: m.payload?.spendGbp,
        revenueGbp: m.payload?.revenueAttributedGbp,
        status: m.status,
        isDemo: Boolean(m.isDemoData),
      })),
      overdueTasks,
      allTasksCount: records.tasks.length,
      pendingApprovals: approvals
        .filter((a) => a.currentStatus === 'Pending')
        .map((a) => ({ title: a.title, dept: a.department, requestedBy: a.requestedBy, requestedStatus: a.requestedStatus })),
      complianceRecords: records.compliance_records.map((c) => ({
        title: c.title,
        status: c.status,
        expiryDate: c.payload?.expiryDate,
      })),
      supportTicketsOpen: customers
        .filter((c) => c.supportStatus !== 'None' && c.supportStatus !== 'Resolved')
        .map((c) => ({
          segment: c.segment,
          supportStatus: c.supportStatus,
          ticketSubject: c.ticketSubject,
          ticketPriority: c.ticketPriority,
          isDemo: Boolean(c.isDemoData),
        })),
    };
  }, [records, customers, approvals]);

  const runAgent = async (overrideAgent?: string, overridePrompt?: string) => {
    const agentToRun = overrideAgent || selectedAgent;
    const promptToRun = (overridePrompt ?? prompt).trim();
    if (!promptToRun) return;

    setIsRunning(true);
    setErrorMsg(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired. Please sign in again.');

      const resp = await fetch('/api/ai/agent', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          agentName: agentToRun,
          prompt: promptToRun,
          businessContext: buildGroundedContext,
          dataAsOf: lastSyncAt,
        }),
      });

      const data = (await resp.json()) as {
        agentName?: string;
        answer?: string;
        generatedAt?: string;
        dataAsOf?: string;
        error?: string;
      };

      if (!resp.ok) {
        throw new Error(data.error || 'AI service returned an error.');
      }

      const finalResult = {
        agentName: data.agentName || agentToRun,
        answer: data.answer || '',
        generatedAt: data.generatedAt || new Date().toISOString(),
        dataAsOf: data.dataAsOf || lastSyncAt,
      };
      setLastResult(finalResult);

      await createRecord(
        'ai_logs',
        `${finalResult.agentName}: ${promptToRun.slice(0, 80)}`,
        'ai-centre',
        'Completed',
        {
          agentName: finalResult.agentName,
          prompt: promptToRun,
          responsePreview: finalResult.answer.slice(0, 1200),
          executedBy: profile?.fullName || profile?.email || 'Team Member',
          dataAsOf: finalResult.dataAsOf,
          generatedAt: finalResult.generatedAt,
        },
        false
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to execute AI agent.');
    } finally {
      setIsRunning(false);
    }
  };

  const toggleAutomationActive = async (id: string, current: boolean, title: string, payload: Record<string, unknown>) => {
    await updateRecord('automations', id, {
      status: !current ? 'Active' : 'Paused',
      payload: { ...payload, isActive: !current },
    });
    await pushNotification({
      title: `Automation ${!current ? 'Enabled' : 'Paused'}: ${title}`,
      message: `${profile?.fullName || 'Operator'} set workflow "${title}" to ${!current ? 'Active' : 'Paused'}.`,
      type: 'Automation',
      department: String(payload.department || 'Management'),
      linkModule: 'ai-centre',
    });
  };

  const toggleAutomationApproval = async (id: string, current: boolean, payload: Record<string, unknown>) => {
    await updateRecord('automations', id, {
      payload: { ...payload, requiresApproval: !current },
    });
  };

  const triggerAutomationTest = async (id: string, title: string, payload: Record<string, unknown>) => {
    const count = Number(payload.triggerCount ?? 0) + 1;
    const nowIso = new Date().toISOString();
    await updateRecord('automations', id, {
      payload: { ...payload, lastTriggeredAt: nowIso, triggerCount: count },
    });
    await pushNotification({
      title: `Workflow Check Executed: ${title}`,
      message: `${payload.actionSummary || 'Workflow check ran.'}${payload.requiresApproval ? ' (Human approval required before external action.)' : ''}`,
      type: 'Automation',
      department: String(payload.department || 'Management'),
      linkModule: 'ai-centre',
    });
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleTitle.trim() || !ruleTrigger.trim() || !ruleAction.trim()) return;
    await createRecord(
      'automations',
      ruleTitle.trim(),
      'automations',
      'Active',
      {
        triggerEvent: ruleTrigger.trim(),
        actionSummary: ruleAction.trim(),
        department: ruleDept,
        requiresApproval: ruleRequiresApproval,
        isActive: true,
        lastTriggeredAt: 'Ready',
        triggerCount: 0,
      },
      false
    );
    setRuleTitle('');
    setRuleTrigger('');
    setRuleAction('');
    setNewRuleOpen(false);
  };

  const logColumns: ColumnDef<any>[] = [
    {
      key: 'agent',
      header: 'AI Agent',
      sortValue: (r) => r.payload?.agentName || '',
      render: (r) => <span className="font-medium text-[#14263D]">{r.payload?.agentName || 'AI Agent'}</span>,
    },
    {
      key: 'prompt',
      header: 'Query',
      render: (r) => <span className="text-xs text-slate-700 line-clamp-2 max-w-md">{r.payload?.prompt || r.title}</span>,
    },
    {
      key: 'user',
      header: 'Operator',
      sortValue: (r) => r.payload?.executedBy || '',
      render: (r) => <span className="text-xs text-slate-600">{r.payload?.executedBy || '—'}</span>,
    },
    {
      key: 'time',
      header: 'Generated',
      sortValue: (r) => r.payload?.generatedAt || '',
      render: (r) => <span className="text-xs font-mono text-slate-500 tabular-nums">{formatUKDateTime(r.payload?.generatedAt || r.createdAt)}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="AI Agents & Automation Centre"
        description="11 grounded operational AI specialists connected to live Firestore records, plus configurable human-gated automation rules."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('agents')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border transition-colors ${
                activeTab === 'agents'
                  ? 'bg-[#14263D] text-white border-[#14263D]'
                  : 'bg-white text-[#14263D] border-[#E5E8EE] hover:bg-[#F7F8FA]'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>AI Agents (11)</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('automations')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border transition-colors ${
                activeTab === 'automations'
                  ? 'bg-[#14263D] text-white border-[#14263D]'
                  : 'bg-white text-[#14263D] border-[#E5E8EE] hover:bg-[#F7F8FA]'
              }`}
            >
              <Workflow className="w-3.5 h-3.5" />
              <span>Automations ({records.automations.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('logs')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border transition-colors ${
                activeTab === 'logs'
                  ? 'bg-[#14263D] text-white border-[#14263D]'
                  : 'bg-white text-[#14263D] border-[#E5E8EE] hover:bg-[#F7F8FA]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Audit Log ({records.ai_logs.length})</span>
            </button>
          </div>
        }
      />

      {activeTab === 'agents' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: 11 Departmental Agents */}
          <div className="lg:col-span-4 space-y-3">
            <div className="bg-white border border-[#E5E8EE] rounded-lg p-4">
              <h2 className="text-sm font-semibold text-[#14263D] mb-3">Select AI Specialist</h2>
              <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-1">
                {AI_AGENTS.map((agent) => {
                  const isSel = selectedAgent === agent.name;
                  return (
                    <button
                      key={agent.name}
                      type="button"
                      onClick={() => {
                        setSelectedAgent(agent.name);
                        setPrompt(agent.samplePrompt);
                      }}
                      className={`w-full text-left p-3 rounded-md border transition-colors ${
                        isSel
                          ? 'bg-[#14263D] text-white border-[#14263D]'
                          : 'bg-[#F7F8FA] text-[#14263D] border-[#E5E8EE] hover:bg-[#F5F1E8]/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold truncate">{agent.name}</span>
                        <span className={`text-[10px] font-mono ${isSel ? 'text-[#C6A66B]' : 'text-slate-500'}`}>
                          {agent.department}
                        </span>
                      </div>
                      <p className={`text-[11px] mt-1 line-clamp-2 ${isSel ? 'text-[#F5F1E8]/80' : 'text-slate-600'}`}>
                        {agent.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Grounded Prompt Workspace & Quick Questions */}
          <div className="lg:col-span-8 space-y-5">
            <div className="bg-[#F5F1E8] border border-[#C6A66B]/40 rounded-lg px-4 py-3 flex items-start gap-3 text-xs text-[#14263D]">
              <ShieldAlert className="w-4 h-4 text-[#176B68] shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">Human Governance Gate:</span> All AI responses are strictly grounded in live Firestore records (sync timestamp{' '}
                <span className="font-mono">{formatUKDateTime(lastSyncAt)}</span>). AI will never independently approve product formulations, safety/medical claims, UK regulatory compliance, or purchase orders.
              </div>
            </div>

            {/* Quick Executive Questions */}
            <div className="bg-white border border-[#E5E8EE] rounded-lg p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#14263D] mb-2.5">
                <Sparkles className="w-3.5 h-3.5 text-[#C6A66B]" />
                <span>Quick Executive Intelligence Prompts</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {QUICK_EXECUTIVE_QUESTIONS.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    disabled={isRunning}
                    onClick={() => {
                      setSelectedAgent(q.agent);
                      setPrompt(q.prompt);
                      void runAgent(q.agent, q.prompt);
                    }}
                    className="px-2.5 py-1.5 text-xs bg-[#F7F8FA] hover:bg-[#14263D] hover:text-white border border-[#E5E8EE] rounded-md text-[#14263D] transition-colors disabled:opacity-50"
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Prompt Input */}
            <div className="bg-white border border-[#E5E8EE] rounded-lg p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#14263D]">{selectedAgentMeta.name}</h3>
                  <p className="text-xs text-slate-500">{selectedAgentMeta.description}</p>
                </div>
                <span className="text-[11px] font-mono text-[#176B68]">Grounded Context Active</span>
              </div>

              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ask a question grounded in INHIRE PRODUCTS UK operational data..."
                className="w-full p-3 text-sm bg-[#F7F8FA] border border-[#E5E8EE] rounded-md text-[#14263D] focus:outline-none focus:border-[#14263D]"
              />

              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500 tabular-nums">
                  Inspecting {records.product_research.length} research items · {records.suppliers.length} suppliers · {records.inventory.length} SKUs · {records.orders.length} orders · {records.tasks.length} tasks
                </span>
                <button
                  type="button"
                  disabled={isRunning || !prompt.trim()}
                  onClick={() => void runAgent()}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#14263D] hover:bg-[#1d3554] text-white text-xs font-medium rounded-md transition-colors disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5 text-[#C6A66B]" />
                  <span>{isRunning ? 'Analysing Records...' : 'Run Agent'}</span>
                </button>
              </div>

              {errorMsg && (
                <div className="mt-4 p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {errorMsg}
                </div>
              )}

              {lastResult && (
                <div className="mt-5 pt-5 border-t border-[#E5E8EE]">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#176B68]" />
                      <span className="text-sm font-semibold text-[#14263D]">{lastResult.agentName} Output</span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                      Generated {formatUKDateTime(lastResult.generatedAt)} · Data as of {formatUKDateTime(lastResult.dataAsOf)}
                    </span>
                  </div>
                  <div className="bg-[#F7F8FA] border border-[#E5E8EE] rounded-md p-4 text-sm text-[#14263D] whitespace-pre-wrap leading-relaxed">
                    {lastResult.answer}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'automations' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-600">
              Toggle event triggers, enforce human approval gates, or run manual check evaluations.
            </p>
            <button
              type="button"
              onClick={() => setNewRuleOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#14263D] text-white text-xs font-medium rounded-md hover:bg-[#1e3757]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Workflow Rule</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {records.automations.map((auto) => {
              const isActive = Boolean(auto.payload?.isActive ?? auto.status === 'Active');
              const requiresApproval = Boolean(auto.payload?.requiresApproval);
              return (
                <div key={auto.id} className="bg-white border border-[#E5E8EE] rounded-lg p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Zap className={`w-4 h-4 ${isActive ? 'text-[#176B68]' : 'text-slate-400'}`} />
                        <h3 className="text-sm font-semibold text-[#14263D]">{auto.title}</h3>
                      </div>
                      <StatusText status={isActive ? 'Active' : 'Paused'} />
                    </div>
                    <p className="text-xs text-slate-500 mt-1">{String(auto.payload?.department || 'Operations')}</p>

                    <div className="mt-3 space-y-1.5 text-xs">
                      <div>
                        <span className="font-medium text-slate-500">Trigger: </span>
                        <span className="text-[#14263D]">{String(auto.payload?.triggerEvent || '—')}</span>
                      </div>
                      <div>
                        <span className="font-medium text-slate-500">Action: </span>
                        <span className="text-[#14263D]">{String(auto.payload?.actionSummary || '—')}</span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#E5E8EE] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isActive}
                          onChange={() => void toggleAutomationActive(auto.id, isActive, auto.title, auto.payload)}
                          className="rounded border-slate-300 text-[#14263D]"
                        />
                        <span>Enabled</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={requiresApproval}
                          onChange={() => void toggleAutomationApproval(auto.id, requiresApproval, auto.payload)}
                          className="rounded border-slate-300 text-[#14263D]"
                        />
                        <span>Human Approval Gate</span>
                      </label>
                    </div>
                    <button
                      type="button"
                      onClick={() => void triggerAutomationTest(auto.id, auto.title, auto.payload)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E5E8EE] rounded hover:bg-[#F5F1E8] text-[#14263D] font-medium"
                    >
                      <Play className="w-3 h-3 text-[#176B68]" />
                      <span>Run Check ({Number(auto.payload?.triggerCount ?? 0)})</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === 'logs' && (
        <DataTable
          data={records.ai_logs}
          columns={logColumns}
          searchPlaceholder="Search AI query history..."
          searchFilter={(row, term) =>
            row.title.toLowerCase().includes(term) ||
            String(row.payload?.agentName || '').toLowerCase().includes(term) ||
            String(row.payload?.prompt || '').toLowerCase().includes(term)
          }
          toolbarExtra={
            <button
              type="button"
              onClick={() =>
                exportToCSV(
                  'inhire_ai_audit_log',
                  ['Agent', 'Prompt', 'Operator', 'Generated At'],
                  records.ai_logs.map((l) => [
                    String(l.payload?.agentName || ''),
                    String(l.payload?.prompt || ''),
                    String(l.payload?.executedBy || ''),
                    String(l.payload?.generatedAt || ''),
                  ])
                )
              }
              className="px-3 py-1.5 text-xs font-medium border border-[#E5E8EE] rounded-md hover:bg-[#F7F8FA]"
            >
              Export CSV
            </button>
          }
          emptyTitle="No AI executions logged yet"
          emptyDescription="Run any of the 11 INHIRE AI Specialists to view grounded analysis and audit history."
        />
      )}

      <Modal isOpen={newRuleOpen} onClose={() => setNewRuleOpen(false)} title="Create Automation Workflow Rule">
        <form onSubmit={handleCreateRule} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#14263D] mb-1">Rule Name</label>
            <input
              type="text"
              required
              value={ruleTitle}
              onChange={(e) => setRuleTitle(e.target.value)}
              placeholder="e.g. UK Batch Expiry 60-Day Watch"
              className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#14263D] mb-1">Department</label>
            <select
              value={ruleDept}
              onChange={(e) => setRuleDept(e.target.value as DepartmentName)}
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
            <label className="block text-xs font-medium text-[#14263D] mb-1">Trigger Condition</label>
            <input
              type="text"
              required
              value={ruleTrigger}
              onChange={(e) => setRuleTrigger(e.target.value)}
              placeholder="e.g. Inventory batch expiry <= 60 days"
              className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#14263D] mb-1">Automated Action</label>
            <textarea
              rows={2}
              required
              value={ruleAction}
              onChange={(e) => setRuleAction(e.target.value)}
              placeholder="e.g. Alert Inventory Manager and schedule promotional markdown review"
              className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-[#14263D]">
            <input
              type="checkbox"
              checked={ruleRequiresApproval}
              onChange={(e) => setRuleRequiresApproval(e.target.checked)}
            />
            <span>Require human approval before executing external actions</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewRuleOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-[#E5E8EE] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium bg-[#14263D] text-white rounded-md"
            >
              Save Workflow Rule
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
