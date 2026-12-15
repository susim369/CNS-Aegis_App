import React, { useMemo, useState } from 'react';
import { ArrowRight, Plus, Search } from 'lucide-react';
import { getTodayISO } from '../data/lisaContacts';
import {
  reopenAssignment,
  reopenTicket,
  updateAssignment,
  updateTicket,
} from '../lib/aegisStore';
import {
  FIELD_LIMITS,
  type AssignmentRecord,
  type AssignmentStatus,
  type NavSection,
  type TicketRecord,
  type TicketStatus,
} from '../types/aegis';
import { Field, inputClass, SlideOver } from './SwissPrimitives';

interface KanbanViewProps {
  tickets: TicketRecord[];
  assignments: AssignmentRecord[];
  loading: boolean;
  onNavigateAndCreate: (section: NavSection) => void;
}

const TICKET_COLUMNS: Array<{ status: TicketStatus; label: string; accent: string }> = [
  { status: 'Open', label: 'Open', accent: 'bg-[#FE9A00]' },
  { status: 'In Progress', label: 'In Progress', accent: 'bg-[#004AAD]' },
  { status: 'Resolved', label: 'Resolved', accent: 'bg-emerald-600' },
  { status: 'Closed', label: 'Closed (RAC)', accent: 'bg-slate-600' },
];

const ASSIGNMENT_COLUMNS: Array<{ status: AssignmentStatus; label: string; accent: string }> = [
  { status: 'Pending', label: 'Pending', accent: 'bg-slate-400' },
  { status: 'In Progress', label: 'In Progress', accent: 'bg-[#004AAD]' },
  { status: 'Blocked', label: 'Blocked', accent: 'bg-[#FE9A00]' },
  { status: 'Completed', label: 'Completed', accent: 'bg-emerald-600' },
];

