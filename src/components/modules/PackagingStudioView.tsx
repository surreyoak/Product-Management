import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Lock, Plus, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import { PackagingPayload, WorkspaceRecord } from '../../types/erp';
import { PRODUCT_IMAGES } from '../../lib/seedData';
import { formatGBP } from '../../lib/formatters';
import { ModuleHeader } from '../ui/ModuleHeader';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

const MATERIALS: PackagingPayload['material'][] = [
  'PET',
  'HDPE',
  'Amber PET',
  'Glass',
  'Refill Pouch',
  'Outer Carton',
];

const APPROVAL_STAGES: PackagingPayload['approvalStage'][] = [
  'Designer',
  'Brand Manager',
  'Product Manager',
  'Final Approval',
];

export function PackagingStudioView() {
  const { records, createRecord, updateRecord, deleteRecord } = useWorkspace();
  const { effectiveRole } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WorkspaceRecord<PackagingPayload> | null>(null);

  const canFinalApprove = effectiveRole === 'Super Admin' || effectiveRole === 'Business Manager';

  const [form, setForm] = useState<PackagingPayload & { title: string }>({
    title: '',
    sku: 'INH-NEW-060',
    packagingType: 'Bottle + Label',
    material: 'Amber PET',
    bottleColour: 'Midnight Navy (#14263D)',
    dimensions: '112mm × 62mm',
    capacity: '200ml',
    closureType: 'Brushed Champagne Gold Cap',
    tamperSeal: true,
    labelMaterial: 'Matte BOPP + Gold Foil',
    printSpecs: 'CMYK + Pantone 871C Metallic Gold',
    packagingSupplier: '',
    unitCostGbp: 0.85,
    moq: 3000,
    accentColour: '#C6A66B',
    artworkVersion: 'v1.0',
    approvalStage: 'Designer',
    previewImage: PRODUCT_IMAGES.packagingSuite,
    versionHistory: ['v1.0 Initial concept'],
    notes: '',
  });

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (rec: WorkspaceRecord<PackagingPayload>) => {
    setEditing(rec);
    setForm({ ...rec.payload, title: rec.title });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const { title, ...payload } = form;
    const status = payload.approvalStage === 'Final Approval' ? 'Production Ready' : 'In Review';
    if (editing) {
      await updateRecord('packaging_projects', editing.id, {
        title: title.trim(),
        status,
        payload: payload as unknown as Record<string, unknown>,
      });
    } else {
      await createRecord(
        'packaging_projects',
        title.trim(),
        'packaging',
        status,
        payload as unknown as Record<string, unknown>
      );
    }
    setModalOpen(false);
  };

  const advanceStage = async (rec: WorkspaceRecord<PackagingPayload>) => {
    const idx = APPROVAL_STAGES.indexOf(rec.payload.approvalStage);
    if (idx < 0 || idx >= APPROVAL_STAGES.length - 1) return;
    const nextStage = APPROVAL_STAGES[idx + 1];
    if (nextStage === 'Final Approval' && !canFinalApprove) return;

    const newStatus = nextStage === 'Final Approval' ? 'Production Ready' : 'In Review';
    await updateRecord('packaging_projects', rec.id, {
      status: newStatus,
      payload: {
        ...rec.payload,
        approvalStage: nextStage,
        versionHistory: [
          ...(rec.payload.versionHistory || []),
          `${rec.payload.artworkVersion} advanced to ${nextStage}`,
        ],
      },
    });
  };

  return (
    <div>
      <ModuleHeader
        title="Packaging & Brand Design Studio"
        description="Manage INHIRE bottle specifications, label materials, tamper-evident seals, and multi-stage artwork approvals. Unapproved artwork cannot be marked Production Ready."
        actions={
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
          >
            <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
            New Packaging Project
          </button>
        }
      />

      {/* Brand System Reference Strip */}
      <div className="bg-white border border-[#E5E8EE] rounded-lg p-4 mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-[#14263D]">INHIRE Brand Colour Architecture</div>
          <div className="text-xs text-slate-500 mt-0.5">Standardised palette with individual SKU accent flexibility</div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs">
          {[
            ['Midnight Navy', '#14263D'],
            ['Champagne Gold', '#C6A66B'],
            ['Warm Ivory', '#F5F1E8'],
            ['Deep Teal', '#176B68'],
          ].map(([name, hex]) => (
            <div key={hex} className="flex items-center gap-2">
              <span className="w-5 h-5 rounded border border-slate-200 inline-block" style={{ backgroundColor: hex }} />
              <span className="font-medium text-[#14263D]">{name}</span>
              <span className="font-mono text-slate-400">{hex}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Packaging Project Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {records.packaging_projects.map((rec) => {
          const p = rec.payload as PackagingPayload;
          const isFinal = p.approvalStage === 'Final Approval';
          const nextIdx = APPROVAL_STAGES.indexOf(p.approvalStage) + 1;
          const nextStage = nextIdx < APPROVAL_STAGES.length ? APPROVAL_STAGES[nextIdx] : null;
          const blockedByRole = nextStage === 'Final Approval' && !canFinalApprove;

          return (
            <div
              key={rec.id}
              onClick={() => openEdit(rec)}
              className="bg-white border border-[#E5E8EE] rounded-lg overflow-hidden cursor-pointer hover:border-[#C6A66B] transition-colors flex flex-col"
            >
              <div className="h-44 bg-[#F5F1E8] relative overflow-hidden">
                {p.previewImage ? (
                  <img
                    src={p.previewImage}
                    alt={rec.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">
                    Packaging Artwork Preview
                  </div>
                )}
              </div>

              <div className="p-5 flex-1 flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-mono text-slate-500">
                      {p.sku} · {p.artworkVersion}
                    </div>
                    <h3 className="text-sm font-semibold text-[#14263D] mt-0.5">{rec.title}</h3>
                  </div>
                  <StatusText status={isFinal ? 'Production Ready' : p.approvalStage} />
                </div>

                <div className="mt-3 space-y-1 text-xs text-slate-600">
                  <div>
                    Material: <span className="text-[#14263D] font-medium">{p.material}</span> · {p.capacity}
                  </div>
                  <div>
                    Closure: <span className="text-[#14263D]">{p.closureType}</span>
                  </div>
                  <div className="tabular-nums">
                    Unit Cost: <span className="font-mono font-medium">{formatGBP(p.unitCostGbp)}</span> · MOQ{' '}
                    <span className="font-mono">{p.moq.toLocaleString()}</span>
                  </div>
                </div>

                {/* Stage Progression Bar */}
                <div className="mt-4 pt-3 border-t border-[#E5E8EE] flex items-center justify-between gap-2" onClick={(e) => e.stopPropagation()}>
                  {nextStage ? (
                    <button
                      type="button"
                      disabled={blockedByRole}
                      onClick={() => void advanceStage(rec)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#14263D] text-white rounded text-xs font-medium hover:bg-[#1e3757] disabled:opacity-45"
                    >
                      {blockedByRole ? <Lock className="w-3 h-3" /> : <ArrowRight className="w-3 h-3 text-[#C6A66B]" />}
                      <span>Advance to {nextStage}</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#176B68]">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approved for Production
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => void deleteRecord('packaging_projects', rec.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Packaging Spec: ${editing.title}` : 'New Packaging Project'}
        maxWidth="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Project Title *</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Product SKU</label>
              <input
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Container Material</label>
              <select
                value={form.material}
                onChange={(e) => setForm({ ...form, material: e.target.value as PackagingPayload['material'] })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              >
                {MATERIALS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Artwork Version</label>
              <input
                value={form.artworkVersion}
                onChange={(e) => setForm({ ...form, artworkVersion: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit Cost (£)</label>
              <input
                type="number"
                step="0.01"
                value={form.unitCostGbp}
                onChange={(e) => setForm({ ...form, unitCostGbp: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Preview Image Preset</label>
              <select
                value={form.previewImage}
                onChange={(e) => setForm({ ...form, previewImage: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              >
                <option value={PRODUCT_IMAGES.packagingSuite}>INHIRE Packaging Suite</option>
                <option value={PRODUCT_IMAGES.multivitamin}>Midnight Navy Bottle</option>
                <option value={PRODUCT_IMAGES.magnesium}>Deep Teal Apothecary Jar</option>
                <option value={PRODUCT_IMAGES.electrolytes}>Electrolyte Tub &amp; Sachet</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Save Packaging Project
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
