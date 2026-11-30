import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WorkspaceProvider } from './context/WorkspaceContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { LayoutShell } from './components/LayoutShell';
import { ModuleKey } from './types/erp';

import { DashboardView } from './components/modules/DashboardView';
import { ProductResearchView } from './components/modules/ProductResearchView';
import { CompetitorIntelView } from './components/modules/CompetitorIntelView';
import { SuppliersView } from './components/modules/SuppliersView';
import { ProductDevView } from './components/modules/ProductDevView';
import { PackagingStudioView } from './components/modules/PackagingStudioView';
import { AmazonUKView } from './components/modules/AmazonUKView';
import { WebsiteShopifyView } from './components/modules/WebsiteShopifyView';
import { InventoryView, OrdersView, PurchaseOrdersView } from './components/modules/InventoryProcurementView';
import { InfluencersView, MarketingAdsView, SocialMediaView } from './components/modules/GrowthView';
import { CustomersView } from './components/modules/CustomersView';
import { FinanceView } from './components/modules/FinanceView';
import { ComplianceView, DocumentsView } from './components/modules/ComplianceDocsView';
import { TeamTasksView } from './components/modules/TeamProjectsView';
import { AICentreView } from './components/modules/AICentreView';
import {
  ApprovalsAlertsView,
  IntegrationsView,
  ReportsView,
  SettingsRbacView,
} from './components/modules/AdminGovernanceView';

function CommandCentreRouter() {
  const { firebaseUser, profile, isLoading, canAccessModule, effectiveRole, signOut } = useAuth();
  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#14263D] flex flex-col items-center justify-center text-white gap-3">
        <div className="w-10 h-10 rounded bg-[#C6A66B] text-[#14263D] font-bold text-lg flex items-center justify-center">
          I
        </div>
        <p className="text-sm text-[#F5F1E8]/80">Initialising INHIRE PRODUCTS Command Centre...</p>
      </div>
    );
  }

  if (!firebaseUser || !firebaseUser.emailVerified) {
    return <AuthGate />;
  }

  if (profile?.status === 'Suspended') {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E5E8EE] rounded-lg p-8 text-center">
          <Lock className="w-8 h-8 text-rose-700 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-[#14263D]">Account Suspended</h2>
          <p className="text-xs text-slate-600 mt-2">
            Access for <strong>{profile.email}</strong> has been suspended by a Super Admin.
          </p>
          <button
            type="button"
            onClick={() => void signOut()}
            className="mt-5 px-4 py-2 bg-[#14263D] text-white text-xs font-medium rounded-md"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const renderModule = () => {
    if (!canAccessModule(activeModule)) {
      return (
        <div className="bg-white border border-[#E5E8EE] rounded-lg p-12 text-center max-w-lg mx-auto mt-12">
          <Lock className="w-8 h-8 text-[#C6A66B] mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-[#14263D]">Restricted Module</h2>
          <p className="text-xs text-slate-600 mt-2">
            Your active role (<strong>{effectiveRole}</strong>) does not have access to this module. Contact your Super Admin or switch back to Dashboard.
          </p>
          <button
            type="button"
            onClick={() => setActiveModule('dashboard')}
            className="mt-5 px-4 py-2 bg-[#14263D] text-white text-xs font-medium rounded-md"
          >
            Return to Dashboard
          </button>
        </div>
      );
    }

    switch (activeModule) {
      case 'dashboard':
        return <DashboardView onNavigate={setActiveModule} />;
      case 'product-research':
        return <ProductResearchView />;
      case 'competitors':
        return <CompetitorIntelView />;
      case 'suppliers':
        return <SuppliersView />;
      case 'product-dev':
        return <ProductDevView />;
      case 'packaging':
        return <PackagingStudioView />;
      case 'amazon':
        return <AmazonUKView />;
      case 'website':
        return <WebsiteShopifyView />;
      case 'inventory':
        return <InventoryView />;
      case 'purchase-orders':
        return <PurchaseOrdersView />;
      case 'orders':
        return <OrdersView />;
      case 'marketing':
        return <MarketingAdsView />;
      case 'social':
        return <SocialMediaView />;
      case 'influencers':
        return <InfluencersView />;
      case 'customers':
        return <CustomersView />;
      case 'finance':
        return <FinanceView />;
      case 'compliance':
        return <ComplianceView />;
      case 'documents':
        return <DocumentsView />;
      case 'team-tasks':
        return <TeamTasksView />;
      case 'ai-centre':
        return <AICentreView />;
      case 'reports':
        return <ReportsView />;
      case 'approvals':
        return <ApprovalsAlertsView onNavigate={setActiveModule} />;
      case 'integrations':
        return <IntegrationsView />;
      case 'settings':
        return <SettingsRbacView />;
      default:
        return <DashboardView onNavigate={setActiveModule} />;
    }
  };

  return (
    <LayoutShell activeModule={activeModule} onSelectModule={setActiveModule}>
      {renderModule()}
    </LayoutShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <WorkspaceProvider>
          <CommandCentreRouter />
        </WorkspaceProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
