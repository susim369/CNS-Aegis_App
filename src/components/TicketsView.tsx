import React, { useMemo, useState } from 'react';
import {
  Download,
  Kanban,
  LayoutGrid,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Table2,
  Trash2,
} from 'lucide-react';
import { exportRowsToCsv, getTodayISO } from '../data/lisaContacts';
import {
  createTicket,
  deleteTicket,
  generateDocketNumber,
  reopenTicket,
  updateTicket,
  type TicketPayload,
} from '../lib/aegisStore';
import {
  FIELD_LIMITS,
  type ContactRecord,
  type CustomerAccountRecord,
  type NavSection,
  type TicketPriority,
  type TicketRecord,
  type TicketStatus,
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

interface TicketsViewProps {
  uid: string;
  currentUserName: string;
  tickets: TicketRecord[];
  contacts: ContactRecord[];
  customers: CustomerAccountRecord[];
  loading: boolean;
  createTrigger: number;
  onNavigate?: (section: NavSection) => void;
}

const STATUSES: Array<'All' | TicketStatus> = ['All', 'Open', 'In Progress', 'Resolved', 'Closed'];
const QUEUE_GROUPS: TicketStatus[] = ['Open', 'In Progress', 'Resolved', 'Closed'];
const PRIORITIES: TicketPriority[] = ['Low', 'Medium', 'High', 'Critical'];

function emptyTicketForm(ticketCount: number, defaultOwnerName: string): TicketPayload {
  return {
    docketNumber: generateDocketNumber(ticketCount),
    generatedDate: getTodayISO(),
    ticketOwnerName: defaultOwnerName,
    clientName: '',
    issueDescription: '',
    primaryContact: '',
    primaryEngineer: '',
    priority: 'Medium',
    status: 'Open',
    rca: '',
    closedDate: '',
  };
}

function slaColorBlock(ticket: TicketRecord): { bg: string; text: string; label: string } {
  if (ticket.status === 'Closed' || ticket.status === 'Resolved') {
    return { bg: 'bg-emerald-700', text: 'text-white', label: 'Under SLA / Resolved' };
  }
  if (ticket.priority === 'Critical') {
    return { bg: 'bg-red-700', text: 'text-white', label: 'Critical / Escalated' };
  }
  if (ticket.priority === 'High') {
    return { bg: 'bg-[#FE9A00]', text: 'text-slate-950', label: 'High Priority SLA' };
  }
  return { bg: 'bg-[#004AAD]', text: 'text-white', label: 'Standard SLA' };
}

export function TicketsView({
  uid,
  currentUserName,
  tickets,
  contacts,
  customers,
  loading,
  createTrigger,
  onNavigate,
}: TicketsViewProps) {
  const [viewMode, setViewMode] = useState<'table' | 'queue'>('table');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | TicketStatus>('All');
  const [engineerFilter, setEngineerFilter] = useState('All');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<TicketRecord | null>(null);
  const [form, setForm] = useState<TicketPayload>(() =>
    emptyTicketForm(tickets.length, currentUserName)
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  React.useEffect(() => {
    if (createTrigger > 0) {
      setEditing(null);
      setForm(emptyTicketForm(tickets.length, currentUserName));
      setErrorMsg('');
      setConfirmDeleteId(null);
      setDrawerOpen(true);
    }
  }, [createTrigger, currentUserName]);

  const engineersInTickets = useMemo(() => {
    return Array.from(
      new Set(tickets.map((t) => t.primaryEngineer.trim()).filter(Boolean))
    ).sort();
  }, [tickets]);

  const ownerSuggestions = useMemo(() => {
    const names = new Set<string>();
    if (currentUserName.trim()) names.add(currentUserName.trim());
    for (const c of contacts) {
      if (c.name.trim()) names.add(c.name.trim());
    }
    for (const t of tickets) {
      if (t.ticketOwnerName?.trim()) names.add(t.ticketOwnerName.trim());
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [currentUserName, contacts, tickets]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== 'All' && t.status !== statusFilter) return false;
      if (engineerFilter !== 'All' && t.primaryEngineer !== engineerFilter) return false;
      if (!q) return true;
      return (
        t.docketNumber.toLowerCase().includes(q) ||
        (t.ticketOwnerName || '').toLowerCase().includes(q) ||
        t.clientName.toLowerCase().includes(q) ||
        t.issueDescription.toLowerCase().includes(q) ||
        t.primaryEngineer.toLowerCase().includes(q) ||
        t.primaryContact.toLowerCase().includes(q) ||
        t.rca.toLowerCase().includes(q)
      );
    });
  }, [tickets, search, statusFilter, engineerFilter]);

  const openCount = tickets.filter((t) => t.status === 'Open' || t.status === 'In Progress').length;
  const highPriorityCount = tickets.filter(
    (t) =>
      (t.status === 'Open' || t.status === 'In Progress') &&
      (t.priority === 'High' || t.priority === 'Critical')
  ).length;
  const closedWithRacCount = tickets.filter(
    (t) => t.status === 'Closed' && t.rca.trim().length > 0
  ).length;

  const openCreate = () => {
    setEditing(null);
    setForm(emptyTicketForm(tickets.length, currentUserName));
    setErrorMsg('');
    setConfirmDeleteId(null);
    setDrawerOpen(true);
  };

  const openEdit = (ticket: TicketRecord, prepareClose = false) => {
    setEditing(ticket);
    setForm({
      docketNumber: ticket.docketNumber,
      generatedDate: ticket.generatedDate,
      ticketOwnerName: ticket.ticketOwnerName || currentUserName,
      clientName: ticket.clientName,
      issueDescription: ticket.issueDescription,
      primaryContact: ticket.primaryContact,
      primaryEngineer: ticket.primaryEngineer,
      priority: ticket.priority,
      status: prepareClose && ticket.status !== 'Closed' ? 'Closed' : ticket.status,
      rca: ticket.rca,
      closedDate: prepareClose && !ticket.closedDate ? getTodayISO() : ticket.closedDate,
    });
    setErrorMsg('');
    setConfirmDeleteId(null);
    setDrawerOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!form.docketNumber.trim() || !form.clientName.trim() || !form.issueDescription.trim()) {
      setErrorMsg('Docket number, client name, and issue description are required.');
      return;
    }
    if (!form.ticketOwnerName.trim()) {
      setErrorMsg('Ticket Owner Name is required.');
      return;
    }
    if (!form.primaryContact.trim() || !form.primaryEngineer.trim()) {
      setErrorMsg('Primary contact and assigned primary engineer are required.');
      return;
    }
    if (form.status === 'Closed' && !form.rca.trim()) {
      setErrorMsg('Please record the RAC (Root Cause Analysis) before closing this ticket.');
      return;
    }

    const payload: TicketPayload = {
      ...form,
      closedDate:
        form.status === 'Closed' ? form.closedDate || getTodayISO() : form.closedDate,
    };

    setSaving(true);
    try {
      if (editing) {
        await updateTicket(editing.id, payload);
      } else {
        await createTicket(uid, payload);
      }
      setDrawerOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save ticket.');
    } finally {
      setSaving(false);
    }
  };

  const handleReopen = async () => {
    if (!editing) return;
    setSaving(true);
    setErrorMsg('');
    try {
      await reopenTicket(editing.id);
      setDrawerOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reopen ticket.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setSaving(true);
    try {
      await deleteTicket(id);
      setDrawerOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    exportRowsToCsv(
      `cns-aegis-tickets-${getTodayISO()}.csv`,
      [
        'Docket Number',
        'Generated Date',
        'Ticket Owner Name',
        'Client Name',
        'Issue Description',
        'Primary Contact',
        'Primary Engineer',
        'Priority',
        'Status',
        'RAC (Root Cause Analysis)',
        'Closed Date',
      ],
      filtered.map((t) => [
        t.docketNumber,
        t.generatedDate,
        t.ticketOwnerName || '',
        t.clientName,
        t.issueDescription,
        t.primaryContact,
        t.primaryEngineer,
        t.priority,
        t.status,
        t.rca,
        t.closedDate,
      ])
    );
  };

  const isClosedLocked = editing?.status === 'Closed';

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-[#004AAD] mb-1">
            Internal Ticket Management System
          </p>
          <h1 className="text-2xl font-semibold text-slate-950 tracking-tight">
            IT Service Tickets & SLA Queue Report
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('kanban')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:border-[#004AAD] hover:text-[#004AAD] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Kanban className="w-3.5 h-3.5" />
              Kanban View
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Report
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#004AAD] text-white hover:bg-[#003885] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Generate Ticket
          </button>
        </div>
      </div>

      {/* Swiss 4-Column Ticket Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 divide-y lg:divide-y-0 divide-x divide-slate-200 bg-white">
        <div className="p-4">
          <div className="text-xs text-slate-500">Total Dockets</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-950">
            {tickets.length}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Active Queue</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-[#004AAD]">
            {openCount}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">High / Critical Open</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-[#B85D00]">
            {highPriorityCount}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Closed with RAC</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-950">
            {closedWithRacCount}
          </div>
        </div>
      </div>

      {/* Filter, View Switcher & Search Bar */}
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
              Report Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('queue')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'queue'
                  ? 'bg-white text-[#004AAD] shadow-xs'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Docket Queue
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200">
            {STATUSES.map((status) => {
              const count =
                status === 'All'
                  ? tickets.length
                  : tickets.filter((t) => t.status === status).length;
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
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {engineersInTickets.length > 0 && (
            <select
              value={engineerFilter}
              onChange={(e) => setEngineerFilter(e.target.value)}
              aria-label="Filter by assigned engineer"
              className="px-3 py-2 text-xs bg-white border border-slate-300 focus:border-[#004AAD] focus:outline-none"
            >
              <option value="All">All Engineers</option>
              {engineersInTickets.map((eng) => (
                <option key={eng} value={eng}>
                  {eng}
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
              placeholder="Search docket, owner, client, RAC..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 focus:border-[#004AAD] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* SLA / Priority Color Legend */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600">
        <span className="inline-flex items-center gap-2">
          <span className="w-3 h-3 bg-[#004AAD] inline-block" />
          Standard SLA
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-3 h-3 bg-[#FE9A00] inline-block" />
          High Priority SLA
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-3 h-3 bg-red-700 inline-block" />
          Critical Escalation
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-3 h-3 bg-emerald-700 inline-block" />
          Resolved / Closed
        </span>
      </div>

      {/* View Content */}
      {loading ? (
        <TableSkeleton rows={6} />
      ) : filtered.length === 0 ? (
        <EmptySheetState
          title={tickets.length === 0 ? 'No IT tickets logged yet' : 'No matching tickets'}
          description={
            tickets.length === 0
              ? 'Generate your first client ticket with an automatic docket number, engineer assignment, and post-closure RAC (Root Cause Analysis).'
              : 'Adjust your status, engineer filter, or search query to view tickets.'
          }
          actionLabel="Generate Ticket"
          onAction={openCreate}
        />
      ) : viewMode === 'table' ? (
        <div className="space-y-6">
          <div className="border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4 whitespace-nowrap">Ticket Docket</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Date</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Ticket Owner</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Client & Primary Contact</th>
                  <th className="py-2.5 px-4">Nature of Request / Issue</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Primary Engineer</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status & Priority</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">RAC (Root Cause Analysis)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((ticket) => {
                  const sla = slaColorBlock(ticket);
                  return (
                    <tr
                      key={ticket.id}
                      onClick={() => openEdit(ticket)}
                      className="hover:bg-slate-50 transition-colors cursor-pointer align-top"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-block px-2.5 py-1 font-mono text-xs font-semibold ${sla.bg} ${sla.text}`}
                        >
                          {ticket.docketNumber}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {ticket.generatedDate}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-slate-900 whitespace-nowrap">
                        {ticket.ticketOwnerName || '—'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-950">{ticket.clientName}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{ticket.primaryContact}</div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 max-w-sm">
                        <p className="line-clamp-2 text-xs leading-relaxed">
                          {ticket.issueDescription}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-slate-800 font-medium whitespace-nowrap">
                        {ticket.primaryEngineer}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                        <div
                          className={`font-semibold ${
                            ticket.status === 'Closed'
                              ? 'text-slate-600'
                              : ticket.status === 'Resolved'
                              ? 'text-emerald-700'
                              : ticket.priority === 'Critical'
                              ? 'text-red-700'
                              : ticket.priority === 'High'
                              ? 'text-[#B85D00]'
                              : 'text-[#004AAD]'
                          }`}
                        >
                          {ticket.status}
                        </div>
                        <div className="text-slate-500 mt-0.5">{ticket.priority} priority</div>
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        {ticket.rca ? (
                          <div>
                            <p className="text-xs text-slate-700 line-clamp-2 leading-relaxed">
                              {ticket.rca}
                            </p>
                            {ticket.closedDate && (
                              <div className="font-mono text-[11px] text-slate-400 mt-0.5 tabular-nums">
                                Closed {ticket.closedDate}
                              </div>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEdit(ticket, true);
                            }}
                            className="text-xs font-medium text-[#004AAD] hover:underline cursor-pointer whitespace-nowrap"
                          >
                            Record RAC & Close
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[#004AAD] text-white text-xs font-medium">
                  <td colSpan={7} className="py-2 px-4">
                    Totals in Current Report
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums">
                    {filtered.length} ticket{filtered.length === 1 ? '' : 's'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Service Queue Docket Matrix below table (inspired by Image 3) */}
          <div className="border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-slate-950">
                Tickets by Service Queue Status
              </h2>
              <span className="text-xs text-slate-500">Click any docket to inspect or update</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {QUEUE_GROUPS.map((group) => {
                const items = filtered.filter((t) => t.status === group);
                return (
                  <div key={group}>
                    <div className="text-xs font-semibold text-slate-900 pb-2 mb-3 border-b border-slate-200 flex items-center justify-between">
                      <span>{group} Tickets</span>
                      <span className="font-mono text-slate-500 tabular-nums">{items.length}</span>
                    </div>
                    {items.length === 0 ? (
                      <div className="text-xs text-slate-400">None in queue</div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {items.map((t) => {
                          const sla = slaColorBlock(t);
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => openEdit(t)}
                              title={`${t.clientName} — ${t.primaryEngineer}`}
                              className={`px-2 py-1 font-mono text-[11px] font-semibold ${sla.bg} ${sla.text} hover:opacity-90 transition-opacity cursor-pointer`}
                            >
                              {t.docketNumber}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* Dedicated Docket Queue Matrix View */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {QUEUE_GROUPS.map((group) => {
            const items = filtered.filter((t) => t.status === group);
            return (
              <div key={group} className="border border-slate-200 bg-white flex flex-col">
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-950">{group} Tickets</span>
                  <span className="font-mono text-xs text-[#004AAD] font-semibold tabular-nums">
                    {items.length}
                  </span>
                </div>
                <div className="p-4 space-y-2.5">
                  {items.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-400">Queue clear</div>
                  ) : (
                    items.map((t) => {
                      const sla = slaColorBlock(t);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => openEdit(t)}
                          className="w-full text-left border border-slate-200 p-3 hover:border-[#004AAD] transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`px-2 py-0.5 font-mono text-[11px] font-semibold ${sla.bg} ${sla.text}`}
                            >
                              {t.docketNumber}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                              {t.generatedDate}
                            </span>
                          </div>
                          <div className="mt-2 text-xs font-semibold text-slate-950 truncate">
                            {t.clientName}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 truncate">
                            Owner: {t.ticketOwnerName || '—'} · Eng: {t.primaryEngineer}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* SlideOver Create / Edit / RAC Closure */}
      <SlideOver
        open={drawerOpen}
        title={editing ? `Ticket ${editing.docketNumber}` : 'Generate IT Ticket'}
        subtitle={
          editing
            ? `Logged ${editing.generatedDate} · Owner: ${editing.ticketOwnerName || 'Unassigned'} · ${editing.status}`
            : 'Record the ticket owner, docket number, primary engineer, and client contact.'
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
                  Delete Ticket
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
              {isClosedLocked ? (
                <button
                  type="button"
                  onClick={handleReopen}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#FE9A00] text-slate-950 hover:bg-[#E08700] disabled:opacity-60 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {saving ? 'Reopening...' : 'Reopen Ticket'}
                </button>
              ) : (
                <button
                  type="submit"
                  form="ticket-form"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-medium bg-[#004AAD] text-white hover:bg-[#003885] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : editing ? 'Save Ticket' : 'Create Ticket'}
                </button>
              )}
            </div>
          </div>
        }
      >
        <form id="ticket-form" onSubmit={handleSave} className="space-y-5">
          {confirmDeleteId && (
            <ConfirmInline
              message="Permanently remove this ticket record?"
              onCancel={() => setConfirmDeleteId(null)}
              onConfirm={() => handleDelete(confirmDeleteId)}
            />
          )}

          {errorMsg && (
            <div className="border border-[#FE9A00] bg-[#FFF7E6] px-4 py-3 text-xs text-[#92400E]">
              {errorMsg}
            </div>
          )}

          {isClosedLocked && (
            <div className="border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
              This ticket is closed ({editing?.closedDate || 'date recorded'}) and locked for audit
              integrity. Use <strong>Reopen Ticket</strong> below to move it back to In Progress.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Ticket Docket Number" required>
              <input
                type="text"
                required
                disabled={isClosedLocked}
                maxLength={FIELD_LIMITS.ticket.docketNumber}
                value={form.docketNumber}
                onChange={(e) => setForm({ ...form, docketNumber: e.target.value })}
                className={`${inputClass} font-mono`}
                placeholder="AEG-2026-1001"
              />
            </Field>
            <Field label="Generated Date" required>
              <input
                type="date"
                required
                disabled={isClosedLocked}
                value={form.generatedDate}
                onChange={(e) => setForm({ ...form, generatedDate: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </Field>
          </div>

          <Field label="Ticket Owner Name" required hint="Person generating this ticket">
            <input
              type="text"
              required
              disabled={isClosedLocked}
              list="aegis-ticket-owners-list"
              maxLength={FIELD_LIMITS.ticket.ticketOwnerName}
              value={form.ticketOwnerName}
              onChange={(e) => setForm({ ...form, ticketOwnerName: e.target.value })}
              className={inputClass}
              placeholder="Select or type ticket owner name"
            />
            <datalist id="aegis-ticket-owners-list">
              {ownerSuggestions.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </Field>

          <Field label="Client Name" required>
            <input
              type="text"
              required
              disabled={isClosedLocked}
              list="aegis-clients-list"
              maxLength={FIELD_LIMITS.ticket.clientName}
              value={form.clientName}
              onChange={(e) => {
                const name = e.target.value;
                const matched = customers.find((c) => c.customerName === name);
                setForm({
                  ...form,
                  clientName: name,
                  primaryContact:
                    !form.primaryContact && matched
                      ? `${matched.contactPerson}${matched.phone ? ` (${matched.phone})` : ''}`
                      : form.primaryContact,
                });
              }}
              className={inputClass}
              placeholder="Hospital, clinic, or client organization"
            />
            <datalist id="aegis-clients-list">
              {customers.map((c) => (
                <option key={c.id} value={c.customerName} />
              ))}
            </datalist>
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Primary Client Contact" required>
              <input
                type="text"
                required
                disabled={isClosedLocked}
                maxLength={FIELD_LIMITS.ticket.primaryContact}
                value={form.primaryContact}
                onChange={(e) => setForm({ ...form, primaryContact: e.target.value })}
                className={inputClass}
                placeholder="Name and phone number"
              />
            </Field>
            <Field label="Primary Assigned Engineer" required>
              <input
                type="text"
                required
                disabled={isClosedLocked}
                list="aegis-engineers-list"
                maxLength={FIELD_LIMITS.ticket.primaryEngineer}
                value={form.primaryEngineer}
                onChange={(e) => setForm({ ...form, primaryEngineer: e.target.value })}
                className={inputClass}
                placeholder="Select or type engineer name"
              />
              <datalist id="aegis-engineers-list">
                {contacts.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Priority" required>
              <select
                disabled={isClosedLocked}
                value={form.priority}
                onChange={(e) =>
                  setForm({ ...form, priority: e.target.value as TicketPriority })
                }
                className={selectClass}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Status" required>
              <select
                disabled={isClosedLocked}
                value={form.status}
                onChange={(e) => {
                  const next = e.target.value as TicketStatus;
                  setForm({
                    ...form,
                    status: next,
                    closedDate:
                      next === 'Closed' ? form.closedDate || getTodayISO() : form.closedDate,
                  });
                }}
                className={selectClass}
              >
                <option value="Open">Open</option>
                <option value="In Progress">In Progress</option>
                <option value="Resolved">Resolved</option>
                <option value="Closed">Closed</option>
              </select>
            </Field>
          </div>

          <Field label="Issue Description" required>
            <textarea
              required
              rows={4}
              disabled={isClosedLocked}
              maxLength={FIELD_LIMITS.ticket.issueDescription}
              value={form.issueDescription}
              onChange={(e) => setForm({ ...form, issueDescription: e.target.value })}
              className={inputClass}
              placeholder="Describe hardware fault, network outage, printer error code, or client symptom..."
            />
          </Field>

          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div className="flex items-baseline justify-between">
              <h3 className="text-xs font-semibold text-slate-950">
                RAC — Root Cause Analysis
              </h3>
              <span className="text-xs text-[#B85D00] font-medium">
                Required on ticket closure
              </span>
            </div>

            <Field label="RAC Findings & Resolution Summary" required={form.status === 'Closed'}>
              <textarea
                rows={4}
                disabled={isClosedLocked}
                maxLength={FIELD_LIMITS.ticket.rca}
                value={form.rca}
                onChange={(e) => setForm({ ...form, rca: e.target.value })}
                className={inputClass}
                placeholder="Document confirmed root cause, parts replaced, and verification test performed..."
              />
            </Field>

            {form.status === 'Closed' && (
              <Field label="Closed Date">
                <input
                  type="date"
                  disabled={isClosedLocked}
                  value={form.closedDate}
                  onChange={(e) => setForm({ ...form, closedDate: e.target.value })}
                  className={`${inputClass} font-mono`}
                />
              </Field>
            )}
          </div>
        </form>
      </SlideOver>
    </div>
  );
}
