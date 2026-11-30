import React, { useMemo, useState } from 'react';
import { Bot, Check, Columns, Download, Plus, Scale, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import { ProductResearchPayload, ScoringCriteriaWeights, WorkspaceRecord } from '../../types/erp';
import { calculateOpportunityScore, DEFAULT_SCORING_WEIGHTS } from '../../lib/scoring';
import { exportToCSV, exportToPDF, formatGBP, formatNumber } from '../../lib/formatters';
import { ModuleHeader } from '../ui/ModuleHeader';
import { DataTable, ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

const CATEGORIES = [
  'Multivitamin Gummies',
  'Magnesium Gummies',
  'Vitamin D3 Gummies',
  'Vitamin B12 Gummies',
  'Collagen Gummies',
  'Vitamin C',
  'Electrolytes',
  'Creatine',
  'Protein Products',
  'Fitness Accessories',
  'Other Wellness Products',
];

export function ProductResearchView() {
  const { records, createRecord, updateRecord, deleteRecord, submitApproval, isLoading } = useWorkspace();
  const { getIdToken } = useAuth();
  const [weights, setWeights] = useState<ScoringCriteriaWeights>(DEFAULT_SCORING_WEIGHTS);
  const [showWeights, setShowWeights] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WorkspaceRecord<ProductResearchPayload> | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [aiReport, setAiReport] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const [form, setForm] = useState({
    title: '',
    category: CATEGORIES[0],
    description: '',
    targetAudience: 'UK Health-Conscious Adults',
    format: '60 Gummies',
    countryOfDemand: 'United Kingdom',
    ukDemandLevel: 'High' as 'High' | 'Medium' | 'Emerging',
    estMonthlySales: 800,
    searchVolume: 12000,
    keywordDifficulty: 50,
    marketGrowthPct: 15,
    sellingPriceGbp: 18.99,
    estManufacturingCostGbp: 3.2,
    estLandedCostGbp: 4.1,
    competitorCount: 25,
    competitionLevel: 'Medium' as 'Low' | 'Medium' | 'High',
    reviewAnalysis: '',
    differentiation: '',
    researchSource: 'Manual Desk Study (Research Estimate)',
    researcher: 'Product Research Team',
    scores: {
      demand: 8,
      competition: 7,
      margin: 8,
      reviews: 7,
      supplierAvailability: 8,
      manufacturingCost: 8,
      regulatory: 8,
      differentiation: 8,
      repeatPurchase: 8,
    },
  });

  const enriched = useMemo(() => {
    return records.product_research
      .map((rec) => {
        const p = rec.payload as ProductResearchPayload;
        const computed = calculateOpportunityScore(
          p.scores || {
            demand: 7,
            competition: 7,
            margin: 7,
            reviews: 7,
            supplierAvailability: 7,
            manufacturingCost: 7,
            regulatory: 7,
            differentiation: 7,
            repeatPurchase: 7,
          },
          weights
        );
        const marginPct =
          p.sellingPriceGbp > 0
            ? ((p.sellingPriceGbp - p.estLandedCostGbp) / p.sellingPriceGbp) * 100
            : 0;
        return {
          ...rec,
          payload: {
            ...p,
            opportunityScore: computed.score,
            classification: computed.classification,
          },
          marginPct,
        };
      })
      .filter((r) => categoryFilter === 'All' || r.payload.category === categoryFilter);
  }, [records.product_research, weights, categoryFilter]);

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (rec: WorkspaceRecord<ProductResearchPayload>) => {
    setEditing(rec);
    const p = rec.payload;
    setForm({
      title: rec.title,
      category: p.category || CATEGORIES[0],
      description: p.description || '',
      targetAudience: p.targetAudience || '',
      format: p.format || '',
      countryOfDemand: p.countryOfDemand || 'United Kingdom',
      ukDemandLevel: p.ukDemandLevel || 'High',
      estMonthlySales: Number(p.estMonthlySales || 0),
      searchVolume: Number(p.searchVolume || 0),
      keywordDifficulty: Number(p.keywordDifficulty || 0),
      marketGrowthPct: Number(p.marketGrowthPct || 0),
      sellingPriceGbp: Number(p.sellingPriceGbp || 0),
      estManufacturingCostGbp: Number(p.estManufacturingCostGbp || 0),
      estLandedCostGbp: Number(p.estLandedCostGbp || 0),
      competitorCount: Number(p.competitorCount || 0),
      competitionLevel: p.competitionLevel || 'Medium',
      reviewAnalysis: p.reviewAnalysis || '',
      differentiation: p.differentiation || '',
      researchSource: p.researchSource || 'Manual Desk Study',
      researcher: p.researcher || 'Product Research Team',
      scores: p.scores || form.scores,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const computed = calculateOpportunityScore(form.scores, weights);
    const payload: ProductResearchPayload = {
      ...form,
      estAnnualSales: form.estMonthlySales * 12,
      researchDate: new Date().toISOString().slice(0, 10),
      opportunityScore: computed.score,
      classification: computed.classification,
    };

    if (editing) {
      await updateRecord('product_research', editing.id, {
        title: form.title.trim(),
        payload: payload as unknown as Record<string, unknown>,
      });
    } else {
      await createRecord(
        'product_research',
        form.title.trim(),
        'product-research',
        'Researching',
        payload as unknown as Record<string, unknown>
      );
    }
    setModalOpen(false);
  };

  const handleSubmitForApproval = async (rec: WorkspaceRecord<ProductResearchPayload>) => {
    await updateRecord('product_research', rec.id, { status: 'Pending Approval' });
    await submitApproval({
      title: `Product Research Approval: ${rec.title}`,
      entityType: 'product_research',
      entityId: rec.id,
      department: 'Product Research',
      previousStatus: rec.status,
      requestedStatus: 'Approved for Sampling',
    });
  };

  const runResearchAgent = async () => {
    setAiBusy(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/ai/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          agentName: 'Product Research Agent',
          prompt:
            'Rank our current UK product research opportunities by score, estimated margin, and competition, and recommend which 2 SKUs should advance to supplier sampling next. Clearly note that sales volumes are research estimates.',
          dataAsOf: new Date().toISOString(),
          businessContext: {
            products: enriched.map((r) => ({
              name: r.title,
              category: r.payload.category,
              score: r.payload.opportunityScore,
              classification: r.payload.classification,
              estMonthlySales: r.payload.estMonthlySales,
              sellingPriceGbp: r.payload.sellingPriceGbp,
              landedCostGbp: r.payload.estLandedCostGbp,
              competitionLevel: r.payload.competitionLevel,
              status: r.status,
            })),
          },
        }),
      });
      const json = (await resp.json()) as { answer?: string; error?: string };
      setAiReport(json.answer || json.error || 'No report generated.');
    } finally {
      setAiBusy(false);
    }
  };

  const toggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 3 ? [...prev, id] : prev
    );
  };

  const columns: ColumnDef<(typeof enriched)[number]>[] = [
    {
      key: 'select',
      header: 'Compare',
      width: '70px',
      render: (r) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleCompare(r.id);
          }}
          className={`w-5 h-5 rounded border flex items-center justify-center ${
            compareIds.includes(r.id)
              ? 'bg-[#14263D] border-[#14263D] text-white'
              : 'border-slate-300 bg-white'
          }`}
        >
          {compareIds.includes(r.id) && <Check className="w-3 h-3" />}
        </button>
      ),
    },
    {
      key: 'title',
      header: 'Product Opportunity',
      sortValue: (r) => r.title,
      render: (r) => (
        <div>
          <div className="font-semibold text-[#14263D]">{r.title}</div>
          <div className="text-xs text-slate-500">
            {r.payload.category} · {r.payload.format}
          </div>
        </div>
      ),
    },
    {
      key: 'score',
      header: 'Score /100',
      align: 'right',
      sortValue: (r) => r.payload.opportunityScore,
      render: (r) => (
        <div className="text-right">
          <span className="font-mono font-semibold text-[#14263D] tabular-nums">
            {r.payload.opportunityScore}/100
          </span>
          <div className="text-[11px] text-slate-500">{r.payload.classification}</div>
        </div>
      ),
    },
    {
      key: 'demand',
      header: 'Est. Monthly Demand',
      align: 'right',
      sortValue: (r) => r.payload.estMonthlySales,
      render: (r) => (
        <div className="text-right tabular-nums">
          <div className="font-mono">{formatNumber(r.payload.estMonthlySales)} u</div>
          <div className="text-[11px] text-slate-500">
            Search: {formatNumber(r.payload.searchVolume)}/mo (Est.)
          </div>
        </div>
      ),
    },
    {
      key: 'margin',
      header: 'Est. Margin',
      align: 'right',
      sortValue: (r) => r.marginPct,
      render: (r) => (
        <div className="text-right tabular-nums">
          <div className="font-mono font-medium">{r.marginPct.toFixed(1)}%</div>
          <div className="text-[11px] text-slate-500">
            {formatGBP(r.payload.sellingPriceGbp)} vs {formatGBP(r.payload.estLandedCostGbp)}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (r) => r.status,
      render: (r) => <StatusText status={r.status} isDemo={r.isDemoData} />,
    },
    {
      key: 'actions',
      header: 'Workflow',
      align: 'right',
      render: (r) => (
        <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
          {r.status === 'Researching' && (
            <button
              type="button"
              onClick={() => void handleSubmitForApproval(r)}
              className="px-2.5 py-1 text-xs font-medium bg-[#F5F1E8] text-[#14263D] border border-[#C6A66B]/40 rounded hover:bg-[#C6A66B]/20 whitespace-nowrap"
            >
              Submit Approval
            </button>
          )}
          <button
            type="button"
            onClick={() => void deleteRecord('product_research', r.id)}
            aria-label="Delete product research"
            className="p-1.5 text-slate-400 hover:text-rose-700"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const comparedItems = enriched.filter((r) => compareIds.includes(r.id));

  return (
    <div>
      <ModuleHeader
        title="Product Research & Opportunity Management"
        description="Evaluate UK supplement & wellness opportunities with configurable scoring weights. Estimates are clearly marked as desk research and require management approval before sourcing."
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowWeights((s) => !s)}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E5E8EE] bg-white rounded-md text-xs font-medium text-[#14263D] hover:bg-[#F7F8FA] whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Scoring Criteria
            </button>
            {compareIds.length >= 2 && (
              <button
                type="button"
                onClick={() => setCompareOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#176B68] bg-[#176B68]/10 rounded-md text-xs font-medium text-[#176B68] whitespace-nowrap"
              >
                <Columns className="w-3.5 h-3.5" />
                Compare ({compareIds.length})
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                exportToPDF(
                  'inhire-product-research-report',
                  'Product Research & Opportunity Report',
                  'UK Market Research Estimates (Not Verified Sales)',
                  ['Product', 'Category', 'Score', 'Classification', 'Est. Monthly Units', 'Est. Price', 'Status'],
                  enriched.map((r) => [
                    r.title,
                    r.payload.category,
                    `${r.payload.opportunityScore}/100`,
                    r.payload.classification,
                    r.payload.estMonthlySales,
                    formatGBP(r.payload.sellingPriceGbp),
                    r.status,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E5E8EE] bg-white rounded-md text-xs font-medium text-[#14263D] hover:bg-[#F7F8FA] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              PDF Report
            </button>
            <button
              type="button"
              onClick={runResearchAgent}
              disabled={aiBusy}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#14263D] bg-white rounded-md text-xs font-medium text-[#14263D] hover:bg-[#F5F1E8] whitespace-nowrap"
            >
              <Bot className="w-3.5 h-3.5 text-[#176B68]" />
              {aiBusy ? 'Analysing...' : 'AI Research Report'}
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
              Add Opportunity
            </button>
          </>
        }
      />

      {/* Configurable Scoring Weights Panel */}
      {showWeights && (
        <div className="bg-white border border-[#E5E8EE] rounded-lg p-5 mb-6">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#C6A66B]" />
              <h3 className="text-sm font-semibold text-[#14263D]">Configurable Opportunity Scoring Weights</h3>
            </div>
            <button
              type="button"
              onClick={() => setWeights(DEFAULT_SCORING_WEIGHTS)}
              className="text-xs text-[#176B68] hover:underline"
            >
              Reset Defaults
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {(Object.keys(weights) as Array<keyof ScoringCriteriaWeights>).map((key) => (
              <label key={key} className="block text-xs">
                <span className="text-slate-600 capitalize flex justify-between">
                  <span>{key.replace(/([A-Z])/g, ' $1')}</span>
                  <span className="font-mono font-semibold tabular-nums">{weights[key]}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={30}
                  value={weights[key]}
                  onChange={(e) => setWeights((w) => ({ ...w, [key]: Number(e.target.value) }))}
                  className="w-full mt-1 accent-[#14263D]"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {aiReport && (
        <div className="bg-[#F5F1E8] border border-[#C6A66B]/40 rounded-lg p-5 mb-6">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#14263D]">Product Research Agent Evaluation</span>
            <button type="button" onClick={() => setAiReport(null)} className="text-xs text-slate-500">
              Close
            </button>
          </div>
          <div className="text-sm text-[#14263D] whitespace-pre-wrap leading-relaxed">{aiReport}</div>
        </div>
      )}

      <DataTable
        data={enriched}
        columns={columns}
        isLoading={isLoading}
        onRowClick={openEdit}
        searchPlaceholder="Search product ideas, categories, formats..."
        searchFilter={(r, term) =>
          r.title.toLowerCase().includes(term) ||
          r.payload.category.toLowerCase().includes(term) ||
          r.payload.classification.toLowerCase().includes(term)
        }
        toolbarExtra={
          <div className="flex items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="text-xs border border-[#E5E8EE] rounded-md px-2.5 py-1.5 bg-[#F7F8FA]"
            >
              <option value="All">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() =>
                exportToCSV(
                  'inhire-product-research',
                  ['Product', 'Category', 'Score', 'Classification', 'Est Monthly Sales', 'Price GBP', 'Landed Cost GBP', 'Status'],
                  enriched.map((r) => [
                    r.title,
                    r.payload.category,
                    r.payload.opportunityScore,
                    r.payload.classification,
                    r.payload.estMonthlySales,
                    r.payload.sellingPriceGbp,
                    r.payload.estLandedCostGbp,
                    r.status,
                  ])
                )
              }
              className="px-2.5 py-1.5 border border-[#E5E8EE] rounded text-xs font-medium hover:bg-slate-50"
            >
              Export CSV
            </button>
          </div>
        }
      />

      {/* Add / Edit Opportunity Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Opportunity: ${editing.title}` : 'New Product Research Opportunity'}
        subtitle="All demand and sales projections are stored as research estimates until verified."
        maxWidth="xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Product Name *</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Format &amp; Count</label>
              <input
                value={form.format}
                onChange={(e) => setForm({ ...form, format: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Audience</label>
              <input
                value={form.targetAudience}
                onChange={(e) => setForm({ ...form, targetAudience: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Est. Monthly Units</label>
              <input
                type="number"
                value={form.estMonthlySales}
                onChange={(e) => setForm({ ...form, estMonthlySales: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Search Volume / mo</label>
              <input
                type="number"
                value={form.searchVolume}
                onChange={(e) => setForm({ ...form, searchVolume: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Price (£)</label>
              <input
                type="number"
                step="0.01"
                value={form.sellingPriceGbp}
                onChange={(e) => setForm({ ...form, sellingPriceGbp: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Est. Landed Cost (£)</label>
              <input
                type="number"
                step="0.01"
                value={form.estLandedCostGbp}
                onChange={(e) => setForm({ ...form, estLandedCostGbp: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Customer Review Pain Points</label>
              <textarea
                rows={2}
                value={form.reviewAnalysis}
                onChange={(e) => setForm({ ...form, reviewAnalysis: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">INHIRE Differentiation Opportunity</label>
              <textarea
                rows={2}
                value={form.differentiation}
                onChange={(e) => setForm({ ...form, differentiation: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-[#E5E8EE]">
            <div className="text-xs font-semibold text-[#14263D] mb-2">
              Criterion Scores (1–10) · Live Score:{' '}
              <span className="font-mono text-[#176B68]">
                {calculateOpportunityScore(form.scores, weights).score}/100 (
                {calculateOpportunityScore(form.scores, weights).classification})
              </span>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {(Object.keys(form.scores) as Array<keyof ProductResearchPayload['scores']>).map((sk) => (
                <label key={sk} className="text-xs">
                  <span className="flex justify-between text-slate-600 capitalize">
                    <span>{sk.replace(/([A-Z])/g, ' $1')}</span>
                    <span className="font-mono font-semibold">{form.scores[sk]}</span>
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    value={form.scores[sk]}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        scores: { ...form.scores, [sk]: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-[#176B68]"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-[#E5E8EE] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium bg-[#14263D] text-white rounded-md hover:bg-[#1e3757]"
            >
              Save Opportunity
            </button>
          </div>
        </form>
      </Modal>

      {/* Side-by-Side Comparison Modal */}
      <Modal
        isOpen={compareOpen}
        onClose={() => setCompareOpen(false)}
        title="Side-by-Side Product Opportunity Comparison"
        maxWidth="xl"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-[#E5E8EE] bg-[#F7F8FA]">
                <th className="p-3 text-left text-xs font-semibold text-slate-600">Dimension</th>
                {comparedItems.map((item) => (
                  <th key={item.id} className="p-3 text-left text-xs font-semibold text-[#14263D]">
                    {item.title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E8EE] text-xs">
              <tr>
                <td className="p-3 font-medium text-slate-600">Opportunity Score</td>
                {comparedItems.map((item) => (
                  <td key={item.id} className="p-3 font-mono font-semibold">
                    {item.payload.opportunityScore}/100 ({item.payload.classification})
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3 font-medium text-slate-600">Target Retail Price</td>
                {comparedItems.map((item) => (
                  <td key={item.id} className="p-3 font-mono">
                    {formatGBP(item.payload.sellingPriceGbp)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3 font-medium text-slate-600">Est. Landed Cost</td>
                {comparedItems.map((item) => (
                  <td key={item.id} className="p-3 font-mono">
                    {formatGBP(item.payload.estLandedCostGbp)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3 font-medium text-slate-600">Est. Gross Margin</td>
                {comparedItems.map((item) => (
                  <td key={item.id} className="p-3 font-mono">
                    {item.marginPct.toFixed(1)}%
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3 font-medium text-slate-600">UK Monthly Search</td>
                {comparedItems.map((item) => (
                  <td key={item.id} className="p-3 font-mono">
                    {formatNumber(item.payload.searchVolume)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3 font-medium text-slate-600">Differentiation</td>
                {comparedItems.map((item) => (
                  <td key={item.id} className="p-3 text-slate-700">
                    {item.payload.differentiation}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </Modal>
    </div>
  );
}
