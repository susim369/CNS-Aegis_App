import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Columns3,
  Download,
  Plus,
  Search,
  Table2,
  Trash2,
} from 'lucide-react';
import { exportRowsToCsv, getTodayISO } from '../data/lisaContacts';
import {
  createCustomerAccount,
  deleteCustomerAccount,
  generateAccountNumber,
  updateCustomerAccount,
  type CustomerAccountPayload,
} from '../lib/aegisStore';
import {
  FIELD_LIMITS,
  type CustomerAccountRecord,
  type CustomerStage,
  type PlanType,
} from '../types/aegis';
import {
  ConfirmInline,
  EmptySheetState,
  Field,
  inputClass,
  selectClass,
  SlideOver,
  TableSkeleton,
} from './SwissPrimitives';

interface CustomersViewProps {
  uid: string;
  customers: CustomerAccountRecord[];
  loading: boolean;
  createTrigger: number;
}

const PLAN_FILTERS: Array<'All' | PlanType> = ['All', 'Paid', 'Free', 'None'];
const STAGES: CustomerStage[] = [
  'Approached',
  'Proposal Sent',
  'Active',
  'Expiring Soon',
  'Churned',
];

const STAGE_ACCENT: Record<CustomerStage, string> = {
  Approached: 'bg-slate-400',
  'Proposal Sent': 'bg-[#FE9A00]',
  Active: 'bg-[#004AAD]',
  'Expiring Soon': 'bg-amber-600',
  Churned: 'bg-slate-600',
};

