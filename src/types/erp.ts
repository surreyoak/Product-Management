export type UserRole =
  | 'Super Admin'
  | 'Business Manager'
  | 'Product Research Manager'
  | 'Procurement Manager'
  | 'Marketing Manager'
  | 'Amazon Manager'
  | 'Finance Manager'
  | 'Employee';

export type DepartmentName =
  | 'Management'
  | 'Product Research'
  | 'Supplier & Procurement'
  | 'Product Development'
  | 'Packaging & Design'
  | 'Amazon Operations'
  | 'Website & SEO'
  | 'Marketing'
  | 'Social Media'
  | 'Finance & Accounts'
  | 'Inventory & Logistics'
  | 'Customer Support';

export const DEPARTMENTS: DepartmentName[] = [
  'Management',
  'Product Research',
  'Supplier & Procurement',
  'Product Development',
  'Packaging & Design',
  'Amazon Operations',
  'Website & SEO',
  'Marketing',
  'Social Media',
  'Finance & Accounts',
  'Inventory & Logistics',
  'Customer Support',
];

export const USER_ROLES: UserRole[] = [
  'Super Admin',
  'Business Manager',
  'Product Research Manager',
  'Procurement Manager',
  'Marketing Manager',
  'Amazon Manager',
  'Finance Manager',
  'Employee',
];

export const BOOTSTRAP_ADMIN_EMAILS = [
  'surreyoaklandscapes@gmail.com',
  'abdul.cute33@gmail.com',
] as const;

export function isBootstrapAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return (BOOTSTRAP_ADMIN_EMAILS as readonly string[]).includes(email.trim().toLowerCase());
}

export type ModuleKey =
  | 'dashboard'
  | 'product-research'
  | 'competitors'
  | 'suppliers'
  | 'product-dev'
  | 'packaging'
  | 'amazon'
  | 'website'
  | 'inventory'
  | 'purchase-orders'
  | 'orders'
  | 'marketing'
  | 'social'
  | 'influencers'
  | 'customers'
  | 'finance'
  | 'compliance'
  | 'documents'
  | 'team-tasks'
  | 'ai-centre'
  | 'reports'
  | 'approvals'
  | 'integrations'
  | 'settings';

export const ROLE_ALLOWED_MODULES: Record<UserRole, ModuleKey[]> = {
  'Super Admin': [
    'dashboard', 'product-research', 'competitors', 'suppliers', 'product-dev', 'packaging',
    'amazon', 'website', 'inventory', 'purchase-orders', 'orders', 'marketing', 'social',
    'influencers', 'customers', 'finance', 'compliance', 'documents', 'team-tasks',
    'ai-centre', 'reports', 'approvals', 'integrations', 'settings',
  ],
  'Business Manager': [
    'dashboard', 'product-research', 'competitors', 'suppliers', 'product-dev', 'packaging',
    'amazon', 'website', 'inventory', 'purchase-orders', 'orders', 'marketing', 'social',
    'influencers', 'customers', 'finance', 'compliance', 'documents', 'team-tasks',
    'ai-centre', 'reports', 'approvals', 'integrations',
  ],
  'Product Research Manager': [
    'dashboard', 'product-research', 'competitors', 'product-dev', 'packaging',
    'compliance', 'documents', 'team-tasks', 'ai-centre', 'reports', 'approvals',
  ],
  'Procurement Manager': [
    'dashboard', 'suppliers', 'product-dev', 'packaging', 'inventory', 'purchase-orders',
    'compliance', 'documents', 'team-tasks', 'ai-centre', 'reports',
  ],
  'Marketing Manager': [
    'dashboard', 'website', 'marketing', 'social', 'influencers', 'customers',
    'documents', 'team-tasks', 'ai-centre', 'reports',
  ],
  'Amazon Manager': [
    'dashboard', 'competitors', 'amazon', 'inventory', 'orders', 'marketing',
    'documents', 'team-tasks', 'ai-centre', 'reports',
  ],
  'Finance Manager': [
    'dashboard', 'orders', 'purchase-orders', 'inventory', 'finance', 'compliance',
    'documents', 'team-tasks', 'ai-centre', 'reports', 'approvals',
  ],
  Employee: [
    'dashboard', 'team-tasks', 'documents', 'social', 'customers', 'ai-centre',
  ],
};

