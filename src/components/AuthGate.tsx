import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ApiError,
  bootstrapMasterAdmin,
  loginWithCredentials,
  submitAccessRequest,
} from '../lib/authApi';
import type { AuthSessionResponse } from '../types/aegis';
import { Field, inputClass } from './SwissPrimitives';

interface AuthGateProps {
  needsMasterSetup: boolean;
  sessionNotice?: string;
  onAuthenticated: (session: AuthSessionResponse) => void;
}

export function AuthGate({
  needsMasterSetup,
  sessionNotice,
  onAuthenticated,
}: AuthGateProps) {
  const [logoError, setLogoError] = useState(false);

  // Login form state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // First-run Master Admin bootstrap state (only active if MASTER_ADMIN_PASSWORD env is unset & no master exists)
  const [setupFullName, setSetupFullName] = useState('Sushim Sonane');
  const [setupEmail, setSetupEmail] = useState('sonanesushim@gmail.com');
  const [setupUsername, setSetupUsername] = useState('admin');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [showSetupPassword, setShowSetupPassword] = useState(false);

  // Request Access modal state
  const [requestOpen, setRequestOpen] = useState(false);
  const [reqFullName, setReqFullName] = useState('');
  const [reqEmail, setReqEmail] = useState('');
  const [reqUsername, setReqUsername] = useState('');
  const [reqOrgRole, setReqOrgRole] = useState('');
  const [reqReason, setReqReason] = useState('');
  const [reqSubmitting, setReqSubmitting] = useState(false);
  const [reqError, setReqError] = useState('');
  const [reqConfirmedMessage, setReqConfirmedMessage] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('Please enter both username and password.');
      return;
    }
    setSubmitting(true);
    try {
      const session = await loginWithCredentials({
        username: username.trim(),
        password,
      });
      onAuthenticated(session);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Invalid credentials or account pending admin approval.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleMasterBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (setupPassword !== setupConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const session = await bootstrapMasterAdmin({
        fullName: setupFullName.trim(),
        email: setupEmail.trim(),
        username: setupUsername.trim(),
        password: setupPassword,
      });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initialize Master Admin.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReqError('');
    setReqSubmitting(true);
    try {
      const res = await submitAccessRequest({
        fullName: reqFullName.trim(),
        email: reqEmail.trim(),
        desiredUsername: reqUsername.trim(),
        organizationRole: reqOrgRole.trim(),
        reason: reqReason.trim(),
      });
      setReqConfirmedMessage(
        res.message ||
          'Your request has been submitted. The administrator will review your request and share your login credentials upon approval.'
      );
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'Failed to submit access request.');
    } finally {
      setReqSubmitting(false);
    }
  };

  const openRequestModal = () => {
    setReqError('');
    setReqConfirmedMessage('');
    setReqFullName('');
    setReqEmail('');
    setReqUsername('');
    setReqOrgRole('');
    setReqReason('');
    setRequestOpen(true);
  };

  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col">
      {/* Royal Blue Top Header */}
      <header className="bg-[#004AAD] border-b border-[#003885] px-6 sm:px-10 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {!logoError ? (
            <img
              src="/assets/aistudio/Logo1_1c697b4f.png"
              alt="CNS Aegis"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="h-11 w-auto object-contain"
            />
          ) : (
            <span className="text-lg font-bold tracking-tight text-white">
              CNS <span className="italic text-[#FE9A00]">Aegis</span>
            </span>
          )}
        </div>
        <span className="text-xs font-mono text-blue-100 hidden sm:inline">
          INVITE-ONLY ACCESS CONTROL
        </span>
      </header>

      {/* Main Swiss 12-Column Grid */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 sm:px-10 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        {/* Left Column — Brand & Security Governance Overview */}
        <section className="lg:col-span-6 space-y-8">
          <div className="bg-[#004AAD] p-7 sm:p-9 border border-[#003885]">
            {!logoError ? (
              <img
                src="/assets/aistudio/Logo1_1c697b4f.png"
                alt="CNS Aegis — Healthcare Compliance, Enterprises MSP, Cybersecurity"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-full max-w-[260px] h-auto object-contain"
              />
            ) : (
              <div>
                <div className="text-4xl font-bold tracking-tight text-white">
                  CNS <span className="italic font-semibold text-[#FE9A00]">Aegis</span>
                </div>
                <p className="text-xs tracking-wider text-blue-100 mt-3 uppercase">
                  Healthcare Compliance | Enterprises MSP | Cybersecurity
                </p>
              </div>
            )}
          </div>

          <div>
            <p className="text-xs font-mono uppercase tracking-widest text-[#B85D00] mb-3">
              CNS Edges AEGIS Operations Suite
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 leading-[1.12]">
              Protected workspace for authorized engineering & operations staff.
            </h1>
            <p className="text-sm text-slate-600 mt-4 leading-relaxed max-w-lg">
              Access to IT tickets, Kanban pipelines, customer CRM accounts, daily assignments,
              contacts, and process SOPs is strictly invite-only and provisioned by the CNS Aegis
              Master Administrator.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 border-t border-slate-200 pt-6 gap-5">
            <div>
              <div className="text-xs font-mono text-[#004AAD] font-semibold">01 / INVITE ONLY</div>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                No public self-registration. Credentials are issued exclusively after admin review.
              </p>
            </div>
            <div>
              <div className="text-xs font-mono text-[#004AAD] font-semibold">02 / LIVE ALERTS</div>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Every login attempt and access request is logged and dispatched to security admins.
              </p>
            </div>
            <div>
              <div className="text-xs font-mono text-[#004AAD] font-semibold">03 / SESSION GUARD</div>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Signed HTTP-only session tokens with automatic idle timeout and instant revocation.
              </p>
            </div>
          </div>
        </section>

        {/* Right Column — Login Card or One-Time Master Admin Setup */}
        <section className="lg:col-span-6">
          <div className="border border-slate-200 bg-white p-7 sm:p-9">
            {sessionNotice && (
              <div className="mb-6 border border-[#FE9A00] bg-[#FFF7E6] px-4 py-3 text-xs text-slate-900 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-[#B85D00] shrink-0 mt-0.5" />
                <span>{sessionNotice}</span>
              </div>
            )}

            {needsMasterSetup ? (
              <div>
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#004AAD] mb-2">
                  <ShieldCheck className="w-4 h-4 text-[#FE9A00]" />
                  First-Run Master Admin Initialization
                </div>
                <h2 className="text-2xl font-bold text-slate-950 tracking-tight">
                  Claim Master Admin Account
                </h2>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                  Create your protected Master Admin credentials to unlock the Control Panel and
                  start approving team members. Once set, this initialization screen permanently
                  locks.
                </p>

                {error && (
                  <div
                    role="alert"
                    className="mt-5 border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900 flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <form onSubmit={handleMasterBootstrap} className="mt-6 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Full Name" required>
                      <input
                        type="text"
                        required
                        value={setupFullName}
                        onChange={(e) => setSetupFullName(e.target.value)}
                        className={inputClass}
                        placeholder="Master Administrator"
                      />
                    </Field>
                    <Field label="Master Username" required>
                      <input
                        type="text"
                        required
                        value={setupUsername}
                        onChange={(e) => setSetupUsername(e.target.value)}
                        className={`${inputClass} font-mono`}
                        placeholder="admin"
                      />
                    </Field>
                  </div>

                  <Field label="Primary Admin Email" required>
                    <input
                      type="email"
                      required
                      value={setupEmail}
                      onChange={(e) => setSetupEmail(e.target.value)}
                      className={inputClass}
                      placeholder="sonanesushim@gmail.com"
                    />
                  </Field>

                  <Field
                    label="Master Password"
                    required
                    hint="8+ chars, upper, lower & number"
                  >
                    <div className="relative">
                      <input
                        type={showSetupPassword ? 'text' : 'password'}
                        required
                        value={setupPassword}
                        onChange={(e) => setSetupPassword(e.target.value)}
                        className={`${inputClass} pr-10`}
                        placeholder="Enter a strong master password"
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSetupPassword((v) => !v)}
                        aria-label={showSetupPassword ? 'Hide password' : 'Show password'}
                        className="absolute inset-y-0 right-0 px-3 text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        {showSetupPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </Field>

                  <Field label="Confirm Master Password" required>
                    <input
                      type={showSetupPassword ? 'text' : 'password'}
                      required
                      value={setupConfirmPassword}
                      onChange={(e) => setSetupConfirmPassword(e.target.value)}
                      className={inputClass}
                      placeholder="Re-enter password"
                      autoComplete="new-password"
                    />
                  </Field>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full mt-2 px-5 py-3 text-sm font-semibold bg-[#004AAD] text-white hover:bg-[#003885] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {submitting ? 'Initializing Master Admin...' : 'Initialize Master Admin & Enter'}
                  </button>
                </form>
              </div>
            ) : (
              <div>
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#004AAD] mb-2">
                  <Lock className="w-3.5 h-3.5 text-[#FE9A00]" />
                  Authorized Sign In
                </div>
                <h2 className="text-2xl font-bold text-slate-950 tracking-tight">
                  Sign in to CNS Aegis
                </h2>
                <p className="text-sm text-slate-600 mt-1.5">
                  Enter the credentials issued by your CNS Aegis administrator.
                </p>

                {error && (
                  <div
                    role="alert"
                    className="mt-5 border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900 flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <form onSubmit={handleLogin} className="mt-6 space-y-5">
                  <Field label="Username" required>
                    <input
                      type="text"
                      required
                      autoFocus
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className={`${inputClass} font-mono`}
                      placeholder="e.g. admin or j.doe"
                    />
                  </Field>

                  <Field label="Password" required>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className={`${inputClass} pr-10`}
                        placeholder="Enter your password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute inset-y-0 right-0 px-3 text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </Field>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full px-5 py-3 text-sm font-semibold bg-[#004AAD] text-white hover:bg-[#003885] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {submitting ? 'Verifying Credentials...' : 'Sign In'}
                  </button>
                </form>

                {/* Secondary Action — Invite-Only Access Request */}
                <div className="mt-7 pt-6 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-600">
                    Need access to the operations workspace?
                  </div>
                  <button
                    type="button"
                    onClick={openRequestModal}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FE9A00] text-slate-950 hover:bg-[#E08700] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    New User? Request Access
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Request Access Modal */}
      {requestOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Request Workspace Access"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setRequestOpen(false);
          }}
        >
          <div className="w-full max-w-lg bg-white border border-slate-300">
            <div className="px-6 py-5 border-b border-slate-200 flex items-start justify-between gap-4 bg-[#004AAD] text-white">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-blue-200">
                  Invite-Only Onboarding
                </div>
                <h3 className="text-lg font-bold tracking-tight mt-0.5">
                  Request Access to CNS Aegis
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRequestOpen(false)}
                aria-label="Close modal"
                className="p-1.5 text-blue-100 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6">
              {reqConfirmedMessage ? (
                <div className="py-4 space-y-5">
                  <div className="flex items-start gap-3 border border-[#004AAD]/25 bg-[#EBF2FC] p-4">
                    <CheckCircle2 className="w-5 h-5 text-[#004AAD] shrink-0 mt-0.5" />
                    <div className="text-sm text-slate-900 leading-relaxed">
                      {reqConfirmedMessage}
                    </div>
                  </div>
                  <div className="text-xs text-slate-500">
                    The administrator team has been notified immediately and will send your
                    provisioned login credentials once approved.
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setRequestOpen(false)}
                      className="px-5 py-2.5 text-xs font-semibold bg-[#004AAD] text-white hover:bg-[#003885] cursor-pointer"
                    >
                      Return to Sign In
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleRequestSubmit} className="space-y-4">
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Submit your details below. Users cannot self-register passwords; the Master
                    Administrator reviews every request and issues credentials upon approval.
                  </p>

                  {reqError && (
                    <div
                      role="alert"
                      className="border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-900 flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                      <span>{reqError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Full Name" required>
                      <input
                        type="text"
                        required
                        value={reqFullName}
                        onChange={(e) => setReqFullName(e.target.value)}
                        className={inputClass}
                        placeholder="e.g. Rohan Kulkarni"
                      />
                    </Field>
                    <Field label="Email Address" required>
                      <input
                        type="email"
                        required
                        value={reqEmail}
                        onChange={(e) => setReqEmail(e.target.value)}
                        className={inputClass}
                        placeholder="rohan@company.com"
                      />
                    </Field>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Desired Username" required hint="3+ chars">
                      <input
                        type="text"
                        required
                        value={reqUsername}
                        onChange={(e) => setReqUsername(e.target.value)}
                        className={`${inputClass} font-mono`}
                        placeholder="e.g. r.kulkarni"
                      />
                    </Field>
                    <Field label="Organization / Role" required>
                      <input
                        type="text"
                        required
                        value={reqOrgRole}
                        onChange={(e) => setReqOrgRole(e.target.value)}
                        className={inputClass}
                        placeholder="e.g. Field Network Engineer"
                      />
                    </Field>
                  </div>

                  <Field label="Reason for Access" required>
                    <textarea
                      required
                      rows={3}
                      value={reqReason}
                      onChange={(e) => setReqReason(e.target.value)}
                      className={inputClass}
                      placeholder="Describe the tickets, clients, or operational sheets you need access to."
                    />
                  </Field>

                  <div className="pt-2 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => setRequestOpen(false)}
                      className="px-4 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={reqSubmitting}
                      className="px-5 py-2 text-xs font-semibold bg-[#004AAD] text-white hover:bg-[#003885] disabled:opacity-60 cursor-pointer"
                    >
                      {reqSubmitting ? 'Submitting Request...' : 'Submit Access Request'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