function addDaysISO(baseIso: string, days: number): string {
  const d = baseIso ? new Date(`${baseIso}T00:00:00`) : new Date();
  if (Number.isNaN(d.getTime())) return getTodayISO();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysRemaining(endIso: string): number | null {
  if (!endIso) return null;
  const end = new Date(`${endIso}T00:00:00`);
  if (Number.isNaN(end.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((end.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function emptyCustomerForm(count: number): CustomerAccountPayload {
  return {
    accountNumber: generateAccountNumber(count),
    customerName: '',
    contactPerson: '',
    phone: '',
    email: '',
    stage: 'Approached',
    planType: 'None',
    planName: '',
    joiningDate: '',
    endDate: '',
    notes: '',
  };
}

export function CustomersView({
  uid,
  customers,
  loading,
  createTrigger,
}: CustomersViewProps) {
  const [viewMode, setViewMode] = useState<'table' | 'pipeline'>('table');
  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState<'All' | PlanType>('All');
  const [stageFilter, setStageFilter] = useState<'All' | CustomerStage>('All');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerAccountRecord | null>(null);
  const [form, setForm] = useState<CustomerAccountPayload>(() =>
    emptyCustomerForm(customers.length)
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<CustomerStage | null>(null);

  React.useEffect(() => {
    if (createTrigger > 0) {
      setEditing(null);
      setForm(emptyCustomerForm(customers.length));
      setErrorMsg('');
      setConfirmDeleteId(null);
      setDrawerOpen(true);
    }
  }, [createTrigger]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (planFilter !== 'All' && c.planType !== planFilter) return false;
      if (stageFilter !== 'All' && c.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        c.accountNumber.toLowerCase().includes(q) ||
        c.customerName.toLowerCase().includes(q) ||
        c.contactPerson.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.planName.toLowerCase().includes(q) ||
        c.stage.toLowerCase().includes(q)
      );
    });
  }, [customers, search, planFilter, stageFilter]);

  const paidCount = customers.filter((c) => c.planType === 'Paid' && c.stage !== 'Churned').length;
  const freeCount = customers.filter((c) => c.planType === 'Free' && c.stage !== 'Churned').length;
  const renewingCount = customers.filter((c) => {
    const rem = daysRemaining(c.endDate);
    return rem !== null && rem <= 30 && c.stage !== 'Churned';
  }).length;

  const openCreate = () => {
    setEditing(null);
    setForm(emptyCustomerForm(customers.length));
    setErrorMsg('');
    setConfirmDeleteId(null);
    setDrawerOpen(true);
  };

  const openEdit = (acc: CustomerAccountRecord) => {
    setEditing(acc);
    setForm({
      accountNumber: acc.accountNumber,
      customerName: acc.customerName,
      contactPerson: acc.contactPerson,
      phone: acc.phone,
      email: acc.email,
      stage: acc.stage,
      planType: acc.planType,
      planName: acc.planName,
      joiningDate: acc.joiningDate,
      endDate: acc.endDate,
      notes: acc.notes,
    });
    setErrorMsg('');
    setConfirmDeleteId(null);
    setDrawerOpen(true);
  };

  const moveCustomerStage = async (acc: CustomerAccountRecord, targetStage: CustomerStage) => {
    if (acc.stage === targetStage) return;
    await updateCustomerAccount(acc.id, {
      accountNumber: acc.accountNumber,
      customerName: acc.customerName,
      contactPerson: acc.contactPerson,
      phone: acc.phone,
      email: acc.email,
      stage: targetStage,
      planType: acc.planType,
      planName: acc.planName,
      joiningDate: acc.joiningDate,
      endDate: acc.endDate,
      notes: acc.notes,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!form.accountNumber.trim() || !form.customerName.trim() || !form.contactPerson.trim()) {
      setErrorMsg('Account number, customer name, and contact person are required.');
      return;
    }
    if (
      (form.planType === 'Free' || form.planType === 'Paid') &&
      (!form.joiningDate || !form.endDate)
    ) {
      setErrorMsg('Please set both Date of Joining and Plan End Date for subscribed plans.');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await updateCustomerAccount(editing.id, form);
      } else {
        await createCustomerAccount(uid, form);
      }
      setDrawerOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save customer account.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setSaving(true);
    try {
      await deleteCustomerAccount(id);
      setDrawerOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    exportRowsToCsv(
      `cns-aegis-customers-${getTodayISO()}.csv`,
      [
        'Account Number',
        'Customer Name',
        'Contact Person',
        'Phone',
        'Email',
        'CRM Stage',
        'Plan Type',
        'Plan Name',
        'Date of Joining',
        'Plan End Date',
        'Notes',
      ],
      filtered.map((c) => [
        c.accountNumber,
        c.customerName,
        c.contactPerson,
        c.phone,
        c.email,
        c.stage,
        c.planType,
        c.planName,
        c.joiningDate,
        c.endDate,
        c.notes,
      ])
    );
  };

  const nextStage = (stage: CustomerStage): CustomerStage | null => {
    if (stage === 'Approached') return 'Proposal Sent';
    if (stage === 'Proposal Sent') return 'Active';
    return null;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-[#004AAD] mb-1">Customer Account Detail Sheet</p>
          <h1 className="text-2xl font-semibold text-slate-950 tracking-tight">
            Customer Accounts & Subscription CRM
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#004AAD] text-white hover:bg-[#003885] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Customer Account
          </button>
        </div>
      </div>

      {/* Swiss 4-Column CRM Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 divide-y lg:divide-y-0 divide-x divide-slate-200 bg-white">
        <div className="p-4">
          <div className="text-xs text-slate-500">Total CRM Accounts</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-950">
            {customers.length}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Active Paid Plans</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-[#004AAD]">
            {paidCount}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Active Free Plans</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-950">
            {freeCount}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Renewing ≤ 30 Days</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-[#B85D00]">
            {renewingCount}
          </div>
        </div>
      </div>

      {/* View Mode Switcher, Plan Tabs, Stage Filter & Search */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'table'
                  ? 'bg-white text-[#004AAD] shadow-xs'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('pipeline')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'pipeline'
                  ? 'bg-white text-[#004AAD] shadow-xs'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              CRM Pipeline
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200">
            {PLAN_FILTERS.map((plan) => {
              const count =
                plan === 'All'
                  ? customers.length
                  : customers.filter((c) => c.planType === plan).length;
              const active = planFilter === plan;
              return (
                <button
                  key={plan}
                  type="button"
                  onClick={() => setPlanFilter(plan)}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white text-[#004AAD] shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {plan === 'All'
                    ? 'All Plans'
                    : plan === 'None'
                    ? 'Prospects'
                    : `${plan} Plan`}
                  <span className="font-mono tabular-nums ml-1.5 text-slate-400">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {viewMode === 'table' && (
            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value as 'All' | CustomerStage)}
              aria-label="Filter by CRM stage"
              className="px-3 py-2 text-xs bg-white border border-slate-300 focus:border-[#004AAD] focus:outline-none"
            >
              <option value="All">All CRM Stages</option>
              {STAGES.map((stage) => (
                <option key={stage} value={stage}>
                  {stage}
                </option>
              ))}
            </select>
          )}
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search account, customer..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 focus:border-[#004AAD] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* View Content */}
      {loading ? (
        <TableSkeleton rows={6} />
      ) : filtered.length === 0 ? (
        <EmptySheetState
          title={
            customers.length === 0
              ? 'No customer accounts added yet'
              : 'No matching customer accounts'
          }
          description={
            customers.length === 0
              ? 'Track approached clients, assign generated account numbers, and monitor Free or Paid subscription start and renewal dates.'
              : 'Try a different plan filter, CRM stage, or search term.'
          }
          actionLabel="Add Customer Account"
          onAction={openCreate}
        />
      ) : viewMode === 'table' ? (
        <div className="border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4 whitespace-nowrap">Account No.</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Customer & Contact</th>
                <th className="py-2.5 px-4 whitespace-nowrap">CRM Stage</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Subscription Plan</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Date of Joining</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Renewal / End Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.map((acc) => {
                const rem = daysRemaining(acc.endDate);
                const isExpired = rem !== null && rem < 0;
                const isExpiringSoon = rem !== null && rem >= 0 && rem <= 30;
                return (
                  <tr
                    key={acc.id}
                    onClick={() => openEdit(acc)}
                    className="hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-4 font-mono text-xs font-medium text-[#004AAD] whitespace-nowrap">
                      {acc.accountNumber}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-950">{acc.customerName}</div>
                      <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                        <span>{acc.contactPerson}</span>
                        {acc.phone && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{acc.phone}</span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-semibold whitespace-nowrap">
                      <span
                        className={
                          acc.stage === 'Active'
                            ? 'text-emerald-700'
                            : acc.stage === 'Expiring Soon' || acc.stage === 'Churned'
                            ? 'text-[#B85D00]'
                            : 'text-slate-700'
                        }
                      >
                        {acc.stage}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="text-xs font-semibold text-slate-950">
                        <span
                          className={
                            acc.planType === 'Paid'
                              ? 'text-[#004AAD]'
                              : acc.planType === 'Free'
                              ? 'text-slate-800'
                              : 'text-slate-400 font-normal'
                          }
                        >
                          {acc.planType}
                        </span>
                        {acc.planName && (
                          <span className="text-slate-500 font-normal"> · {acc.planName}</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {acc.joiningDate || '—'}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-right tabular-nums whitespace-nowrap">
                      <div
                        className={
                          isExpired || isExpiringSoon
                            ? 'text-[#B85D00] font-semibold'
                            : 'text-slate-700'
                        }
                      >
                        {acc.endDate || '—'}
                      </div>
                      {rem !== null && (
                        <div
                          className={`text-[11px] font-sans mt-0.5 ${
                            isExpired || isExpiringSoon ? 'text-[#B85D00]' : 'text-slate-400'
                          }`}
                        >
                          {isExpired
                            ? `Expired ${Math.abs(rem)} days ago`
                            : `${rem} days remaining`}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        /* Interactive CRM Pipeline Kanban View */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 items-start">
          {STAGES.map((stage) => {
            const stageAccounts = filtered.filter((c) => c.stage === stage);
            const isOver = dragOverStage === stage;
            return (
              <div
                key={stage}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverStage(stage);
                }}
                onDragLeave={() => setDragOverStage((prev) => (prev === stage ? null : prev))}
                onDrop={() => {
                  setDragOverStage(null);
                  if (!draggedId) return;
                  const acc = customers.find((c) => c.id === draggedId);
                  setDraggedId(null);
                  if (acc) void moveCustomerStage(acc, stage);
                }}
                className={`border min-h-[380px] flex flex-col transition-colors ${
                  isOver
                    ? 'border-[#004AAD] bg-[#EBF2FC]/60'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className={`h-1 w-full ${STAGE_ACCENT[stage]}`} />
                <div className="px-3.5 py-3 border-b border-slate-200 bg-white flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-950">{stage}</span>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {stageAccounts.length}
                  </span>
                </div>
                <div className="p-3 space-y-2.5 flex-1">
                  {stageAccounts.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">Drop account</div>
                  ) : (
                    stageAccounts.map((acc) => {
                      const rem = daysRemaining(acc.endDate);
                      const next = nextStage(acc.stage);
                      return (
                        <div
                          key={acc.id}
                          draggable
                          onDragStart={() => setDraggedId(acc.id)}
                          onDragEnd={() => {
                            setDraggedId(null);
                            setDragOverStage(null);
                          }}
                          onClick={() => openEdit(acc)}
                          className="border border-slate-200 bg-white p-3.5 cursor-grab active:cursor-grabbing hover:border-[#004AAD] transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-mono text-[#004AAD] font-medium">
                              {acc.accountNumber}
                            </span>
                            <span
                              className={
                                acc.planType === 'Paid'
                                  ? 'font-semibold text-[#004AAD]'
                                  : 'text-slate-500'
                              }
                            >
                              {acc.planType}
                            </span>
                          </div>
                          <div className="mt-1.5 text-sm font-semibold text-slate-950">
                            {acc.customerName}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500">{acc.contactPerson}</div>
                          {acc.endDate && (
                            <div
                              className={`mt-2.5 pt-2 border-t border-slate-100 font-mono text-[11px] tabular-nums ${
                                rem !== null && rem <= 30
                                  ? 'text-[#B85D00] font-semibold'
                                  : 'text-slate-500'
                              }`}
                            >
                              Ends {acc.endDate}
                              {rem !== null && rem <= 30 ? ` (${rem}d)` : ''}
                            </div>
                          )}
                          {next && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void moveCustomerStage(acc, next);
                              }}
                              className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-[#004AAD] hover:underline cursor-pointer"
                            >
                              Move to {next}
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* SlideOver Create / Edit */}
      <SlideOver
        open={drawerOpen}
        title={editing ? editing.customerName : 'New Customer Account'}
        subtitle={
          editing
            ? `Account ${editing.accountNumber} · ${editing.stage}`
            : 'Track approached customers, subscription tier, and renewal dates.'
        }
        onClose={() => setDrawerOpen(false)}
        footer={
          <div className="w-full flex items-center justify-between gap-3">
            <div>
              {editing && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(editing.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#B85D00] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Account
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="customer-form"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium bg-[#004AAD] text-white hover:bg-[#003885] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving...' : editing ? 'Save Account' : 'Create Account'}
              </button>
            </div>
          </div>
        }
      >
        <form id="customer-form" onSubmit={handleSave} className="space-y-5">
          {confirmDeleteId && (
            <ConfirmInline
              message="Permanently delete this customer account record?"
              onCancel={() => setConfirmDeleteId(null)}
              onConfirm={() => handleDelete(confirmDeleteId)}
            />
          )}

          {errorMsg && (
            <div className="border border-[#FE9A00] bg-[#FFF7E6] px-4 py-3 text-xs text-[#92400E]">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Account Number" required>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.customer.accountNumber}
                value={form.accountNumber}
                onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
                className={`${inputClass} font-mono`}
                placeholder="CNS-AEG-2026-001"
              />
            </Field>
            <Field label="CRM Stage" required>
              <select
                value={form.stage}
                onChange={(e) => setForm({ ...form, stage: e.target.value as CustomerStage })}
                className={selectClass}
              >
                {STAGES.map((stage) => (
                  <option key={stage} value={stage}>
                    {stage}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Customer / Organization Name" required>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.customer.customerName}
              value={form.customerName}
              onChange={(e) => setForm({ ...form, customerName: e.target.value })}
              className={inputClass}
              placeholder="e.g. Sahyadri Diagnostics & Hospital"
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Contact Person" required>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.customer.contactPerson}
                value={form.contactPerson}
                onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                className={inputClass}
                placeholder="Primary stakeholder name"
              />
            </Field>
            <Field label="Phone Number">
              <input
                type="tel"
                maxLength={FIELD_LIMITS.customer.phone}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className={`${inputClass} font-mono`}
                placeholder="10-digit mobile number"
              />
            </Field>
          </div>

          <Field label="Email Address">
            <input
              type="email"
              maxLength={FIELD_LIMITS.customer.email}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className={inputClass}
              placeholder="client@company.com"
            />
          </Field>

          <div className="pt-4 border-t border-slate-200 space-y-4">
            <h3 className="text-xs font-semibold text-slate-950">Subscription Plan & Renewals</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Plan Subscription" required>
                <select
                  value={form.planType}
                  onChange={(e) => {
                    const plan = e.target.value as PlanType;
                    const join = form.joiningDate || (plan !== 'None' ? getTodayISO() : '');
                    const end =
                      form.endDate ||
                      (plan === 'Free'
                        ? addDaysISO(join, 30)
                        : plan === 'Paid'
                        ? addDaysISO(join, 365)
                        : '');
                    setForm({
                      ...form,
                      planType: plan,
                      stage:
                        plan !== 'None' && form.stage === 'Approached' ? 'Active' : form.stage,
                      joiningDate: join,
                      endDate: end,
                    });
                  }}
                  className={selectClass}
                >
                  <option value="None">Not Subscribed (Prospect)</option>
                  <option value="Free">Free Plan</option>
                  <option value="Paid">Paid Plan</option>
                </select>
              </Field>
              <Field label="Plan Package Name">
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.customer.planName}
                  value={form.planName}
                  onChange={(e) => setForm({ ...form, planName: e.target.value })}
                  className={inputClass}
                  placeholder="e.g. AEGIS AMC Annual"
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Date of Joining" required={form.planType !== 'None'}>
                <input
                  type="date"
                  value={form.joiningDate}
                  onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                  className={`${inputClass} font-mono`}
                />
              </Field>
              <Field label="Plan End / Renewal Date" required={form.planType !== 'None'}>
                <input
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className={`${inputClass} font-mono`}
                />
              </Field>
            </div>

            {form.planType !== 'None' && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500">Quick term from joining date:</span>
                <button
                  type="button"
                  onClick={() => {
                    const join = form.joiningDate || getTodayISO();
                    setForm({ ...form, joiningDate: join, endDate: addDaysISO(join, 30) });
                  }}
                  className="px-2.5 py-1 border border-slate-300 bg-white text-slate-700 hover:border-[#004AAD] hover:text-[#004AAD] cursor-pointer"
                >
                  +30 Days
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const join = form.joiningDate || getTodayISO();
                    setForm({ ...form, joiningDate: join, endDate: addDaysISO(join, 90) });
                  }}
                  className="px-2.5 py-1 border border-slate-300 bg-white text-slate-700 hover:border-[#004AAD] hover:text-[#004AAD] cursor-pointer"
                >
                  +90 Days
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const join = form.joiningDate || getTodayISO();
                    setForm({ ...form, joiningDate: join, endDate: addDaysISO(join, 365) });
                  }}
                  className="px-2.5 py-1 border border-slate-300 bg-white text-slate-700 hover:border-[#004AAD] hover:text-[#004AAD] cursor-pointer"
                >
                  +1 Year
                </button>
                {editing && form.endDate && (
                  <button
                    type="button"
                    onClick={() => {
                      const base = form.endDate || getTodayISO();
                      setForm({
                        ...form,
                        stage: 'Active',
                        endDate: addDaysISO(base, 365),
                      });
                    }}
                    className="px-2.5 py-1 bg-[#EBF2FC] text-[#004AAD] font-medium hover:bg-[#dbe8fa] cursor-pointer"
                  >
                    Renew +1 Year
                  </button>
                )}
              </div>
            )}
          </div>

          <Field label="Account Notes & SLA Scope">
            <textarea
              rows={3}
              maxLength={FIELD_LIMITS.customer.notes}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className={inputClass}
              placeholder="Hardware inventory, site locations, follow-up notes..."
            />
          </Field>
        </form>
      </SlideOver>
    </div>
  );
}
