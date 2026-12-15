import React, { useMemo, useState } from 'react';
import { Check, Download, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { exportRowsToCsv, getTodayISO } from '../data/lisaContacts';
import {
  createAssignment,
  deleteAssignment,
  reopenAssignment,
  updateAssignment,
  type AssignmentPayload,
} from '../lib/aegisStore';
import {
  FIELD_LIMITS,
  type AssignmentPriority,
  type AssignmentRecord,
  type AssignmentStatus,
  type ContactRecord,
  type CustomerAccountRecord,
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

interface AssignmentsViewProps {
  uid: string;
  assignments: AssignmentRecord[];
  contacts: ContactRecord[];
  customers: CustomerAccountRecord[];
  loading: boolean;
  createTrigger: number;
}

const STATUSES: Array<'All' | AssignmentStatus> = [
  'All',
  'Pending',
  'In Progress',
  'Completed',
  'Blocked',
];

function emptyAssignmentForm(): AssignmentPayload {
  return {
    assignmentDate: getTodayISO(),
    title: '',
    assigneeName: '',
    clientName: '',
    priority: 'Medium',
    status: 'Pending',
    notes: '',
  };
}

export function AssignmentsView({
  uid,
  assignments,
  contacts,
  customers,
  loading,
  createTrigger,
}: AssignmentsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | AssignmentStatus>('All');
  const [dateFilter, setDateFilter] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<AssignmentRecord | null>(null);
  const [form, setForm] = useState<AssignmentPayload>(emptyAssignmentForm);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  React.useEffect(() => {
    if (createTrigger > 0) {
      setEditing(null);
      setForm(emptyAssignmentForm());
      setErrorMsg('');
      setConfirmDeleteId(null);
      setDrawerOpen(true);
    }
  }, [createTrigger]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assignments.filter((a) => {
      if (statusFilter !== 'All' && a.status !== statusFilter) return false;
      if (dateFilter && a.assignmentDate !== dateFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.assigneeName.toLowerCase().includes(q) ||
        a.clientName.toLowerCase().includes(q) ||
        a.notes.toLowerCase().includes(q)
      );
    });
  }, [assignments, search, statusFilter, dateFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyAssignmentForm());
    setErrorMsg('');
    setConfirmDeleteId(null);
    setDrawerOpen(true);
  };

  const openEdit = (task: AssignmentRecord) => {
    setEditing(task);
    setForm({
      assignmentDate: task.assignmentDate,
      title: task.title,
      assigneeName: task.assigneeName,
      clientName: task.clientName,
      priority: task.priority,
      status: task.status,
      notes: task.notes,
    });
    setErrorMsg('');
    setConfirmDeleteId(null);
    setDrawerOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!form.title.trim() || !form.assigneeName.trim() || !form.assignmentDate) {
      setErrorMsg('Date, assignment title, and team member are required.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await updateAssignment(editing.id, form);
      } else {
        await createAssignment(uid, form);
      }
      setDrawerOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save assignment.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickComplete = async (e: React.MouseEvent, task: AssignmentRecord) => {
    e.stopPropagation();
    if (task.status === 'Completed') {
      await reopenAssignment(task.id);
    } else {
      await updateAssignment(task.id, {
        assignmentDate: task.assignmentDate,
        title: task.title,
        assigneeName: task.assigneeName,
        clientName: task.clientName,
        priority: task.priority,
        status: 'Completed',
        notes: task.notes,
      });
    }
  };

  const handleReopen = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await reopenAssignment(editing.id);
      setDrawerOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setSaving(true);
    try {
      await deleteAssignment(id);
      setDrawerOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    exportRowsToCsv(
      `cns-aegis-daily-assignments-${getTodayISO()}.csv`,
      ['Date', 'Assignment', 'Assignee', 'Client / Site', 'Priority', 'Status', 'Notes'],
      filtered.map((a) => [
        a.assignmentDate,
        a.title,
        a.assigneeName,
        a.clientName,
        a.priority,
        a.status,
        a.notes,
      ])
    );
  };

  const isCompletedLocked = editing?.status === 'Completed';

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-[#004AAD] mb-1">Daily Assignment Sheet</p>
          <h1 className="text-2xl font-semibold text-slate-950 tracking-tight">
            Team Daily Assignments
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
            Assign Task
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200">
          {STATUSES.map((status) => {
            const count =
              status === 'All'
                ? assignments.length
                : assignments.filter((a) => a.status === status).length;
            const active = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white text-[#004AAD] shadow-xs'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {status}{' '}
                <span className="font-mono tabular-nums ml-1 text-slate-400">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="Filter by assignment date"
              className="px-3 py-2 text-xs font-mono bg-white border border-slate-300 focus:border-[#004AAD] focus:outline-none"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="text-xs text-[#004AAD] hover:underline cursor-pointer whitespace-nowrap"
              >
                Clear date
              </button>
            )}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search task, assignee, client..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 focus:border-[#004AAD] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <TableSkeleton rows={6} />
      ) : filtered.length === 0 ? (
        <EmptySheetState
          title={
            assignments.length === 0
              ? 'No daily assignments scheduled'
              : 'No matching assignments'
          }
          description={
            assignments.length === 0
              ? 'Assign site visits, maintenance checks, and follow-up tasks to your engineers and track completion status.'
              : 'Try clearing the date filter or selecting another status tab.'
          }
          actionLabel="Assign First Task"
          onAction={openCreate}
        />
      ) : (
        <div className="border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4 w-10">Done</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Date</th>
                <th className="py-2.5 px-4">Assignment & Notes</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Team Member</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Client / Site</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Status & Priority</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.map((task) => {
                const done = task.status === 'Completed';
                return (
                  <tr
                    key={task.id}
                    onClick={() => openEdit(task)}
                    className="hover:bg-slate-50 transition-colors cursor-pointer align-top"
                  >
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={(e) => handleQuickComplete(e, task)}
                        aria-label={done ? 'Reopen assignment' : 'Mark assignment completed'}
                        className={`w-5 h-5 border flex items-center justify-center transition-colors cursor-pointer ${
                          done
                            ? 'bg-[#004AAD] border-[#004AAD] text-white'
                            : 'border-slate-300 bg-white hover:border-[#004AAD]'
                        }`}
                      >
                        {done && <Check className="w-3.5 h-3.5" />}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {task.assignmentDate}
                    </td>
                    <td className="py-3.5 px-4 max-w-md">
                      <div
                        className={`font-medium ${
                          done ? 'line-through text-slate-400' : 'text-slate-950'
                        }`}
                      >
                        {task.title}
                      </div>
                      {task.notes && (
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{task.notes}</p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-800 whitespace-nowrap">
                      {task.assigneeName}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">
                      {task.clientName || 'Internal'}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap text-xs">
                      <div
                        className={`font-medium ${
                          done
                            ? 'text-emerald-700'
                            : task.status === 'Blocked' || task.priority === 'Urgent'
                            ? 'text-[#B85D00]'
                            : 'text-[#004AAD]'
                        }`}
                      >
                        {task.status}
                      </div>
                      <div className="text-slate-500 mt-0.5">{task.priority}</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* SlideOver Create / Edit */}
      <SlideOver
        open={drawerOpen}
        title={editing ? 'Assignment Details' : 'New Daily Assignment'}
        subtitle={
          editing
            ? `Scheduled for ${editing.assignmentDate} · ${editing.assigneeName}`
            : 'Assign work to an engineer or team member.'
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
                  Delete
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
              {isCompletedLocked ? (
                <button
                  type="button"
                  onClick={handleReopen}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#FE9A00] text-slate-950 hover:bg-[#E08700] disabled:opacity-60 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {saving ? 'Reopening...' : 'Reopen Task'}
                </button>
              ) : (
                <button
                  type="submit"
                  form="assignment-form"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-medium bg-[#004AAD] text-white hover:bg-[#003885] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : editing ? 'Save Assignment' : 'Create Assignment'}
                </button>
              )}
            </div>
          </div>
        }
      >
        <form id="assignment-form" onSubmit={handleSave} className="space-y-5">
          {confirmDeleteId && (
            <ConfirmInline
              message="Delete this daily assignment?"
              onCancel={() => setConfirmDeleteId(null)}
              onConfirm={() => handleDelete(confirmDeleteId)}
            />
          )}
          {errorMsg && (
            <div className="border border-[#FE9A00] bg-[#FFF7E6] px-4 py-3 text-xs text-[#92400E]">
              {errorMsg}
            </div>
          )}
          {isCompletedLocked && (
            <div className="border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
              This assignment is marked Completed. Click <strong>Reopen Task</strong> below to edit
              its details.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Assignment Date" required>
              <input
                type="date"
                required
                disabled={isCompletedLocked}
                value={form.assignmentDate}
                onChange={(e) => setForm({ ...form, assignmentDate: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </Field>
            <Field label="Assigned Team Member" required>
              <input
                type="text"
                required
                disabled={isCompletedLocked}
                list="assignment-members-list"
                maxLength={FIELD_LIMITS.assignment.assigneeName}
                value={form.assigneeName}
                onChange={(e) => setForm({ ...form, assigneeName: e.target.value })}
                className={inputClass}
                placeholder="e.g. Islam, Sachin, Soyog"
              />
              <datalist id="assignment-members-list">
                {contacts.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </Field>
          </div>

          <Field label="Task / Assignment Title" required>
            <input
              type="text"
              required
              disabled={isCompletedLocked}
              maxLength={FIELD_LIMITS.assignment.title}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className={inputClass}
              placeholder="e.g. On-site CCTV NVR check and cable termination"
            />
          </Field>

          <Field label="Client / Site Location">
            <input
              type="text"
              disabled={isCompletedLocked}
              list="assignment-clients-list"
              maxLength={FIELD_LIMITS.assignment.clientName}
              value={form.clientName}
              onChange={(e) => setForm({ ...form, clientName: e.target.value })}
              className={inputClass}
              placeholder="Optional client or branch name"
            />
            <datalist id="assignment-clients-list">
              {customers.map((c) => (
                <option key={c.id} value={c.customerName} />
              ))}
            </datalist>
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Priority" required>
              <select
                disabled={isCompletedLocked}
                value={form.priority}
                onChange={(e) =>
                  setForm({ ...form, priority: e.target.value as AssignmentPriority })
                }
                className={selectClass}
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </Field>
            <Field label="Status" required>
              <select
                disabled={isCompletedLocked}
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as AssignmentStatus })
                }
                className={selectClass}
              >
                <option value="Pending">Pending</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
                <option value="Blocked">Blocked</option>
              </select>
            </Field>
          </div>

          <Field label="Execution Notes & Handoff">
            <textarea
              rows={4}
              disabled={isCompletedLocked}
              maxLength={FIELD_LIMITS.assignment.notes}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className={inputClass}
              placeholder="Required tools, contact escalation notes, or deliverable checklist..."
            />
          </Field>
        </form>
      </SlideOver>
    </div>
  );
}
