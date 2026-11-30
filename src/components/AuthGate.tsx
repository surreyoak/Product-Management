import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PRODUCT_IMAGES } from '../lib/seedData';

export function AuthGate() {
  const {
    firebaseUser,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    resendVerificationEmail,
    refreshEmailVerification,
    sendPasswordReset,
    signOut,
    authError,
    authNotice,
    clearAuthMessages,
    isLoading,
  } = useAuth();

  const [authMode, setAuthMode] = useState<'signin' | 'register'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setSubmitting(true);
    try {
      if (authMode === 'signin') {
        await signInWithEmail(email, password);
      } else {
        await registerWithEmail(fullName, email, password);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleModeSwitch = (mode: 'signin' | 'register') => {
    setAuthMode(mode);
    clearAuthMessages();
  };

  return (
    <div className="min-h-screen bg-[#14263D] flex flex-col lg:flex-row">
      {/* Left Brand Showcase */}
      <div className="lg:w-1/2 p-8 lg:p-14 flex flex-col justify-between bg-[#14263D] text-white border-b lg:border-b-0 lg:border-r border-white/10">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded bg-[#C6A66B] flex items-center justify-center text-[#14263D] font-bold text-lg">
              I
            </div>
            <div>
              <span className="text-lg font-semibold tracking-tight block">INHIRE PRODUCTS</span>
              <span className="text-xs text-[#C6A66B] tracking-wide">Elevate Your Everyday Wellness.</span>
            </div>
          </div>

          <div className="mt-12 max-w-lg">
            <h1 className="text-3xl lg:text-4xl font-semibold tracking-tight text-white leading-tight">
              UK Wellness Business Command Centre
            </h1>
            <p className="mt-4 text-sm text-[#F5F1E8]/80 leading-relaxed">
              Unified operating system for product research, UK/EU supplier procurement, packaging studio approvals,
              Amazon UK FBA &amp; Shopify operations, inventory control, UK regulatory compliance, finance, and AI-assisted intelligence.
            </p>
          </div>
        </div>

        <div className="mt-10 grid grid-cols-2 gap-4 max-w-lg">
          <div className="bg-white/5 border border-white/10 rounded-lg overflow-hidden">
            <img
              src={PRODUCT_IMAGES.multivitamin}
              alt="INHIRE Multivitamin Gummies"
              referrerPolicy="no-referrer"
              className="w-full h-36 object-cover"
            />
            <div className="p-3">
              <p className="text-xs font-medium text-white">Private-Label Pipeline</p>
              <p className="text-[11px] text-[#F5F1E8]/70 mt-0.5">Research · Formulation · QC</p>
            </div>
          </div>
          <div className="bg-white/5 border border-white/10 rounded-lg overflow-hidden">
            <img
              src={PRODUCT_IMAGES.packagingSuite}
              alt="INHIRE Luxury Packaging Studio"
              referrerPolicy="no-referrer"
              className="w-full h-36 object-cover"
            />
            <div className="p-3">
              <p className="text-xs font-medium text-white">UK Brand Architecture</p>
              <p className="text-[11px] text-[#F5F1E8]/70 mt-0.5">Amazon UK FBA · Shopify</p>
            </div>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/10 flex flex-wrap items-center gap-6 text-xs text-[#F5F1E8]/70">
          <span>Market: United Kingdom (GBP £)</span>
          <span>·</span>
          <span>Timezone: Europe/London</span>
          <span>·</span>
          <span>Role-Based Access Control</span>
        </div>
      </div>

      {/* Right Sign-In Panel */}
      <div className="lg:w-1/2 bg-[#F7F8FA] flex items-center justify-center p-8 lg:p-14">
        <div className="w-full max-w-md bg-white border border-[#E5E8EE] rounded-lg p-8">
          {firebaseUser && !firebaseUser.emailVerified ? (
            <div>
              <div className="flex items-center gap-2 text-[#176B68] text-xs font-medium mb-3">
                <Mail className="w-4 h-4" />
                <span>Email Verification Required</span>
              </div>
              <h2 className="text-2xl font-semibold text-[#14263D] tracking-tight">Verify Your Email Address</h2>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Signed in as <strong className="text-[#14263D]">{firebaseUser.email}</strong>. Workspace security rules require a verified email before loading INHIRE PRODUCTS records.
              </p>

              {authNotice && (
                <div className="mt-4 p-3 rounded-md bg-[#F5F1E8] border border-[#C6A66B]/40 text-xs text-[#14263D]">
                  {authNotice}
                </div>
              )}
              {authError && (
                <div className="mt-4 p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {authError}
                </div>
              )}

              <div className="mt-6 space-y-2.5">
                <button
                  type="button"
                  onClick={() => void refreshEmailVerification()}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#14263D] hover:bg-[#1c3454] text-white text-sm font-medium rounded-md transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#C6A66B]" />
                  <span>I&apos;ve Verified — Continue</span>
                </button>
                <button
                  type="button"
                  onClick={() => void resendVerificationEmail()}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-[#E5E8EE] hover:bg-[#F7F8FA] text-[#14263D] text-xs font-medium rounded-md transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#176B68]" />
                  <span>Resend Verification Email</span>
                </button>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2 text-slate-600 hover:text-rose-700 text-xs font-medium transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Use a Different Account</span>
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center gap-2 text-[#176B68] text-xs font-medium mb-3">
                <Lock className="w-3.5 h-3.5" />
                <span>Authorised Team Access</span>
              </div>
              <h2 className="text-2xl font-semibold text-[#14263D] tracking-tight">Sign in to Command Centre</h2>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                Sign in with your verified Google account or registered Email &amp; Password credentials.
              </p>

              {/* Auth Mode Toggle */}
              <div className="mt-5 grid grid-cols-2 bg-[#F7F8FA] p-1 rounded-md border border-[#E5E8EE] text-xs font-medium">
                <button
                  type="button"
                  onClick={() => handleModeSwitch('signin')}
                  className={`py-2 rounded transition-colors ${
                    authMode === 'signin'
                      ? 'bg-white text-[#14263D] border border-[#E5E8EE]'
                      : 'text-slate-600 hover:text-[#14263D]'
                  }`}
                >
                  Email Sign In
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('register')}
                  className={`py-2 rounded transition-colors ${
                    authMode === 'register'
                      ? 'bg-white text-[#14263D] border border-[#E5E8EE]'
                      : 'text-slate-600 hover:text-[#14263D]'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {authNotice && (
                <div className="mt-4 p-3 rounded-md bg-[#F5F1E8] border border-[#C6A66B]/40 text-xs text-[#14263D]">
                  {authNotice}
                </div>
              )}
              {authError && (
                <div className="mt-4 p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {authError}
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
                {authMode === 'register' && (
                  <div>
                    <label className="block text-xs font-medium text-[#14263D] mb-1">Full Name</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Abdul"
                      className="w-full px-3 py-2 text-sm bg-[#F7F8FA] border border-[#E5E8EE] rounded-md text-[#14263D] focus:outline-none focus:border-[#14263D]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#14263D] mb-1">Work Email</label>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.co.uk"
                    className="w-full px-3 py-2 text-sm bg-[#F7F8FA] border border-[#E5E8EE] rounded-md text-[#14263D] focus:outline-none focus:border-[#14263D]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-[#14263D]">Password</label>
                    {authMode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => void sendPasswordReset(email)}
                        className="text-[11px] text-[#176B68] hover:underline font-medium"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-3 pr-10 py-2 text-sm bg-[#F7F8FA] border border-[#E5E8EE] rounded-md text-[#14263D] focus:outline-none focus:border-[#14263D]"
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

                <button
                  type="submit"
                  disabled={submitting || isLoading}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#14263D] hover:bg-[#1c3454] text-white text-sm font-medium rounded-md transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <Mail className="w-4 h-4 text-[#C6A66B]" />
                  <span>
                    {submitting
                      ? 'Authenticating...'
                      : authMode === 'signin'
                      ? 'Sign In with Email'
                      : 'Create Account & Verify Email'}
                  </span>
                  <ArrowRight className="w-4 h-4 ml-auto" />
                </button>
              </form>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-[#E5E8EE]" />
                <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">or</span>
                <div className="h-px flex-1 bg-[#E5E8EE]" />
              </div>

              <button
                type="button"
                disabled={isLoading || submitting}
                onClick={signInWithGoogle}
                className="w-full flex items-center justify-center gap-3 px-4 py-2.5 bg-white hover:bg-[#F7F8FA] border border-[#E5E8EE] text-[#14263D] text-sm font-medium rounded-md transition-colors disabled:opacity-60 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-[#176B68]" />
                <span>{isLoading ? 'Checking Session...' : 'Continue with Google Sign-In'}</span>
                <ArrowRight className="w-4 h-4 ml-auto text-slate-400" />
              </button>

              <div className="mt-6 pt-5 border-t border-[#E5E8EE] space-y-1.5 text-xs text-slate-500">
                <p className="font-medium text-[#14263D]">Governance &amp; Security</p>
                <p>All sessions require verified email authentication, role-based access enforcement, and human sign-off for compliance and procurement.</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
