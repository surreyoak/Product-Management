import React, { useState } from 'react';
import { Bot, Plus, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import { PRODUCT_IMAGES } from '../../lib/seedData';
import { formatGBP, formatNumber, formatUKDate } from '../../lib/formatters';
import { ModuleHeader } from '../ui/ModuleHeader';
import { DataTable, ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';
import { WorkspaceRecord } from '../../types/erp';
import { buildTeamRoster } from '../../lib/teamRoster';

const AD_PLATFORMS = ['Amazon Ads', 'Google Ads', 'Meta Ads', 'TikTok Ads', 'YouTube Ads', 'Email Marketing'];
const SOCIAL_PLATFORMS = ['Instagram', 'Facebook', 'TikTok', 'YouTube', 'Pinterest', 'LinkedIn'];
const SOCIAL_STAGES = ['Idea', 'Assigned', 'Content Creation', 'Internal Review', 'Approved', 'Scheduled', 'Published'];

export function MarketingAdsView() {
  const { records, createRecord, deleteRecord, isLoading } = useWorkspace();
  const { getIdToken } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [aiAdvice, setAiAdvice] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [form, setForm] = useState({
    title: '',
    platform: 'Amazon Ads',
    objective: 'Conversions',
    dailyBudgetGbp: 40,
    totalBudgetGbp: 1200,
    spendGbp: 0,
    revenueAttributedGbp: 0,
    clicks: 0,
    conversions: 0,
    assignedEmployee: 'Marcus Thorne',
    status: 'Active',
  });

  const totalSpend = records.marketing_campaigns.reduce((s, c) => s + Number(c.payload.spendGbp || 0), 0);
  const totalRev = records.marketing_campaigns.reduce((s, c) => s + Number(c.payload.revenueAttributedGbp || 0), 0);
  const overallRoas = totalSpend > 0 ? totalRev / totalSpend : 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    await createRecord('marketing_campaigns', form.title.trim(), 'marketing', form.status, form);
    setModalOpen(false);
  };

  const runAdAgent = async () => {
    setAiBusy(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/ai/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          agentName: 'Advertising Agent',
          prompt:
            'Evaluate our paid advertising campaigns across Amazon, Meta, Google, and TikTok. Identify high-ROAS winners, inefficient ACoS campaigns, and budget reallocation recommendations.',
          dataAsOf: new Date().toISOString(),
          businessContext: {
            campaigns: records.marketing_campaigns.map((c) => ({ title: c.title, status: c.status, ...c.payload })),
          },
        }),
      });
      const json = (await resp.json()) as { answer?: string; error?: string };
      setAiAdvice(json.answer || json.error || 'No recommendations returned.');
    } finally {
      setAiBusy(false);
    }
  };

  const columns: ColumnDef<WorkspaceRecord<any>>[] = [
    {
      key: 'title',
      header: 'Campaign',
      render: (r) => (
        <div>
          <div className="font-semibold text-[#14263D]">{r.title}</div>
          <div className="text-xs text-slate-500">
            {r.payload.platform} · {r.payload.objective} · {r.payload.assignedEmployee}
          </div>
        </div>
      ),
    },
    {
      key: 'spend',
      header: 'Spend',
      align: 'right',
      render: (r) => <span className="font-mono">{formatGBP(r.payload.spendGbp)}</span>,
    },
    {
      key: 'rev',
      header: 'Revenue',
      align: 'right',
      render: (r) => <span className="font-mono font-semibold">{formatGBP(r.payload.revenueAttributedGbp)}</span>,
    },
    {
      key: 'roas',
      header: 'ROAS / ACoS',
      align: 'right',
      render: (r) => {
        const spend = Number(r.payload.spendGbp || 0);
        const rev = Number(r.payload.revenueAttributedGbp || 0);
        const roas = spend > 0 ? rev / spend : 0;
        const acos = rev > 0 ? (spend / rev) * 100 : 0;
        return (
          <span className="font-mono text-xs tabular-nums">
            {roas.toFixed(2)}x · {acos.toFixed(1)}%
          </span>
        );
      },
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
        <button type="button" onClick={() => void deleteRecord('marketing_campaigns', r.id)} className="p-1.5 text-slate-400 hover:text-rose-700">
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      ),
    },
  ];

  return (
    <div>
      <ModuleHeader
        title="Marketing & Advertising"
        description="Manage Amazon, Google, Meta, TikTok, and YouTube campaigns alongside UK GDPR-compliant email retention workflows."
        actions={
          <>
            <button
              type="button"
              onClick={runAdAgent}
              disabled={aiBusy}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#14263D] bg-white rounded-md text-xs font-medium text-[#14263D] hover:bg-[#F5F1E8]"
            >
              <Bot className="w-3.5 h-3.5 text-[#176B68]" />
              {aiBusy ? 'Optimising...' : 'AI Ad Optimiser'}
            </button>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
            >
              <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
              New Campaign
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="bg-white border border-[#E5E8EE] rounded-lg p-4">
          <div className="text-xs text-slate-500">Total Ad Spend</div>
          <div className="text-xl font-semibold font-mono text-[#14263D] mt-1 tabular-nums">{formatGBP(totalSpend)}</div>
        </div>
        <div className="bg-white border border-[#E5E8EE] rounded-lg p-4">
          <div className="text-xs text-slate-500">Attributed Revenue</div>
          <div className="text-xl font-semibold font-mono text-[#176B68] mt-1 tabular-nums">{formatGBP(totalRev)}</div>
        </div>
        <div className="bg-white border border-[#E5E8EE] rounded-lg p-4">
          <div className="text-xs text-slate-500">Blended ROAS</div>
          <div className="text-xl font-semibold font-mono text-[#14263D] mt-1 tabular-nums">{overallRoas.toFixed(2)}x</div>
        </div>
      </div>

      {aiAdvice && (
        <div className="bg-[#F5F1E8] border border-[#C6A66B]/40 rounded-lg p-5 mb-6">
          <div className="flex justify-between mb-2">
            <span className="text-xs font-semibold text-[#14263D]">Advertising Agent Recommendations</span>
            <button type="button" onClick={() => setAiAdvice(null)} className="text-xs text-slate-500">
              Dismiss
            </button>
          </div>
          <div className="text-sm text-[#14263D] whitespace-pre-wrap leading-relaxed">{aiAdvice}</div>
        </div>
      )}

      <DataTable
        data={records.marketing_campaigns}
        columns={columns}
        isLoading={isLoading}
        searchPlaceholder="Search campaigns or channels..."
        searchFilter={(r, t) => r.title.toLowerCase().includes(t) || String(r.payload.platform).toLowerCase().includes(t)}
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Create Marketing Campaign" maxWidth="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Campaign Name *</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Platform</label>
              <select
                value={form.platform}
                onChange={(e) => setForm({ ...form, platform: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              >
                {AD_PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Daily Budget (£)</label>
              <input
                type="number"
                value={form.dailyBudgetGbp}
                onChange={(e) => setForm({ ...form, dailyBudgetGbp: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Attributed Revenue (£)</label>
              <input
                type="number"
                value={form.revenueAttributedGbp}
                onChange={(e) => setForm({ ...form, revenueAttributedGbp: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Save Campaign
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function SocialMediaView() {
  const { records, usersList, createRecord, updateRecord, deleteRecord } = useWorkspace();
  const { profile, firebaseUser, effectiveRole } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);

  const isAdmin = effectiveRole === 'Super Admin' || effectiveRole === 'Business Manager';
  const teamRoster = buildTeamRoster(usersList, records.employees, profile);

  const [form, setForm] = useState({
    title: '',
    platform: 'Instagram',
    contentFormat: 'Reel' as 'Post' | 'Reel' | 'Carousel' | 'Story',
    contentType: 'Reel / Short Video',
    caption: '',
    hashtags: '#InhireProducts #UKWellness',
    scheduledDate: new Date().toISOString().slice(0, 10),
    assignedTo: profile?.fullName || teamRoster[0]?.name || 'Social Media Manager',
    status: 'Assigned',
    assetUrl: PRODUCT_IMAGES.multivitamin,
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const contentTypeLabel =
      form.contentFormat === 'Reel'
        ? 'Reel / Short Video'
        : form.contentFormat === 'Carousel'
          ? 'Carousel Post'
          : form.contentFormat === 'Story'
            ? 'Story Sequence'
            : 'Static / Photo Post';
    await createRecord(
      'social_posts',
      form.title.trim(),
      'social',
      form.status,
      {
        ...form,
        contentType: contentTypeLabel,
        createdDate: new Date().toISOString().slice(0, 10),
        createdByName: profile?.fullName || profile?.email || 'Team Member',
        createdByUid: firebaseUser?.uid || '',
      },
      false
    );
    setForm((prev) => ({ ...prev, title: '', caption: '' }));
    setModalOpen(false);
  };

  return (
    <div>
      <ModuleHeader
        title="Social Media Content Studio"
        description="Plan and approve Instagram, Facebook, TikTok, YouTube, Pinterest, and LinkedIn posts and reels across the Idea-to-Published workflow."
        actions={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
          >
            <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
            Add Post / Reel
          </button>
        }
      />

      {/* Brand Visual Asset Library */}
      <div className="bg-white border border-[#E5E8EE] rounded-lg p-5 mb-6">
        <h2 className="text-sm font-semibold text-[#14263D] mb-3">Brand Photography &amp; Packaging Library</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            ['Multivitamin Bottle', PRODUCT_IMAGES.multivitamin],
            ['Magnesium Apothecary Jar', PRODUCT_IMAGES.magnesium],
            ['Electrolyte Tub & Stick', PRODUCT_IMAGES.electrolytes],
            ['Brand Packaging Flatlay', PRODUCT_IMAGES.packagingSuite],
          ].map(([label, src]) => (
            <div key={label} className="border border-[#E5E8EE] rounded-md overflow-hidden">
              <img src={src} alt={label} referrerPolicy="no-referrer" className="w-full h-32 object-cover" />
              <div className="p-2 text-xs font-medium text-[#14263D]">{label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Content Pipeline Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {records.social_posts.map((post) => {
          const fmt =
            post.payload.contentFormat ||
            (String(post.payload.contentType || '').toLowerCase().includes('reel') ? 'Reel' : 'Post');
          return (
            <div key={post.id} className="bg-white border border-[#E5E8EE] rounded-lg p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold text-[#176B68]">
                    {fmt} · {post.payload.platform}
                  </span>
                  <StatusText status={post.status} isDemo={post.isDemoData} />
                </div>
                <h3 className="text-sm font-semibold text-[#14263D]">{post.title}</h3>
                <p className="text-xs text-slate-600 mt-1.5">{post.payload.caption}</p>
                <div className="text-[11px] font-mono text-slate-400 mt-2">
                  Due: {formatUKDate(post.payload.scheduledDate)} · Owner: {post.payload.assignedTo || 'Unassigned'}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-[#E5E8EE] flex items-center justify-between gap-2">
                <select
                  value={post.status}
                  onChange={(e) => void updateRecord('social_posts', post.id, { status: e.target.value })}
                  className="text-xs border border-[#E5E8EE] rounded px-2 py-1 bg-[#F7F8FA]"
                >
                  {SOCIAL_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                {(isAdmin || (Boolean(firebaseUser?.uid) && post.ownerId === firebaseUser?.uid)) && (
                  <button type="button" onClick={() => void deleteRecord('social_posts', post.id)} className="p-1.5 text-slate-400 hover:text-rose-700">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="New Social Media Post / Reel" maxWidth="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Post / Reel Title *</label>
              <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Content Format</label>
              <select
                value={form.contentFormat}
                onChange={(e) => setForm({ ...form, contentFormat: e.target.value as 'Post' | 'Reel' | 'Carousel' | 'Story' })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              >
                <option value="Post">Post</option>
                <option value="Reel">Reel / Short Video</option>
                <option value="Carousel">Carousel</option>
                <option value="Story">Story</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Platform</label>
              <select value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md">
                {SOCIAL_PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Team Member</label>
              <select
                value={form.assignedTo}
                onChange={(e) => setForm({ ...form, assignedTo: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md bg-white text-[#14263D]"
              >
                {teamRoster.map((m) => (
                  <option key={m.uid || m.name} value={m.name}>
                    {m.name} — {m.role} ({m.department})
                  </option>
                ))}
                {!teamRoster.some((m) => m.name === form.assignedTo) && form.assignedTo && (
                  <option value={form.assignedTo}>{form.assignedTo}</option>
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Scheduled Date</label>
              <input
                type="date"
                value={form.scheduledDate}
                onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Caption</label>
            <textarea rows={3} value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Save Post / Reel
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function InfluencersView() {
  const { records, createRecord, deleteRecord, isLoading } = useWorkspace();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    platform: 'TikTok',
    audienceSize: 25000,
    engagementRatePct: 4.5,
    location: 'London, UK',
    niche: 'Wellness & Fitness',
    agreedFeeGbp: 200,
    discountCode: 'INHIRE15',
    attributedSalesGbp: 0,
    status: 'Active',
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    await createRecord('influencers', form.title.trim(), 'influencers', form.status, form);
    setModalOpen(false);
  };

  const columns: ColumnDef<WorkspaceRecord<any>>[] = [
    {
      key: 'name',
      header: 'Creator',
      render: (r) => (
        <div>
          <div className="font-semibold text-[#14263D]">{r.title}</div>
          <div className="text-xs text-slate-500">
            {r.payload.platform} · {r.payload.niche} · {r.payload.location}
          </div>
        </div>
      ),
    },
    {
      key: 'aud',
      header: 'Followers / Eng.',
      align: 'right',
      render: (r) => (
        <span className="font-mono text-xs tabular-nums">
          {formatNumber(r.payload.audienceSize)} · {r.payload.engagementRatePct}%
        </span>
      ),
    },
    {
      key: 'code',
      header: 'Discount Code',
      render: (r) => <span className="font-mono text-xs">{r.payload.discountCode}</span>,
    },
    {
      key: 'sales',
      header: 'Fee / Attributed Sales',
      align: 'right',
      render: (r) => (
        <span className="font-mono text-xs tabular-nums">
          {formatGBP(r.payload.agreedFeeGbp)} → {formatGBP(r.payload.attributedSalesGbp)}
        </span>
      ),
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
        <button type="button" onClick={() => void deleteRecord('influencers', r.id)} className="p-1.5 text-slate-400 hover:text-rose-700">
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      ),
    },
  ];

  return (
    <div>
      <ModuleHeader
        title="Influencer & Creator CRM"
        description="Manage UK wellness creator partnerships, discount codes, affiliate links, and attributed campaign revenue."
        actions={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
          >
            <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
            Add Influencer
          </button>
        }
      />

      <DataTable
        data={records.influencers}
        columns={columns}
        isLoading={isLoading}
        searchPlaceholder="Search creators, discount codes, niches..."
        searchFilter={(r, t) => r.title.toLowerCase().includes(t) || String(r.payload.discountCode).toLowerCase().includes(t)}
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Add Influencer Partner" maxWidth="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Creator Name &amp; Handle *</label>
              <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Discount Code</label>
              <input value={form.discountCode} onChange={(e) => setForm({ ...form, discountCode: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Save Influencer
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