export interface UserProfile {
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  department: DepartmentName;
  position?: string;
  status: 'Active' | 'Suspended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkspaceRecord<T = Record<string, unknown>> {
  id: string;
  workspaceId: 'inhire-uk';
  ownerId: string;
  title: string;
  module: string;
  status: string;
  isDemoData?: boolean;
  payload: T;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomerRecord {
  id: string;
  workspaceId: 'inhire-uk';
  ownerId: string;
  fullName: string;
  email: string;
  telephone?: string;
  city?: string;
  segment: 'New' | 'Returning' | 'VIP' | 'High-Value' | 'Inactive' | 'Subscription';
  totalOrders: number;
  totalSpendGbp: number;
  ltvGbp: number;
  marketingConsent: boolean;
  supportStatus: 'None' | 'Open' | 'In Progress' | 'Resolved' | 'Escalated';
  ticketSubject?: string;
  ticketPriority?: 'Low' | 'Medium' | 'High' | 'Urgent';
  assignedAgent?: string;
  notes?: string;
  isDemoData?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ApprovalRecord {
  id: string;
  workspaceId: 'inhire-uk';
  ownerId: string;
  title: string;
  entityType: string;
  entityId: string;
  department: string;
  requestedBy: string;
  previousStatus: string;
  requestedStatus: string;
  currentStatus: 'Pending' | 'Approved' | 'Rejected';
  decisionNote?: string;
  decidedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationRecord {
  id: string;
  workspaceId: 'inhire-uk';
  ownerId: string;
  title: string;
  message: string;
  type: string;
  department: string;
  isRead: boolean;
  linkModule?: string;
  createdAt?: unknown;
}

export interface ScoringCriteriaWeights {
  demand: number;
  competition: number;
  margin: number;
  reviews: number;
  supplierAvailability: number;
  manufacturingCost: number;
  regulatory: number;
  differentiation: number;
  repeatPurchase: number;
}

export interface ProductResearchPayload {
  category: string;
  description: string;
  targetAudience: string;
  format: string;
  countryOfDemand: string;
  ukDemandLevel: 'High' | 'Medium' | 'Emerging';
  estMonthlySales: number;
  estAnnualSales: number;
  searchVolume: number;
  keywordDifficulty: number;
  marketGrowthPct: number;
  sellingPriceGbp: number;
  estManufacturingCostGbp: number;
  estLandedCostGbp: number;
  competitorCount: number;
  competitionLevel: 'Low' | 'Medium' | 'High';
  reviewAnalysis: string;
  differentiation: string;
  researchSource: string;
  researchDate: string;
  researcher: string;
  notes?: string;
  keywords?: string[];
  scores: {
    demand: number;
    competition: number;
    margin: number;
    reviews: number;
    supplierAvailability: number;
    manufacturingCost: number;
    regulatory: number;
    differentiation: number;
    repeatPurchase: number;
  };
  opportunityScore: number;
  classification: string;
}

export interface CompetitorPayload {
  brand: string;
  companyName: string;
  storefrontUrl: string;
  asin: string;
  productTitle: string;
  category: string;
  imageUrl?: string;
  sellingPriceGbp: number;
  discountedPriceGbp?: number;
  rating: number;
  reviewCount: number;
  estMonthlySales: number;
  estMonthlyRevenueGbp: number;
  bsr: number;
  variations: string;
  mainKeywords: string;
  listingQuality: 'Excellent' | 'Good' | 'Average' | 'Weak';
  hasAPlusContent: boolean;
  packagingInfo: string;
  advantages: string;
  weaknesses: string;
  website: string;
  socialLinks: string;
  lastTrackedDate: string;
  isResearchRecord: boolean;
}

export interface SupplierPayload {
  companyName: string;
  country: string;
  address: string;
  contactPerson: string;
  email: string;
  telephone: string;
  website: string;
  categories: string;
  capabilities: string;
  moq: number;
  leadTimeDays: number;
  sampleCostGbp: number;
  manufacturingPriceGbp: number;
  packagingServices: string;
  certifications: string[];
  hasGmp: boolean;
  hasHaccp: boolean;
  hasBrcgs: boolean;
  hasCoa: boolean;
  qaNotes: string;
  rating: number;
  assignedManager: string;
  verificationStatus: 'Pending Verification' | 'Verified' | 'Docs Missing';
  commLog?: Array<{ date: string; type: string; summary: string }>;
}

export interface QuotationPayload {
  supplierId: string;
  supplierName: string;
  productName: string;
  unitPrice500: number;
  unitPrice1000: number;
  unitPrice3000: number;
  unitPrice5000: number;
  packagingCostGbp: number;
  shippingCostGbp: number;
  testingCostGbp: number;
  moq: number;
  deliveryDays: number;
  isPreferred: boolean;
  notes: string;
}

export interface ProductDevPayload {
  sku: string;
  gtin: string;
  stage: string;
  ingredients: string;
  formulaVersion: string;
  flavour: string;
  servingSize: string;
  weightGrams: number;
  bottleSize: string;
  shelfLifeMonths: number;
  storageReqs: string;
  allergens: string;
  manufacturingCountry: string;
  supplierName: string;
  batchNumber: string;
  expiryDate: string;
  qcSampleApproved: boolean;
  qcIngredientsVerified: boolean;
  qcMicroTested: boolean;
  qcHeavyMetalTested: boolean;
  qcStabilityTested: boolean;
  qcPackagingApproved: boolean;
  qcBatchInspected: boolean;
  qcFinalApproved: boolean;
  complianceApproved: boolean;
}

export interface PackagingPayload {
  sku: string;
  packagingType: string;
  material: 'PET' | 'HDPE' | 'Amber PET' | 'Glass' | 'Refill Pouch' | 'Outer Carton';
  bottleColour: string;
  dimensions: string;
  capacity: string;
  closureType: string;
  tamperSeal: boolean;
  labelMaterial: string;
  printSpecs: string;
  packagingSupplier: string;
  unitCostGbp: number;
  moq: number;
  accentColour: string;
  artworkVersion: string;
  approvalStage: 'Designer' | 'Brand Manager' | 'Product Manager' | 'Final Approval';
  previewImage?: string;
  versionHistory: string[];
  notes: string;
}

export interface InventoryPayload {
  sku: string;
  barcode: string;
  availableStock: number;
  reservedStock: number;
  fbaStock: number;
  warehouseStock: number;
  incomingStock: number;
  damagedStock: number;
  batchNumber: string;
  expiryDate: string;
  manufacturingDate: string;
  unitCostGbp: number;
  location: string;
  safetyStock: number;
  leadTimeDays: number;
  forecastDailyDemand: number;
}

export interface OrderPayload {
  orderRef: string;
  channel: 'Amazon UK FBA' | 'Shopify UK' | 'TikTok Shop';
  customerName: string;
  sku: string;
  productName: string;
  quantity: number;
  grossAmountGbp: number;
  vatAmountGbp: number;
  platformFeeGbp: number;
  fulfilmentFeeGbp: number;
  cogsGbp: number;
  netProfitGbp: number;
  orderDate: string;
  paymentStatus: 'Paid' | 'Pending' | 'Refunded';
}

export interface FinancialTxPayload {
  txDate: string;
  category:
    | 'Sales Revenue'
    | 'Product Manufacturing'
    | 'Packaging'
    | 'Shipping'
    | 'Import Costs'
    | 'Amazon Fees'
    | 'FBA Fees'
    | 'Advertising'
    | 'Website Costs'
    | 'Staff Salaries'
    | 'Software Subscriptions'
    | 'Professional Services'
    | 'Other Expenses';
  type: 'Income' | 'Expense';
  description: string;
  channel: string;
  sku: string;
  amountGbp: number;
  vatTreatment: 'Standard 20%' | 'Zero-Rated 0%' | 'Exempt';
  reference: string;
}

export type TaskAttachmentCategory = 'Document' | 'Project Brief' | 'Design Asset';

export interface TaskAttachment {
  id: string;
  name: string;
  category: TaskAttachmentCategory;
  sourceType: 'upload' | 'repository' | 'link';
  mimeType: string;
  sizeBytes: number;
  storagePath?: string;
  downloadUrl?: string;
  storageBucket?: string;
  fileId?: string;
  repositoryDocId?: string;
  externalUrl?: string;
  uploadedBy: string;
  uploadedByUid?: string;
  uploadedAt: string;
  notes?: string;
}

export interface TaskChecklistItem {
  id?: string;
  label: string;
  done: boolean;
  assignee?: string;
  dueDate?: string;
  timeSpentHours?: number;
}

export type TaskDependencyType = 'finish_to_start';

export interface TaskDependency {
  predecessorTaskId: string;
  type: TaskDependencyType;
  enforceBlocking: boolean;
}

export interface TaskPayload {
  description: string;
  department: DepartmentName;
  assignedTo: string;
  assignedToUid?: string;
  assignedToRole?: string;
  createdBy: string;
  createdByUid?: string;
  projectId: string;
  priority: 'Low' | 'Medium' | 'High' | 'Critical' | 'Urgent';
  startDate: string;
  deadline: string;
  estimatedHours: number;
  actualHours: number;
  checklist: TaskChecklistItem[];
  comments: Array<{ author: string; date: string; text: string }>;
  attachments?: TaskAttachment[];
  dependsOnTaskIds?: string[];
  dependencies?: TaskDependency[];
  completionNotes?: string;
}

export interface ProjectMilestone {
  id: string;
  name: string;
  windowLabel: string;
  startDate: string;
  endDate: string;
  owner: string;
  progressPct: number;
  status: 'Not Started' | 'In Progress' | 'Completed';
}

export interface ProjectPayload {
  description: string;
  budgetGbp: number;
  startDate: string;
  endDate: string;
  progressPct: number;
  assignedMembers: string[];
  milestones: ProjectMilestone[];
}

export interface DailyStandupPayload {
  standupDate: string;
  authorUid: string;
  authorName: string;
  authorRole: string;
  department: DepartmentName | string;
  yesterday: string;
  todayFocus: string;
  blockers?: string;
  alignmentStatus: 'On Track' | 'At Risk' | 'Blocked';
}