export function KanbanView({
  tickets,
  assignments,
  loading,
  onNavigateAndCreate,
}: KanbanViewProps) {
  const [boardMode, setBoardMode] = useState<'tickets' | 'assignments'>('tickets');
  const [search, setSearch] = useState('');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Modal state for recording RAC when moving an IT ticket into Closed
  const [closingTicket, setClosingTicket] = useState<TicketRecord | null>(null);
  const [racDraft, setRacDraft] = useState('');
  const [racError, setRacError] = useState('');

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tickets;
    return tickets.filter(
      (t) =>
        t.docketNumber.toLowerCase().includes(q) ||
        (t.ticketOwnerName || '').toLowerCase().includes(q) ||
        t.clientName.toLowerCase().includes(q) ||
        t.primaryEngineer.toLowerCase().includes(q) ||
        t.issueDescription.toLowerCase().includes(q)
    );
  }, [tickets, search]);

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return assignments;
    return assignments.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.assigneeName.toLowerCase().includes(q) ||
        a.clientName.toLowerCase().includes(q)
    );
  }, [assignments, search]);

  const moveTicketTo = async (ticket: TicketRecord, target: TicketStatus) => {
    if (ticket.status === target) return;

    if (target === 'Closed' && !ticket.rca.trim()) {
      setClosingTicket(ticket);
      setRacDraft(ticket.rca || '');
      setRacError('');
      return;
    }

    setBusyId(ticket.id);
    try {
      if (ticket.status === 'Closed') {
        await reopenTicket(ticket.id);
        if (target !== 'In Progress') {
          await updateTicket(ticket.id, {
            docketNumber: ticket.docketNumber,
            generatedDate: ticket.generatedDate,
            ticketOwnerName: ticket.ticketOwnerName || '',
            clientName: ticket.clientName,
            issueDescription: ticket.issueDescription,
            primaryContact: ticket.primaryContact,
            primaryEngineer: ticket.primaryEngineer,
            priority: ticket.priority,
            status: target,
            rca: ticket.rca,
            closedDate: '',
          });
        }
      } else {
        await updateTicket(ticket.id, {
          docketNumber: ticket.docketNumber,
          generatedDate: ticket.generatedDate,
          ticketOwnerName: ticket.ticketOwnerName || '',
          clientName: ticket.clientName,
          issueDescription: ticket.issueDescription,
          primaryContact: ticket.primaryContact,
          primaryEngineer: ticket.primaryEngineer,
          priority: ticket.priority,
          status: target,
          rca: ticket.rca,
          closedDate: target === 'Closed' ? ticket.closedDate || getTodayISO() : ticket.closedDate,
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const confirmCloseWithRac = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closingTicket) return;
    if (!racDraft.trim()) {
      setRacError('Please enter the RAC (Root Cause Analysis) before closing.');
      return;
    }
    setBusyId(closingTicket.id);
    try {
      await updateTicket(closingTicket.id, {
        docketNumber: closingTicket.docketNumber,
        generatedDate: closingTicket.generatedDate,
        ticketOwnerName: closingTicket.ticketOwnerName || '',
        clientName: closingTicket.clientName,
        issueDescription: closingTicket.issueDescription,
        primaryContact: closingTicket.primaryContact,
        primaryEngineer: closingTicket.primaryEngineer,
        priority: closingTicket.priority,
        status: 'Closed',
        rca: racDraft.trim(),
        closedDate: getTodayISO(),
      });
      setClosingTicket(null);
    } finally {
      setBusyId(null);
    }
  };

  const moveAssignmentTo = async (task: AssignmentRecord, target: AssignmentStatus) => {
    if (task.status === target) return;
    setBusyId(task.id);
    try {
      if (task.status === 'Completed') {
        await reopenAssignment(task.id);
        if (target !== 'In Progress') {
          await updateAssignment(task.id, {
            assignmentDate: task.assignmentDate,
            title: task.title,
            assigneeName: task.assigneeName,
            clientName: task.clientName,
            priority: task.priority,
            status: target,
            notes: task.notes,
          });
        }
      } else {
        await updateAssignment(task.id, {
          assignmentDate: task.assignmentDate,
          title: task.title,
          assigneeName: task.assigneeName,
          clientName: task.clientName,
          priority: task.priority,
          status: target,
          notes: task.notes,
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDropTicket = (target: TicketStatus) => {
    setDragOverCol(null);
    if (!draggedId) return;
    const found = tickets.find((t) => t.id === draggedId);
    setDraggedId(null);
    if (found) void moveTicketTo(found, target);
  };

  const handleDropAssignment = (target: AssignmentStatus) => {
    setDragOverCol(null);
    if (!draggedId) return;
    const found = assignments.find((a) => a.id === draggedId);
    setDraggedId(null);
    if (found) void moveAssignmentTo(found, target);
  };

  const nextTicketStage = (status: TicketStatus): TicketStatus | null => {
    if (status === 'Open') return 'In Progress';
    if (status === 'In Progress') return 'Resolved';
    if (status === 'Resolved') return 'Closed';
    return null;
  };

  const nextAssignmentStage = (status: AssignmentStatus): AssignmentStatus | null => {
    if (status === 'Pending') return 'In Progress';
    if (status === 'In Progress') return 'Completed';
    if (status === 'Blocked') return 'In Progress';
    return null;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-[#004AAD] mb-1">Visual Workflow Board</p>
          <h1 className="text-2xl font-semibold text-slate-950 tracking-tight">
            Operations Kanban Board
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() =>
              onNavigateAndCreate(boardMode === 'tickets' ? 'tickets' : 'assignments')
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#004AAD] text-white hover:bg-[#003885] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {boardMode === 'tickets' ? 'New IT Ticket' : 'New Assignment'}
          </button>
        </div>
      </div>

      {/* Board Mode Switcher & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 self-start">
          <button
            type="button"
            onClick={() => setBoardMode('tickets')}
            className={`px-4 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              boardMode === 'tickets'
                ? 'bg-white text-[#004AAD] shadow-xs'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            IT Tickets Pipeline{' '}
            <span className="font-mono tabular-nums ml-1 text-slate-400">{tickets.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setBoardMode('assignments')}
            className={`px-4 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              boardMode === 'assignments'
                ? 'bg-white text-[#004AAD] shadow-xs'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            Daily Assignments{' '}
            <span className="font-mono tabular-nums ml-1 text-slate-400">
              {assignments.length}
            </span>
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              boardMode === 'tickets'
                ? 'Filter dockets, clients, engineers...'
                : 'Filter tasks, assignees, sites...'
            }
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 focus:border-[#004AAD] focus:outline-none"
          />
        </div>
      </div>

      <p className="text-xs text-slate-500">
        Drag cards across columns or use the stage action on each card to update status in real
        time. Closing an IT ticket automatically prompts for RAC documentation.
      </p>

      {/* Kanban Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((col) => (
            <div key={col} className="border border-slate-200 bg-slate-50 p-4 h-72 animate-pulse" />
          ))}
        </div>
      ) : boardMode === 'tickets' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {TICKET_COLUMNS.map((col) => {
            const colTickets = filteredTickets.filter((t) => t.status === col.status);
            const isTarget = dragOverCol === col.status;
            return (
              <div
                key={col.status}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverCol(col.status);
                }}
                onDragLeave={() => setDragOverCol((prev) => (prev === col.status ? null : prev))}
                onDrop={() => handleDropTicket(col.status)}
                className={`border transition-colors min-h-[420px] flex flex-col ${
                  isTarget
                    ? 'border-[#004AAD] bg-[#EBF2FC]/60'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className={`h-1 w-full ${col.accent}`} />
                <div className="px-4 py-3 border-b border-slate-200 bg-white flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-950">{col.label}</span>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {colTickets.length}
                  </span>
                </div>

                <div className="p-3 space-y-3 flex-1">
                  {colTickets.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">
                      Drop ticket here
                    </div>
                  ) : (
                    colTickets.map((ticket) => {
                      const next = nextTicketStage(ticket.status);
                      return (
                        <div
                          key={ticket.id}
                          draggable
                          onDragStart={() => setDraggedId(ticket.id)}
                          onDragEnd={() => {
                            setDraggedId(null);
                            setDragOverCol(null);
                          }}
                          className={`border border-slate-200 bg-white p-4 cursor-grab active:cursor-grabbing hover:border-[#004AAD] transition-colors ${
                            busyId === ticket.id ? 'opacity-50' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono font-medium text-[#004AAD]">
                              {ticket.docketNumber}
                            </span>
                            <span
                              className={`font-medium ${
                                ticket.priority === 'Critical' || ticket.priority === 'High'
                                  ? 'text-[#B85D00]'
                                  : 'text-slate-500'
                              }`}
                            >
                              {ticket.priority}
                            </span>
                          </div>

                          <div className="mt-2 text-sm font-semibold text-slate-950">
                            {ticket.clientName}
                          </div>
                          <p className="mt-1 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                            {ticket.issueDescription}
                          </p>

                          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                            <span className="text-slate-700 font-medium truncate">
                              {ticket.primaryEngineer}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                              {ticket.generatedDate}
                            </span>
                          </div>
                          {ticket.ticketOwnerName && (
                            <div className="mt-1 text-[11px] text-slate-500 truncate">
                              Owner: <span className="text-slate-700 font-medium">{ticket.ticketOwnerName}</span>
                            </div>
                          )}

                          {ticket.rca && (
                            <p className="mt-2 text-[11px] text-slate-500 line-clamp-1">
                              RAC: {ticket.rca}
                            </p>
                          )}

                          <div className="mt-3 flex items-center justify-between gap-2">
                            {next ? (
                              <button
                                type="button"
                                disabled={busyId === ticket.id}
                                onClick={() => void moveTicketTo(ticket, next)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-[#004AAD] hover:underline cursor-pointer"
                              >
                                Move to {next}
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busyId === ticket.id}
                                onClick={() => void moveTicketTo(ticket, 'In Progress')}
                                className="text-xs font-medium text-[#B85D00] hover:underline cursor-pointer"
                              >
                                Reopen Ticket
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {ASSIGNMENT_COLUMNS.map((col) => {
            const colTasks = filteredAssignments.filter((a) => a.status === col.status);
            const isTarget = dragOverCol === col.status;
            return (
              <div
                key={col.status}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverCol(col.status);
                }}
                onDragLeave={() => setDragOverCol((prev) => (prev === col.status ? null : prev))}
                onDrop={() => handleDropAssignment(col.status)}
                className={`border transition-colors min-h-[420px] flex flex-col ${
                  isTarget
                    ? 'border-[#004AAD] bg-[#EBF2FC]/60'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className={`h-1 w-full ${col.accent}`} />
                <div className="px-4 py-3 border-b border-slate-200 bg-white flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-950">{col.label}</span>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {colTasks.length}
                  </span>
                </div>

                <div className="p-3 space-y-3 flex-1">
                  {colTasks.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">
                      Drop task here
                    </div>
                  ) : (
                    colTasks.map((task) => {
                      const next = nextAssignmentStage(task.status);
                      return (
                        <div
                          key={task.id}
                          draggable
                          onDragStart={() => setDraggedId(task.id)}
                          onDragEnd={() => {
                            setDraggedId(null);
                            setDragOverCol(null);
                          }}
                          className={`border border-slate-200 bg-white p-4 cursor-grab active:cursor-grabbing hover:border-[#004AAD] transition-colors ${
                            busyId === task.id ? 'opacity-50' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono text-slate-500 tabular-nums">
                              {task.assignmentDate}
                            </span>
                            <span
                              className={`font-medium ${
                                task.priority === 'Urgent' || task.priority === 'High'
                                  ? 'text-[#B85D00]'
                                  : 'text-slate-500'
                              }`}
                            >
                              {task.priority}
                            </span>
                          </div>

                          <div className="mt-2 text-sm font-semibold text-slate-950">
                            {task.title}
                          </div>
                          {task.notes && (
                            <p className="mt-1 text-xs text-slate-600 line-clamp-2">{task.notes}</p>
                          )}

                          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                            <span className="text-slate-800 font-medium truncate">
                              {task.assigneeName}
                            </span>
                            <span className="text-slate-400 truncate">
                              {task.clientName || 'Internal'}
                            </span>
                          </div>

                          <div className="mt-3">
                            {next ? (
                              <button
                                type="button"
                                disabled={busyId === task.id}
                                onClick={() => void moveAssignmentTo(task, next)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-[#004AAD] hover:underline cursor-pointer"
                              >
                                Move to {next}
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busyId === task.id}
                                onClick={() => void moveAssignmentTo(task, 'In Progress')}
                                className="text-xs font-medium text-[#B85D00] hover:underline cursor-pointer"
                              >
                                Reopen Task
                              </button>
                            )}
                          </div>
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

      {/* RAC Closure SlideOver when dragging an IT ticket into Closed */}
      <SlideOver
        open={Boolean(closingTicket)}
        title={closingTicket ? `Close Ticket ${closingTicket.docketNumber}` : 'Close Ticket'}
        subtitle={closingTicket ? `${closingTicket.clientName} · ${closingTicket.primaryEngineer}` : ''}
        onClose={() => setClosingTicket(null)}
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setClosingTicket(null)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="kanban-rac-form"
              disabled={busyId !== null}
              className="px-4 py-2 text-xs font-medium bg-[#004AAD] text-white hover:bg-[#003885] disabled:opacity-60 cursor-pointer"
            >
              Record RAC & Close
            </button>
          </div>
        }
      >
        <form id="kanban-rac-form" onSubmit={confirmCloseWithRac} className="space-y-4">
          {racError && (
            <div className="border border-[#FE9A00] bg-[#FFF7E6] px-4 py-3 text-xs text-[#92400E]">
              {racError}
            </div>
          )}
          {closingTicket && (
            <div className="border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-1">
              <div className="font-semibold text-slate-950">Reported Issue</div>
              <p className="leading-relaxed">{closingTicket.issueDescription}</p>
            </div>
          )}
          <Field label="RAC (Root Cause Analysis)" required>
            <textarea
              rows={5}
              required
              maxLength={FIELD_LIMITS.ticket.rca}
              value={racDraft}
              onChange={(e) => setRacDraft(e.target.value)}
              className={inputClass}
              placeholder="Document confirmed root cause, parts replaced, and verification test..."
            />
          </Field>
        </form>
      </SlideOver>
    </div>
  );
}
