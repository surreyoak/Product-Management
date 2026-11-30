import React, { useState } from 'react';
import { Bot, Plus, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import { CustomerRecord } from '../../types/erp';
import { formatGBP } from '../../lib/formatters';
import { ModuleHeader } from '../ui/ModuleHeader';
import { DataTable, ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

const SEGMENTS: CustomerRecord['segment'][] = ['New', 'Returning', 'VIP', 'High-Value', 'Inactive', 'Subscription'];
const SUPPORT_STATES: CustomerRecord['supportStatus'][] = ['None', 'Open', 'In Progress', 'Resolved', 'Escalated'];

export function CustomersView() {
  const { customers, createCustomer, updateCustomer, deleteCustomer, isLoading } = useWorkspace();
  const { getIdToken } = useAuth();
  const [segmentFilter, setSegmentFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerRecord | null>(null);
  const [aiDraft, setAiDraft] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const [form, setForm] = useState<Omit<CustomerRecord, 'id' | 'workspaceId' | 'ownerId' | 'createdAt' | 'updatedAt'>>({
    fullName: '',
    email: '',
    telephone: '',
    city: 'London, UK',
    segment: 'New',
    totalOrders: 1,
    totalSpendGbp: 18.99,
    ltvGbp: 18.99,
    marketingConsent: false,
    supportStatus: 'None',
    ticketSubject: '',
    ticketPriority: 'Low',
    assignedAgent: 'Customer Support Desk',
    notes: '',
  });

  const filtered = customers.filter((c) => segmentFilter === 'All' || c.segment === segmentFilter);

  const openEdit = (c: CustomerRecord) => {
    setEditing(c);
    setAiDraft(null);
    setForm({
      fullName: c.fullName,
      email: c.email,
      telephone: c.telephone || '',
      city: c.city || '',
      segment: c.segment,
      totalOrders: c.totalOrders,
      totalSpendGbp: c.totalSpendGbp,
      ltvGbp: c.ltvGbp,
      marketingConsent: c.marketingConsent,
      supportStatus: c.supportStatus,
      ticketSubject: c.ticketSubject || '',
      ticketPriority: c.ticketPriority || 'Low',
      assignedAgent: c.assignedAgent || 'Customer Support Desk',
      notes: c.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim()) return;
    if (editing) {
      await updateCustomer(editing.id, form);
    } else {
      await createCustomer(form);
    }
    setModalOpen(false);
  };

  const draftSupportReply = async () => {
    if (!form.ticketSubject && !form.notes) return;
    setAiBusy(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/ai/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          agentName: 'Customer Support Agent',
          prompt: `Draft a polite, UK-English customer support resolution reply for customer ${form.fullName} regarding: "${form.ticketSubject}". Notes: "${form.notes}".`,
          dataAsOf: new Date().toISOString(),
          businessContext: {
            customerSegment: form.segment,
            totalOrders: form.totalOrders,
            supportStatus: form.supportStatus,
            priority: form.ticketPriority,
          },
        }),
      });
      const json = (await resp.json()) as { answer?: string; error?: string };
      setAiDraft(json.answer || json.error || 'No draft returned.');
    } finally {
      setAiBusy(false);
    }
  };

  const columns: ColumnDef<CustomerRecord>[] = [
    {
      key: 'name',
      header: 'Customer',
      render: (c) => (
        <div>
          <div className="font-semibold text-[#14263D]">{c.fullName}</div>
          <div className="text-xs text-slate-500">
            {c.email} · {c.city || 'UK'}
          </div>
        </div>
      ),
    },
    {
      key: 'segment',
      header: 'Segment & Consent',
      render: (c) => (
        <div className="text-xs">
          <div className="font-medium text-[#14263D]">{c.segment}</div>
          <div className="text-slate-500">{c.marketingConsent ? 'Opted-in' : 'No marketing consent'}</div>
        </div>
      ),
    },
    {
      key: 'ltv',
      header: 'Orders / LTV',
      align: 'right',
      render: (c) => (
        <div className="text-right tabular-nums">
          <div className="font-mono font-semibold">{formatGBP(c.ltvGbp)}</div>
          <div className="text-[11px] text-slate-500">{c.totalOrders} orders</div>
        </div>
      ),
    },
    {
      key: 'support',
      header: 'Support Ticket',
      render: (c) => (
        <div>
          <StatusText status={c.supportStatus === 'None' ? 'Active' : c.supportStatus} isDemo={c.isDemoData} />
          {c.ticketSubject && <div className="text-xs text-slate-500 truncate max-w-[200px]">{c.ticketSubject}</div>}
        </div>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (c) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void deleteCustomer(c.id);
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
        title="Customer CRM & Support Desk"
        description="PII-protected customer records, lifetime value segmentation, UK marketing consent tracking, and support ticket management."
        actions={
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setAiDraft(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
          >
            <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
            Add Customer
          </button>
        }
      />

      <DataTable
        data={filtered}
        columns={columns}
        isLoading={isLoading}
        onRowClick={openEdit}
        searchPlaceholder="Search customers, emails, support tickets..."
        searchFilter={(c, t) =>
          c.fullName.toLowerCase().includes(t) ||
          c.email.toLowerCase().includes(t) ||
          (c.ticketSubject || '').toLowerCase().includes(t)
        }
        toolbarExtra={
          <select
            value={segmentFilter}
            onChange={(e) => setSegmentFilter(e.target.value)}
            className="text-xs border border-[#E5E8EE] rounded-md px-2.5 py-1.5 bg-[#F7F8FA]"
          >
            <option value="All">All Segments</option>
            {SEGMENTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        }
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Customer: ${editing.fullName}` : 'Add Customer Profile'} maxWidth="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
              <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email *</label>
              <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Segment</label>
              <select value={form.segment} onChange={(e) => setForm({ ...form, segment: e.target.value as CustomerRecord['segment'] })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md">
                {SEGMENTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Support Status</label>
              <select value={form.supportStatus} onChange={(e) => setForm({ ...form, supportStatus: e.target.value as CustomerRecord['supportStatus'] })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md">
                {SUPPORT_STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Support Ticket Subject</label>
              <input value={form.ticketSubject} onChange={(e) => setForm({ ...form, ticketSubject: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
            </div>
            <label className="flex items-center gap-2 text-xs text-[#14263D] pt-6">
              <input type="checkbox" checked={form.marketingConsent} onChange={(e) => setForm({ ...form, marketingConsent: e.target.checked })} />
              <span>UK Marketing Email Consent Granted</span>
            </label>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Internal Notes &amp; History</label>
            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
          </div>

          {editing && form.ticketSubject && (
            <div className="pt-2 border-t border-[#E5E8EE]">
              <button
                type="button"
                onClick={draftSupportReply}
                disabled={aiBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#F5F1E8] border border-[#C6A66B]/40 rounded text-xs font-medium text-[#14263D]"
              >
                <Bot className="w-3.5 h-3.5 text-[#176B68]" />
                {aiBusy ? 'Drafting Reply...' : 'Draft Support Reply with AI'}
              </button>
              {aiDraft && (
                <div className="mt-2 p-3 bg-[#F7F8FA] border border-[#E5E8EE] rounded text-xs text-[#14263D] whitespace-pre-wrap">
                  {aiDraft}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Save Customer
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
