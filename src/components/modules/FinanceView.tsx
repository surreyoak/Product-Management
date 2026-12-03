import React, { useMemo, useState } from 'react';
import { Calculator, Download, Plus, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { FinancialTxPayload, InventoryPayload, WorkspaceRecord } from '../../types/erp';
import { calculateProductProfitability } from '../../lib/scoring';
import { exportToCSV, exportToPDF, formatGBP, formatUKDate } from '../../lib/formatters';
import { ModuleHeader } from '../ui/ModuleHeader';
import { DataTable, ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

const FIN_CATEGORIES: FinancialTxPayload['category'][] = [
  'Sales Revenue',
  'Product Manufacturing',
  'Packaging',
  'Shipping',
  'Import Costs',
  'Amazon Fees',
  'FBA Fees',
  'Advertising',
  'Website Costs',
  'Staff Salaries',
  'Software Subscriptions',
  'Professional Services',
  'Other Expenses',
];

export function FinanceView() {
  const { records, createRecord, deleteRecord, isLoading } = useWorkspace();
  const [tab, setTab] = useState<'ledger' | 'calculator'>('ledger');
  const [modalOpen, setModalOpen] = useState(false);

  const [txForm, setTxForm] = useState<FinancialTxPayload>({
    txDate: new Date().toISOString().slice(0, 10),
    category: 'Sales Revenue',
    type: 'Income',
    description: '',
    channel: 'Amazon UK FBA',
    sku: '',
    amountGbp: 0,
    vatTreatment: 'Standard 20%',
    reference: '',
  });

  const openNewTxModal = () => {
    const firstSku = String((records.inventory[0]?.payload as InventoryPayload | undefined)?.sku || '');
    setTxForm({
      txDate: new Date().toISOString().slice(0, 10),
      category: 'Sales Revenue',
      type: 'Income',
      description: '',
      channel: 'Amazon UK FBA',
      sku: firstSku,
      amountGbp: 0,
      vatTreatment: 'Standard 20%',
      reference: '',
    });
    setModalOpen(true);
  };

  // UK Product Profitability Calculator State
  const [calcInput, setCalcInput] = useState({
    sellingPriceIncVat: 18.99,
    vatRatePct: 20,
    productCost: 3.45,
    amazonFeePct: 15,
    fulfilmentFee: 2.9,
    adSpendPerUnit: 2.2,
    shippingCost: 0.45,
    returnsAllowance: 0.35,
    otherVariableCosts: 0.25,
    fixedMonthlyOverhead: 1800,
  });

  const profitResult = useMemo(() => calculateProductProfitability(calcInput), [calcInput]);

  const summary = useMemo(() => {
    const txs = records.financial_transactions;
    const revenue = txs
      .filter((t) => (t.payload as FinancialTxPayload).type === 'Income')
      .reduce((s, t) => s + Number(t.payload.amountGbp || 0), 0);
    const cogs = txs
      .filter((t) => ['Product Manufacturing', 'Packaging', 'Import Costs'].includes(t.payload.category))
      .reduce((s, t) => s + Number(t.payload.amountGbp || 0), 0);
    const allExpenses = txs
      .filter((t) => (t.payload as FinancialTxPayload).type === 'Expense')
      .reduce((s, t) => s + Number(t.payload.amountGbp || 0), 0);
    const opEx = allExpenses - cogs;
    const grossProfit = revenue - cogs;
    const netProfit = revenue - allExpenses;
    const inventoryVal = records.inventory.reduce((s, i) => {
      const p = i.payload as InventoryPayload;
      return s + Number(p.availableStock || 0) * Number(p.unitCostGbp || 0);
    }, 0);

    return { revenue, cogs, grossProfit, opEx, netProfit, inventoryVal };
  }, [records.financial_transactions, records.inventory]);

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txForm.description.trim()) return;
    await createRecord(
      'financial_transactions',
      txForm.description.trim(),
      'finance',
      'Posted',
      txForm as unknown as Record<string, unknown>
    );
    setModalOpen(false);
  };

  const columns: ColumnDef<WorkspaceRecord<FinancialTxPayload>>[] = [
    {
      key: 'date',
      header: 'Date',
      sortValue: (r) => r.payload.txDate,
      render: (r) => <span className="font-mono text-xs tabular-nums">{formatUKDate(r.payload.txDate)}</span>,
    },
    {
      key: 'desc',
      header: 'Category & Description',
      render: (r) => (
        <div>
          <div className="font-medium text-[#14263D]">{r.title}</div>
          <div className="text-xs text-slate-500">
            {r.payload.category} · {r.payload.channel} · VAT: {r.payload.vatTreatment}
          </div>
        </div>
      ),
    },
    {
      key: 'amt',
      header: 'Amount (GBP)',
      align: 'right',
      sortValue: (r) => r.payload.amountGbp,
      render: (r) => (
        <span className={`font-mono font-semibold tabular-nums ${r.payload.type === 'Income' ? 'text-[#176B68]' : 'text-[#14263D]'}`}>
          {r.payload.type === 'Income' ? '+' : '−'}
          {formatGBP(r.payload.amountGbp)}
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
        <button type="button" onClick={() => void deleteRecord('financial_transactions', r.id)} className="p-1.5 text-slate-400 hover:text-rose-700">
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      ),
    },
  ];

  return (
    <div>
      <ModuleHeader
        title="Finance, P&L & SKU Profitability"
        description="Management accounting ledger, UK VAT-aware SKU profitability modelling, and P&L exports. Assists management reconciliation and does not replace regulated statutory accounting software."
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                exportToPDF(
                  'inhire-pnl-report',
                  'INHIRE PRODUCTS — Management P&L Report',
                  'United Kingdom Operations (GBP £)',
                  ['Date', 'Category', 'Description', 'Channel', 'VAT', 'Type', 'Amount'],
                  records.financial_transactions.map((t) => [
                    formatUKDate(t.payload.txDate),
                    t.payload.category,
                    t.title,
                    t.payload.channel,
                    t.payload.vatTreatment,
                    t.payload.type,
                    formatGBP(t.payload.amountGbp),
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E5E8EE] bg-white rounded-md text-xs font-medium text-[#14263D] hover:bg-[#F7F8FA]"
            >
              <Download className="w-3.5 h-3.5" />
              Export P&amp;L PDF
            </button>
            <button
              type="button"
              onClick={openNewTxModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
            >
              <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
              Record Transaction
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4 mb-6">
        {[
          ['Total Revenue', formatGBP(summary.revenue)],
          ['COGS', formatGBP(summary.cogs)],
          ['Gross Profit', formatGBP(summary.grossProfit)],
          ['Operating Expenses', formatGBP(summary.opEx)],
          ['Net Operating Profit', formatGBP(summary.netProfit)],
          ['Inventory Valuation', formatGBP(summary.inventoryVal)],
        ].map(([label, val]) => (
          <div key={label} className="bg-white border border-[#E5E8EE] rounded-lg p-4">
            <div className="text-xs text-slate-500">{label}</div>
            <div className="text-lg font-semibold font-mono text-[#14263D] mt-1 tabular-nums">{val}</div>
          </div>
        ))}
      </div>

      <div className="flex gap-2 mb-5">
        <button
          type="button"
          onClick={() => setTab('ledger')}
          className={`px-4 py-2 rounded-md text-xs font-medium ${
            tab === 'ledger' ? 'bg-[#14263D] text-white' : 'bg-white border border-[#E5E8EE] text-slate-600'
          }`}
        >
          Financial Ledger ({records.financial_transactions.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('calculator')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-medium ${
            tab === 'calculator' ? 'bg-[#14263D] text-white' : 'bg-white border border-[#E5E8EE] text-slate-600'
          }`}
        >
          <Calculator className="w-3.5 h-3.5" />
          UK SKU Profitability Calculator
        </button>
      </div>

      {tab === 'ledger' ? (
        <DataTable
          data={records.financial_transactions}
          columns={columns}
          isLoading={isLoading}
          searchPlaceholder="Search transactions, categories, SKUs..."
          searchFilter={(r, t) =>
            r.title.toLowerCase().includes(t) ||
            r.payload.category.toLowerCase().includes(t) ||
            r.payload.sku.toLowerCase().includes(t)
          }
          toolbarExtra={
            <button
              type="button"
              onClick={() =>
                exportToCSV(
                  'inhire-finance-ledger',
                  ['Date', 'Category', 'Type', 'Description', 'Channel', 'SKU', 'VAT', 'Amount GBP'],
                  records.financial_transactions.map((t) => [
                    t.payload.txDate,
                    t.payload.category,
                    t.payload.type,
                    t.title,
                    t.payload.channel,
                    t.payload.sku,
                    t.payload.vatTreatment,
                    t.payload.amountGbp,
                  ])
                )
              }
              className="px-2.5 py-1.5 border border-[#E5E8EE] rounded text-xs font-medium hover:bg-slate-50"
            >
              Export CSV
            </button>
          }
        />
      ) : (
        <div className="bg-white border border-[#E5E8EE] rounded-lg p-6 grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-[#14263D]">SKU Unit Economics Inputs (GBP £)</h3>
            <p className="text-xs text-slate-500">
              Configure VAT per supplement format (e.g., 20% standard vs 0% zero-rated food supplement review) rather than assuming uniform VAT.
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              {(
                [
                  ['sellingPriceIncVat', 'Retail Price inc. VAT (£)'],
                  ['vatRatePct', 'UK VAT Rate (%)'],
                  ['productCost', 'Landed Product Cost (£)'],
                  ['amazonFeePct', 'Amazon Referral Fee (%)'],
                  ['fulfilmentFee', 'FBA / 3PL Fulfilment (£)'],
                  ['adSpendPerUnit', 'Ad Spend per Unit (£)'],
                  ['shippingCost', 'Inbound Freight / Unit (£)'],
                  ['returnsAllowance', 'Returns Allowance (£)'],
                  ['otherVariableCosts', 'Other Variable Costs (£)'],
                  ['fixedMonthlyOverhead', 'Fixed Monthly Overhead (£)'],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="block font-medium text-slate-700 mb-1">{label}</label>
                  <input
                    type="number"
                    step="0.01"
                    value={calcInput[field]}
                    onChange={(e) => setCalcInput({ ...calcInput, [field]: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md font-mono"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#F5F1E8] border border-[#C6A66B]/40 rounded-lg p-6 flex flex-col justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#14263D] mb-4">Calculated Unit Margin &amp; Break-Even</h3>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between py-1.5 border-b border-[#C6A66B]/25">
                  <span className="text-slate-600">Revenue ex. VAT</span>
                  <span className="font-mono font-semibold tabular-nums">{formatGBP(profitResult.revenueExVat)}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[#C6A66B]/25">
                  <span className="text-slate-600">UK VAT Deducted ({calcInput.vatRatePct}%)</span>
                  <span className="font-mono tabular-nums">{formatGBP(profitResult.vatAmount)}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[#C6A66B]/25">
                  <span className="text-slate-600">Amazon Referral Fee</span>
                  <span className="font-mono tabular-nums">{formatGBP(profitResult.amazonFees)}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[#C6A66B]/25">
                  <span className="text-slate-600">Total Variable Costs</span>
                  <span className="font-mono tabular-nums">{formatGBP(profitResult.totalVariableCosts)}</span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="font-semibold text-[#14263D]">Contribution per Unit</span>
                  <span className={`font-mono text-lg font-semibold tabular-nums ${profitResult.contributionPerUnit >= 0 ? 'text-[#176B68]' : 'text-rose-700'}`}>
                    {formatGBP(profitResult.contributionPerUnit)}
                  </span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-slate-600">Contribution Margin</span>
                  <span className="font-mono font-semibold tabular-nums">{profitResult.contributionMarginPct.toFixed(1)}%</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-slate-600">Break-Even Monthly Volume</span>
                  <span className="font-mono font-semibold tabular-nums">{profitResult.breakEvenUnits} units</span>
                </div>
              </div>
            </div>
            <p className="text-[11px] text-slate-600 mt-4">
              Formula: Revenue ex. VAT − Product Cost − Amazon Fees − Fulfilment − Ads − Shipping − Returns − Other Variable Costs.
            </p>
          </div>
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Record Financial Transaction" maxWidth="lg">
        <form onSubmit={handleSaveTx} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Description *</label>
              <input required value={txForm.description} onChange={(e) => setTxForm({ ...txForm, description: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select value={txForm.category} onChange={(e) => setTxForm({ ...txForm, category: e.target.value as FinancialTxPayload['category'] })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md">
                {FIN_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Type</label>
              <select value={txForm.type} onChange={(e) => setTxForm({ ...txForm, type: e.target.value as 'Income' | 'Expense' })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md">
                <option value="Income">Income</option>
                <option value="Expense">Expense</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Amount (£)</label>
              <input type="number" step="0.01" required value={txForm.amountGbp} onChange={(e) => setTxForm({ ...txForm, amountGbp: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">UK VAT Treatment</label>
              <select value={txForm.vatTreatment} onChange={(e) => setTxForm({ ...txForm, vatTreatment: e.target.value as FinancialTxPayload['vatTreatment'] })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md">
                <option value="Standard 20%">Standard 20%</option>
                <option value="Zero-Rated 0%">Zero-Rated 0%</option>
                <option value="Exempt">Exempt</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
              <input type="date" value={txForm.txDate} onChange={(e) => setTxForm({ ...txForm, txDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
            </div>
            {records.inventory.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">SKU (Optional)</label>
                <select
                  value={txForm.sku}
                  onChange={(e) => setTxForm({ ...txForm, sku: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md bg-white"
                >
                  <option value="">General / All SKUs</option>
                  {records.inventory.map((inv) => {
                    const invSku = (inv.payload as InventoryPayload).sku;
                    return (
                      <option key={inv.id} value={invSku}>
                        {invSku} — {inv.title}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Post Transaction
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
