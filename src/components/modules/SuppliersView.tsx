import React, { useMemo, useState } from 'react';
import { Bot, CheckCircle2, Plus, Scale, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import { QuotationPayload, SupplierPayload, WorkspaceRecord } from '../../types/erp';
import { formatGBP } from '../../lib/formatters';
import { ModuleHeader } from '../ui/ModuleHeader';
import { DataTable, ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

const SUPPLIER_STATUSES = [
  'New Lead',
  'Researching',
  'Contacted',
  'Awaiting Response',
  'Quotation Received',
  'Sample Requested',
  'Sample Received',
  'Quality Review',
  'Negotiation',
  'Approved',
  'Rejected',
];

const COUNTRIES = ['United Kingdom', 'Germany', 'Poland', 'Latvia', 'Belgium', 'United States', 'China', 'Other'];

export function SuppliersView() {
  const { records, createRecord, updateRecord, deleteRecord, pushNotification, isLoading } = useWorkspace();
  const { getIdToken } = useAuth();
  const [tab, setTab] = useState<'directory' | 'quotations'>('directory');
  const [countryFilter, setCountryFilter] = useState('All');
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [editingSup, setEditingSup] = useState<WorkspaceRecord<SupplierPayload> | null>(null);
  const [commNote, setCommNote] = useState('');
  const [aiBrief, setAiBrief] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const [supForm, setSupForm] = useState<SupplierPayload & { title: string; status: string }>({
    title: '',
    status: 'Researching',
    companyName: '',
    country: 'United Kingdom',
    address: '',
    contactPerson: '',
    email: '',
    telephone: '',
    website: '',
    categories: 'Gummies, Capsules',
    capabilities: '',
    moq: 1000,
    leadTimeDays: 42,
    sampleCostGbp: 180,
    manufacturingPriceGbp: 3.1,
    packagingServices: '',
    certifications: ['Pending Verification'],
    hasGmp: false,
    hasHaccp: false,
    hasBrcgs: false,
    hasCoa: false,
    qaNotes: 'Verify GMP, HACCP, BRCGS and Certificate of Analysis independently before approval.',
    rating: 0,
    assignedManager: 'Procurement Manager',
    verificationStatus: 'Pending Verification',
    commLog: [],
  });

  const [quoteForm, setQuoteForm] = useState<QuotationPayload>({
    supplierId: '',
    supplierName: '',
    productName: 'Adult Multivitamin Gummies',
    unitPrice500: 4.2,
    unitPrice1000: 3.4,
    unitPrice3000: 2.9,
    unitPrice5000: 2.55,
    packagingCostGbp: 0.72,
    shippingCostGbp: 0.25,
    testingCostGbp: 0.2,
    moq: 1000,
    deliveryDays: 42,
    isPreferred: false,
    notes: '',
  });

  const filteredSuppliers = useMemo(
    () => records.suppliers.filter((s) => countryFilter === 'All' || s.payload.country === countryFilter),
    [records.suppliers, countryFilter]
  );

  const openCreateSupplier = () => {
    setEditingSup(null);
    setSupForm({
      ...supForm,
      title: '',
      companyName: '',
      status: 'New Lead',
      contactPerson: '',
      email: '',
      telephone: '',
      commLog: [],
    });
    setSupModalOpen(true);
  };

  const openEditSupplier = (rec: WorkspaceRecord<SupplierPayload>) => {
    setEditingSup(rec);
    setSupForm({ ...rec.payload, title: rec.title, status: rec.status });
    setSupModalOpen(true);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supForm.title.trim()) return;
    const { title, status, ...payload } = supForm;
    const finalPayload: SupplierPayload = {
      ...payload,
      companyName: payload.companyName || title,
      verificationStatus:
        payload.hasGmp && payload.hasHaccp && payload.hasCoa ? 'Verified' : 'Pending Verification',
    };

    if (editingSup) {
      await updateRecord('suppliers', editingSup.id, {
        title: title.trim(),
        status,
        payload: finalPayload as unknown as Record<string, unknown>,
      });
    } else {
      await createRecord(
        'suppliers',
        title.trim(),
        'suppliers',
        status,
        finalPayload as unknown as Record<string, unknown>
      );
    }
    setSupModalOpen(false);
  };

  const handleAddCommLog = async () => {
    if (!editingSup || !commNote.trim()) return;
    const updatedLog = [
      { date: new Date().toISOString().slice(0, 10), type: 'Call / Email', summary: commNote.trim() },
      ...(supForm.commLog || []),
    ];
    setSupForm((s) => ({ ...s, commLog: updatedLog }));
    setCommNote('');
  };

  const handleSaveQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    const sup = records.suppliers.find((s) => s.id === quoteForm.supplierId);
    const supName = sup?.title || quoteForm.supplierName || 'Supplier';
    await createRecord(
      'quotations',
      `${supName} — ${quoteForm.productName}`,
      'quotations',
      'Received',
      { ...quoteForm, supplierName: supName } as unknown as Record<string, unknown>
    );
    await pushNotification({
      title: `Supplier Quotation Logged: ${supName}`,
      message: `New multi-tier quotation received for ${quoteForm.productName} (MOQ ${quoteForm.moq}).`,
      type: 'Procurement',
      department: 'Supplier & Procurement',
      linkModule: 'suppliers',
    });
    setQuoteModalOpen(false);
  };

  const selectPreferredQuote = async (quote: WorkspaceRecord<QuotationPayload>) => {
    for (const q of records.quotations) {
      if (q.payload.productName === quote.payload.productName) {
        await updateRecord('quotations', q.id, {
          status: q.id === quote.id ? 'Selected' : 'Received',
          payload: { ...q.payload, isPreferred: q.id === quote.id },
        });
      }
    }
  };

  const runSupplierAgent = async () => {
    setAiBusy(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/ai/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          agentName: 'Supplier Management Agent',
          prompt:
            'Compare our active supplier leads and multi-tier quotations (500/1000/3000/5000 units), flag missing GMP/HACCP/BRCGS/CoA certifications, and draft next due-diligence steps.',
          dataAsOf: new Date().toISOString(),
          businessContext: {
            suppliers: records.suppliers.map((s) => ({
              name: s.title,
              country: s.payload.country,
              status: s.status,
              moq: s.payload.moq,
              leadTimeDays: s.payload.leadTimeDays,
              hasGmp: s.payload.hasGmp,
              hasHaccp: s.payload.hasHaccp,
              hasBrcgs: s.payload.hasBrcgs,
              hasCoa: s.payload.hasCoa,
            })),
            quotations: records.quotations.map((q) => ({ title: q.title, ...q.payload })),
          },
        }),
      });
      const json = (await resp.json()) as { answer?: string; error?: string };
      setAiBrief(json.answer || json.error || 'No analysis returned.');
    } finally {
      setAiBusy(false);
    }
  };

  const supColumns: ColumnDef<WorkspaceRecord<SupplierPayload>>[] = [
    {
      key: 'name',
      header: 'Supplier',
      sortValue: (r) => r.title,
      render: (r) => (
        <div>
          <div className="font-semibold text-[#14263D]">{r.title}</div>
          <div className="text-xs text-slate-500">
            {r.payload.country} · {r.payload.categories}
          </div>
        </div>
      ),
    },
    {
      key: 'moq',
      header: 'MOQ / Lead Time',
      align: 'right',
      sortValue: (r) => r.payload.moq,
      render: (r) => (
        <div className="text-right tabular-nums text-xs">
          <div className="font-mono font-medium">{r.payload.moq.toLocaleString()} units</div>
          <div className="text-slate-500">{r.payload.leadTimeDays} days</div>
        </div>
      ),
    },
    {
      key: 'qa',
      header: 'QA Verification',
      render: (r) => (
        <div className="text-xs text-slate-600">
          {['GMP', 'HACCP', 'BRCGS', 'CoA']
            .filter((_, idx) => [r.payload.hasGmp, r.payload.hasHaccp, r.payload.hasBrcgs, r.payload.hasCoa][idx])
            .join(' · ') || 'Pending independent verification'}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Pipeline Stage',
      sortValue: (r) => r.status,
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
            void deleteRecord('suppliers', r.id);
          }}
          className="p-1.5 text-slate-400 hover:text-rose-700"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      ),
    },
  ];

  const quoteColumns: ColumnDef<WorkspaceRecord<QuotationPayload>>[] = [
    {
      key: 'sup',
      header: 'Supplier & Product',
      render: (q) => (
        <div>
          <div className="font-semibold text-[#14263D]">{q.payload.supplierName}</div>
          <div className="text-xs text-slate-500">{q.payload.productName}</div>
        </div>
      ),
    },
    {
      key: 't500',
      header: '500 u',
      align: 'right',
      render: (q) => <span className="font-mono text-xs">{q.payload.unitPrice500 ? formatGBP(q.payload.unitPrice500) : 'N/A'}</span>,
    },
    {
      key: 't1000',
      header: '1,000 u',
      align: 'right',
      render: (q) => <span className="font-mono text-xs">{q.payload.unitPrice1000 ? formatGBP(q.payload.unitPrice1000) : 'N/A'}</span>,
    },
    {
      key: 't3000',
      header: '3,000 u',
      align: 'right',
      render: (q) => <span className="font-mono text-xs">{q.payload.unitPrice3000 ? formatGBP(q.payload.unitPrice3000) : 'N/A'}</span>,
    },
    {
      key: 't5000',
      header: '5,000 u',
      align: 'right',
      render: (q) => <span className="font-mono text-xs">{q.payload.unitPrice5000 ? formatGBP(q.payload.unitPrice5000) : 'N/A'}</span>,
    },
    {
      key: 'landed',
      header: 'Landed @1k/u',
      align: 'right',
      render: (q) => {
        const base = q.payload.unitPrice1000 || q.payload.unitPrice3000;
        const landed = base + q.payload.packagingCostGbp + q.payload.shippingCostGbp + q.payload.testingCostGbp;
        return <span className="font-mono font-semibold text-[#14263D]">{formatGBP(landed)}</span>;
      },
    },
    {
      key: 'preferred',
      header: 'Selection',
      align: 'right',
      render: (q) => (
        <button
          type="button"
          onClick={() => void selectPreferredQuote(q)}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${
            q.payload.isPreferred
              ? 'bg-[#176B68] text-white'
              : 'border border-[#E5E8EE] bg-white text-[#14263D] hover:bg-[#F5F1E8]'
          }`}
        >
          <CheckCircle2 className="w-3 h-3" />
          {q.payload.isPreferred ? 'Preferred' : 'Select'}
        </button>
      ),
    },
  ];

  return (
    <div>
      <ModuleHeader
        title="Suppliers & Quotation Comparator"
        description="Manage UK, EU, US, and global nutraceutical manufacturers. All supplier certifications and CoAs must be independently verified before approval."
        actions={
          <>
            <button
              type="button"
              onClick={runSupplierAgent}
              disabled={aiBusy}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#14263D] bg-white rounded-md text-xs font-medium text-[#14263D] hover:bg-[#F5F1E8]"
            >
              <Bot className="w-3.5 h-3.5 text-[#176B68]" />
              {aiBusy ? 'Auditing...' : 'AI Supplier Audit'}
            </button>
            <button
              type="button"
              onClick={() => setQuoteModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E5E8EE] bg-white rounded-md text-xs font-medium text-[#14263D] hover:bg-[#F7F8FA]"
            >
              <Scale className="w-3.5 h-3.5" />
              Log Quotation
            </button>
            <button
              type="button"
              onClick={openCreateSupplier}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
            >
              <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
              Add Supplier
            </button>
          </>
        }
      />

      <div className="flex items-center gap-2 mb-5">
        <button
          type="button"
          onClick={() => setTab('directory')}
          className={`px-4 py-2 rounded-md text-xs font-medium ${
            tab === 'directory' ? 'bg-[#14263D] text-white' : 'bg-white border border-[#E5E8EE] text-slate-600'
          }`}
        >
          Supplier Pipeline ({records.suppliers.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('quotations')}
          className={`px-4 py-2 rounded-md text-xs font-medium ${
            tab === 'quotations' ? 'bg-[#14263D] text-white' : 'bg-white border border-[#E5E8EE] text-slate-600'
          }`}
        >
          Quotation Comparator ({records.quotations.length})
        </button>
      </div>

      {aiBrief && (
        <div className="bg-[#F5F1E8] border border-[#C6A66B]/40 rounded-lg p-5 mb-6">
          <div className="flex justify-between mb-2">
            <span className="text-xs font-semibold text-[#14263D]">Supplier Management Agent Report</span>
            <button type="button" onClick={() => setAiBrief(null)} className="text-xs text-slate-500">
              Dismiss
            </button>
          </div>
          <div className="text-sm text-[#14263D] whitespace-pre-wrap leading-relaxed">{aiBrief}</div>
        </div>
      )}

      {tab === 'directory' ? (
        <DataTable
          data={filteredSuppliers}
          columns={supColumns}
          isLoading={isLoading}
          onRowClick={openEditSupplier}
          searchPlaceholder="Search suppliers, capabilities, countries..."
          searchFilter={(r, term) =>
            r.title.toLowerCase().includes(term) ||
            r.payload.country.toLowerCase().includes(term) ||
            r.payload.categories.toLowerCase().includes(term)
          }
          toolbarExtra={
            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              className="text-xs border border-[#E5E8EE] rounded-md px-2.5 py-1.5 bg-[#F7F8FA]"
            >
              <option value="All">All Countries</option>
              {COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          }
        />
      ) : (
        <DataTable
          data={records.quotations}
          columns={quoteColumns}
          isLoading={isLoading}
          searchPlaceholder="Search quotations by supplier or product..."
          searchFilter={(q, term) =>
            q.payload.supplierName.toLowerCase().includes(term) ||
            q.payload.productName.toLowerCase().includes(term)
          }
        />
      )}

      {/* Supplier CRM Modal */}
      <Modal
        isOpen={supModalOpen}
        onClose={() => setSupModalOpen(false)}
        title={editingSup ? `Supplier Profile: ${editingSup.title}` : 'Add New Supplier Lead'}
        maxWidth="xl"
      >
        <form onSubmit={handleSaveSupplier} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Supplier Name *</label>
              <input
                required
                value={supForm.title}
                onChange={(e) => setSupForm({ ...supForm, title: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Country</label>
              <select
                value={supForm.country}
                onChange={(e) => setSupForm({ ...supForm, country: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              >
                {COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Pipeline Stage</label>
              <select
                value={supForm.status}
                onChange={(e) => setSupForm({ ...supForm, status: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              >
                {SUPPLIER_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contact Person</label>
              <input
                value={supForm.contactPerson}
                onChange={(e) => setSupForm({ ...supForm, contactPerson: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                value={supForm.email}
                onChange={(e) => setSupForm({ ...supForm, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Telephone</label>
              <input
                value={supForm.telephone}
                onChange={(e) => setSupForm({ ...supForm, telephone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">MOQ (Units)</label>
              <input
                type="number"
                value={supForm.moq}
                onChange={(e) => setSupForm({ ...supForm, moq: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Lead Time (Days)</label>
              <input
                type="number"
                value={supForm.leadTimeDays}
                onChange={(e) => setSupForm({ ...supForm, leadTimeDays: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Sample Cost (£)</label>
              <input
                type="number"
                value={supForm.sampleCostGbp}
                onChange={(e) => setSupForm({ ...supForm, sampleCostGbp: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Est. Unit Price (£)</label>
              <input
                type="number"
                step="0.01"
                value={supForm.manufacturingPriceGbp}
                onChange={(e) => setSupForm({ ...supForm, manufacturingPriceGbp: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 pt-2">
            {(
              [
                ['hasGmp', 'GMP Verified'],
                ['hasHaccp', 'HACCP Verified'],
                ['hasBrcgs', 'BRCGS Verified'],
                ['hasCoa', 'CoA Verified'],
              ] as const
            ).map(([k, lbl]) => (
              <label key={k} className="inline-flex items-center gap-2 text-xs text-[#14263D]">
                <input
                  type="checkbox"
                  checked={Boolean(supForm[k])}
                  onChange={(e) => setSupForm({ ...supForm, [k]: e.target.checked })}
                />
                <span>{lbl}</span>
              </label>
            ))}
          </div>

          {editingSup && (
            <div className="pt-3 border-t border-[#E5E8EE]">
              <div className="text-xs font-semibold text-[#14263D] mb-2">Supplier Communication Log</div>
              <div className="flex gap-2 mb-3">
                <input
                  value={commNote}
                  onChange={(e) => setCommNote(e.target.value)}
                  placeholder="Log call, email, RFQ follow-up, or sample receipt..."
                  className="flex-1 px-3 py-1.5 text-xs border border-[#E5E8EE] rounded-md"
                />
                <button
                  type="button"
                  onClick={handleAddCommLog}
                  className="px-3 py-1.5 bg-[#F5F1E8] border border-[#C6A66B]/40 text-xs font-medium rounded-md"
                >
                  Log Entry
                </button>
              </div>
              <div className="space-y-1.5 max-h-28 overflow-y-auto text-xs text-slate-600">
                {(supForm.commLog || []).map((c, idx) => (
                  <div key={idx} className="p-2 bg-[#F7F8FA] rounded">
                    <span className="font-mono text-[11px] text-slate-500">{c.date}</span> · {c.summary}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setSupModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Save Supplier
            </button>
          </div>
        </form>
      </Modal>

      {/* Log Quotation Modal */}
      <Modal isOpen={quoteModalOpen} onClose={() => setQuoteModalOpen(false)} title="Log Supplier Quotation" maxWidth="lg">
        <form onSubmit={handleSaveQuote} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Supplier</label>
              <select
                value={quoteForm.supplierId}
                onChange={(e) => setQuoteForm({ ...quoteForm, supplierId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              >
                <option value="">Select supplier...</option>
                {records.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Product</label>
              <input
                value={quoteForm.productName}
                onChange={(e) => setQuoteForm({ ...quoteForm, productName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(
              [
                ['unitPrice500', '500 units (£)'],
                ['unitPrice1000', '1,000 units (£)'],
                ['unitPrice3000', '3,000 units (£)'],
                ['unitPrice5000', '5,000 units (£)'],
              ] as const
            ).map(([field, label]) => (
              <div key={field}>
                <label className="block text-xs font-medium text-slate-700 mb-1">{label}</label>
                <input
                  type="number"
                  step="0.01"
                  value={quoteForm[field]}
                  onChange={(e) => setQuoteForm({ ...quoteForm, [field]: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
                />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Packaging/u (£)</label>
              <input
                type="number"
                step="0.01"
                value={quoteForm.packagingCostGbp}
                onChange={(e) => setQuoteForm({ ...quoteForm, packagingCostGbp: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Shipping/u (£)</label>
              <input
                type="number"
                step="0.01"
                value={quoteForm.shippingCostGbp}
                onChange={(e) => setQuoteForm({ ...quoteForm, shippingCostGbp: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Testing/u (£)</label>
              <input
                type="number"
                step="0.01"
                value={quoteForm.testingCostGbp}
                onChange={(e) => setQuoteForm({ ...quoteForm, testingCostGbp: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Lead Time (d)</label>
              <input
                type="number"
                value={quoteForm.deliveryDays}
                onChange={(e) => setQuoteForm({ ...quoteForm, deliveryDays: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setQuoteModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Save Quotation
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
