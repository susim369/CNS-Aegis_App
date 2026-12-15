import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import {
  approveAccessRequest,
  createProvisionedUser,
  emailProvisionedCredentials,
  fetchAdminOverview,
  rejectAccessRequest,
  resetUserPassword,
  sendTestAdminAlert,
  updateUserStatus,
} from '../lib/authApi';
import type {
  AccessRequestRecord,
  AdminOverviewResponse,
  AuthUser,
  EmailDispatchResult,
  ProvisionedCredentials,
  UserRole,
} from '../types/aegis';
import { Field, SlideOver, TableSkeleton, inputClass, selectClass } from './SwissPrimitives';

type AdminTab = 'requests' | 'users' | 'audit';

function generateClientStrongPassword(length = 16): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*-_=+';
  const all = upper + lower + digits + symbols;

  const pick = (charset: string) => {
    const buf = new Uint32Array(1);
    window.crypto.getRandomValues(buf);
    return charset[buf[0] % charset.length];
  };

  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1);
    window.crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function escapeCsvCell(val: string): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

interface AdminControlPanelProps {
  onPendingCountChange?: (pendingCount: number) => void;
  onNotify?: (message: string) => void;
}

export function AdminControlPanel({
  onPendingCountChange,
  onNotify,
}: AdminControlPanelProps) {
  const [tab, setTab] = useState<AdminTab>('requests');
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [requestFilter, setRequestFilter] = useState<'pending' | 'all'>('pending');
  const [auditFilter, setAuditFilter] = useState<'all' | 'success' | 'failed'>('all');
  const [auditSearch, setAuditSearch] = useState('');

  // Approve Request SlideOver state
  const [approvingReq, setApprovingReq] = useState<AccessRequestRecord | null>(null);
  const [approveUsername, setApproveUsername] = useState('');
  const [approveRole, setApproveRole] = useState<UserRole>('member');
  const [approvePassword, setApprovePassword] = useState('');
  const [showApprovePw, setShowApprovePw] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  // Direct Provision User SlideOver state
  const [provisionOpen, setProvisionOpen] = useState(false);
  const [provFullName, setProvFullName] = useState('');
  const [provEmail, setProvEmail] = useState('');
  const [provUsername, setProvUsername] = useState('');
  const [provOrgRole, setProvOrgRole] = useState('');
  const [provRole, setProvRole] = useState<UserRole>('member');
  const [provPassword, setProvPassword] = useState('');
  const [showProvPw, setShowProvPw] = useState(true);

  // Reset Password SlideOver state
  const [resetTarget, setResetTarget] = useState<AuthUser | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [showResetPw, setShowResetPw] = useState(true);

  // Newly provisioned credentials card (copy / email dispatch)
  const [issuedCreds, setIssuedCreds] = useState<ProvisionedCredentials | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);
  const [sendingCredEmail, setSendingCredEmail] = useState(false);
  const [credEmailResult, setCredEmailResult] = useState<EmailDispatchResult | null>(null);

  // Email Alert Configuration Guide Modal
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState<EmailDispatchResult | null>(null);

  const loadOverview = useCallback(async () => {
    setError('');
    try {
      const res = await fetchAdminOverview();
      setData(res);
      const pending = res.requests.filter((r) => r.status === 'pending').length;
      onPendingCountChange?.(pending);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Admin Control Panel.');
    } finally {
      setLoading(false);
    }
  }, [onPendingCountChange]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const pendingRequests = useMemo(
    () => (data?.requests || []).filter((r) => r.status === 'pending'),
    [data]
  );

  const visibleRequests = useMemo(() => {
    const list = data?.requests || [];
    return requestFilter === 'pending' ? list.filter((r) => r.status === 'pending') : list;
  }, [data, requestFilter]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return (data?.auditLogs || []).filter((log) => {
      if (auditFilter === 'success' && log.status !== 'SUCCESS') return false;
      if (auditFilter === 'failed' && log.status === 'SUCCESS') return false;
      if (!q) return true;
      return (
        log.username.toLowerCase().includes(q) ||
        log.ip.toLowerCase().includes(q) ||
        log.statusLabel.toLowerCase().includes(q) ||
        log.userAgent.toLowerCase().includes(q)
      );
    });
  }, [data, auditFilter, auditSearch]);

  const activeUsersCount = useMemo(
    () => (data?.users || []).filter((u) => u.status === 'active').length,
    [data]
  );

  const failedLoginsCount = useMemo(
    () => (data?.auditLogs || []).filter((a) => a.status !== 'SUCCESS').length,
    [data]
  );

  const openApprovePanel = (req: AccessRequestRecord) => {
    setApprovingReq(req);
    setApproveUsername(req.desiredUsername);
    setApproveRole('member');
    setApprovePassword(generateClientStrongPassword(16));
    setShowApprovePw(true);
    setActionError('');
  };

  const handleApproveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approvingReq) return;
    setActionError('');
    setActionBusy(true);
    try {
      const res = await approveAccessRequest(approvingReq.id, {
        username: approveUsername.trim(),
        role: approveRole,
        password: approvePassword,
      });
      setApprovingReq(null);
      setIssuedCreds(res.provisionedCredentials);
      setCopiedCreds(false);
      setCredEmailResult(null);
      onNotify?.(`Approved ${res.user.fullName} (@${res.user.username}).`);
      await loadOverview();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleReject = async (req: AccessRequestRecord) => {
    setActionBusy(true);
    try {
      await rejectAccessRequest(req.id);
      onNotify?.(`Rejected access request for ${req.fullName}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reject request.');
    } finally {
      setActionBusy(false);
    }
  };

  const openProvisionPanel = () => {
    setProvFullName('');
    setProvEmail('');
    setProvUsername('');
    setProvOrgRole('');
    setProvRole('member');
    setProvPassword(generateClientStrongPassword(16));
    setShowProvPw(true);
    setActionError('');
    setProvisionOpen(true);
  };

  const handleDirectProvision = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError('');
    setActionBusy(true);
    try {
      const res = await createProvisionedUser({
        fullName: provFullName.trim(),
        email: provEmail.trim(),
        username: provUsername.trim(),
        organizationRole: provOrgRole.trim() || 'CNS Aegis Team',
        role: provRole,
        password: provPassword,
      });
      setProvisionOpen(false);
      setIssuedCreds(res.provisionedCredentials);
      setCopiedCreds(false);
      setCredEmailResult(null);
      onNotify?.(`Provisioned account @${res.user.username}.`);
      await loadOverview();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to provision user.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleStatusChange = async (user: AuthUser, status: 'active' | 'suspended' | 'revoked') => {
    setActionBusy(true);
    try {
      await updateUserStatus(user.id, status);
      onNotify?.(`Updated @${user.username} status to ${status}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user status.');
    } finally {
      setActionBusy(false);
    }
  };

  const openResetPanel = (user: AuthUser) => {
    setResetTarget(user);
    setResetPasswordVal(generateClientStrongPassword(16));
    setShowResetPw(true);
    setActionError('');
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setActionError('');
    setActionBusy(true);
    try {
      const res = await resetUserPassword(resetTarget.id, { password: resetPasswordVal });
      setResetTarget(null);
      setIssuedCreds(res.provisionedCredentials);
      setCopiedCreds(false);
      setCredEmailResult(null);
      onNotify?.(`Reset password for @${res.user.username}. Active sessions invalidated.`);
      await loadOverview();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleCopyCredentials = async () => {
    if (!issuedCreds) return;
    const text = [
      `CNS Aegis — Provisioned Account Credentials`,
      `Name: ${issuedCreds.fullName}`,
      `Username: ${issuedCreds.username}`,
      `Password: ${issuedCreds.password}`,
      `Sign In URL: ${window.location.origin}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCreds(true);
      window.setTimeout(() => setCopiedCreds(false), 3000);
    } catch {
      setError('Clipboard access was blocked by the browser.');
    }
  };

  const handleSendCredentialsEmail = async () => {
    if (!issuedCreds) return;
    setSendingCredEmail(true);
    setCredEmailResult(null);
    try {
      const result = await emailProvisionedCredentials(issuedCreds);
      setCredEmailResult(result);
    } catch (err) {
      setCredEmailResult({
        delivered: false,
        provider: data?.emailConfig.provider || 'unconfigured',
        detail: err instanceof Error ? err.message : 'Failed to dispatch email.',
      });
    } finally {
      setSendingCredEmail(false);
    }
  };

  const handleSendTestAlert = async () => {
    setTestingEmail(true);
    setTestEmailResult(null);
    try {
      const res = await sendTestAdminAlert();
      setTestEmailResult(res);
    } catch (err) {
      setTestEmailResult({
        delivered: false,
        provider: data?.emailConfig.provider || 'unconfigured',
        detail: err instanceof Error ? err.message : 'Test alert failed.',
      });
    } finally {
      setTestingEmail(false);
    }
  };

  const handleExportAuditCsv = () => {
    const rows = [
      ['Timestamp', 'Username', 'Status', 'IP', 'Location', 'User Agent', 'Email Alert Status'],
      ...filteredAuditLogs.map((l) => [
        l.timestamp,
        l.username,
        l.statusLabel,
        l.ip,
        l.location,
        l.userAgent,
        `${l.emailStatus} (${l.emailDetail})`,
      ]),
    ];
    const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cns-aegis-login-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const providerLabel = (p?: string) => {
    switch (p) {
      case 'resend':
        return 'Resend API';
      case 'sendgrid':
        return 'SendGrid API';
      case 'webhook':
        return 'HTTPS Webhook';
      case 'smtp':
        return 'SMTP (Nodemailer)';
      default:
        return 'Setup Required';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-[#B85D00]">
            Master Admin Governance
          </div>
          <h1 className="text-2xl font-bold text-slate-950 tracking-tight mt-1">
            Admin Control Panel
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Approve invite-only access requests, provision credentials, manage user access, and
            monitor real-time login security alerts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setTestEmailResult(null);
              setEmailModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Mail className="w-3.5 h-3.5 text-[#004AAD]" />
            Email Alert Setup
          </button>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={openProvisionPanel}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#004AAD] text-white hover:bg-[#003885] cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Provision User
          </button>
        </div>
      </div>

      {error && (
        <div className="border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900 flex items-center justify-between gap-4">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
            {error}
          </span>
          <button type="button" onClick={() => setError('')} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Newly Provisioned Credentials Banner (One-Click Copy & Email) */}
      {issuedCreds && (
        <div className="border border-[#004AAD] bg-[#EBF2FC] p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-[#004AAD] font-semibold">
                Credentials Ready — Share Securely (Shown Once)
              </div>
              <h3 className="text-base font-bold text-slate-950 mt-0.5">
                {issuedCreds.fullName} ({issuedCreds.email})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setIssuedCreds(null)}
              aria-label="Dismiss credentials banner"
              className="p-1.5 text-slate-600 hover:text-slate-950 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-white border border-slate-200 p-4 font-mono text-xs">
            <div>
              <span className="text-slate-500 block mb-1">USERNAME</span>
              <span className="text-sm font-bold text-slate-950 select-all">
                {issuedCreds.username}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block mb-1">GENERATED / ASSIGNED PASSWORD</span>
              <span className="text-sm font-bold text-[#004AAD] select-all">
                {issuedCreds.password}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleCopyCredentials}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#004AAD] text-white hover:bg-[#003885] cursor-pointer"
            >
              {copiedCreds ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCreds ? 'Credentials Copied' : 'Copy Credentials'}
            </button>

            <button
              type="button"
              disabled={sendingCredEmail}
              onClick={handleSendCredentialsEmail}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FE9A00] text-slate-950 hover:bg-[#E08700] disabled:opacity-60 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {sendingCredEmail ? 'Sending Email...' : `Email Credentials to ${issuedCreds.email}`}
            </button>
          </div>

          {credEmailResult && (
            <div
              className={`text-xs px-3.5 py-2.5 border ${
                credEmailResult.delivered
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-[#FE9A00] bg-[#FFF7E6] text-slate-900'
              }`}
            >
              {credEmailResult.delivered
                ? `Delivered to ${issuedCreds.email} (${credEmailResult.detail}).`
                : `Not sent automatically: ${credEmailResult.detail} Use "Copy Credentials" above to share securely.`}
            </div>
          )}
        </div>
      )}

      {/* 4-Column Swiss KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Pending Requests</div>
          <div
            className={`text-3xl font-bold font-mono tabular-nums mt-2 ${
              pendingRequests.length > 0 ? 'text-[#B85D00]' : 'text-slate-950'
            }`}
          >
            {pendingRequests.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">Awaiting Master Admin review</div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Provisioned Accounts</div>
          <div className="text-3xl font-bold font-mono tabular-nums text-[#004AAD] mt-2">
            {activeUsersCount}
            <span className="text-base font-normal text-slate-400">
              {' '}
              / {(data?.users || []).length}
            </span>
          </div>
          <div className="text-xs text-slate-500 mt-1">Active invite-only users</div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Login Audit Events</div>
          <div className="text-3xl font-bold font-mono tabular-nums text-slate-950 mt-2">
            {(data?.auditLogs || []).length}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            <span className={failedLoginsCount > 0 ? 'text-[#B85D00] font-semibold' : ''}>
              {failedLoginsCount} failed
            </span>{' '}
            attempts recorded
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Dual-Admin Alert Dispatch</div>
          <div
            className={`text-lg font-bold mt-2.5 ${
              data?.emailConfig.configured ? 'text-[#004AAD]' : 'text-[#B85D00]'
            }`}
          >
            {providerLabel(data?.emailConfig.provider)}
          </div>
          <button
            type="button"
            onClick={() => {
              setTestEmailResult(null);
              setEmailModalOpen(true);
            }}
            className="text-xs text-[#004AAD] hover:underline mt-1.5 cursor-pointer"
          >
            {data?.emailConfig.adminRecipients.length || 2} admin recipients configured
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="border-b border-slate-200 flex items-center gap-6 overflow-x-auto">
        {(
          [
            {
              id: 'requests' as const,
              label: 'Pending Requests Queue',
              count: pendingRequests.length,
            },
            {
              id: 'users' as const,
              label: 'Active Users & Access Control',
              count: (data?.users || []).length,
            },
            {
              id: 'audit' as const,
              label: 'Live Login Audit Log',
              count: (data?.auditLogs || []).length,
            },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                active
                  ? 'border-[#004AAD] text-[#004AAD]'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <span>{item.label}</span>
              <span className="font-mono text-xs tabular-nums text-slate-400">({item.count})</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <TableSkeleton rows={6} />
      ) : (
        <>
          {/* TAB 1: PENDING ACCESS REQUESTS QUEUE */}
          {tab === 'requests' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div className="inline-flex border border-slate-300 bg-white">
                  <button
                    type="button"
                    onClick={() => setRequestFilter('pending')}
                    className={`px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
                      requestFilter === 'pending'
                        ? 'bg-[#004AAD] text-white'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Pending ({pendingRequests.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRequestFilter('all')}
                    className={`px-3.5 py-1.5 text-xs font-medium cursor-pointer border-l border-slate-300 ${
                      requestFilter === 'all'
                        ? 'bg-[#004AAD] text-white'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    All History ({(data?.requests || []).length})
                  </button>
                </div>
              </div>

              {visibleRequests.length === 0 ? (
                <div className="border border-slate-200 bg-white px-8 py-12 text-center">
                  <ShieldCheck className="w-7 h-7 text-[#004AAD] mx-auto mb-3" />
                  <h3 className="text-base font-semibold text-slate-950">
                    No {requestFilter === 'pending' ? 'pending ' : ''}access requests
                  </h3>
                  <p className="text-sm text-slate-500 mt-1.5 max-w-md mx-auto">
                    When someone clicks &ldquo;New User? Request Access&rdquo; on the login screen,
                    their request appears here and triggers an instant dual-admin email alert.
                  </p>
                </div>
              ) : (
                <div className="border border-slate-200 bg-white divide-y divide-slate-200">
                  {visibleRequests.map((req) => (
                    <div
                      key={req.id}
                      className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="text-sm font-bold text-slate-950">{req.fullName}</span>
                          <span className="font-mono text-xs text-[#004AAD]">
                            @{req.desiredUsername}
                          </span>
                          <span className="text-xs text-slate-500">{req.email}</span>
                          <span
                            className={`text-xs font-mono font-semibold uppercase ${
                              req.status === 'pending'
                                ? 'text-[#B85D00]'
                                : req.status === 'approved'
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                            }`}
                          >
                            [{req.status}]
                          </span>
                        </div>
                        <div className="text-xs text-slate-700">
                          <span className="font-semibold">Role / Org:</span> {req.organizationRole}
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
                          <span className="font-semibold text-slate-700">Reason:</span> {req.reason}
                        </p>
                        <div className="text-[11px] font-mono text-slate-400">
                          Submitted: {req.submittedAt}
                          {req.reviewedAt ? ` · Reviewed by ${req.reviewedBy} at ${req.reviewedAt}` : ''}
                        </div>
                      </div>

                      {req.status === 'pending' && (
                        <div className="flex items-center gap-2.5 shrink-0">
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => openApprovePanel(req)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#004AAD] text-white hover:bg-[#003885] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            Approve & Provision
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handleReject(req)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-red-50 hover:text-red-800 hover:border-red-300 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: ACTIVE USERS & ACCESS CONTROL */}
          {tab === 'users' && (
            <div className="border border-slate-200 bg-white overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-mono uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Username</th>
                    <th className="py-3 px-4">Role / Org</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Last Login</th>
                    <th className="py-3 px-4 text-right">Access Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {(data?.users || []).map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-950">{u.fullName}</div>
                        <div className="text-slate-500">{u.email}</div>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-semibold text-[#004AAD]">
                        @{u.username}
                        {u.isMaster && (
                          <span className="ml-2 text-[10px] uppercase text-[#B85D00]">
                            MASTER
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-slate-900">
                          {u.role === 'admin' ? 'Master Admin' : 'Team Member'}
                        </div>
                        <div className="text-slate-500">{u.organizationRole}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`font-mono font-semibold uppercase ${
                            u.status === 'active'
                              ? 'text-emerald-700'
                              : u.status === 'suspended'
                              ? 'text-[#B85D00]'
                              : 'text-red-700'
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-500">
                        {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'Never'}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openResetPanel(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer"
                          >
                            <KeyRound className="w-3 h-3" />
                            Reset Password
                          </button>
                          {!u.isMaster && (
                            <>
                              {u.status === 'active' ? (
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => void handleStatusChange(u, 'suspended')}
                                  className="px-2.5 py-1.5 text-xs font-medium border border-[#FE9A00] bg-[#FFF7E6] text-[#B85D00] hover:bg-[#FE9A00] hover:text-slate-950 cursor-pointer"
                                >
                                  Suspend
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => void handleStatusChange(u, 'active')}
                                  className="px-2.5 py-1.5 text-xs font-medium border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                                >
                                  Activate
                                </button>
                              )}
                              {u.status !== 'revoked' && (
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => void handleStatusChange(u, 'revoked')}
                                  className="px-2.5 py-1.5 text-xs font-medium border border-red-300 bg-white text-red-700 hover:bg-red-50 cursor-pointer"
                                >
                                  Revoke
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {(data?.users || []).length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        No provisioned users in the database yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 3: LIVE LOGIN AUDIT LOG */}
          {tab === 'audit' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="inline-flex border border-slate-300 bg-white">
                    {(['all', 'success', 'failed'] as const).map((f, idx) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setAuditFilter(f)}
                        className={`px-3 py-1.5 text-xs font-medium capitalize cursor-pointer ${
                          idx > 0 ? 'border-l border-slate-300' : ''
                        } ${
                          auditFilter === f
                            ? 'bg-[#004AAD] text-white'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                  <input
                    type="search"
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    placeholder="Filter by username, IP, or status..."
                    className="px-3 py-1.5 text-xs border border-slate-300 bg-white w-64 focus:border-[#004AAD] focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleExportAuditCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer self-start sm:self-auto"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Audit CSV
                </button>
              </div>

              <div className="border border-slate-200 bg-white overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-mono uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4">Timestamp</th>
                      <th className="py-3 px-4">Attempted Username</th>
                      <th className="py-3 px-4">Outcome</th>
                      <th className="py-3 px-4">IP & Location</th>
                      <th className="py-3 px-4">User Agent</th>
                      <th className="py-3 px-4">Admin Email Alert</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {filteredAuditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          {log.timestamp}
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-slate-950">
                          {log.username}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              log.status === 'SUCCESS' ? 'text-emerald-700' : 'text-[#B85D00]'
                            }`}
                          >
                            {log.statusLabel}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-700">
                          <div>{log.ip}</div>
                          <div className="text-slate-400">{log.location}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-500 max-w-xs truncate" title={log.userAgent}>
                          {log.userAgent}
                        </td>
                        <td className="py-3 px-4" title={log.emailDetail}>
                          <span
                            className={`font-mono text-[11px] font-semibold ${
                              log.emailStatus === 'sent'
                                ? 'text-[#004AAD]'
                                : log.emailStatus === 'failed'
                                ? 'text-red-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {log.emailStatus === 'sent'
                              ? 'Sent to Both Admins'
                              : log.emailStatus === 'logged_unconfigured'
                              ? 'Logged (Setup Needed)'
                              : log.emailStatus === 'failed'
                              ? 'Delivery Failed'
                              : 'Dispatching...'}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {filteredAuditLogs.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-slate-500">
                          No login audit entries match your filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* SLIDE-OVER 1: APPROVE REQUEST & PROVISION PASSWORD */}
      <SlideOver
        open={Boolean(approvingReq)}
        title="Approve & Provision Account"
        subtitle={
          approvingReq ? `${approvingReq.fullName} · ${approvingReq.email}` : undefined
        }
        onClose={() => setApprovingReq(null)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setApprovingReq(null)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="approve-user-form"
              disabled={actionBusy}
              className="px-5 py-2 text-xs font-semibold bg-[#004AAD] text-white hover:bg-[#003885] disabled:opacity-60 cursor-pointer"
            >
              {actionBusy ? 'Provisioning...' : 'Approve & Create Credentials'}
            </button>
          </>
        }
      >
        {approvingReq && (
          <form id="approve-user-form" onSubmit={handleApproveSubmit} className="space-y-5">
            <div className="border border-slate-200 bg-slate-50 p-4 text-xs space-y-1.5">
              <div>
                <span className="font-semibold text-slate-700">Organization / Role:</span>{' '}
                {approvingReq.organizationRole}
              </div>
              <div>
                <span className="font-semibold text-slate-700">Reason:</span> {approvingReq.reason}
              </div>
            </div>

            {actionError && (
              <div className="border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                {actionError}
              </div>
            )}

            <Field label="Assigned Username" required>
              <input
                type="text"
                required
                value={approveUsername}
                onChange={(e) => setApproveUsername(e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </Field>

            <Field label="Access Role" required>
              <select
                value={approveRole}
                onChange={(e) => setApproveRole(e.target.value as UserRole)}
                className={selectClass}
              >
                <option value="member">Team Member (Operations Workspace)</option>
                <option value="admin">Master Admin (Full Access + Control Panel)</option>
              </select>
            </Field>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-800">
                  Initial Password <span className="text-[#B85D00]">*</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setApprovePassword(generateClientStrongPassword(16));
                    setShowApprovePw(true);
                  }}
                  className="text-xs font-semibold text-[#004AAD] hover:underline cursor-pointer"
                >
                  Generate Strong Password
                </button>
              </div>
              <div className="relative">
                <input
                  type={showApprovePw ? 'text' : 'password'}
                  required
                  value={approvePassword}
                  onChange={(e) => setApprovePassword(e.target.value)}
                  className={`${inputClass} font-mono pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowApprovePw((v) => !v)}
                  aria-label={showApprovePw ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 px-3 text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  {showApprovePw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Stored using salted scrypt password hashing. Plaintext is shown once after approval
                so you can copy or email it to the user.
              </p>
            </div>
          </form>
        )}
      </SlideOver>

      {/* SLIDE-OVER 2: DIRECT PROVISION NEW USER */}
      <SlideOver
        open={provisionOpen}
        title="Provision Authorized User"
        subtitle="Create an invite-only account directly without a pending request"
        onClose={() => setProvisionOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setProvisionOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="provision-user-form"
              disabled={actionBusy}
              className="px-5 py-2 text-xs font-semibold bg-[#004AAD] text-white hover:bg-[#003885] disabled:opacity-60 cursor-pointer"
            >
              {actionBusy ? 'Creating...' : 'Create User Credentials'}
            </button>
          </>
        }
      >
        <form id="provision-user-form" onSubmit={handleDirectProvision} className="space-y-4">
          {actionError && (
            <div className="border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
              {actionError}
            </div>
          )}

          <Field label="Full Name" required>
            <input
              type="text"
              required
              value={provFullName}
              onChange={(e) => setProvFullName(e.target.value)}
              className={inputClass}
              placeholder="e.g. Amit Deshmukh"
            />
          </Field>

          <Field label="Email Address" required>
            <input
              type="email"
              required
              value={provEmail}
              onChange={(e) => setProvEmail(e.target.value)}
              className={inputClass}
              placeholder="amit@cnsaegis.com"
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Username" required>
              <input
                type="text"
                required
                value={provUsername}
                onChange={(e) => setProvUsername(e.target.value)}
                className={`${inputClass} font-mono`}
                placeholder="a.deshmukh"
              />
            </Field>
            <Field label="Access Role" required>
              <select
                value={provRole}
                onChange={(e) => setProvRole(e.target.value as UserRole)}
                className={selectClass}
              >
                <option value="member">Team Member</option>
                <option value="admin">Master Admin</option>
              </select>
            </Field>
          </div>

          <Field label="Organization / Title">
            <input
              type="text"
              value={provOrgRole}
              onChange={(e) => setProvOrgRole(e.target.value)}
              className={inputClass}
              placeholder="e.g. Senior Systems Engineer"
            />
          </Field>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-800">
                Password <span className="text-[#B85D00]">*</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setProvPassword(generateClientStrongPassword(16));
                  setShowProvPw(true);
                }}
                className="text-xs font-semibold text-[#004AAD] hover:underline cursor-pointer"
              >
                Generate Strong Password
              </button>
            </div>
            <div className="relative">
              <input
                type={showProvPw ? 'text' : 'password'}
                required
                value={provPassword}
                onChange={(e) => setProvPassword(e.target.value)}
                className={`${inputClass} font-mono pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowProvPw((v) => !v)}
                aria-label={showProvPw ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 px-3 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                {showProvPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </form>
      </SlideOver>

      {/* SLIDE-OVER 3: RESET USER PASSWORD */}
      <SlideOver
        open={Boolean(resetTarget)}
        title="Reset Account Password"
        subtitle={resetTarget ? `${resetTarget.fullName} (@${resetTarget.username})` : undefined}
        onClose={() => setResetTarget(null)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="reset-password-form"
              disabled={actionBusy}
              className="px-5 py-2 text-xs font-semibold bg-[#004AAD] text-white hover:bg-[#003885] disabled:opacity-60 cursor-pointer"
            >
              {actionBusy ? 'Updating...' : 'Save New Password'}
            </button>
          </>
        }
      >
        {resetTarget && (
          <form id="reset-password-form" onSubmit={handleResetPasswordSubmit} className="space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              Resetting this password immediately invalidates all active sessions for{' '}
              <span className="font-mono font-semibold">@{resetTarget.username}</span>.
            </p>

            {actionError && (
              <div className="border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                {actionError}
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-800">
                  New Password <span className="text-[#B85D00]">*</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setResetPasswordVal(generateClientStrongPassword(16));
                    setShowResetPw(true);
                  }}
                  className="text-xs font-semibold text-[#004AAD] hover:underline cursor-pointer"
                >
                  Generate Strong Password
                </button>
              </div>
              <div className="relative">
                <input
                  type={showResetPw ? 'text' : 'password'}
                  required
                  value={resetPasswordVal}
                  onChange={(e) => setResetPasswordVal(e.target.value)}
                  className={`${inputClass} font-mono pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowResetPw((v) => !v)}
                  aria-label={showResetPw ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 px-3 text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  {showResetPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </form>
        )}
      </SlideOver>

      {/* EMAIL ALERT SETUP GUIDE MODAL (READ-ONLY — SECRETS CONFIGURED ON SERVER) */}
      {emailModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Dual-Admin Email Alert Setup"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setEmailModalOpen(false);
          }}
        >
          <div className="w-full max-w-2xl bg-white border border-slate-300 max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 bg-[#004AAD] text-white flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="w-5 h-5 text-[#FE9A00]" />
                <div>
                  <h3 className="text-base font-bold">Automated Dual-Admin Email Alerts</h3>
                  <p className="text-xs text-blue-100">
                    Server-side email notification status and configuration guide
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEmailModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 text-blue-100 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border border-slate-200 bg-slate-50 p-4">
                <div>
                  <div className="text-[11px] font-mono uppercase text-slate-500">
                    Active Delivery Provider
                  </div>
                  <div
                    className={`text-sm font-bold mt-1 ${
                      data?.emailConfig.configured ? 'text-[#004AAD]' : 'text-[#B85D00]'
                    }`}
                  >
                    {providerLabel(data?.emailConfig.provider)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    From: {data?.emailConfig.fromAddress || 'CNS Aegis Security'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-mono uppercase text-slate-500">
                    Mandatory Dual-Admin Recipients
                  </div>
                  <div className="font-mono font-semibold text-slate-900 mt-1 space-y-0.5">
                    {(data?.emailConfig.adminRecipients || [
                      'sonanesushim@gmail.com',
                      'cnsages@gmail.com',
                    ]).map((email) => (
                      <div key={email}>{email}</div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200 p-4">
                <div>
                  <div className="font-semibold text-slate-900">Verify Alert Delivery</div>
                  <div className="text-slate-500 mt-0.5">
                    Send a live test security alert simultaneously to both admin addresses.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={testingEmail}
                  onClick={handleSendTestAlert}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FE9A00] text-slate-950 hover:bg-[#E08700] disabled:opacity-60 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  {testingEmail ? 'Sending Test Alert...' : 'Send Test Security Alert'}
                </button>
              </div>

              {testEmailResult && (
                <div
                  className={`p-3.5 border flex items-start gap-2.5 ${
                    testEmailResult.delivered
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                      : 'border-[#FE9A00] bg-[#FFF7E6] text-slate-900'
                  }`}
                >
                  {testEmailResult.delivered ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-[#B85D00] shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-semibold">
                      {testEmailResult.delivered ? 'Test Alert Delivered' : 'Provider Not Yet Live'}
                    </div>
                    <div className="mt-0.5">{testEmailResult.detail}</div>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <div className="font-semibold text-slate-950 text-sm">
                  How to Activate Live Email Delivery (Server Secrets)
                </div>
                <p className="text-slate-600 leading-relaxed">
                  For security, email API keys and SMTP credentials are stored exclusively on the
                  server via <strong>Settings &rarr; Secrets</strong> (never entered in the browser).
                  Choose any one of the supported providers below and see{' '}
                  <code className="font-mono text-[#004AAD]">EMAIL_SETUP.md</code> for complete
                  steps:
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="border border-slate-200 p-3.5">
                    <div className="font-semibold text-[#004AAD]">Option A — Resend (Fastest)</div>
                    <pre className="mt-2 font-mono text-[11px] bg-slate-50 p-2 text-slate-800 overflow-x-auto">
{`EMAIL_PROVIDER=resend
EMAIL_API_KEY=re_...
EMAIL_FROM=CNS Aegis <onboarding@resend.dev>`}
                    </pre>
                  </div>

                  <div className="border border-slate-200 p-3.5">
                    <div className="font-semibold text-[#004AAD]">Option B — SendGrid</div>
                    <pre className="mt-2 font-mono text-[11px] bg-slate-50 p-2 text-slate-800 overflow-x-auto">
{`EMAIL_PROVIDER=sendgrid
EMAIL_API_KEY=SG....
EMAIL_FROM=alerts@yourdomain.com`}
                    </pre>
                  </div>

                  <div className="border border-slate-200 p-3.5">
                    <div className="font-semibold text-[#004AAD]">Option C — Gmail SMTP</div>
                    <pre className="mt-2 font-mono text-[11px] bg-slate-50 p-2 text-slate-800 overflow-x-auto">
{`EMAIL_PROVIDER=smtp
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=you@gmail.com
SMTP_PASS=16-char-app-password`}
                    </pre>
                  </div>

                  <div className="border border-slate-200 p-3.5">
                    <div className="font-semibold text-[#004AAD]">
                      Option D — Google Apps Script Webhook
                    </div>
                    <pre className="mt-2 font-mono text-[11px] bg-slate-50 p-2 text-slate-800 overflow-x-auto">
{`EMAIL_PROVIDER=webhook
EMAIL_WEBHOOK_URL=https://script.google.com/macros/s/.../exec`}
                    </pre>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setEmailModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold bg-[#004AAD] text-white hover:bg-[#003885] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
