import { ProductResearchPayload, ScoringCriteriaWeights } from '../types/erp';

export const DEFAULT_SCORING_WEIGHTS: ScoringCriteriaWeights = {
  demand: 15,
  competition: 12,
  margin: 15,
  reviews: 10,
  supplierAvailability: 10,
  manufacturingCost: 10,
  regulatory: 10,
  differentiation: 9,
  repeatPurchase: 9,
};

export function calculateOpportunityScore(
  scores: ProductResearchPayload['scores'],
  weights: ScoringCriteriaWeights = DEFAULT_SCORING_WEIGHTS
): { score: number; classification: string } {
  const totalWeight =
    weights.demand +
    weights.competition +
    weights.margin +
    weights.reviews +
    weights.supplierAvailability +
    weights.manufacturingCost +
    weights.regulatory +
    weights.differentiation +
    weights.repeatPurchase;

  if (totalWeight <= 0) {
    return { score: 0, classification: 'Needs Further Research' };
  }

  const weightedSum =
    scores.demand * weights.demand +
    scores.competition * weights.competition +
    scores.margin * weights.margin +
    scores.reviews * weights.reviews +
    scores.supplierAvailability * weights.supplierAvailability +
    scores.manufacturingCost * weights.manufacturingCost +
    scores.regulatory * weights.regulatory +
    scores.differentiation * weights.differentiation +
    scores.repeatPurchase * weights.repeatPurchase;

  // Each score component is 0..10
  const score = Math.round((weightedSum / (totalWeight * 10)) * 100);

  let classification = 'Needs Further Research';
  if (score >= 82) classification = 'Excellent Opportunity';
  else if (score >= 70) classification = 'High Potential';
  else if (score >= 55) classification = 'Needs Further Research';
  else if (score >= 40) classification = 'High Risk';
  else classification = 'Not Recommended';

  return { score, classification };
}

export function calculateReorderQuantity(params: {
  forecastDailyDemand: number;
  leadTimeDays: number;
  safetyStock: number;
  availableStock: number;
  incomingStock: number;
}): {
  forecastDemandDuringLeadTime: number;
  reorderQuantity: number;
  status: 'Reorder Required' | 'Watch' | 'Healthy';
} {
  const forecastDemandDuringLeadTime = Math.ceil(params.forecastDailyDemand * params.leadTimeDays);
  const raw = forecastDemandDuringLeadTime + params.safetyStock - params.availableStock - params.incomingStock;
  const reorderQuantity = Math.max(0, Math.ceil(raw));
  const netPosition = params.availableStock + params.incomingStock;
  let status: 'Reorder Required' | 'Watch' | 'Healthy' = 'Healthy';
  if (params.availableStock <= 0 || reorderQuantity > 0) {
    status = 'Reorder Required';
  } else if (netPosition <= params.safetyStock * 1.25) {
    status = 'Watch';
  }
  return { forecastDemandDuringLeadTime, reorderQuantity, status };
}

export function calculateProductProfitability(input: {
  sellingPriceIncVat: number;
  vatRatePct: number;
  productCost: number;
  amazonFeePct: number;
  fulfilmentFee: number;
  adSpendPerUnit: number;
  shippingCost: number;
  returnsAllowance: number;
  otherVariableCosts: number;
  fixedMonthlyOverhead: number;
}) {
  const revenueExVat = input.sellingPriceIncVat / (1 + input.vatRatePct / 100);
  const vatAmount = input.sellingPriceIncVat - revenueExVat;
  const amazonFees = input.sellingPriceIncVat * (input.amazonFeePct / 100);
  const totalVariableCosts =
    input.productCost +
    amazonFees +
    input.fulfilmentFee +
    input.adSpendPerUnit +
    input.shippingCost +
    input.returnsAllowance +
    input.otherVariableCosts;
  const contributionPerUnit = revenueExVat - totalVariableCosts;
  const contributionMarginPct = revenueExVat > 0 ? (contributionPerUnit / revenueExVat) * 100 : 0;
  const breakEvenUnits =
    contributionPerUnit > 0 ? Math.ceil(input.fixedMonthlyOverhead / contributionPerUnit) : 0;

  return {
    revenueExVat,
    vatAmount,
    amazonFees,
    totalVariableCosts,
    contributionPerUnit,
    contributionMarginPct,
    breakEvenUnits,
  };
}
