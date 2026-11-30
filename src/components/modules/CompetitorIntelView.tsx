import React, { useRef, useState } from 'react';
import { Bot, Download, Plus, Trash2, Upload } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import { CompetitorPayload, WorkspaceRecord } from '../../types/erp';
import { exportToCSV, exportToPDF, formatGBP, formatNumber } from '../../lib/formatters';
import { ModuleHeader } from '../ui/ModuleHeader';
import { DataTable, ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

export function CompetitorIntelView() {
  const { records, createRecord, updateRecord, deleteRecord, isLoading } = useWorkspace();
  const { getIdToken } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WorkspaceRecord<CompetitorPayload> | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const [form, setForm] = useState<CompetitorPayload>({
    brand: '',
    companyName: '',
    storefrontUrl: 'https://www.amazon.co.uk',
    asin: '',
    productTitle: '',
    category: 'Multivitamin Gummies',
    sellingPriceGbp: 16.99,
    discountedPriceGbp: 16.99,
    rating: 4.5,
    reviewCount: 0,
    estMonthlySales: 0,
    estMonthlyRevenueGbp: 0,
    bsr: 0,
    variations: '60ct',
    mainKeywords: '',
    listingQuality: 'Good',
    hasAPlusContent: true,
    packagingInfo: '',
    advantages: '',
    weaknesses: '',
    website: '',
    socialLinks: '',
    lastTrackedDate: new Date().toISOString().slice(0, 10),
    isResearchRecord: true,
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...form,
      brand: '',
      companyName: '',
      asin: '',
      productTitle: '',
      advantages: '',
      weaknesses: '',
    });
    setModalOpen(true);
  };

  const openEdit = (rec: WorkspaceRecord<CompetitorPayload>) => {
    setEditing(rec);
    setForm(rec.payload);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.brand.trim()) return;
    const title = `${form.brand.trim()} — ${form.category}`;
    if (editing) {
      await updateRecord('competitors', editing.id, {
        title,
        payload: form as unknown as Record<string, unknown>,
      });
    } else {
      await createRecord(
        'competitors',
        title,
        'competitors',
        'Tracked',
        form as unknown as Record<string, unknown>
      );
    }
    setModalOpen(false);
  };

  const handleCsvImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return;
    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    for (const line of lines.slice(1)) {
      const cells = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      const getVal = (name: string) => {
        const idx = headers.indexOf(name);
        return idx >= 0 ? cells[idx] || '' : '';
      };
      const brand = getVal('brand') || cells[0];
      if (!brand) continue;
      const cat = getVal('category') || 'Wellness';
      await createRecord('competitors', `${brand} — ${cat}`, 'competitors', 'Tracked', {
        brand,
        companyName: getVal('company') || brand,
        storefrontUrl: 'https://www.amazon.co.uk',
        asin: getVal('asin') || 'MANUAL-CSV',
        productTitle: getVal('title') || `${brand} ${cat}`,
        category: cat,
        sellingPriceGbp: Number(getVal('price') || 16.99),
        rating: Number(getVal('rating') || 4.4),
        reviewCount: Number(getVal('reviews') || 0),
        bsr: Number(getVal('bsr') || 0),
        estMonthlySales: 0,
        estMonthlyRevenueGbp: 0,
        variations: 'Imported CSV',
        mainKeywords: getVal('keywords') || '',
        listingQuality: 'Average',
        hasAPlusContent: true,
        packagingInfo: '',
        advantages: getVal('advantages') || '',
        weaknesses: getVal('weaknesses') || '',
        website: '',
        socialLinks: '',
        lastTrackedDate: new Date().toISOString().slice(0, 10),
        isResearchRecord: true,
      });
    }
    e.target.value = '';
  };

  const runCompetitorAgent = async () => {
    setAiBusy(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/ai/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          agentName: 'Competitor Research Agent',
          prompt:
            'Analyse our Amazon UK competitor research records. Summarise pricing bands, common competitor weaknesses, customer review gaps, and specific positioning advantages INHIRE PRODUCTS can exploit.',
          dataAsOf: new Date().toISOString(),
          businessContext: {
            competitors: records.competitors.map((c) => c.payload),
          },
        }),
      });
      const json = (await resp.json()) as { answer?: string; error?: string };
      setAiSummary(json.answer || json.error || 'No analysis generated.');
    } finally {
      setAiBusy(false);
    }
  };

  const columns: ColumnDef<WorkspaceRecord<CompetitorPayload>>[] = [
    {
      key: 'brand',
      header: 'Brand & Product',
      sortValue: (r) => r.payload.brand,
      render: (r) => (
        <div>
          <div className="font-semibold text-[#14263D]">{r.payload.brand}</div>
          <div className="text-xs text-slate-500">
            {r.payload.category} · ASIN: <span className="font-mono">{r.payload.asin}</span>
          </div>
        </div>
      ),
    },
    {
      key: 'price',
      header: 'Price (GBP)',
      align: 'right',
      sortValue: (r) => r.payload.sellingPriceGbp,
      render: (r) => <span className="font-mono">{formatGBP(r.payload.sellingPriceGbp)}</span>,
    },
    {
      key: 'rating',
      header: 'Rating & Reviews',
      align: 'right',
      sortValue: (r) => r.payload.rating,
      render: (r) => (
        <div className="text-right tabular-nums">
          <div className="font-mono font-medium">{r.payload.rating.toFixed(1)} / 5.0</div>
          <div className="text-[11px] text-slate-500">{formatNumber(r.payload.reviewCount)} reviews</div>
        </div>
      ),
    },
    {
      key: 'weaknesses',
      header: 'Review & Market Gaps',
      render: (r) => <p className="text-xs text-slate-600 max-w-xs line-clamp-2">{r.payload.weaknesses || '—'}</p>,
    },
    {
      key: 'status',
      header: 'Record Type',
      render: (r) => <StatusText status={r.payload.isResearchRecord ? 'Research Record' : r.status} />,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void deleteRecord('competitors', r.id);
          }}
          className="p-1.5 text-slate-400 hover:text-rose-700"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      ),
    },
  ];

  return (
    <div>
      <ModuleHeader
        title="Amazon UK Competitor Intelligence"
        description="Benchmark UK supplement competitors, pricing bands, BSR, A+ Content, and customer complaint gaps. Records represent research benchmarks."
        actions={
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              onChange={handleCsvImport}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E5E8EE] bg-white rounded-md text-xs font-medium text-[#14263D] hover:bg-[#F7F8FA]"
            >
              <Upload className="w-3.5 h-3.5" />
              Import CSV
            </button>
            <button
              type="button"
              onClick={() =>
                exportToPDF(
                  'inhire-uk-competitor-report',
                  'Amazon UK Competitor Intelligence Report',
                  'Research Benchmarks & Market Gaps',
                  ['Brand', 'Category', 'ASIN', 'Price', 'Rating', 'Reviews', 'Weakness / Gap'],
                  records.competitors.map((c) => [
                    c.payload.brand,
                    c.payload.category,
                    c.payload.asin,
                    formatGBP(c.payload.sellingPriceGbp),
                    c.payload.rating,
                    c.payload.reviewCount,
                    c.payload.weaknesses,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E5E8EE] bg-white rounded-md text-xs font-medium text-[#14263D] hover:bg-[#F7F8FA]"
            >
              <Download className="w-3.5 h-3.5" />
              PDF Report
            </button>
            <button
              type="button"
              onClick={runCompetitorAgent}
              disabled={aiBusy}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#14263D] bg-white rounded-md text-xs font-medium text-[#14263D] hover:bg-[#F5F1E8]"
            >
              <Bot className="w-3.5 h-3.5 text-[#176B68]" />
              {aiBusy ? 'Analysing...' : 'AI Market Gap Analysis'}
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
            >
              <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
              Add Competitor
            </button>
          </>
        }
      />

      {aiSummary && (
        <div className="bg-[#F5F1E8] border border-[#C6A66B]/40 rounded-lg p-5 mb-6">
          <div className="flex justify-between mb-2">
            <span className="text-xs font-semibold text-[#14263D]">Competitor Research Agent Synthesis</span>
            <button type="button" onClick={() => setAiSummary(null)} className="text-xs text-slate-500">
              Dismiss
            </button>
          </div>
          <div className="text-sm text-[#14263D] whitespace-pre-wrap leading-relaxed">{aiSummary}</div>
        </div>
      )}

      <DataTable
        data={records.competitors}
        columns={columns}
        isLoading={isLoading}
        onRowClick={openEdit}
        searchPlaceholder="Search brands, ASINs, weaknesses..."
        searchFilter={(r, term) =>
          r.payload.brand.toLowerCase().includes(term) ||
          r.payload.asin.toLowerCase().includes(term) ||
          r.payload.category.toLowerCase().includes(term) ||
          (r.payload.weaknesses || '').toLowerCase().includes(term)
        }
        toolbarExtra={
          <button
            type="button"
            onClick={() =>
              exportToCSV(
                'inhire-competitors',
                ['Brand', 'Category', 'ASIN', 'Price GBP', 'Rating', 'Reviews', 'BSR', 'Advantages', 'Weaknesses'],
                records.competitors.map((c) => [
                  c.payload.brand,
                  c.payload.category,
                  c.payload.asin,
                  c.payload.sellingPriceGbp,
                  c.payload.rating,
                  c.payload.reviewCount,
                  c.payload.bsr,
                  c.payload.advantages,
                  c.payload.weaknesses,
                ])
              )
            }
            className="px-2.5 py-1.5 border border-[#E5E8EE] rounded text-xs font-medium hover:bg-slate-50"
          >
            Export CSV
          </button>
        }
      />

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Competitor: ${editing.payload.brand}` : 'Add Competitor Research Record'}
        maxWidth="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Brand *</label>
              <input
                required
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Product Category</label>
              <input
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ASIN / Reference</label>
              <input
                value={form.asin}
                onChange={(e) => setForm({ ...form, asin: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Selling Price (£)</label>
              <input
                type="number"
                step="0.01"
                value={form.sellingPriceGbp}
                onChange={(e) => setForm({ ...form, sellingPriceGbp: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Rating</label>
              <input
                type="number"
                step="0.1"
                max={5}
                value={form.rating}
                onChange={(e) => setForm({ ...form, rating: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Review Count</label>
              <input
                type="number"
                value={form.reviewCount}
                onChange={(e) => setForm({ ...form, reviewCount: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Competitor Advantages</label>
            <textarea
              rows={2}
              value={form.advantages}
              onChange={(e) => setForm({ ...form, advantages: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Weaknesses &amp; Negative Review Insights</label>
            <textarea
              rows={2}
              value={form.weaknesses}
              onChange={(e) => setForm({ ...form, weaknesses: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Save Competitor
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
