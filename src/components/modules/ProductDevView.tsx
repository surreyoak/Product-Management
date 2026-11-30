import React, { useState } from 'react';
import { Lock, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import { ProductDevPayload, WorkspaceRecord } from '../../types/erp';
import { ModuleHeader } from '../ui/ModuleHeader';
import { DataTable, ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

const DEV_STAGES = [
  '1. Product idea',
  '2. Market research',
  '3. Supplier selection',
  '4. Sample request',
  '5. Sample received',
  '6. Ingredient review',
  '7. Formula review',
  '8. Quality testing',
  '9. Packaging development',
  '10. Label design',
  '11. Compliance approval',
  '12. Production approval',
  '13. Manufacturing',
  '14. Quality inspection',
  '15. Ready for dispatch',
  '16. Received into inventory',
];

const QC_GATES: Array<{ key: keyof ProductDevPayload; label: string }> = [
  { key: 'qcSampleApproved', label: 'Sample Approval' },
  { key: 'qcIngredientsVerified', label: 'Ingredient Verification' },
  { key: 'qcMicroTested', label: 'Microbiological Testing' },
  { key: 'qcHeavyMetalTested', label: 'Heavy Metal Testing' },
  { key: 'qcStabilityTested', label: 'Stability Testing' },
  { key: 'qcPackagingApproved', label: 'Packaging Quality' },
  { key: 'qcBatchInspected', label: 'Batch Inspection' },
  { key: 'qcFinalApproved', label: 'Final Human QC Approval' },
];

export function ProductDevView() {
  const { records, createRecord, updateRecord, deleteRecord, isLoading } = useWorkspace();
  const { effectiveRole } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WorkspaceRecord<ProductDevPayload> | null>(null);

  const canSignOffCompliance =
    effectiveRole === 'Super Admin' || effectiveRole === 'Business Manager' || effectiveRole === 'Product Research Manager';

  const [form, setForm] = useState<ProductDevPayload & { title: string }>({
    title: '',
    sku: '',
    gtin: '',
    stage: DEV_STAGES[0],
    ingredients: '',
    formulaVersion: 'v1.0',
    flavour: '',
    servingSize: '2 Gummies Daily',
    weightGrams: 180,
    bottleSize: '200ml Amber PET',
    shelfLifeMonths: 24,
    storageReqs: 'Store below 25°C in a cool dry place',
    allergens: 'Free from major UK allergens',
    manufacturingCountry: 'United Kingdom',
    supplierName: '',
    batchNumber: '',
    expiryDate: '2028-12-31',
    qcSampleApproved: false,
    qcIngredientsVerified: false,
    qcMicroTested: false,
    qcHeavyMetalTested: false,
    qcStabilityTested: false,
    qcPackagingApproved: false,
    qcBatchInspected: false,
    qcFinalApproved: false,
    complianceApproved: false,
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...form,
      title: '',
      sku: 'INH-NEW-060',
      gtin: '',
      stage: DEV_STAGES[0],
      qcFinalApproved: false,
      complianceApproved: false,
    });
    setModalOpen(true);
  };

  const openEdit = (rec: WorkspaceRecord<ProductDevPayload>) => {
    setEditing(rec);
    setForm({ ...rec.payload, title: rec.title });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const { title, ...payload } = form;
    const allQcDone =
      payload.qcSampleApproved &&
      payload.qcIngredientsVerified &&
      payload.qcMicroTested &&
      payload.qcHeavyMetalTested &&
      payload.qcStabilityTested &&
      payload.qcPackagingApproved &&
      payload.qcBatchInspected &&
      payload.qcFinalApproved &&
      payload.complianceApproved;

    const status = allQcDone ? 'Approved for Sale' : payload.stage.replace(/^\d+\.\s*/, '');

    if (editing) {
      await updateRecord('product_development', editing.id, {
        title: title.trim(),
        status,
        payload: payload as unknown as Record<string, unknown>,
      });
    } else {
      await createRecord(
        'product_development',
        title.trim(),
        'product-dev',
        status,
        payload as unknown as Record<string, unknown>
      );
    }
    setModalOpen(false);
  };

  const countQcPassed = (p: ProductDevPayload) =>
    QC_GATES.filter((g) => Boolean(p[g.key])).length;

  const columns: ColumnDef<WorkspaceRecord<ProductDevPayload>>[] = [
    {
      key: 'title',
      header: 'Product & SKU',
      sortValue: (r) => r.title,
      render: (r) => (
        <div>
          <div className="font-semibold text-[#14263D]">{r.title}</div>
          <div className="text-xs text-slate-500 font-mono">
            {r.payload.sku} · Formula {r.payload.formulaVersion} · {r.payload.supplierName || 'No supplier'}
          </div>
        </div>
      ),
    },
    {
      key: 'stage',
      header: '16-Stage Pipeline',
      render: (r) => <span className="text-xs font-medium text-[#14263D]">{r.payload.stage}</span>,
    },
    {
      key: 'qc',
      header: 'QC Gates',
      align: 'right',
      render: (r) => (
        <span className="font-mono text-xs tabular-nums">
          {countQcPassed(r.payload)} / {QC_GATES.length} passed
        </span>
      ),
    },
    {
      key: 'saleGate',
      header: 'Sale Readiness',
      render: (r) => {
        const ready = countQcPassed(r.payload) === QC_GATES.length && r.payload.complianceApproved;
        return <StatusText status={ready ? 'Approved for Sale' : 'Compliance Locked'} isDemo={r.isDemoData} />;
      },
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
            void deleteRecord('product_development', r.id);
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
        title="Product Development & Manufacturing QC"
        description="Track 16-stage formulation, batch traceability, and 8-point quality inspection gates. Products cannot be marked Approved for Sale until human QC and compliance sign-offs are completed."
        actions={
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
          >
            <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
            New Product Spec
          </button>
        }
      />

      <DataTable
        data={records.product_development}
        columns={columns}
        isLoading={isLoading}
        onRowClick={openEdit}
        searchPlaceholder="Search product specs, SKUs, suppliers, batch numbers..."
        searchFilter={(r, term) =>
          r.title.toLowerCase().includes(term) ||
          r.payload.sku.toLowerCase().includes(term) ||
          r.payload.stage.toLowerCase().includes(term)
        }
      />

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `R&D Spec: ${editing.title}` : 'New Product Development Spec'}
        maxWidth="xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
              <label className="block text-xs font-medium text-slate-700 mb-1">SKU</label>
              <input
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Development Stage</label>
              <select
                value={form.stage}
                onChange={(e) => setForm({ ...form, stage: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              >
                {DEV_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">GTIN / Barcode</label>
              <input
                value={form.gtin}
                onChange={(e) => setForm({ ...form, gtin: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Formula Version</label>
              <input
                value={form.formulaVersion}
                onChange={(e) => setForm({ ...form, formulaVersion: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Batch Number</label>
              <input
                value={form.batchNumber}
                onChange={(e) => setForm({ ...form, batchNumber: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Supplier</label>
              <input
                value={form.supplierName}
                onChange={(e) => setForm({ ...form, supplierName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Active Ingredients &amp; NRV Quantities</label>
            <textarea
              rows={2}
              value={form.ingredients}
              onChange={(e) => setForm({ ...form, ingredients: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
            />
          </div>

          <div className="pt-3 border-t border-[#E5E8EE]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#14263D] inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#176B68]" />
                Quality Control &amp; Compliance Release Gates
              </span>
              {!canSignOffCompliance && (
                <span className="text-[11px] text-amber-700 inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" /> Final compliance sign-off restricted to Management
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {QC_GATES.map((g) => (
                <label key={g.key} className="flex items-center gap-2 text-xs text-[#14263D] bg-[#F7F8FA] p-2 rounded">
                  <input
                    type="checkbox"
                    disabled={g.key === 'qcFinalApproved' && !canSignOffCompliance}
                    checked={Boolean(form[g.key])}
                    onChange={(e) => setForm({ ...form, [g.key]: e.target.checked })}
                  />
                  <span>{g.label}</span>
                </label>
              ))}
              <label className="flex items-center gap-2 text-xs font-semibold text-[#176B68] bg-[#F5F1E8] p-2 rounded">
                <input
                  type="checkbox"
                  disabled={!canSignOffCompliance}
                  checked={form.complianceApproved}
                  onChange={(e) => setForm({ ...form, complianceApproved: e.target.checked })}
                />
                <span>Human Compliance Sign-Off</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Save Specification
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
