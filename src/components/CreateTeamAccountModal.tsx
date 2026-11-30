import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  DEPARTMENTS,
  DepartmentName,
  ModuleKey,
  ROLE_ALLOWED_MODULES,
  USER_ROLES,
  UserRole,
} from '../types/erp';
import { Modal } from './ui/Modal';

const MODULE_LABELS: Record<ModuleKey, string> = {
  dashboard: 'Dashboard',
  'product-research': 'Product Research',
  competitors: 'Competitor Intel',
  suppliers: 'Suppliers & Quotes',
  'product-dev': 'R&D & Manufacturing',
  packaging: 'Packaging Studio',
  amazon: 'Amazon UK',
  website: 'Website & Shopify',
  inventory: 'Inventory',
  'purchase-orders': 'Purchase Orders',
  orders: 'Orders',
  marketing: 'Marketing & Ads',
  social: 'Social Media',
  influencers: 'Influencers',
  customers: 'Customer CRM',
  finance: 'Finance & P&L',
  compliance: 'UK Compliance',
  documents: 'Documents',
  'team-tasks': 'Team & Tasks',
  'ai-centre': 'AI & Automation',
  reports: 'Reports & BI',
  approvals: 'Approvals & Alerts',
  integrations: 'Integrations',
  settings: 'Settings & RBAC',
};

function generateStrongTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
  const arr = new Uint32Array(12);
  window.crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
}

interface CreateTeamAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CreateTeamAccountModal({ isOpen, onClose }: CreateTeamAccountModalProps) {
  const { profile } = useAuth();
  const { createTeamMemberAccount } = useWorkspace();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<UserRole>('Employee');
  const [department, setDepartment] = useState<DepartmentName>('Product Research');
  const [position, setPosition] = useState('');
  const [reportingManager, setReportingManager] = useState(profile?.fullName || 'Super Admin');
  const [addToRoster, setAddToRoster] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdSummary, setCreatedSummary] = useState<{
    email: string;
    role: UserRole;
    verificationSent: boolean;
  } | null>(null);

  const allowedModules = ROLE_ALLOWED_MODULES[role] || [];

  const resetForm = () => {
    setFullName('');
    setEmail('');
    setPassword('');
    setRole('Employee');
    setDepartment('Product Research');
    setPosition('');
    setReportingManager(profile?.fullName || 'Super Admin');
    setAddToRoster(true);
    setErrorMsg(null);
    setCreatedSummary(null);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setCreatedSummary(null);
    setSubmitting(true);
    try {
      const res = await createTeamMemberAccount({
        fullName,
        email,
        password,
        role,
        department,
        position: position.trim() || role,
        reportingManager: reportingManager.trim() || 'Super Admin',
        addToEmployeeRoster: addToRoster,
      });
      setCreatedSummary({
        email: res.email,
        role,
        verificationSent: res.verificationSent,
      });
      setFullName('');
      setEmail('');
      setPassword('');
      setPosition('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create team member account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Create Team Member Account"
      subtitle="Provision a role-scoped login for a team member without leaving your Super Admin session."
      maxWidth="lg"
    >
      {createdSummary ? (
        <div className="space-y-4">
          <div className="p-4 rounded-lg bg-[#F5F1E8] border border-[#C6A66B]/50 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#176B68] shrink-0 mt-0.5" />
            <div className="text-xs text-[#14263D] space-y-1.5">
              <p className="text-sm font-semibold">Team Account Created Successfully</p>
              <p>
                <strong>{createdSummary.email}</strong> has been provisioned with the{' '}
                <strong>{createdSummary.role}</strong> role and assigned module permissions.
              </p>
              <p className="text-slate-600">
                {createdSummary.verificationSent
                  ? 'A verification email has been sent to their inbox. They must click the verification link before accessing workspace data, and can use Forgot Password anytime to set their own personal password.'
                  : 'Account created in Firestore & Auth. Ask them to verify their email on first sign-in.'}
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreatedSummary(null)}
              className="px-4 py-2 text-xs font-medium border border-[#E5E8EE] rounded-md text-[#14263D] hover:bg-[#F7F8FA]"
            >
              Create Another Account
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 text-xs font-medium bg-[#14263D] text-white rounded-md hover:bg-[#1e3757]"
            >
              Done
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#14263D] mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Sarah Jenkins"
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md bg-[#F7F8FA] focus:outline-none focus:border-[#14263D]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#14263D] mb-1">Work Email *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="sarah@inhireproducts.co.uk"
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md bg-[#F7F8FA] focus:outline-none focus:border-[#14263D]"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-[#14263D]">Temporary Password *</label>
                <button
                  type="button"
                  onClick={() => {
                    setPassword(generateStrongTempPassword());
                    setShowPassword(true);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#176B68] hover:underline"
                >
                  <KeyRound className="w-3 h-3" />
                  <span>Generate Strong Password</span>
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full pl-3 pr-10 py-2 text-sm border border-[#E5E8EE] rounded-md bg-[#F7F8FA] font-mono focus:outline-none focus:border-[#14263D]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#14263D]"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#14263D] mb-1">Assigned Role *</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md bg-white text-[#14263D] font-medium"
              >
                {USER_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#14263D] mb-1">Primary Department *</label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value as DepartmentName)}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md bg-white text-[#14263D]"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#14263D] mb-1">Job Title / Position</label>
              <input
                type="text"
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder={`e.g. ${role}`}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md bg-[#F7F8FA]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#14263D] mb-1">Reporting Manager</label>
              <input
                type="text"
                value={reportingManager}
                onChange={(e) => setReportingManager(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md bg-[#F7F8FA]"
              />
            </div>
          </div>

          {/* Role Access Scope Preview */}
          <div className="p-4 rounded-lg bg-[#F7F8FA] border border-[#E5E8EE]">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#14263D]">
                <ShieldCheck className="w-4 h-4 text-[#176B68]" />
                <span>Work Modules Accessible by {role}</span>
              </div>
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                {allowedModules.length} of 24 modules
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {allowedModules.map((mod) => (
                <span
                  key={mod}
                  className="px-2 py-0.5 text-[11px] bg-white border border-[#E5E8EE] rounded text-[#14263D]"
                >
                  {MODULE_LABELS[mod] || mod}
                </span>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-[#14263D] cursor-pointer">
            <input
              type="checkbox"
              checked={addToRoster}
              onChange={(e) => setAddToRoster(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Add to 12 Departments Team Roster &amp; Task Assignment list immediately</span>
          </label>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 text-xs font-medium border border-[#E5E8EE] rounded-md text-[#14263D]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#14263D] text-white rounded-md hover:bg-[#1e3757] disabled:opacity-50"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#C6A66B]" />
              <span>{submitting ? 'Creating Account...' : 'Create Team Account'}</span>
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
