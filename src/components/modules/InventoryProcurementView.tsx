import React, { useState } from 'react';
import { Bot, Check, FileDown, Plus, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import { InventoryPayload, OrderPayload, WorkspaceRecord } from '../../types/erp';
import { calculateReorderQuantity } from '../../lib/scoring';
import { exportToCSV, exportToPDF, formatGBP, formatNumber, formatUKDate } from '../../lib/formatters';
import { ModuleHeader } from '../ui/ModuleHeader';
import { DataTable, ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

export function InventoryView() {
  const { records, createRecord, updateRecord, deleteRecord, submitApproval, isLoading } = useWorkspace();
  const { getIdToken } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WorkspaceRecord<InventoryPayload> | null>(null);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const isoOffset = (days: number) =>
    new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

  const [form, setForm] = useState<InventoryPayload & { title: string }>({
    title: '',
    sku: '',
    barcode: '',
    availableStock: 0,
    reservedStock: 0,
    fbaStock: 0,
    warehouseStock: 0,
    incomingStock: 0,
    damagedStock: 0,
    batchNumber: '',
    expiryDate: isoOffset(365),
    manufacturingDate: isoOffset(-30),
    unitCostGbp: 4.1,
    location: 'Amazon BHX4 + London 3PL',
    safetyStock: 200,
    leadTimeDays: 35,
    forecastDailyDemand: 10,
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const { title, ...payload } = form;
    const calc = calculateReorderQuantity({
      forecastDailyDemand: payload.forecastDailyDemand,
      leadTimeDays: payload.leadTimeDays,
      safetyStock: payload.safetyStock,
      availableStock: payload.availableStock,
      incomingStock: payload.incomingStock,
    });
    const status = payload.availableStock <= 0 ? 'Out of Stock' : calc.status === 'Reorder Required' ? 'Low Stock' : 'Healthy';
    if (editing) {
      await updateRecord('inventory', editing.id, {
        title: title.trim(),
        status,
        payload: payload as unknown as Record<string, unknown>,
      });
    } else {
      await createRecord(
        'inventory',
        title.trim(),
        'inventory',
        status,
        payload as unknown as Record<string, unknown>
      );
    }
    setModalOpen(false);
  };

  const createRequisition = async (inv: WorkspaceRecord<InventoryPayload>, reorderQty: number) => {
    const p = inv.payload;
    const poNum = `PO-REQ-${Date.now().toString().slice(-4)}`;
    const poId = await createRecord('purchase_orders', `${poNum} · ${inv.title}`, 'purchase-orders', 'Pending Approval', {
      poNumber: poNum,
      supplierId: '',
      supplierName: 'Select Preferred Supplier',
      productName: inv.title,
      sku: p.sku,
      quantity: reorderQty,
      unitCostGbp: p.unitCostGbp,
      totalCostGbp: reorderQty * p.unitCostGbp,
      depositPaidGbp: 0,
      balanceDueGbp: reorderQty * p.unitCostGbp,
      expectedDelivery: new Date(Date.now() + p.leadTimeDays * 86400000).toISOString().slice(0, 10),
      approvedBy: '',
      notes: 'Generated from Inventory Reorder Calculator — awaiting human management approval.',
    });
    await submitApproval({
      title: `Purchase Requisition ${poNum} (${reorderQty}u ${p.sku})`,
      entityType: 'purchase_orders',
      entityId: poId,
      department: 'Inventory & Logistics',
      previousStatus: 'Draft',
      requestedStatus: 'Approved',
    });
  };

  const runInventoryAgent = async () => {
    setAiBusy(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/ai/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          agentName: 'Inventory Agent',
          prompt:
            'Review our current UK stock levels, batch expiry dates, and lead-time reorder calculations. Recommend purchase requisitions (never auto-place orders).',
          dataAsOf: new Date().toISOString(),
          businessContext: {
            inventory: records.inventory.map((i) => ({
              title: i.title,
              ...i.payload,
              reorder: calculateReorderQuantity(i.payload as InventoryPayload),
            })),
          },
        }),
      });
      const json = (await resp.json()) as { answer?: string; error?: string };
      setAiNote(json.answer || json.error || 'No inventory insights returned.');
    } finally {
      setAiBusy(false);
    }
  };

  const columns: ColumnDef<WorkspaceRecord<InventoryPayload>>[] = [
    {
      key: 'title',
      header: 'Product & Batch',
      render: (r) => (
        <div>
          <div className="font-semibold text-[#14263D]">{r.title}</div>
          <div className="text-xs text-slate-500 font-mono">
            {r.payload.sku} · Batch {r.payload.batchNumber || '—'} · Exp {formatUKDate(r.payload.expiryDate)}
          </div>
        </div>
      ),
    },
    {
      key: 'stock',
      header: 'Available (FBA / WH)',
      align: 'right',
      sortValue: (r) => r.payload.availableStock,
      render: (r) => (
        <div className="text-right tabular-nums">
          <div className="font-mono font-semibold">{formatNumber(r.payload.availableStock)} u</div>
          <div className="text-[11px] text-slate-500">
            {r.payload.fbaStock} FBA · {r.payload.warehouseStock} WH · {r.payload.incomingStock} In
          </div>
        </div>
      ),
    },
    {
      key: 'reorder',
      header: 'Reorder Formula Qty',
      align: 'right',
      render: (r) => {
        const calc = calculateReorderQuantity(r.payload);
        return (
          <div className="text-right tabular-nums">
            <div className="font-mono font-semibold">{formatNumber(calc.reorderQuantity)} u</div>
            <div className="text-[11px] text-slate-500">Safety: {r.payload.safetyStock}</div>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Stock Status',
      render: (r) => <StatusText status={calculateReorderQuantity(r.payload).status} isDemo={r.isDemoData} />,
    },
    {
      key: 'actions',
      header: 'Procurement',
      align: 'right',
      render: (r) => {
        const calc = calculateReorderQuantity(r.payload);
        return (
          <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
            {calc.reorderQuantity > 0 && (
              <button
                type="button"
                onClick={() => void createRequisition(r, calc.reorderQuantity)}
                className="px-2.5 py-1 text-xs font-medium bg-[#F5F1E8] border border-[#C6A66B]/40 rounded hover:bg-[#C6A66B]/20 whitespace-nowrap"
              >
                Request PO ({calc.reorderQuantity}u)
              </button>
            )}
            <button
              type="button"
              onClick={() => void deleteRecord('inventory', r.id)}
              className="p-1.5 text-slate-400 hover:text-rose-700"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div>
      <ModuleHeader
        title="Inventory & Warehouse Management"
        description="Real-time FBA & 3PL stock control, batch expiry tracking, and lead-time reorder calculation. Purchase orders require authorised approval."
        actions={
          <>
            <button
              type="button"
              onClick={runInventoryAgent}
              disabled={aiBusy}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#14263D] bg-white rounded-md text-xs font-medium text-[#14263D] hover:bg-[#F5F1E8]"
            >
              <Bot className="w-3.5 h-3.5 text-[#176B68]" />
              {aiBusy ? 'Forecasting...' : 'AI Stock Forecast'}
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
              Add Stock Batch
            </button>
          </>
        }
      />

      {aiNote && (
        <div className="bg-[#F5F1E8] border border-[#C6A66B]/40 rounded-lg p-5 mb-6">
          <div className="flex justify-between mb-2">
            <span className="text-xs font-semibold text-[#14263D]">Inventory Agent Reorder Recommendations</span>
            <button type="button" onClick={() => setAiNote(null)} className="text-xs text-slate-500">
              Dismiss
            </button>
          </div>
          <div className="text-sm text-[#14263D] whitespace-pre-wrap leading-relaxed">{aiNote}</div>
        </div>
      )}

      <DataTable
        data={records.inventory}
        columns={columns}
        isLoading={isLoading}
        onRowClick={(r) => {
          setEditing(r);
          setForm({ ...r.payload, title: r.title });
          setModalOpen(true);
        }}
        searchPlaceholder="Search SKUs, batch numbers, warehouse locations..."
        searchFilter={(r, t) =>
          r.title.toLowerCase().includes(t) ||
          r.payload.sku.toLowerCase().includes(t) ||
          r.payload.batchNumber.toLowerCase().includes(t)
        }
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Inventory Batch & Safety Stock" maxWidth="lg">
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
              <label className="block text-xs font-medium text-slate-700 mb-1">SKU</label>
              <input
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">FBA Stock</label>
              <input
                type="number"
                value={form.fbaStock}
                onChange={(e) => {
                  const fba = Number(e.target.value);
                  setForm({ ...form, fbaStock: fba, availableStock: fba + form.warehouseStock });
                }}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Warehouse Stock</label>
              <input
                type="number"
                value={form.warehouseStock}
                onChange={(e) => {
                  const wh = Number(e.target.value);
                  setForm({ ...form, warehouseStock: wh, availableStock: form.fbaStock + wh });
                }}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Incoming Stock</label>
              <input
                type="number"
                value={form.incomingStock}
                onChange={(e) => setForm({ ...form, incomingStock: Number(e.target.value) })}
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Safety Stock</label>
              <input
                type="number"
                value={form.safetyStock}
                onChange={(e) => setForm({ ...form, safetyStock: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Lead Time (Days)</label>
              <input
                type="number"
                value={form.leadTimeDays}
                onChange={(e) => setForm({ ...form, leadTimeDays: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Daily Demand Forecast</label>
              <input
                type="number"
                value={form.forecastDailyDemand}
                onChange={(e) => setForm({ ...form, forecastDailyDemand: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Expiry Date</label>
              <input
                type="date"
                value={form.expiryDate}
                onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Save Inventory
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

const PO_STATUSES = ['Draft', 'Pending Approval', 'Approved', 'Sent to Supplier', 'Partially Received', 'Completed', 'Cancelled'];

export function PurchaseOrdersView() {
  const { records, createRecord, updateRecord, deleteRecord, submitApproval, isLoading } = useWorkspace();
  const [modalOpen, setModalOpen] = useState(false);
  const isoOffset = (days: number) =>
    new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

  const [form, setForm] = useState({
    poNumber: `PO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
    supplierName: '',
    productName: '',
    sku: '',
    quantity: 1000,
    unitCostGbp: 3.45,
    depositPaidGbp: 0,
    expectedDelivery: isoOffset(30),
    status: 'Draft',
    notes: '',
  });

  const openNewPoModal = () => {
    const firstSup = records.suppliers[0];
    const firstInv = records.inventory[0];
    setForm({
      poNumber: `PO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      supplierName: firstSup?.title || '',
      productName: firstInv?.title || '',
      sku: (firstInv?.payload as InventoryPayload | undefined)?.sku || '',
      quantity: 1000,
      unitCostGbp: Number((firstInv?.payload as InventoryPayload | undefined)?.unitCostGbp || 3.45),
      depositPaidGbp: 0,
      expectedDelivery: isoOffset(30),
      status: 'Draft',
      notes: '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const totalCostGbp = form.quantity * form.unitCostGbp;
    const balanceDueGbp = totalCostGbp - form.depositPaidGbp;
    const id = await createRecord(
      'purchase_orders',
      `${form.poNumber} · ${form.supplierName || 'Supplier'}`,
      'purchase-orders',
      form.status,
      { ...form, totalCostGbp, balanceDueGbp }
    );
    if (form.status === 'Pending Approval') {
      await submitApproval({
        title: `Purchase Order ${form.poNumber} (${formatGBP(totalCostGbp)})`,
        entityType: 'purchase_orders',
        entityId: id,
        department: 'Supplier & Procurement',
        previousStatus: 'Draft',
        requestedStatus: 'Approved',
      });
    }
    setModalOpen(false);
  };

  const columns: ColumnDef<WorkspaceRecord<any>>[] = [
    {
      key: 'po',
      header: 'Purchase Order',
      render: (r) => (
        <div>
          <div className="font-semibold text-[#14263D]">{r.payload.poNumber}</div>
          <div className="text-xs text-slate-500">
            {r.payload.supplierName} · {r.payload.productName}
          </div>
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'Qty / Total (£)',
      align: 'right',
      render: (r) => (
        <div className="text-right tabular-nums">
          <div className="font-mono font-semibold">{formatGBP(r.payload.totalCostGbp)}</div>
          <div className="text-[11px] text-slate-500">{formatNumber(r.payload.quantity)} units</div>
        </div>
      ),
    },
    {
      key: 'bal',
      header: 'Balance Due',
      align: 'right',
      render: (r) => <span className="font-mono text-xs">{formatGBP(r.payload.balanceDueGbp)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusText status={r.status} isDemo={r.isDemoData} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() =>
              exportToPDF(
                r.payload.poNumber,
                `Purchase Order: ${r.payload.poNumber}`,
                `Supplier: ${r.payload.supplierName} · Expected Delivery: ${formatUKDate(r.payload.expectedDelivery)}`,
                ['SKU', 'Product', 'Quantity', 'Unit Cost', 'Total Cost', 'Deposit Paid', 'Balance Due'],
                [[
                  r.payload.sku,
                  r.payload.productName,
                  r.payload.quantity,
                  formatGBP(r.payload.unitCostGbp),
                  formatGBP(r.payload.totalCostGbp),
                  formatGBP(r.payload.depositPaidGbp),
                  formatGBP(r.payload.balanceDueGbp),
                ]]
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E5E8EE] rounded text-xs hover:bg-slate-50"
          >
            <FileDown className="w-3 h-3" /> PDF
          </button>
          {r.status !== 'Completed' && (
            <button
              type="button"
              onClick={() => void updateRecord('purchase_orders', r.id, { status: 'Completed' })}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#176B68] text-white rounded text-xs"
            >
              <Check className="w-3 h-3" /> Mark Received
            </button>
          )}
          <button
            type="button"
            onClick={() => void deleteRecord('purchase_orders', r.id)}
            className="p-1.5 text-slate-400 hover:text-rose-700"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <ModuleHeader
        title="Purchase Orders & Procurement"
        description="Create requisitions, manage supplier deposits and balance payments, export PDF purchase orders, and log goods received."
        actions={
          <button
            type="button"
            onClick={openNewPoModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
          >
            <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
            Create Purchase Order
          </button>
        }
      />

      <DataTable
        data={records.purchase_orders}
        columns={columns}
        isLoading={isLoading}
        searchPlaceholder="Search PO numbers, suppliers, SKUs..."
        searchFilter={(r, t) =>
          r.title.toLowerCase().includes(t) ||
          String(r.payload.supplierName || '').toLowerCase().includes(t)
        }
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Create Purchase Order" maxWidth="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">PO Number *</label>
              <input
                required
                value={form.poNumber}
                onChange={(e) => setForm({ ...form, poNumber: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Supplier *</label>
              {records.suppliers.length > 0 ? (
                <select
                  value={records.suppliers.some((s) => s.title === form.supplierName) ? form.supplierName : '__custom__'}
                  onChange={(e) => {
                    if (e.target.value !== '__custom__') {
                      setForm({ ...form, supplierName: e.target.value });
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md bg-white"
                >
                  {records.suppliers.map((s) => (
                    <option key={s.id} value={s.title}>
                      {s.title}
                    </option>
                  ))}
                  {!records.suppliers.some((s) => s.title === form.supplierName) && (
                    <option value="__custom__">{form.supplierName || 'Select supplier...'}</option>
                  )}
                </select>
              ) : (
                <input
                  required
                  value={form.supplierName}
                  onChange={(e) => setForm({ ...form, supplierName: e.target.value })}
                  placeholder="Enter supplier name..."
                  className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Product *</label>
              {records.inventory.length > 0 ? (
                <select
                  value={records.inventory.some((i) => i.title === form.productName) ? form.productName : '__custom__'}
                  onChange={(e) => {
                    const inv = records.inventory.find((i) => i.title === e.target.value);
                    if (!inv) return;
                    const p = inv.payload as InventoryPayload;
                    setForm({
                      ...form,
                      productName: inv.title,
                      sku: p.sku || form.sku,
                      unitCostGbp: Number(p.unitCostGbp || form.unitCostGbp),
                    });
                  }}
                  className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md bg-white"
                >
                  {records.inventory.map((i) => (
                    <option key={i.id} value={i.title}>
                      {i.title} ({(i.payload as InventoryPayload).sku})
                    </option>
                  ))}
                  {!records.inventory.some((i) => i.title === form.productName) && (
                    <option value="__custom__">{form.productName || 'Select SKU...'}</option>
                  )}
                </select>
              ) : (
                <input
                  required
                  value={form.productName}
                  onChange={(e) => setForm({ ...form, productName: e.target.value })}
                  placeholder="Product name..."
                  className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              >
                {PO_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Quantity</label>
              <input
                type="number"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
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
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Save PO
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function OrdersView() {
  const { records, createRecord, deleteRecord, isLoading } = useWorkspace();
  const [channelFilter, setChannelFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<OrderPayload>({
    orderRef: `ORD-${Date.now().toString().slice(-5)}`,
    channel: 'Amazon UK FBA',
    customerName: '',
    sku: '',
    productName: '',
    quantity: 1,
    grossAmountGbp: 0,
    vatAmountGbp: 0,
    platformFeeGbp: 0,
    fulfilmentFeeGbp: 0,
    cogsGbp: 0,
    netProfitGbp: 0,
    orderDate: new Date().toISOString().slice(0, 10),
    paymentStatus: 'Paid',
  });

  const openNewOrderModal = () => {
    const firstInv = records.inventory[0];
    const invPayload = firstInv?.payload as InventoryPayload | undefined;
    const matchedListing = records.amazon_listings.find(
      (l) => (l.payload as { sku?: string })?.sku === invPayload?.sku
    );
    const unitPrice = Number((matchedListing?.payload as { priceGbp?: number } | undefined)?.priceGbp || 18.99);
    const unitCost = Number(invPayload?.unitCostGbp || 4.1);
    setForm({
      orderRef: `ORD-${Date.now().toString().slice(-5)}`,
      channel: 'Amazon UK FBA',
      customerName: '',
      sku: invPayload?.sku || '',
      productName: firstInv?.title || matchedListing?.title || '',
      quantity: 1,
      grossAmountGbp: unitPrice,
      vatAmountGbp: Number(((unitPrice * 20) / 120).toFixed(2)),
      platformFeeGbp: Number((unitPrice * 0.15).toFixed(2)),
      fulfilmentFeeGbp: 2.9,
      cogsGbp: unitCost,
      netProfitGbp: 0,
      orderDate: new Date().toISOString().slice(0, 10),
      paymentStatus: 'Paid',
    });
    setModalOpen(true);
  };

  const filtered = records.orders.filter((o) => channelFilter === 'All' || o.payload.channel === channelFilter);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const net = Number(
      (form.grossAmountGbp - form.vatAmountGbp - form.platformFeeGbp - form.fulfilmentFeeGbp - form.cogsGbp).toFixed(2)
    );
    await createRecord('orders', `${form.orderRef} · ${form.productName}`, 'orders', form.paymentStatus, {
      ...form,
      netProfitGbp: net,
    });
    setModalOpen(false);
  };

  const columns: ColumnDef<WorkspaceRecord<OrderPayload>>[] = [
    {
      key: 'ref',
      header: 'Order Reference',
      render: (r) => (
        <div>
          <div className="font-mono font-semibold text-xs text-[#14263D]">{r.payload.orderRef}</div>
          <div className="text-xs text-slate-500">
            {r.payload.channel} · {formatUKDate(r.payload.orderDate)}
          </div>
        </div>
      ),
    },
    {
      key: 'prod',
      header: 'Product & Customer',
      render: (r) => (
        <div>
          <div className="text-sm font-medium text-[#14263D]">{r.payload.productName}</div>
          <div className="text-xs text-slate-500">
            {r.payload.customerName} · Qty {r.payload.quantity}
          </div>
        </div>
      ),
    },
    {
      key: 'gross',
      header: 'Gross (£)',
      align: 'right',
      render: (r) => <span className="font-mono">{formatGBP(r.payload.grossAmountGbp)}</span>,
    },
    {
      key: 'net',
      header: 'Net Margin (£)',
      align: 'right',
      render: (r) => (
        <span className={`font-mono font-semibold ${r.payload.netProfitGbp >= 0 ? 'text-[#176B68]' : 'text-rose-700'}`}>
          {formatGBP(r.payload.netProfitGbp)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Payment',
      render: (r) => <StatusText status={r.status} isDemo={r.isDemoData} />,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          onClick={() => void deleteRecord('orders', r.id)}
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
        title="Orders & Multi-Channel Fulfilment"
        description="Unified order ledger across Amazon UK FBA, Shopify UK, and TikTok Shop with unit-level VAT, fees, COGS, and net margin tracking."
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                exportToCSV(
                  'inhire-orders',
                  ['Order Ref', 'Channel', 'Date', 'Product', 'Qty', 'Gross GBP', 'Net Profit GBP', 'Status'],
                  filtered.map((o) => [
                    o.payload.orderRef,
                    o.payload.channel,
                    o.payload.orderDate,
                    o.payload.productName,
                    o.payload.quantity,
                    o.payload.grossAmountGbp,
                    o.payload.netProfitGbp,
                    o.status,
                  ])
                )
              }
              className="px-3 py-2 border border-[#E5E8EE] bg-white rounded-md text-xs font-medium hover:bg-[#F7F8FA]"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={openNewOrderModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
            >
              <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
              Record Order
            </button>
          </>
        }
      />

      <DataTable
        data={filtered}
        columns={columns}
        isLoading={isLoading}
        searchPlaceholder="Search order refs, products, customers..."
        searchFilter={(r, t) =>
          r.payload.orderRef.toLowerCase().includes(t) ||
          r.payload.productName.toLowerCase().includes(t) ||
          r.payload.customerName.toLowerCase().includes(t)
        }
        toolbarExtra={
          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="text-xs border border-[#E5E8EE] rounded-md px-2.5 py-1.5 bg-[#F7F8FA]"
          >
            <option value="All">All Channels</option>
            <option value="Amazon UK FBA">Amazon UK FBA</option>
            <option value="Shopify UK">Shopify UK</option>
            <option value="TikTok Shop">TikTok Shop</option>
          </select>
        }
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Record Order" maxWidth="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Order Ref *</label>
              <input
                required
                value={form.orderRef}
                onChange={(e) => setForm({ ...form, orderRef: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Channel</label>
              <select
                value={form.channel}
                onChange={(e) => setForm({ ...form, channel: e.target.value as OrderPayload['channel'] })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              >
                <option value="Amazon UK FBA">Amazon UK FBA</option>
                <option value="Shopify UK">Shopify UK</option>
                <option value="TikTok Shop">TikTok Shop</option>
              </select>
            </div>
            {records.inventory.length > 0 && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Product / SKU</label>
                <select
                  value={records.inventory.some((i) => i.title === form.productName) ? form.productName : '__custom__'}
                  onChange={(e) => {
                    const inv = records.inventory.find((i) => i.title === e.target.value);
                    if (!inv) return;
                    const p = inv.payload as InventoryPayload;
                    setForm({ ...form, productName: inv.title, sku: p.sku || form.sku, cogsGbp: Number(p.unitCostGbp || form.cogsGbp) });
                  }}
                  className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md bg-white"
                >
                  {records.inventory.map((i) => (
                    <option key={i.id} value={i.title}>
                      {i.title} ({(i.payload as InventoryPayload).sku})
                    </option>
                  ))}
                  {!records.inventory.some((i) => i.title === form.productName) && (
                    <option value="__custom__">{form.productName || 'Select SKU...'}</option>
                  )}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Customer *</label>
              <input
                required
                value={form.customerName}
                onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Gross Amount (£)</label>
              <input
                type="number"
                step="0.01"
                value={form.grossAmountGbp}
                onChange={(e) => setForm({ ...form, grossAmountGbp: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Save Order
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
