import React, { useEffect, useState } from 'react';
import { Globe, Plus, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import { WorkspaceRecord } from '../../types/erp';
import { formatGBP, formatNumber } from '../../lib/formatters';
import { ModuleHeader } from '../ui/ModuleHeader';
import { DataTable, ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

interface WebPagePayload {
  slug: string;
  type: 'Product Page' | 'Category Page' | 'Blog Article' | 'Landing Page';
  metaTitle: string;
  metaDescription: string;
  targetKeyword: string;
  organicTraffic: number;
  keywordRank: number;
  seoScore: number;
}

export function WebsiteShopifyView() {
  const { records, createRecord, updateRecord, deleteRecord, isLoading } = useWorkspace();
  const { getIdToken } = useAuth();
  const [shopifyConnected, setShopifyConnected] = useState(false);
  const [ga4Connected, setGa4Connected] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WorkspaceRecord<WebPagePayload> | null>(null);

  const [form, setForm] = useState<WebPagePayload & { title: string; status: string }>({
    title: '',
    status: 'Draft',
    slug: '/products/',
    type: 'Product Page',
    metaTitle: '',
    metaDescription: '',
    targetKeyword: '',
    organicTraffic: 0,
    keywordRank: 0,
    seoScore: 80,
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
        setShopifyConnected(Boolean(json.connectors['Shopify Storefront & Admin']));
        setGa4Connected(Boolean(json.connectors['Google Analytics 4']));
      }
    })();
  }, [getIdToken]);

  const shopifyOrders = records.orders.filter((o) => o.payload.channel === 'Shopify UK');
  const shopifyRevenue = shopifyOrders.reduce((s, o) => s + Number(o.payload.grossAmountGbp || 0), 0);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const { title, status, ...payload } = form;
    if (editing) {
      await updateRecord('website_pages', editing.id, {
        title: title.trim(),
        status,
        payload: payload as unknown as Record<string, unknown>,
      });
    } else {
      await createRecord(
        'website_pages',
        title.trim(),
        'website',
        status,
        payload as unknown as Record<string, unknown>
      );
    }
    setModalOpen(false);
  };

  const columns: ColumnDef<WorkspaceRecord<WebPagePayload>>[] = [
    {
      key: 'title',
      header: 'Page & Slug',
      render: (r) => (
        <div>
          <div className="font-semibold text-[#14263D]">{r.title}</div>
          <div className="text-xs text-slate-500 font-mono">
            {r.payload.slug} · {r.payload.type}
          </div>
        </div>
      ),
    },
    {
      key: 'keyword',
      header: 'Target Keyword & Rank',
      render: (r) => (
        <div className="text-xs">
          <div className="text-[#14263D]">{r.payload.targetKeyword}</div>
          <div className="text-slate-500 tabular-nums">UK Rank: #{r.payload.keywordRank || '—'}</div>
        </div>
      ),
    },
    {
      key: 'traffic',
      header: 'Organic Sessions',
      align: 'right',
      render: (r) => <span className="font-mono text-xs">{formatNumber(r.payload.organicTraffic)}</span>,
    },
    {
      key: 'seo',
      header: 'SEO Score',
      align: 'right',
      render: (r) => <span className="font-mono font-semibold">{r.payload.seoScore}/100</span>,
    },
    {
      key: 'status',
      header: 'Status',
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
            void deleteRecord('website_pages', r.id);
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
        title="Official Website & Shopify UK"
        description="Manage INHIRE UK website SEO, product pages, blog articles, Shopify order revenue, and GA4 / Search Console connectivity."
        actions={
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
          >
            <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
            Add SEO / Content Page
          </button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="bg-white border border-[#E5E8EE] rounded-lg p-4">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Globe className="w-4 h-4 text-[#176B68]" />
            <span>Shopify &amp; GA4 Connection</span>
          </div>
          <div className="text-sm font-semibold text-[#14263D] mt-2">
            Shopify: {shopifyConnected ? 'Connected' : 'Disconnected'} · GA4: {ga4Connected ? 'Connected' : 'Disconnected'}
          </div>
          <div className="text-xs text-slate-500 mt-1">Domain: inhireproducts.co.uk</div>
        </div>
        <div className="bg-white border border-[#E5E8EE] rounded-lg p-4">
          <div className="text-xs text-slate-500">Shopify UK Orders</div>
          <div className="text-xl font-semibold font-mono text-[#14263D] mt-1 tabular-nums">
            {formatNumber(shopifyOrders.length)}
          </div>
          <div className="text-xs text-slate-400 mt-1">Recorded in order ledger</div>
        </div>
        <div className="bg-white border border-[#E5E8EE] rounded-lg p-4">
          <div className="text-xs text-slate-500">Shopify UK Revenue</div>
          <div className="text-xl font-semibold font-mono text-[#14263D] mt-1 tabular-nums">
            {formatGBP(shopifyRevenue)}
          </div>
          <div className="text-xs text-slate-400 mt-1">Gross direct-to-consumer sales</div>
        </div>
      </div>

      <DataTable
        data={records.website_pages}
        columns={columns}
        isLoading={isLoading}
        onRowClick={(r) => {
          setEditing(r);
          setForm({ ...r.payload, title: r.title, status: r.status });
          setModalOpen(true);
        }}
        searchPlaceholder="Search slugs, meta titles, target keywords..."
        searchFilter={(r, t) =>
          r.title.toLowerCase().includes(t) ||
          r.payload.slug.toLowerCase().includes(t) ||
          r.payload.targetKeyword.toLowerCase().includes(t)
        }
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Website SEO & Page Record" maxWidth="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Page Title *</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">URL Slug</label>
              <input
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Keyword</label>
              <input
                value={form.targetKeyword}
                onChange={(e) => setForm({ ...form, targetKeyword: e.target.value })}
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
                <option value="Draft">Draft</option>
                <option value="Published">Published</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Meta Title</label>
            <input
              value={form.metaTitle}
              onChange={(e) => setForm({ ...form, metaTitle: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Meta Description</label>
            <textarea
              rows={2}
              value={form.metaDescription}
              onChange={(e) => setForm({ ...form, metaDescription: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Save Page
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
