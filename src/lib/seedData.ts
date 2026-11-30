import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export const PRODUCT_IMAGES = {
  multivitamin: '/src/assets/images/inhire_multivitamin_gummies_1795850077640.jpg',
  magnesium: '/src/assets/images/inhire_magnesium_gummies_1795850077331.jpg',
  electrolytes: '/src/assets/images/inhire_electrolytes_pouch_1795850077530.jpg',
  packagingSuite: '/src/assets/images/inhire_packaging_mockup_1795850078117.jpg',
};

interface SeedDoc {
  col: string;
  id: string;
  data: Record<string, unknown>;
}

function makeWorkspaceDoc(
  ownerId: string,
  title: string,
  module: string,
  status: string,
  payload: Record<string, unknown>,
  isDemoData = false
) {
  return {
    workspaceId: 'inhire-uk',
    ownerId,
    title,
    module,
    status,
    isDemoData,
    payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export async function seedInhireBaseline(ownerId: string): Promise<void> {
  const existingProjects = await getDocs(
    query(collection(db, 'projects'), where('workspaceId', '==', 'inhire-uk'))
  ).catch((err) => handleFirestoreError(err, OperationType.LIST, 'projects'));

  if (!existingProjects.empty) {
    return;
  }

  const docs: SeedDoc[] = [
    // Initial Launch Project with 6 Milestones
    {
      col: 'projects',
      id: 'inhire-uk-launch-2026-2027',
      data: makeWorkspaceDoc(
        ownerId,
        'INHIRE PRODUCTS – UK E-commerce Launch 2026–2027',
        'projects',
        'In Progress',
        {
          description:
            '90-day UK private-label health, wellness & fitness launch programme covering Amazon UK FBA, Shopify UK storefront, supplier qualification, UK FSA/trading standards compliance, and multi-channel marketing.',
          budgetGbp: 45000,
          startDate: '2026-12-01',
          endDate: '2027-02-28',
          progressPct: 18,
          assignedMembers: ['Management', 'Product Research', 'Supplier & Procurement', 'Compliance'],
          milestones: [
            {
              id: 'm1',
              name: 'Product Research',
              windowLabel: 'Days 1–15',
              startDate: '2026-12-01',
              endDate: '2026-12-15',
              owner: 'Product Research Manager',
              progressPct: 75,
              status: 'In Progress',
            },
            {
              id: 'm2',
              name: 'Supplier Selection',
              windowLabel: 'Days 16–30',
              startDate: '2026-12-16',
              endDate: '2026-12-30',
              owner: 'Procurement Manager',
              progressPct: 30,
              status: 'In Progress',
            },
            {
              id: 'm3',
              name: 'Branding & Compliance',
              windowLabel: 'Days 31–45',
              startDate: '2026-12-31',
              endDate: '2027-01-14',
              owner: 'Business Manager',
              progressPct: 10,
              status: 'Not Started',
            },
            {
              id: 'm4',
              name: 'Manufacturing & E-commerce',
              windowLabel: 'Days 46–60',
              startDate: '2027-01-15',
              endDate: '2027-01-29',
              owner: 'Amazon Manager',
              progressPct: 0,
              status: 'Not Started',
            },
            {
              id: 'm5',
              name: 'Product Launch',
              windowLabel: 'Days 61–75',
              startDate: '2027-01-30',
              endDate: '2027-02-13',
              owner: 'Marketing Manager',
              progressPct: 0,
              status: 'Not Started',
            },
            {
              id: 'm6',
              name: 'Optimisation & Expansion',
              windowLabel: 'Days 76–90',
              startDate: '2027-02-14',
              endDate: '2027-02-28',
              owner: 'Super Admin',
              progressPct: 0,
              status: 'Not Started',
            },
          ],
        },
        false
      ),
    },

    // 6 Initial Product Research Opportunities (never marked approved for sale)
    {
      col: 'product_research',
      id: 'pr-adult-multivitamin-gummies',
      data: makeWorkspaceDoc(
        ownerId,
        'Adult Multivitamin Gummies',
        'product-research',
        'Researching',
        {
          category: 'Multivitamin Gummies',
          description: 'Sugar-free pectin-based daily adult multivitamin gummies formulated for UK NRVs (A, C, D3, E, B-Complex, Zinc).',
          targetAudience: 'UK Health-Conscious Adults 25–55',
          format: '60 Gummies · Natural Berry Flavour',
          countryOfDemand: 'United Kingdom',
          ukDemandLevel: 'High',
          estMonthlySales: 1450,
          estAnnualSales: 17400,
          searchVolume: 27100,
          keywordDifficulty: 64,
          marketGrowthPct: 18,
          sellingPriceGbp: 18.99,
          estManufacturingCostGbp: 3.15,
          estLandedCostGbp: 4.10,
          competitorCount: 42,
          competitionLevel: 'High',
          reviewAnalysis: 'Customers dislike sticky clumping, artificial sweeteners, and high sugar content in mass-market brands.',
          differentiation: 'Zero-sugar vegan pectin formula in UV-shielded midnight navy bottle with transparent UK NRV dosing.',
          researchSource: 'UK Marketplace Research Estimate (Manual Desk Study)',
          researchDate: '2026-11-20',
          researcher: 'Product Research Team',
          scores: {
            demand: 9,
            competition: 6,
            margin: 8,
            reviews: 8,
            supplierAvailability: 9,
            manufacturingCost: 8,
            regulatory: 8,
            differentiation: 8,
            repeatPurchase: 9,
          },
          opportunityScore: 81,
          classification: 'High Potential',
        },
        false
      ),
    },
    {
      col: 'product_research',
      id: 'pr-magnesium-gummies',
      data: makeWorkspaceDoc(
        ownerId,
        'Magnesium Gummies',
        'product-research',
        'Researching',
        {
          category: 'Magnesium Gummies',
          description: 'High-absorption magnesium citrate + L-theanine calm & sleep wellness gummies.',
          targetAudience: 'Professionals & Active Adults Seeking Sleep & Recovery',
          format: '60 Gummies · Cherry Chamomile',
          countryOfDemand: 'United Kingdom',
          ukDemandLevel: 'High',
          estMonthlySales: 1620,
          estAnnualSales: 19440,
          searchVolume: 33400,
          keywordDifficulty: 58,
          marketGrowthPct: 26,
          sellingPriceGbp: 19.99,
          estManufacturingCostGbp: 3.35,
          estLandedCostGbp: 4.25,
          competitorCount: 29,
          competitionLevel: 'Medium',
          reviewAnalysis: 'Frequent complaints about chalky magnesium taste and misleading elemental magnesium labelling.',
          differentiation: 'Clear elemental magnesium declaration per serving, calm botanical pairing, low-sugar clean label.',
          researchSource: 'UK Marketplace Research Estimate (Manual Desk Study)',
          researchDate: '2026-11-21',
          researcher: 'Product Research Team',
          scores: {
            demand: 9,
            competition: 7,
            margin: 9,
            reviews: 8,
            supplierAvailability: 8,
            manufacturingCost: 8,
            regulatory: 9,
            differentiation: 9,
            repeatPurchase: 9,
          },
          opportunityScore: 85,
          classification: 'Excellent Opportunity',
        },
        false
      ),
    },
    {
      col: 'product_research',
      id: 'pr-vitamin-d3-gummies',
      data: makeWorkspaceDoc(
        ownerId,
        'Vitamin D3 Gummies',
        'product-research',
        'Researching',
        {
          category: 'Vitamin D3 Gummies',
          description: 'Plant-sourced lichen Vitamin D3 2000 IU + K2 MK-7 gummies tailored for UK winter wellness.',
          targetAudience: 'UK Adults & Vegan Wellness Buyers',
          format: '90 Gummies · Citrus',
          countryOfDemand: 'United Kingdom',
          ukDemandLevel: 'High',
          estMonthlySales: 1180,
          estAnnualSales: 14160,
          searchVolume: 22000,
          keywordDifficulty: 61,
          marketGrowthPct: 15,
          sellingPriceGbp: 16.99,
          estManufacturingCostGbp: 2.75,
          estLandedCostGbp: 3.60,
          competitorCount: 48,
          competitionLevel: 'High',
          reviewAnalysis: 'Strong seasonal spikes Oct–Mar; buyers prefer D3+K2 synergy over standalone D3.',
          differentiation: 'Vegan D3+K2 dual formulation in 90-day supply amber PET jar.',
          researchSource: 'UK Marketplace Research Estimate (Manual Desk Study)',
          researchDate: '2026-11-21',
          researcher: 'Product Research Team',
          scores: {
            demand: 8,
            competition: 6,
            margin: 8,
            reviews: 7,
            supplierAvailability: 9,
            manufacturingCost: 9,
            regulatory: 9,
            differentiation: 7,
            repeatPurchase: 8,
          },
          opportunityScore: 79,
          classification: 'High Potential',
        },
        false
      ),
    },
    {
      col: 'product_research',
      id: 'pr-vitamin-b12-gummies',
      data: makeWorkspaceDoc(
        ownerId,
        'Vitamin B12 Gummies',
        'product-research',
        'Researching',
        {
          category: 'Vitamin B12 Gummies',
          description: 'Methylcobalamin high-strength Vitamin B12 energy & cognitive support gummies.',
          targetAudience: 'Plant-Based UK Consumers & Office Workers',
          format: '60 Gummies · Raspberry',
          countryOfDemand: 'United Kingdom',
          ukDemandLevel: 'Medium',
          estMonthlySales: 840,
          estAnnualSales: 10080,
          searchVolume: 14800,
          keywordDifficulty: 49,
          marketGrowthPct: 14,
          sellingPriceGbp: 15.99,
          estManufacturingCostGbp: 2.45,
          estLandedCostGbp: 3.25,
          competitorCount: 24,
          competitionLevel: 'Medium',
          reviewAnalysis: 'Users prefer bioactive methylcobalamin instead of cheaper cyanocobalamin.',
          differentiation: 'Bioactive methylcobalamin + folate energy complex, vegan certified.',
          researchSource: 'UK Marketplace Research Estimate (Manual Desk Study)',
          researchDate: '2026-11-22',
          researcher: 'Product Research Team',
          scores: {
            demand: 7,
            competition: 8,
            margin: 8,
            reviews: 8,
            supplierAvailability: 9,
            manufacturingCost: 9,
            regulatory: 9,
            differentiation: 7,
            repeatPurchase: 8,
          },
          opportunityScore: 81,
          classification: 'High Potential',
        },
        false
      ),
    },
    {
      col: 'product_research',
      id: 'pr-collagen-gummies',
      data: makeWorkspaceDoc(
        ownerId,
        'Collagen Gummies',
        'product-research',
        'Researching',
        {
          category: 'Collagen Gummies',
          description: 'Marine collagen peptides + Vitamin C & Biotin skin-elasticity beauty gummies.',
          targetAudience: 'UK Female Wellness & Beauty-from-Within Buyers 25–50',
          format: '60 Gummies · Peach',
          countryOfDemand: 'United Kingdom',
          ukDemandLevel: 'High',
          estMonthlySales: 1120,
          estAnnualSales: 13440,
          searchVolume: 19600,
          keywordDifficulty: 59,
          marketGrowthPct: 22,
          sellingPriceGbp: 21.99,
          estManufacturingCostGbp: 4.10,
          estLandedCostGbp: 5.15,
          competitorCount: 33,
          competitionLevel: 'Medium',
          reviewAnalysis: 'Complaints focus on fishy aftertaste and low collagen mg per gummy.',
          differentiation: 'Hydrolysed odour-neutral marine collagen paired with Vitamin C and Hyaluronic Acid.',
          researchSource: 'UK Marketplace Research Estimate (Manual Desk Study)',
          researchDate: '2026-11-22',
          researcher: 'Product Research Team',
          scores: {
            demand: 8,
            competition: 7,
            margin: 7,
            reviews: 7,
            supplierAvailability: 7,
            manufacturingCost: 7,
            regulatory: 8,
            differentiation: 8,
            repeatPurchase: 9,
          },
          opportunityScore: 76,
          classification: 'High Potential',
        },
        false
      ),
    },
    {
      col: 'product_research',
      id: 'pr-electrolyte-products',
      data: makeWorkspaceDoc(
        ownerId,
        'Electrolyte Products',
        'product-research',
        'Researching',
        {
          category: 'Electrolytes',
          description: 'Balanced sodium, potassium & magnesium hydration powder sachets and tubs with zero artificial dyes.',
          targetAudience: 'UK Runners, Gym-Goers & Everyday Hydration Buyers',
          format: '30 Stick Sachets / 300g Tub',
          countryOfDemand: 'United Kingdom',
          ukDemandLevel: 'High',
          estMonthlySales: 1890,
          estAnnualSales: 22680,
          searchVolume: 40500,
          keywordDifficulty: 56,
          marketGrowthPct: 31,
          sellingPriceGbp: 24.99,
          estManufacturingCostGbp: 4.20,
          estLandedCostGbp: 5.30,
          competitorCount: 27,
          competitionLevel: 'Medium',
          reviewAnalysis: 'Buyers complain about overly salty taste, poor solubility, and high sugar in sports drinks.',
          differentiation: 'Crisp British citrus & sea-salt balance, single-serve travel sachets, Informed-Sport path.',
          researchSource: 'UK Marketplace Research Estimate (Manual Desk Study)',
          researchDate: '2026-11-23',
          researcher: 'Product Research Team',
          scores: {
            demand: 10,
            competition: 7,
            margin: 9,
            reviews: 8,
            supplierAvailability: 8,
            manufacturingCost: 8,
            regulatory: 9,
            differentiation: 9,
            repeatPurchase: 9,
          },
          opportunityScore: 86,
          classification: 'Excellent Opportunity',
        },
        false
      ),
    },

    // 5 Initial Supplier Research Leads (Pending Verification)
    ...[
      {
        id: 'sup-british-vitatech',
        name: 'British VitaTech',
        country: 'United Kingdom',
        categories: 'Gummies, Capsules, Tablets',
        capabilities: 'UK private-label nutraceutical manufacturing, pectin gummies & blister/bottle packing',
        moq: 1000,
        leadTimeDays: 42,
        sampleCostGbp: 180,
        manufacturingPriceGbp: 3.15,
        website: 'https://britishvitatech.co.uk',
      },
      {
        id: 'sup-chalice-supplements',
        name: 'Chalice Supplements',
        country: 'United Kingdom',
        categories: 'Powders, Electrolytes, Creatine, Capsules',
        capabilities: 'UK contract blending, sachet & tub filling, label application',
        moq: 500,
        leadTimeDays: 35,
        sampleCostGbp: 150,
        manufacturingPriceGbp: 3.85,
        website: 'https://chalicesupplements.co.uk',
      },
      {
        id: 'sup-suplab',
        name: 'SupLab',
        country: 'Poland',
        categories: 'Gummies, Functional Powders, Collagen',
        capabilities: 'EU contract supplement manufacturing, custom gummy moulds & R&D',
        moq: 2000,
        leadTimeDays: 49,
        sampleCostGbp: 220,
        manufacturingPriceGbp: 2.85,
        website: 'https://suplab.eu',
      },
      {
        id: 'sup-aptiekas-produkcija',
        name: 'Aptiekas Produkcija',
        country: 'Latvia',
        categories: 'Vitamins, Gummies, Food Supplements',
        capabilities: 'GMP-focused Baltic contract manufacturer with export compliance support',
        moq: 3000,
        leadTimeDays: 56,
        sampleCostGbp: 250,
        manufacturingPriceGbp: 2.65,
        website: 'https://aptiekasprodukcija.lv',
      },
      {
        id: 'sup-ceebe-health',
        name: 'CeeBe Health and Nutrition',
        country: 'United Kingdom',
        categories: 'Electrolytes, Protein, Wellness Gummies',
        capabilities: 'UK full-turnkey formulation, stability testing & wholesale fulfilment',
        moq: 1000,
        leadTimeDays: 38,
        sampleCostGbp: 165,
        manufacturingPriceGbp: 3.40,
        website: 'https://ceebehealth.co.uk',
      },
    ].map((s) => ({
      col: 'suppliers',
      id: s.id,
      data: makeWorkspaceDoc(
        ownerId,
        s.name,
        'suppliers',
        'Researching',
        {
          companyName: s.name,
          country: s.country,
          address: 'Pending independent site & corporate registry verification',
          contactPerson: 'New Business Desk (Pending Verification)',
          email: 'Pending verification',
          telephone: 'Pending verification',
          website: s.website,
          categories: s.categories,
          capabilities: s.capabilities,
          moq: s.moq,
          leadTimeDays: s.leadTimeDays,
          sampleCostGbp: s.sampleCostGbp,
          manufacturingPriceGbp: s.manufacturingPriceGbp,
          packagingServices: 'Bottles, labels & tamper-evident induction sealing (confirm during RFQ)',
          certifications: ['Pending Independent Verification'],
          hasGmp: false,
          hasHaccp: false,
          hasBrcgs: false,
          hasCoa: false,
          qaNotes: 'Initial research lead. Independently verify GMP, HACCP, BRCGS and Certificate of Analysis before approval.',
          rating: 0,
          assignedManager: 'Procurement Manager',
          verificationStatus: 'Pending Verification',
          commLog: [{ date: '2026-11-27', type: 'Research Note', summary: 'Added as initial UK/EU supplier research lead pending due diligence.' }],
        },
        false
      ),
    })),

    // 8 Initial Amazon UK Competitor Research Records
    ...[
      { id: 'comp-weightworld', brand: 'WeightWorld', category: 'Multivitamin Gummies', asin: 'RESEARCH-WW-01', price: 14.99, rating: 4.5, reviews: 4200, bsr: 185, strengths: 'Large bottle count (120–180 gummies), strong PPC footprint', weaknesses: 'Generic plastic tub aesthetic, mixed flavour reviews' },
      { id: 'comp-vitabiotics', brand: 'Vitabiotics', category: 'Multivitamin Gummies', asin: 'RESEARCH-VB-01', price: 16.50, rating: 4.6, reviews: 6100, bsr: 95, strengths: 'High pharmacy trust & heritage UK distribution', weaknesses: 'Traditional clinical branding, contains glucose syrup in select lines' },
      { id: 'comp-holland-barrett', brand: 'Holland & Barrett', category: 'Magnesium Gummies', asin: 'RESEARCH-HB-01', price: 17.99, rating: 4.4, reviews: 2800, bsr: 310, strengths: 'Omnichannel high-street recognition', weaknesses: 'Higher RRP per serving, slow packaging updates' },
      { id: 'comp-myprotein', brand: 'Myprotein', category: 'Electrolytes', asin: 'RESEARCH-MP-01', price: 19.99, rating: 4.4, reviews: 5400, bsr: 140, strengths: 'Aggressive discounting & sports scale', weaknesses: 'Heavy promotional noise, inconsistent stock of wellness flavours' },
      { id: 'comp-bulk', brand: 'Bulk', category: 'Electrolytes', asin: 'RESEARCH-BK-01', price: 21.99, rating: 4.5, reviews: 3300, bsr: 220, strengths: 'Clean pouch packaging & athletic positioning', weaknesses: 'Less tailored to everyday lifestyle wellness buyers' },
      { id: 'comp-applied-nutrition', brand: 'Applied Nutrition', category: 'Collagen Gummies', asin: 'RESEARCH-AN-01', price: 18.49, rating: 4.5, reviews: 2100, bsr: 275, strengths: 'Strong gym/fitness retail presence', weaknesses: 'Bold gym-bro visual identity lacks luxury home-counter appeal' },
      { id: 'comp-protein-works', brand: 'The Protein Works', category: 'Vitamin D3 Gummies', asin: 'RESEARCH-PW-01', price: 13.99, rating: 4.4, reviews: 1750, bsr: 410, strengths: 'Vibrant D2C branding & bundle offers', weaknesses: 'Smaller gummy range depth compared to specialist brands' },
      { id: 'comp-nutrigums', brand: 'Nutrigums', category: 'Vitamin B12 Gummies', asin: 'RESEARCH-NG-01', price: 15.99, rating: 4.6, reviews: 2950, bsr: 195, strengths: 'Dedicated UK vegan gummy specialist', weaknesses: 'Opportunity for INHIRE to differentiate on clinical mineral transparency & refill options' },
    ].map((c) => ({
      col: 'competitors',
      id: c.id,
      data: makeWorkspaceDoc(
        ownerId,
        `${c.brand} — ${c.category}`,
        'competitors',
        'Tracked',
        {
          brand: c.brand,
          companyName: `${c.brand} UK`,
          storefrontUrl: 'https://www.amazon.co.uk',
          asin: c.asin,
          productTitle: `${c.brand} ${c.category} (Research Benchmark)`,
          category: c.category,
          sellingPriceGbp: c.price,
          discountedPriceGbp: c.price,
          rating: c.rating,
          reviewCount: c.reviews,
          estMonthlySales: 0,
          estMonthlyRevenueGbp: 0,
          bsr: c.bsr,
          variations: '60ct / 120ct (Research Entry)',
          mainKeywords: `${c.category.toLowerCase()} uk, vegan ${c.category.toLowerCase()}`,
          listingQuality: 'Good',
          hasAPlusContent: true,
          packagingInfo: 'Standard retail bottle / pouch',
          advantages: c.strengths,
          weaknesses: c.weaknesses,
          website: 'https://www.amazon.co.uk',
          socialLinks: 'Instagram / TikTok UK',
          lastTrackedDate: '2026-11-27',
          isResearchRecord: true,
        },
        false
      ),
    })),

    // Packaging Studio Baseline Concepts
    {
      col: 'packaging_projects',
      id: 'pkg-multi-gummies-v1',
      data: makeWorkspaceDoc(
        ownerId,
        'Adult Multivitamin Gummies — 60ct Amber/Navy Bottle',
        'packaging',
        'In Review',
        {
          sku: 'INH-MVG-060',
          packagingType: 'Bottle + Tamper-Evident Label',
          material: 'Amber PET',
          bottleColour: 'Midnight Navy (#14263D)',
          dimensions: '112mm × 62mm',
          capacity: '200ml (60 Gummies)',
          closureType: 'Brushed Champagne Gold Ribbed CRC Cap',
          tamperSeal: true,
          labelMaterial: 'Matte Soft-Touch BOPP with Gold Foil Stamp',
          printSpecs: 'CMYK + Pantone 871C Metallic Gold + Matte Varnish',
          packagingSupplier: 'Pending Packaging RFQ',
          unitCostGbp: 0.78,
          moq: 3000,
          accentColour: '#C6A66B',
          artworkVersion: 'v1.2',
          approvalStage: 'Brand Manager',
          previewImage: PRODUCT_IMAGES.multivitamin,
          versionHistory: ['v1.0 Initial concept', 'v1.1 UK NRV nutrition panel alignment', 'v1.2 Champagne foil typography refinement'],
          notes: 'Requires Compliance label check prior to Final Approval.',
        },
        false
      ),
    },
    {
      col: 'packaging_projects',
      id: 'pkg-magnesium-v1',
      data: makeWorkspaceDoc(
        ownerId,
        'Magnesium Gummies — Deep Teal Apothecary Jar',
        'packaging',
        'Draft',
        {
          sku: 'INH-MGG-060',
          packagingType: 'Apothecary Jar + Outer Carton',
          material: 'HDPE',
          bottleColour: 'Deep Teal (#176B68)',
          dimensions: '108mm × 68mm',
          capacity: '220ml (60 Gummies)',
          closureType: 'Brushed Gold Aluminium Cap',
          tamperSeal: true,
          labelMaterial: 'Warm Ivory Textured Estate Paper',
          printSpecs: 'Midnight Navy Ink + Embossed Gold Seal',
          packagingSupplier: 'Pending Packaging RFQ',
          unitCostGbp: 0.92,
          moq: 3000,
          accentColour: '#176B68',
          artworkVersion: 'v1.0',
          approvalStage: 'Designer',
          previewImage: PRODUCT_IMAGES.magnesium,
          versionHistory: ['v1.0 Initial concept'],
          notes: 'Verify elemental magnesium front-of-pack declaration.',
        },
        false
      ),
    },
    {
      col: 'packaging_projects',
      id: 'pkg-electrolytes-v1',
      data: makeWorkspaceDoc(
        ownerId,
        'Electrolyte Hydration — Tub & Single-Serve Stick Sachet',
        'packaging',
        'In Review',
        {
          sku: 'INH-ELC-030',
          packagingType: '30-Serving Tub + Foil Sachet',
          material: 'Refill Pouch',
          bottleColour: 'Midnight Navy Matte',
          dimensions: '140mm × 92mm Tub',
          capacity: '300g / 30 Sachets',
          closureType: 'Gold Induction-Sealed Lid',
          tamperSeal: true,
          labelMaterial: 'Matte Soft-Touch Laminate',
          printSpecs: 'CMYK + Metallic Champagne Gold',
          packagingSupplier: 'Pending Packaging RFQ',
          unitCostGbp: 1.05,
          moq: 2500,
          accentColour: '#C6A66B',
          artworkVersion: 'v1.1',
          approvalStage: 'Product Manager',
          previewImage: PRODUCT_IMAGES.electrolytes,
          versionHistory: ['v1.0 Concept', 'v1.1 Sachet tear-notch spec added'],
          notes: 'Food-contact barrier declaration required from packaging vendor.',
        },
        false
      ),
    },

    // UK Compliance Checklists (All Pending/Under Review — Human sign-off mandatory)
    ...[
      { id: 'comp-food-reg', req: 'UK Local Authority Food Business Registration', cat: 'Food Safety', sku: 'ALL-SKUS', product: 'All INHIRE Supplement SKUs', status: 'Under Review' },
      { id: 'comp-haccp', req: 'Supplier HACCP & GMP Audit Verification', cat: 'Manufacturing Quality', sku: 'INH-MVG-060', product: 'Adult Multivitamin Gummies', status: 'Pending' },
      { id: 'comp-health-claims', req: 'GB Nutrition & Health Claims Register Verification', cat: 'Advertising & Claims', sku: 'INH-MGG-060', product: 'Magnesium Gummies', status: 'Under Review' },
      { id: 'comp-allergens', req: 'UK Food Information Regulations Allergen & NRV Label Sign-Off', cat: 'Labelling', sku: 'INH-ELC-030', product: 'Electrolyte Products', status: 'Pending' },
      { id: 'comp-vat', req: 'UK VAT Treatment Classification Review (0% vs 20% by SKU format)', cat: 'Tax & VAT', sku: 'ALL-SKUS', product: 'Gummies vs Electrolyte Powders', status: 'Under Review' },
      { id: 'comp-insurance', req: 'UK Product Liability Insurance (£5M Cover)', cat: 'Insurance', sku: 'ALL-SKUS', product: 'Company-Wide Policy', status: 'Pending' },
    ].map((c) => ({
      col: 'compliance_records',
      id: c.id,
      data: makeWorkspaceDoc(
        ownerId,
        c.req,
        'compliance',
        c.status,
        {
          requirement: c.req,
          category: c.cat,
          applicableProduct: c.product,
          sku: c.sku,
          responsiblePerson: 'Business Manager',
          supportingDoc: 'Pending upload',
          reviewDate: '2026-12-10',
          expiryDate: '2027-12-10',
          vatReviewStatus: c.cat === 'Tax & VAT' ? 'Under Specialist Review' : 'N/A',
          approvalNotes: 'Mandatory human compliance sign-off required before product sale.',
          approvedBy: '',
          approvedAt: '',
        },
        false
      ),
    })),

    // 13 Platform Integrations (Honest Disconnected defaults except internal Gemini AI)
    ...[
      { id: 'int-amazon-sp', name: 'Amazon Seller Central (SP-API)', cat: 'Marketplace', status: 'Disconnected', perms: 'Orders, Catalogue, FBA Inventory, Settlements', mode: 'Official OAuth / LWA' },
      { id: 'int-amazon-ads', name: 'Amazon Ads API', cat: 'Advertising', status: 'Disconnected', perms: 'Campaigns, Sponsored Products, Spend & ACoS', mode: 'OAuth 2.0' },
      { id: 'int-shopify', name: 'Shopify Storefront & Admin', cat: 'E-Commerce', status: 'Disconnected', perms: 'Products, Orders, Customers, Discounts', mode: 'Admin API Token' },
      { id: 'int-ga4', name: 'Google Analytics 4', cat: 'Analytics', status: 'Disconnected', perms: 'Sessions, Conversions, Traffic Sources', mode: 'GA4 Data API' },
      { id: 'int-gsc', name: 'Google Search Console', cat: 'SEO', status: 'Disconnected', perms: 'Organic Queries, Impressions, CTR', mode: 'Search Analytics API' },
      { id: 'int-google-ads', name: 'Google Ads', cat: 'Advertising', status: 'Disconnected', perms: 'Campaign Spend, ROAS, Conversions', mode: 'Google Ads API' },
      { id: 'int-meta', name: 'Meta Business Suite', cat: 'Social & Ads', status: 'Disconnected', perms: 'Instagram/Facebook Insights & Ads', mode: 'Meta Graph API' },
      { id: 'int-tiktok', name: 'TikTok Business & Shop', cat: 'Social & Commerce', status: 'Disconnected', perms: 'TikTok Ads & Shop Orders', mode: 'TikTok Open API' },
      { id: 'int-openai', name: 'OpenAI API', cat: 'AI Services', status: 'Disconnected', perms: 'Optional secondary text completions', mode: 'Server Secret' },
      { id: 'int-google-ai', name: 'Google AI (Gemini)', cat: 'AI Services', status: 'Connected', perms: '11 Departmental AI Agents & Insights', mode: 'Server-Side SDK' },
      { id: 'int-n8n', name: 'n8n Workflow Automation', cat: 'Automation', status: 'Disconnected', perms: 'Webhook Triggers & ERP Sync', mode: 'Webhook' },
      { id: 'int-make', name: 'Make.com', cat: 'Automation', status: 'Disconnected', perms: 'Scenario Webhooks', mode: 'Webhook' },
      { id: 'int-email', name: 'Email Service (SMTP / Resend)', cat: 'Communications', status: 'Disconnected', perms: 'Supplier RFQs & Order Alerts', mode: 'Server SMTP/API' },
    ].map((i) => ({
      col: 'integrations',
      id: i.id,
      data: makeWorkspaceDoc(
        ownerId,
        i.name,
        'integrations',
        i.status,
        {
          category: i.cat,
          health: i.status === 'Connected' ? 'Healthy' : 'Not Configured',
          lastSyncAt: i.status === 'Connected' ? new Date().toISOString() : 'Never',
          requiredPermissions: i.perms,
          syncMode: i.mode,
          errorMessage: i.status === 'Connected' ? '' : 'Credentials not configured — manual CSV import available.',
        },
        false
      ),
    })),

    // 10 Configurable Automation Workflows
    ...[
      { id: 'auto-1', name: 'Low Inventory Alert', trigger: 'Available stock <= Safety Stock', action: 'Notify Inventory Manager & flag SKU for requisition review', dept: 'Inventory & Logistics', reqApp: true },
      { id: 'auto-2', name: 'Supplier Quotation Received', trigger: 'New quotation logged', action: 'Notify Procurement Team & update comparison matrix', dept: 'Supplier & Procurement', reqApp: false },
      { id: 'auto-3', name: 'Certificate Expiry Watch', trigger: 'GMP/HACCP/Insurance <= 30 days to expiry', action: 'Create UK Compliance renewal task', dept: 'Management', reqApp: true },
      { id: 'auto-4', name: 'Product Research Submission', trigger: 'Research status set to Pending Approval', action: 'Route to Approvals Inbox & notify Product Manager', dept: 'Product Research', reqApp: true },
      { id: 'auto-5', name: 'Product Approval -> Listing Prep', trigger: 'Product approved for launch', action: 'Create Amazon UK Listing & Packaging Studio tasks', dept: 'Amazon Operations', reqApp: true },
      { id: 'auto-6', name: 'Order Received Inventory Sync', trigger: 'New Amazon/Shopify order recorded', action: 'Decrement available stock & recalculate margin', dept: 'Inventory & Logistics', reqApp: false },
      { id: 'auto-7', name: 'Urgent Complaint Escalation', trigger: 'Customer ticket marked Urgent', action: 'Create Support escalation & notify Customer Support Lead', dept: 'Customer Support', reqApp: false },
      { id: 'auto-8', name: 'Task Deadline Reminder', trigger: 'Task deadline within 48 hours', action: 'Send in-app notification to assigned employee', dept: 'Management', reqApp: false },
      { id: 'auto-9', name: 'Ad ACoS / ROAS Guardrail', trigger: 'Campaign ACoS > 35% or ROAS < 2.0', action: 'Create Marketing review task (never auto-pauses without review)', dept: 'Marketing', reqApp: true },
      { id: 'auto-10', name: 'Weekly Executive Summary', trigger: 'Every Monday 08:00 Europe/London', action: 'Generate Business Executive Agent briefing from real DB records', dept: 'Management', reqApp: false },
    ].map((a) => ({
      col: 'automations',
      id: a.id,
      data: makeWorkspaceDoc(
        ownerId,
        a.name,
        'automations',
        'Active',
        {
          triggerEvent: a.trigger,
          actionSummary: a.action,
          department: a.dept,
          requiresApproval: a.reqApp,
          isActive: true,
          lastTriggeredAt: 'Ready',
          triggerCount: 0,
        },
        false
      ),
    })),
  ];

  // Firestore batches max 500 ops
  const chunkSize = 400;
  for (let i = 0; i < docs.length; i += chunkSize) {
    const batch = writeBatch(db);
    for (const item of docs.slice(i, i + chunkSize)) {
      batch.set(doc(db, item.col, item.id), item.data);
    }
    await batch.commit().catch((err) => handleFirestoreError(err, OperationType.WRITE, 'seedInhireBaseline'));
  }
}

export async function seedDemoOperationalData(ownerId: string): Promise<void> {
  const docs: SeedDoc[] = [
    // Sample Employees across departments
    ...[
      { id: 'emp-1', name: 'Charlotte Vance', pos: 'Head of Product Research', dept: 'Product Research', role: 'Product Research Manager', mgr: 'Managing Director' },
      { id: 'emp-2', name: 'Oliver Sterling', pos: 'Global Procurement Lead', dept: 'Supplier & Procurement', role: 'Procurement Manager', mgr: 'Managing Director' },
      { id: 'emp-3', name: 'Amelia Kensington', pos: 'Marketplace & Amazon Lead', dept: 'Amazon Operations', role: 'Amazon Manager', mgr: 'Business Manager' },
      { id: 'emp-4', name: 'Marcus Thorne', pos: 'Performance Marketing Lead', dept: 'Marketing', role: 'Marketing Manager', mgr: 'Business Manager' },
      { id: 'emp-5', name: 'Eleanor Bennett', pos: 'Finance & VAT Controller', dept: 'Finance & Accounts', role: 'Finance Manager', mgr: 'Managing Director' },
      { id: 'emp-6', name: 'Liam Mercer', pos: 'Packaging & Brand Designer', dept: 'Packaging & Design', role: 'Employee', mgr: 'Business Manager' },
    ].map((e) => ({
      col: 'employees',
      id: e.id,
      data: makeWorkspaceDoc(
        ownerId,
        e.name,
        'employees',
        'Active',
        {
          fullName: e.name,
          position: e.pos,
          department: e.dept,
          role: e.role,
          reportingManager: e.mgr,
          joiningDate: '2026-10-01',
          assignedProjects: ['INHIRE PRODUCTS – UK E-commerce Launch 2026–2027'],
          performanceScore: 94,
        },
        true
      ),
    })),

    // Sample Quotations across 500 / 1000 / 3000 / 5000 tiers
    {
      col: 'quotations',
      id: 'demo-quote-vitatech',
      data: makeWorkspaceDoc(
        ownerId,
        'British VitaTech — Adult Multivitamin Gummies (60ct)',
        'quotations',
        'Received',
        {
          supplierId: 'sup-british-vitatech',
          supplierName: 'British VitaTech',
          productName: 'Adult Multivitamin Gummies',
          unitPrice500: 4.10,
          unitPrice1000: 3.45,
          unitPrice3000: 2.95,
          unitPrice5000: 2.60,
          packagingCostGbp: 0.72,
          shippingCostGbp: 0.22,
          testingCostGbp: 0.18,
          moq: 1000,
          deliveryDays: 42,
          isPreferred: true,
          notes: 'DEMO DATA: Indicative UK quotation subject to final COA & stability verification.',
        },
        true
      ),
    },
    {
      col: 'quotations',
      id: 'demo-quote-suplab',
      data: makeWorkspaceDoc(
        ownerId,
        'SupLab — Adult Multivitamin Gummies (60ct)',
        'quotations',
        'Received',
        {
          supplierId: 'sup-suplab',
          supplierName: 'SupLab',
          productName: 'Adult Multivitamin Gummies',
          unitPrice500: 0,
          unitPrice1000: 3.60,
          unitPrice3000: 2.75,
          unitPrice5000: 2.40,
          packagingCostGbp: 0.68,
          shippingCostGbp: 0.45,
          testingCostGbp: 0.20,
          moq: 2000,
          deliveryDays: 49,
          isPreferred: false,
          notes: 'DEMO DATA: Lower EU ex-works unit cost; includes UK import freight estimate.',
        },
        true
      ),
    },

    // Sample Product Development SKU
    {
      col: 'product_development',
      id: 'demo-dev-mvg',
      data: makeWorkspaceDoc(
        ownerId,
        'INHIRE Daily Multivitamin Gummies (60ct)',
        'product-dev',
        'Formula review',
        {
          sku: 'INH-MVG-060',
          gtin: '5060991240018',
          stage: '7. Formula review',
          ingredients: 'Pectin, Vitamin C (80mg), Vitamin D3 (25mcg), Zinc Citrate (10mg), B6, B12, Biotin',
          formulaVersion: 'v2.1-UK-NRV',
          flavour: 'Wild British Berry',
          servingSize: '2 Gummies Daily',
          weightGrams: 180,
          bottleSize: '200ml Amber PET',
          shelfLifeMonths: 24,
          storageReqs: 'Store below 25°C in a cool dry place',
          allergens: 'Free from gluten, dairy, soya, and nuts',
          manufacturingCountry: 'United Kingdom',
          supplierName: 'British VitaTech',
          batchNumber: 'PILOT-2611-A',
          expiryDate: '2028-11-30',
          qcSampleApproved: true,
          qcIngredientsVerified: true,
          qcMicroTested: false,
          qcHeavyMetalTested: false,
          qcStabilityTested: false,
          qcPackagingApproved: false,
          qcBatchInspected: false,
          qcFinalApproved: false,
          complianceApproved: false,
        },
        true
      ),
    },

    // Sample Inventory Batches
    {
      col: 'inventory',
      id: 'demo-inv-mvg',
      data: makeWorkspaceDoc(
        ownerId,
        'Adult Multivitamin Gummies (60ct)',
        'inventory',
        'Low Stock',
        {
          sku: 'INH-MVG-060',
          barcode: '5060991240018',
          availableStock: 140,
          reservedStock: 24,
          fbaStock: 90,
          warehouseStock: 50,
          incomingStock: 0,
          damagedStock: 2,
          batchNumber: 'BATCH-UK-001',
          expiryDate: '2028-04-30',
          manufacturingDate: '2026-10-15',
          unitCostGbp: 4.10,
          location: 'Amazon BHX4 + London 3PL',
          safetyStock: 250,
          leadTimeDays: 35,
          forecastDailyDemand: 14,
        },
        true
      ),
    },
    {
      col: 'inventory',
      id: 'demo-inv-elc',
      data: makeWorkspaceDoc(
        ownerId,
        'Electrolyte Hydration Tub (30 Servings)',
        'inventory',
        'Healthy',
        {
          sku: 'INH-ELC-030',
          barcode: '5060991240032',
          availableStock: 680,
          reservedStock: 45,
          fbaStock: 420,
          warehouseStock: 260,
          incomingStock: 500,
          damagedStock: 0,
          batchNumber: 'BATCH-UK-002',
          expiryDate: '2028-09-30',
          manufacturingDate: '2026-11-01',
          unitCostGbp: 5.30,
          location: 'Amazon MAN2 + London 3PL',
          safetyStock: 200,
          leadTimeDays: 30,
          forecastDailyDemand: 12,
        },
        true
      ),
    },

    // Sample Purchase Orders
    {
      col: 'purchase_orders',
      id: 'demo-po-1001',
      data: makeWorkspaceDoc(
        ownerId,
        'PO-2026-1001 · British VitaTech (1,000u Multivitamin)',
        'purchase-orders',
        'Pending Approval',
        {
          poNumber: 'PO-2026-1001',
          supplierId: 'sup-british-vitatech',
          supplierName: 'British VitaTech',
          productName: 'Adult Multivitamin Gummies (60ct)',
          sku: 'INH-MVG-060',
          quantity: 1000,
          unitCostGbp: 4.10,
          totalCostGbp: 4100,
          depositPaidGbp: 0,
          balanceDueGbp: 4100,
          expectedDelivery: '2027-01-12',
          approvedBy: '',
          notes: 'DEMO DATA: Initial pilot batch awaiting management approval.',
        },
        true
      ),
    },

    // Sample Amazon Listings
    {
      col: 'amazon_listings',
      id: 'demo-amz-mvg',
      data: makeWorkspaceDoc(
        ownerId,
        'INHIRE Daily Multivitamin Gummies – 60 Vegan Berry Gummies',
        'amazon',
        'Draft Listing',
        {
          sku: 'INH-MVG-060',
          asin: 'B0INHIRE01',
          category: 'Health & Personal Care > Vitamins',
          priceGbp: 18.99,
          bulletPoints: [
            'COMPLETE DAILY WELLNESS: Formulated in the UK with Vitamins A, C, D3, E, B6, B12 & Zinc.',
            'ZERO SUGAR PECTIN FORMULA: Crafted with plant-based pectin and natural wild berry flavour.',
            '100% VEGAN & CLEAN LABEL: Free from artificial colours, gelatine, and gluten.',
            'UV-PROTECTIVE PACKAGING: Housed in recyclable amber-grade bottle with tamper-evident seal.',
            'THIRD-PARTY BATCH TESTED: Manufactured to strict UK GMP quality standards.',
          ],
          description: 'Elevate your everyday wellness with INHIRE Daily Multivitamin Gummies.',
          backendTerms: 'adult multivitamin gummies uk vegan sugar free daily vitamin d3 zinc b12',
          fbaStock: 90,
          fbmStock: 50,
          sessions30d: 1840,
          conversionRatePct: 14.2,
          hasAPlus: true,
          lastSyncAt: 'Manual Entry (SP-API Disconnected)',
          syncSource: 'Manual',
        },
        true
      ),
    },

    // Sample Website Pages & SEO
    {
      col: 'website_pages',
      id: 'demo-web-home',
      data: makeWorkspaceDoc(
        ownerId,
        'INHIRE UK Storefront — Daily Multivitamin Gummies',
        'website',
        'Published',
        {
          slug: '/products/adult-multivitamin-gummies',
          type: 'Product Page',
          metaTitle: 'Adult Multivitamin Gummies UK | Vegan & Sugar-Free | INHIRE PRODUCTS',
          metaDescription: 'Science-led UK multivitamin gummies formulated with essential vitamins and zinc. Elevate your everyday wellness.',
          targetKeyword: 'adult multivitamin gummies uk',
          organicTraffic: 1420,
          keywordRank: 7,
          seoScore: 88,
        },
        true
      ),
    },

    // Sample Orders (Recent Dates for 7d/30d/90d dashboard filtering)
    ...[
      { id: 'demo-ord-1', ref: 'AMZ-206-991042', ch: 'Amazon UK FBA', cust: 'Sophie Bradshaw', sku: 'INH-MVG-060', prod: 'Adult Multivitamin Gummies', qty: 2, gross: 37.98, vat: 6.33, fee: 5.70, fba: 4.80, cogs: 8.20, date: '2026-11-27' },
      { id: 'demo-ord-2', ref: 'SHP-10428', ch: 'Shopify UK', cust: 'James Alverton', sku: 'INH-ELC-030', prod: 'Electrolyte Hydration Tub', qty: 1, gross: 24.99, vat: 4.17, fee: 0.85, fba: 3.10, cogs: 5.30, date: '2026-11-26' },
      { id: 'demo-ord-3', ref: 'AMZ-206-991011', ch: 'Amazon UK FBA', cust: 'Hannah Patel', sku: 'INH-MVG-060', prod: 'Adult Multivitamin Gummies', qty: 3, gross: 56.97, vat: 9.50, fee: 8.55, fba: 6.90, cogs: 12.30, date: '2026-11-24' },
      { id: 'demo-ord-4', ref: 'SHP-10419', ch: 'Shopify UK', cust: 'David Gallagher', sku: 'INH-ELC-030', prod: 'Electrolyte Hydration Tub', qty: 2, gross: 49.98, vat: 8.33, fee: 1.65, fba: 3.80, cogs: 10.60, date: '2026-11-19' },
      { id: 'demo-ord-5', ref: 'AMZ-206-990822', ch: 'Amazon UK FBA', cust: 'claire.morgan@example.co.uk', sku: 'INH-MVG-060', prod: 'Adult Multivitamin Gummies', qty: 4, gross: 75.96, vat: 12.66, fee: 11.39, fba: 8.80, cogs: 16.40, date: '2026-11-11' },
      { id: 'demo-ord-6', ref: 'AMZ-206-989510', ch: 'Amazon UK FBA', cust: 'Thomas Reid', sku: 'INH-ELC-030', prod: 'Electrolyte Hydration Tub', qty: 2, gross: 49.98, vat: 8.33, fee: 7.50, fba: 5.10, cogs: 10.60, date: '2026-10-22' },
    ].map((o) => {
      const net = Number((o.gross - o.vat - o.fee - o.fba - o.cogs).toFixed(2));
      return {
        col: 'orders',
        id: o.id,
        data: makeWorkspaceDoc(
          ownerId,
          `${o.ref} · ${o.prod}`,
          'orders',
          'Paid',
          {
            orderRef: o.ref,
            channel: o.ch,
            customerName: o.cust,
            sku: o.sku,
            productName: o.prod,
            quantity: o.qty,
            grossAmountGbp: o.gross,
            vatAmountGbp: o.vat,
            platformFeeGbp: o.fee,
            fulfilmentFeeGbp: o.fba,
            cogsGbp: o.cogs,
            netProfitGbp: net,
            orderDate: o.date,
            paymentStatus: 'Paid',
          },
          true
        ),
      };
    }),

    // Sample Financial Ledger Entries across multiple months
    ...[
      { id: 'demo-tx-1', date: '2026-11-26', cat: 'Sales Revenue', type: 'Income', desc: 'Amazon UK & Shopify November Settlement (Demo)', ch: 'Amazon UK FBA', sku: 'INH-MVG-060', amt: 4820, vat: 'Standard 20%', ref: 'SET-NOV-26' },
      { id: 'demo-tx-2', date: '2026-11-24', cat: 'Sales Revenue', type: 'Income', desc: 'Shopify UK Direct Wellness Revenue (Demo)', ch: 'Shopify UK', sku: 'INH-ELC-030', amt: 2340, vat: 'Standard 20%', ref: 'SHP-NOV-24' },
      { id: 'demo-tx-3', date: '2026-11-18', cat: 'Product Manufacturing', type: 'Expense', desc: 'Pilot Manufacturing & Sampling Deposit (Demo)', ch: 'Operations', sku: 'INH-MVG-060', amt: 1640, vat: 'Standard 20%', ref: 'INV-BVT-88' },
      { id: 'demo-tx-4', date: '2026-11-15', cat: 'Advertising', type: 'Expense', desc: 'Amazon Sponsored Products & Meta Launch Test (Demo)', ch: 'Amazon Ads', sku: 'INH-MVG-060', amt: 1120, vat: 'Standard 20%', ref: 'AD-NOV-15' },
      { id: 'demo-tx-5', date: '2026-11-10', cat: 'Amazon Fees', type: 'Expense', desc: 'Amazon Referral & FBA Fulfilment Fees (Demo)', ch: 'Amazon UK FBA', sku: 'ALL', amt: 890, vat: 'Standard 20%', ref: 'AMZ-FEE-11' },
      { id: 'demo-tx-6', date: '2026-10-28', cat: 'Sales Revenue', type: 'Income', desc: 'October Soft Launch Revenue (Demo)', ch: 'Amazon UK FBA', sku: 'INH-MVG-060', amt: 3910, vat: 'Standard 20%', ref: 'SET-OCT-28' },
      { id: 'demo-tx-7', date: '2026-10-20', cat: 'Advertising', type: 'Expense', desc: 'October Acquisition Spend (Demo)', ch: 'Meta Ads', sku: 'INH-ELC-030', amt: 940, vat: 'Standard 20%', ref: 'AD-OCT-20' },
      { id: 'demo-tx-8', date: '2026-10-12', cat: 'Software Subscriptions', type: 'Expense', desc: 'Shopify, Accounting & SEO Tooling (Demo)', ch: 'Operations', sku: 'ALL', amt: 245, vat: 'Standard 20%', ref: 'SUB-OCT' },
    ].map((t) => ({
      col: 'financial_transactions',
      id: t.id,
      data: makeWorkspaceDoc(
        ownerId,
        t.desc,
        'finance',
        'Posted',
        {
          txDate: t.date,
          category: t.cat,
          type: t.type,
          description: t.desc,
          channel: t.ch,
          sku: t.sku,
          amountGbp: t.amt,
          vatTreatment: t.vat,
          reference: t.ref,
        },
        true
      ),
    })),

    // Sample Marketing Campaigns
    {
      col: 'marketing_campaigns',
      id: 'demo-camp-amz',
      data: makeWorkspaceDoc(
        ownerId,
        'UK Multivitamin Exact Keywords — Sponsored Products',
        'marketing',
        'Active',
        {
          platform: 'Amazon Ads',
          objective: 'Conversions',
          targetAudience: 'UK Vitamin & Gummy Searchers',
          location: 'United Kingdom',
          dailyBudgetGbp: 45,
          totalBudgetGbp: 1350,
          spendGbp: 680,
          revenueAttributedGbp: 2790,
          impressions: 54200,
          clicks: 1120,
          conversions: 147,
          startDate: '2026-11-01',
          endDate: '2026-11-30',
          assignedEmployee: 'Amelia Kensington',
          landingPage: 'Amazon UK B0INHIRE01',
        },
        true
      ),
    },
    {
      col: 'marketing_campaigns',
      id: 'demo-camp-meta',
      data: makeWorkspaceDoc(
        ownerId,
        'Elevate Everyday Wellness — Meta UK Prospecting',
        'marketing',
        'Active',
        {
          platform: 'Meta Ads',
          objective: 'Shopify Sales',
          targetAudience: 'UK Health & Running 25–48',
          location: 'United Kingdom',
          dailyBudgetGbp: 30,
          totalBudgetGbp: 900,
          spendGbp: 440,
          revenueAttributedGbp: 1490,
          impressions: 38900,
          clicks: 790,
          conversions: 58,
          startDate: '2026-11-05',
          endDate: '2026-12-05',
          assignedEmployee: 'Marcus Thorne',
          landingPage: 'https://inhireproducts.co.uk/products/adult-multivitamin-gummies',
        },
        true
      ),
    },

    // Sample Social Posts
    {
      col: 'social_posts',
      id: 'demo-soc-1',
      data: makeWorkspaceDoc(
        ownerId,
        'Morning Ritual: Sugar-Free Multivitamin Gummies',
        'social',
        'Scheduled',
        {
          platform: 'Instagram',
          caption: 'Quiet confidence for your morning routine. Two wild berry pectin gummies formulated to UK NRVs.',
          hashtags: '#InhireProducts #UKWellness #DailyRitual #VeganVitamins',
          contentType: 'Reel / Short Video',
          scheduledDate: '2026-11-29',
          assignedTo: 'Marcus Thorne',
          campaignTag: 'Launch Teaser',
          reach: 4200,
          engagement: 310,
          clicks: 84,
          assetUrl: PRODUCT_IMAGES.multivitamin,
        },
        true
      ),
    },

    // Sample Influencer
    {
      col: 'influencers',
      id: 'demo-inf-1',
      data: makeWorkspaceDoc(
        ownerId,
        'Freya Caldwell (@freyarunsuk)',
        'influencers',
        'Active',
        {
          platform: 'TikTok',
          profileUrl: 'https://tiktok.com/@freyarunsuk',
          audienceSize: 64000,
          engagementRatePct: 5.8,
          location: 'Manchester, UK',
          niche: 'Marathon Training & Clean Nutrition',
          contactEmail: 'freya.collab@example.co.uk',
          collaborationType: 'Gifted + 15% Commission',
          agreedFeeGbp: 250,
          discountCode: 'FREYA15',
          affiliateLink: 'https://inhireproducts.co.uk/?ref=freya15',
          attributedSalesGbp: 980,
        },
        true
      ),
    },

    // Sample Tasks
    {
      col: 'tasks',
      id: 'demo-task-1',
      data: makeWorkspaceDoc(
        ownerId,
        'Request GMP & BRCGS Certificates from British VitaTech',
        'tasks',
        'In Progress',
        {
          description: 'Obtain current GMP, HACCP and sample Certificate of Analysis before placing pilot PO.',
          department: 'Supplier & Procurement',
          assignedTo: 'Oliver Sterling',
          createdBy: 'Business Manager',
          projectId: 'inhire-uk-launch-2026-2027',
          priority: 'High',
          startDate: '2026-11-24',
          deadline: '2026-12-03',
          estimatedHours: 4,
          actualHours: 2,
          checklist: [
            { label: 'Send compliance checklist email', done: true },
            { label: 'Verify BRCGS certificate expiry date', done: false },
          ],
          comments: [{ author: 'Oliver Sterling', date: '2026-11-26', text: 'Initial QA pack requested from account manager.' }],
        },
        true
      ),
    },
    {
      col: 'tasks',
      id: 'demo-task-2',
      data: makeWorkspaceDoc(
        ownerId,
        'Finalise Magnesium Gummies Front-of-Pack NRV Claims',
        'tasks',
        'Under Review',
        {
          description: 'Cross-check GB Nutrition & Health Claims Register wording for Magnesium tiredness & fatigue claims.',
          department: 'Packaging & Design',
          assignedTo: 'Liam Mercer',
          createdBy: 'Charlotte Vance',
          projectId: 'inhire-uk-launch-2026-2027',
          priority: 'Urgent',
          startDate: '2026-11-22',
          deadline: '2026-11-30',
          estimatedHours: 6,
          actualHours: 5,
          checklist: [
            { label: 'Verify 30% NRV threshold per daily dose', done: true },
            { label: 'Submit artwork v1.2 for human compliance sign-off', done: true },
          ],
          comments: [],
        },
        true
      ),
    },

    // Sample Customers (PII-protected)
    {
      col: 'customers',
      id: 'demo-cust-1',
      data: {
        workspaceId: 'inhire-uk',
        ownerId,
        fullName: 'Sophie Bradshaw (Demo)',
        email: 'sophie.bradshaw.demo@example.co.uk',
        telephone: '+44 7700 900123',
        city: 'Surrey, UK',
        segment: 'VIP',
        totalOrders: 4,
        totalSpendGbp: 112.40,
        ltvGbp: 145.00,
        marketingConsent: true,
        supportStatus: 'Open',
        ticketSubject: 'Subscription delivery frequency change',
        ticketPriority: 'Medium',
        assignedAgent: 'Customer Support Desk',
        notes: 'DEMO DATA: Prefers 45-day subscription cadence.',
        isDemoData: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    },

    // Sample Document Metadata
    {
      col: 'documents',
      id: 'demo-doc-1',
      data: makeWorkspaceDoc(
        ownerId,
        'INHIRE UK Brand & Packaging Guidelines v1.0',
        'documents',
        'Active',
        {
          category: 'Packaging Artwork',
          folder: 'Brand & Packaging',
          fileName: 'INHIRE_Brand_Guidelines_v1.pdf',
          fileType: 'PDF',
          fileSizeKb: 1420,
          linkedEntity: 'Packaging Studio',
          expiryDate: '2027-12-31',
          version: '1.0',
          accessLevel: 'All Team',
          notes: 'Defines Midnight Navy #14263D, Champagne Gold #C6A66B, Warm Ivory #F5F1E8, Deep Teal #176B68.',
          contentPreview: 'INHIRE PRODUCTS Brand Constitution — Elevate Your Everyday Wellness.',
          uploadedBy: 'Business Manager',
        },
        true
      ),
    },
  ];

  const batch = writeBatch(db);
  for (const item of docs) {
    batch.set(doc(db, item.col, item.id), item.data);
  }
  await batch.commit().catch((err) => handleFirestoreError(err, OperationType.WRITE, 'seedDemoOperationalData'));
}

const DEMO_ENABLED_COLLECTIONS = [
  'employees',
  'quotations',
  'product_development',
  'inventory',
  'purchase_orders',
  'amazon_listings',
  'website_pages',
  'orders',
  'financial_transactions',
  'marketing_campaigns',
  'social_posts',
  'influencers',
  'tasks',
  'customers',
  'documents',
  'product_research',
  'competitors',
  'suppliers',
];

export async function purgeDemoData(): Promise<number> {
  let deleted = 0;
  for (const colName of DEMO_ENABLED_COLLECTIONS) {
    const snap = await getDocs(
      query(collection(db, colName), where('workspaceId', '==', 'inhire-uk'))
    ).catch((err) => handleFirestoreError(err, OperationType.LIST, colName));

    const demoDocs = snap.docs.filter((d) => d.data().isDemoData === true);
    if (demoDocs.length > 0) {
      const batch = writeBatch(db);
      for (const d of demoDocs) {
        batch.delete(d.ref);
        deleted += 1;
      }
      await batch.commit().catch((err) => handleFirestoreError(err, OperationType.DELETE, colName));
    }
  }
  return deleted;
}
