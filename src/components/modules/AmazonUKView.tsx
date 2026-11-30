import React, { useEffect, useState } from 'react';
import { Bot, PlugZap, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import { WorkspaceRecord } from '../../types/erp';
import { formatGBP, formatNumber } from '../../lib/formatters';
import { ModuleHeader } from '../ui/ModuleHeader';
import { DataTable, ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

interface AmazonListingPayload {
  sku: string;
  asin: string;
  category: string;
  priceGbp: number;
  bulletPoints: string[];
  description: string;
  backendTerms: string;
  fbaStock: number;
  fbmStock: number;
  sessions30d: number;
  conversionRatePct: number;
  hasAPlus: boolean;
  lastSyncAt: string;
  syncSource: string;
}

export function AmazonUKView() {
  const { records, createRecord, updateRecord, deleteRecord, isLoading } = useWorkspace();
  const { getIdToken } = useAuth();
  const [spApiConnected, setSpApiConnected] = useState(false);
  const [adsConnected, setAdsConnected] = useState(false);
  const [tab, setTab] = useState<'listings' | 'ads'>('listings');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WorkspaceRecord<AmazonListingPayload> | null>(null);
  const [aiContent, setAiContent] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const [form, setForm] = useState<AmazonListingPayload & { title: string; status: string }>({
    title: '',
    status: 'Draft Listing',
    sku: '',
    asin: '',
    category: 'Health & Personal Care > Vitamins',
    priceGbp: 18.99,
    bulletPoints: ['', '', '', '', ''],
    description: '',
    backendTerms: '',
    fbaStock: 0,
    fbmStock: 0,
    sessions30d: 0,
    conversionRatePct: 0,
    hasAPlus: true,
    lastSyncAt: 'Manual Entry',
    syncSource: 'Manual',
  });

  useEffect(() => {
    (async () => {
      const token = await getIdToken();
      if (!token) return;
      const resp = await fetch('/api/integrations/status', {
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => null);
      if (resp && resp.ok) {
        const json = (await resp.json()) as { connectors: Record<string, boolean> };
        setSpApiConnected(Boolean(json.connectors['Amazon Seller Central (SP-API)']));
        setAdsConnected(Boolean(json.connectors['Amazon Ads API']));
      }
    })();
  }, [getIdToken]);

  const openEdit = (rec: WorkspaceRecord<AmazonListingPayload>) => {
    setEditing(rec);
    const p = rec.payload;
    setForm({
      ...p,
      title: rec.title,
      status: rec.status,
      bulletPoints: p.bulletPoints?.length === 5 ? p.bulletPoints : [
        p.bulletPoints?.[0] || '',
        p.bulletPoints?.[1] || '',
        p.bulletPoints?.[2] || '',
        p.bulletPoints?.[3] || '',
        p.bulletPoints?.[4] || '',
      ],
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const { title, status, ...payload } = form;
    if (editing) {
      await updateRecord('amazon_listings', editing.id, {
        title: title.trim(),
        status,
        payload: payload as unknown as Record<string, unknown>,
      });
    } else {
      await createRecord(
        'amazon_listings',
        title.trim(),
        'amazon',
        status,
        payload as unknown as Record<string, unknown>
      );
    }
    setModalOpen(false);
  };

  const runListingAgent = async (agentName: 'Amazon SEO Agent' | 'Listing Content Agent') => {
    setAiBusy(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/ai/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          agentName,
          prompt:
            agentName === 'Amazon SEO Agent'
              ? 'Audit our Amazon UK listings and backend search terms, and suggest high-intent UK keyword improvements.'
              : 'Draft a compliant UK Amazon title, 5 benefit-led bullet points, and backend search terms for INHIRE Adult Multivitamin Gummies without unapproved health claims.',
          dataAsOf: new Date().toISOString(),
          businessContext: {
            listings: records.amazon_listings.map((l) => ({ title: l.title, ...l.payload })),
            competitors: records.competitors.slice(0, 5).map((c) => c.payload),
          },
        }),
      });
      const json = (await resp.json()) as { answer?: string; error?: string };
      setAiContent(json.answer || json.error || 'No suggestions returned.');
    } finally {
      setAiBusy(false);
    }
  };

  const amazonAds = records.marketing_campaigns.filter((c) => c.payload.platform === 'Amazon Ads');

  const listingColumns: ColumnDef<WorkspaceRecord<AmazonListingPayload>>[] = [
    {
      key: 'title',
      header: 'Amazon UK Listing',
      render: (r) => (
        <div>
          <div className="font-semibold text-[#14263D]">{r.title}</div>
          <div className="text-xs text-slate-500 font-mono">
            SKU: {r.payload.sku} · ASIN: {r.payload.asin} · Source: {r.payload.syncSource}
          </div>
        </div>
      ),
    },
    {
      key: 'price',
      header: 'Price',
      align: 'right',
      render: (r) => <span className="font-mono">{formatGBP(r.payload.priceGbp)}</span>,
    },
    {
      key: 'stock',
      header: 'FBA / FBM Stock',
      align: 'right',
      render: (r) => (
        <span className="font-mono text-xs tabular-nums">
          {r.payload.fbaStock} FBA / {r.payload.fbmStock} FBM
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Listing Status',
      render: (r) => <StatusText status={r.status} isDemo={r.isDemoData} />,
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
            void deleteRecord('amazon_listings', r.id);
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
        title="Amazon UK Seller Central"
        description="Manage Amazon UK product listings, 5-bullet copy, backend SEO terms, FBA/FBM inventory, and Sponsored Ads."
        actions={
          <>
            <button
              type="button"
              onClick={() => runListingAgent('Amazon SEO Agent')}
              disabled={aiBusy}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E5E8EE] bg-white rounded-md text-xs font-medium text-[#14263D] hover:bg-[#F7F8FA]"
            >
              <Bot className="w-3.5 h-3.5 text-[#176B68]" />
              Amazon SEO Audit
            </button>
            <button
              type="button"
              onClick={() => runListingAgent('Listing Content Agent')}
              disabled={aiBusy}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#14263D] bg-white rounded-md text-xs font-medium text-[#14263D] hover:bg-[#F5F1E8]"
            >
              <Bot className="w-3.5 h-3.5 text-[#C6A66B]" />
              Draft Listing Copy
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
            >
              <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
              New Listing Draft
            </button>
          </>
        }
      />

      {/* Honest SP-API Connection Status */}
      <div className="bg-white border border-[#E5E8EE] rounded-lg p-4 mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <PlugZap className={`w-5 h-5 ${spApiConnected ? 'text-[#176B68]' : 'text-amber-600'}`} />
          <div>
            <div className="text-xs font-semibold text-[#14263D]">
              Amazon UK SP-API: {spApiConnected ? 'Connected' : 'Disconnected (Manual Workspace Mode)'}
            </div>
            <div className="text-xs text-slate-500">
              Amazon Ads API: {adsConnected ? 'Connected' : 'Disconnected'} · Marketplace: A1F83G8C2ARO7P (amazon.co.uk)
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{spApiConnected ? 'Live SP-API enabled' : 'Configure SP-API secrets in Settings to enable live sync'}</span>
        </div>
      </div>

      <div className="flex gap-2 mb-5">
        <button
          type="button"
          onClick={() => setTab('listings')}
          className={`px-4 py-2 rounded-md text-xs font-medium ${
            tab === 'listings' ? 'bg-[#14263D] text-white' : 'bg-white border border-[#E5E8EE] text-slate-600'
          }`}
        >
          Product Listings &amp; SEO ({records.amazon_listings.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('ads')}
          className={`px-4 py-2 rounded-md text-xs font-medium ${
            tab === 'ads' ? 'bg-[#14263D] text-white' : 'bg-white border border-[#E5E8EE] text-slate-600'
          }`}
        >
          Amazon Advertising ({amazonAds.length})
        </button>
      </div>

      {aiContent && (
        <div className="bg-[#F5F1E8] border border-[#C6A66B]/40 rounded-lg p-5 mb-6">
          <div className="flex justify-between mb-2">
            <span className="text-xs font-semibold text-[#14263D]">Amazon Listing &amp; SEO Agent Output</span>
            <button type="button" onClick={() => setAiContent(null)} className="text-xs text-slate-500">
              Close
            </button>
          </div>
          <div className="text-sm text-[#14263D] whitespace-pre-wrap leading-relaxed">{aiContent}</div>
        </div>
      )}

      {tab === 'listings' ? (
        <DataTable
          data={records.amazon_listings}
          columns={listingColumns}
          isLoading={isLoading}
          onRowClick={openEdit}
          searchPlaceholder="Search ASINs, SKUs, listing titles..."
          searchFilter={(r, t) =>
            r.title.toLowerCase().includes(t) ||
            r.payload.sku.toLowerCase().includes(t) ||
            r.payload.asin.toLowerCase().includes(t)
          }
        />
      ) : (
        <div className="bg-white border border-[#E5E8EE] rounded-lg overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F7F8FA] border-b border-[#E5E8EE] text-xs font-semibold text-slate-600">
                <th className="px-4 py-3">Campaign</th>
                <th className="px-4 py-3 text-right">Daily Budget</th>
                <th className="px-4 py-3 text-right">Spend</th>
                <th className="px-4 py-3 text-right">Ad Sales</th>
                <th className="px-4 py-3 text-right">ACoS</th>
                <th className="px-4 py-3 text-right">ROAS</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E8EE] text-sm">
              {amazonAds.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-xs text-slate-500">
                    No Amazon Ads campaigns recorded yet. Add one under Marketing &amp; Ads.
                  </td>
                </tr>
              ) : (
                amazonAds.map((c) => {
                  const spend = Number(c.payload.spendGbp || 0);
                  const sales = Number(c.payload.revenueAttributedGbp || 0);
                  const acos = sales > 0 ? (spend / sales) * 100 : 0;
                  const roas = spend > 0 ? sales / spend : 0;
                  return (
                    <tr key={c.id} className="hover:bg-[#F7F8FA]">
                      <td className="px-4 py-3 font-medium text-[#14263D]">{c.title}</td>
                      <td className="px-4 py-3 text-right font-mono">{formatGBP(c.payload.dailyBudgetGbp)}</td>
                      <td className="px-4 py-3 text-right font-mono">{formatGBP(spend)}</td>
                      <td className="px-4 py-3 text-right font-mono">{formatGBP(sales)}</td>
                      <td className="px-4 py-3 text-right font-mono">{acos.toFixed(1)}%</td>
                      <td className="px-4 py-3 text-right font-mono">{roas.toFixed(2)}x</td>
                      <td className="px-4 py-3">
                        <StatusText status={c.status} isDemo={c.isDemoData} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Listing: ${editing.payload.sku}` : 'New Amazon UK Listing'}
        maxWidth="xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Product Title *</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Listing Price (£)</label>
              <input
                type="number"
                step="0.01"
                value={form.priceGbp}
                onChange={(e) => setForm({ ...form, priceGbp: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">SKU</label>
              <input
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ASIN</label>
              <input
                value={form.asin}
                onChange={(e) => setForm({ ...form, asin: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">FBA Stock</label>
              <input
                type="number"
                value={form.fbaStock}
                onChange={(e) => setForm({ ...form, fbaStock: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              >
                <option value="Draft Listing">Draft Listing</option>
                <option value="Ready for Review">Ready for Review</option>
                <option value="Active">Active</option>
                <option value="Suppressed">Suppressed</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">5 Amazon Bullet Points</label>
            {form.bulletPoints.map((b, i) => (
              <input
                key={i}
                value={b}
                placeholder={`Bullet point ${i + 1}`}
                onChange={(e) => {
                  const next = [...form.bulletPoints];
                  next[i] = e.target.value;
                  setForm({ ...form, bulletPoints: next });
                }}
                className="w-full px-3 py-1.5 text-xs border border-[#E5E8EE] rounded-md"
              />
            ))}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Backend Search Terms (max 249 bytes)</label>
            <input
              value={form.backendTerms}
              onChange={(e) => setForm({ ...form, backendTerms: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-[#E5E8EE] rounded-md font-mono"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Save Listing
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
