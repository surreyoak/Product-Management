import React, { useRef, useState } from 'react';
import { CheckCircle2, Download, FileText, Lock, Plus, ShieldAlert, Trash2, Upload } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import { WorkspaceRecord } from '../../types/erp';
import { formatUKDate } from '../../lib/formatters';
import { ModuleHeader } from '../ui/ModuleHeader';
import { DataTable, ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

const COMPLIANCE_STATUSES = ['Pending', 'Under Review', 'Approved', 'Rejected', 'Expired'];
const DOC_CATEGORIES = [
  'Supplier Agreements',
  'Supplier Quotations',
  'Manufacturing Contracts',
  'Product Formulations',
  'Testing Certificates',
  'Compliance Documents',
  'Product Labels',
  'Packaging Artwork',
  'Amazon Reports',
  'Financial Documents',
  'Marketing Assets',
  'Business Documents',
];

export function ComplianceView() {
  const { records, createRecord, updateRecord, deleteRecord, isLoading } = useWorkspace();
  const { effectiveRole, profile } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);

  const canSignOff = effectiveRole === 'Super Admin' || effectiveRole === 'Business Manager';

  const isoOffset = (days: number) =>
    new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

  const [form, setForm] = useState({
    requirement: '',
    category: 'Food Safety',
    applicableProduct: '',
    sku: '',
    responsiblePerson: profile?.fullName || 'Business Manager',
    supportingDoc: '',
    reviewDate: isoOffset(0),
    expiryDate: isoOffset(365),
    status: 'Pending',
    approvalNotes: '',
  });

  const openNewComplianceModal = () => {
    const firstInv = records.inventory[0];
    setForm({
      requirement: '',
      category: 'Food Safety',
      applicableProduct: firstInv?.title || '',
      sku: String((firstInv?.payload as { sku?: string } | undefined)?.sku || ''),
      responsiblePerson: profile?.fullName || 'Business Manager',
      supportingDoc: '',
      reviewDate: isoOffset(0),
      expiryDate: isoOffset(365),
      status: 'Pending',
      approvalNotes: '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.requirement.trim()) return;
    await createRecord('compliance_records', form.requirement.trim(), 'compliance', form.status === 'Approved' && !canSignOff ? 'Under Review' : form.status, {
      ...form,
      approvedBy: '',
      approvedAt: '',
    });
    setModalOpen(false);
  };

  const handleHumanSignOff = async (rec: WorkspaceRecord<any>, nextStatus: 'Approved' | 'Rejected') => {
    if (!canSignOff) return;
    await updateRecord('compliance_records', rec.id, {
      status: nextStatus,
      payload: {
        ...rec.payload,
        approvedBy: profile?.fullName || profile?.email || 'Authorised Manager',
        approvedAt: new Date().toISOString(),
      },
    });
  };

  const columns: ColumnDef<WorkspaceRecord<any>>[] = [
    {
      key: 'req',
      header: 'UK Regulatory Requirement',
      render: (r) => (
        <div>
          <div className="font-semibold text-[#14263D]">{r.title}</div>
          <div className="text-xs text-slate-500">
            {r.payload.category} · {r.payload.applicableProduct} ({r.payload.sku})
          </div>
        </div>
      ),
    },
    {
      key: 'dates',
      header: 'Review / Expiry',
      render: (r) => (
        <div className="text-xs font-mono tabular-nums text-slate-600">
          Rev: {formatUKDate(r.payload.reviewDate)} · Exp: {formatUKDate(r.payload.expiryDate)}
        </div>
      ),
    },
    {
      key: 'signoff',
      header: 'Human Sign-Off',
      render: (r) => (
        <span className="text-xs text-slate-600">
          {r.payload.approvedBy ? `${r.payload.approvedBy}` : 'Awaiting human approval'}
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
      header: 'Governance',
      align: 'right',
      render: (r) => (
        <div className="flex items-center justify-end gap-2">
          {r.status !== 'Approved' && (
            <button
              type="button"
              disabled={!canSignOff}
              onClick={() => void handleHumanSignOff(r, 'Approved')}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#176B68] text-white rounded text-xs font-medium disabled:opacity-40 whitespace-nowrap"
            >
              {canSignOff ? <CheckCircle2 className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
              Approve
            </button>
          )}
          <button type="button" onClick={() => void deleteRecord('compliance_records', r.id)} className="p-1.5 text-slate-400 hover:text-rose-700">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <ModuleHeader
        title="UK Compliance & Regulatory Centre"
        description="Track UK Food Business Registration, HACCP, GB Nutrition & Health Claims, allergens, packaging food-contact safety, liability insurance, and VAT classification."
        actions={
          <button
            type="button"
            onClick={openNewComplianceModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
          >
            <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
            Add Compliance Check
          </button>
        }
      />

      <div className="bg-[#F5F1E8] border border-[#C6A66B]/40 rounded-lg p-4 mb-6 flex items-center gap-3 text-xs text-[#14263D]">
        <ShieldAlert className="w-4 h-4 text-[#176B68] shrink-0" />
        <span>
          <strong>Governance Rule:</strong> Critical regulatory, formulation, health-claim, and safety compliance records strictly require authorised human sign-off. AI agents cannot approve compliance records.
        </span>
      </div>

      <DataTable
        data={records.compliance_records}
        columns={columns}
        isLoading={isLoading}
        searchPlaceholder="Search requirements, SKUs, categories..."
        searchFilter={(r, t) =>
          r.title.toLowerCase().includes(t) ||
          String(r.payload.sku).toLowerCase().includes(t) ||
          String(r.payload.category).toLowerCase().includes(t)
        }
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="New UK Compliance Checklist Item" maxWidth="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Requirement *</label>
            <input required value={form.requirement} onChange={(e) => setForm({ ...form, requirement: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Applicable SKU</label>
              <input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Review Date</label>
              <input type="date" value={form.reviewDate} onChange={(e) => setForm({ ...form, reviewDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Expiry Date</label>
              <input type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Save Record
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function DocumentsView() {
  const { records, createRecord, deleteRecord, isLoading } = useWorkspace();
  const { profile } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [catFilter, setCatFilter] = useState('All');
  const [previewDoc, setPreviewDoc] = useState<WorkspaceRecord<any> | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    category: DOC_CATEGORIES[0],
    folder: 'General',
    fileName: '',
    fileType: 'PDF',
    fileSizeKb: 120,
    linkedEntity: '',
    expiryDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
    version: '1.0',
    notes: '',
    contentPreview: '',
  });

  const filtered = records.documents.filter((d) => catFilter === 'All' || d.payload.category === catFilter);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toUpperCase() || 'FILE';
    let previewText = '';
    if (file.type.startsWith('text/') || file.name.endsWith('.csv') || file.name.endsWith('.txt')) {
      previewText = (await file.text()).slice(0, 8000);
    } else if (file.type.startsWith('image/') && file.size < 400_000) {
      previewText = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.readAsDataURL(file);
      });
    } else {
      previewText = `File metadata stored: ${file.name} (${Math.ceil(file.size / 1024)} KB)`;
    }

    setForm((f) => ({
      ...f,
      title: f.title || file.name.replace(/\.[^.]+$/, ''),
      fileName: file.name,
      fileType: ext,
      fileSizeKb: Math.max(1, Math.ceil(file.size / 1024)),
      contentPreview: previewText,
    }));
    setModalOpen(true);
    e.target.value = '';
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    await createRecord('documents', form.title.trim(), 'documents', 'Active', {
      ...form,
      uploadedBy: profile?.fullName || profile?.email || 'Team Member',
    });
    setModalOpen(false);
  };

  const downloadDoc = (docRec: WorkspaceRecord<any>) => {
    const content = String(docRec.payload.contentPreview || docRec.payload.notes || docRec.title);
    if (content.startsWith('data:image/')) {
      const a = document.createElement('a');
      a.href = content;
      a.download = docRec.payload.fileName || `${docRec.title}.png`;
      a.click();
      return;
    }
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = docRec.payload.fileName || `${docRec.title}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns: ColumnDef<WorkspaceRecord<any>>[] = [
    {
      key: 'title',
      header: 'Document & File',
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <FileText className="w-4 h-4 text-[#176B68] shrink-0" />
          <div>
            <div className="font-semibold text-[#14263D]">{r.title}</div>
            <div className="text-xs text-slate-500">
              {r.payload.category} · v{r.payload.version} · {r.payload.fileName || 'Record'}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'linked',
      header: 'Linked Entity',
      render: (r) => <span className="text-xs text-slate-600">{r.payload.linkedEntity || '—'}</span>,
    },
    {
      key: 'exp',
      header: 'Expiry',
      render: (r) => <span className="font-mono text-xs tabular-nums">{formatUKDate(r.payload.expiryDate)}</span>,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => downloadDoc(r)}
            className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E5E8EE] rounded text-xs hover:bg-slate-50"
          >
            <Download className="w-3 h-3" /> Download
          </button>
          <button type="button" onClick={() => void deleteRecord('documents', r.id)} className="p-1.5 text-slate-400 hover:text-rose-700">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <ModuleHeader
        title="Central Document Repository"
        description="Store supplier agreements, formulations, CoAs, compliance records, labels, and financial files with version and expiry tracking."
        actions={
          <>
            <input ref={fileRef} type="file" onChange={handleFilePick} className="hidden" />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
            >
              <Upload className="w-3.5 h-3.5 text-[#C6A66B]" />
              Upload Document
            </button>
          </>
        }
      />

      <DataTable
        data={filtered}
        columns={columns}
        isLoading={isLoading}
        onRowClick={(r) => setPreviewDoc(r)}
        searchPlaceholder="Search documents, categories, linked products..."
        searchFilter={(r, t) =>
          r.title.toLowerCase().includes(t) ||
          String(r.payload.category).toLowerCase().includes(t) ||
          String(r.payload.linkedEntity).toLowerCase().includes(t)
        }
        toolbarExtra={
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="text-xs border border-[#E5E8EE] rounded-md px-2.5 py-1.5 bg-[#F7F8FA]"
          >
            <option value="All">All Categories</option>
            {DOC_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        }
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Register Document" maxWidth="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Document Title *</label>
              <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md">
                {DOC_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Linked Supplier / Product / Project</label>
              <input value={form.linkedEntity} onChange={(e) => setForm({ ...form, linkedEntity: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Expiry Date</label>
              <input type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Save Document
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={Boolean(previewDoc)} onClose={() => setPreviewDoc(null)} title={previewDoc?.title || 'Preview'} maxWidth="lg">
        {previewDoc && (
          <div className="space-y-3 text-xs">
            <div className="text-slate-500">
              {previewDoc.payload.category} · v{previewDoc.payload.version} · Uploaded by {previewDoc.payload.uploadedBy}
            </div>
            {String(previewDoc.payload.contentPreview || '').startsWith('data:image/') ? (
              <img src={previewDoc.payload.contentPreview} alt={previewDoc.title} className="max-h-96 rounded border border-[#E5E8EE]" />
            ) : (
              <pre className="p-4 bg-[#F7F8FA] border border-[#E5E8EE] rounded text-xs whitespace-pre-wrap">
                {previewDoc.payload.contentPreview || previewDoc.payload.notes || 'No preview content available.'}
              </pre>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
