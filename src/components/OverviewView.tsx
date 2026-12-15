import React from 'react';
import { ArrowUpRight, Phone, Upload } from 'lucide-react';
import {
  EngineerWorkloadChart,
  OperationsCalendarWidget,
  SubscriptionMixWidget,
  TicketsByWeekdayChart,
  TicketStatusDistribution,
} from './AnalyticsCharts';
import type {
  AssignmentRecord,
  ContactRecord,
  CustomerAccountRecord,
  KnowledgeArticleRecord,
  NavSection,
  TicketRecord,
} from '../types/aegis';

interface OverviewViewProps {
  contacts: ContactRecord[];
  assignments: AssignmentRecord[];
  articles: KnowledgeArticleRecord[];
  tickets: TicketRecord[];
  customers: CustomerAccountRecord[];
  loading: boolean;
  importingLisa: boolean;
  importingStarter: boolean;
  onNavigate: (section: NavSection) => void;
  onImportLisa: () => void;
  onImportStarter: () => void;
}

function daysUntil(isoDate: string): number | null {
  if (!isoDate) return null;
  const target = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function OverviewView({
  contacts,
  assignments,
  articles,
  tickets,
  customers,
  loading,
  importingLisa,
  importingStarter,
  onNavigate,
  onImportLisa,
  onImportStarter,
}: OverviewViewProps) {
  const openTickets = tickets.filter((t) => t.status === 'Open' || t.status === 'In Progress');
  const urgentTickets = openTickets.filter(
    (t) => t.priority === 'Critical' || t.priority === 'High'
  );
  const closedWithRac = tickets.filter((t) => t.status === 'Closed' && t.rca.trim().length > 0);
  const resolutionRate =
    tickets.length > 0
      ? Math.round(
          (tickets.filter((t) => t.status === 'Closed' || t.status === 'Resolved').length /
            tickets.length) *
            100
        )
      : 0;

  const paidAccounts = customers.filter((c) => c.planType === 'Paid' && c.stage !== 'Churned');
  const freeAccounts = customers.filter((c) => c.planType === 'Free' && c.stage !== 'Churned');
  const expiringAccounts = customers
    .map((c) => ({ account: c, remaining: daysUntil(c.endDate) }))
    .filter(
      (item) =>
        item.remaining !== null && item.remaining <= 45 && item.account.stage !== 'Churned'
    )
    .sort((a, b) => (a.remaining ?? 999) - (b.remaining ?? 999));

  const activeAssignments = assignments.filter((a) => a.status !== 'Completed');
  const completedAssignments = assignments.filter((a) => a.status === 'Completed');
  const blockedAssignments = assignments.filter((a) => a.status === 'Blocked');

  const engineersCount = contacts.filter((c) => c.category === 'Engineer').length;
  const vendorsCount = contacts.filter((c) => c.category !== 'Engineer').length;
  const knowledgeCategories = new Set(articles.map((a) => a.category)).size;

  const isFreshWorkspace =
    !loading &&
    contacts.length === 0 &&
    tickets.length === 0 &&
    customers.length === 0 &&
    assignments.length === 0 &&
    articles.length === 0;

  return (
    <div className="space-y-6">
      {/* Warm Swiss Action Banner (inspired by Tixia Admin Dashboard) */}
      <div className="border border-[#FE9A00]/50 bg-[#FFF7E6] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="max-w-2xl">
          <div className="text-xs font-semibold text-[#B85D00]">
            Welcome to CNS Aegis Admin Console
          </div>
          <h1 className="mt-1 text-xl sm:text-2xl font-semibold text-slate-950 tracking-tight">
            Operations, Ticketing Traffic & Customer Subscription Control
          </h1>
          <p className="mt-1.5 text-sm text-slate-700 leading-relaxed">
            Monitor live IT service dockets, manage Kanban workflows, review CRM renewals, and
            dispatch engineers from your centralized CNS Edges AEGIS sheets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {contacts.length === 0 && !loading && (
            <button
              type="button"
              onClick={onImportLisa}
              disabled={importingLisa}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#FE9A00] text-slate-950 hover:bg-[#E08700] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              {importingLisa ? 'Importing...' : 'Import LISA Contacts (18)'}
            </button>
          )}
          {isFreshWorkspace && (
            <button
              type="button"
              onClick={onImportStarter}
              disabled={importingStarter}
              className="px-4 py-2.5 text-xs font-medium border border-slate-300 bg-white text-slate-900 hover:border-[#004AAD] hover:text-[#004AAD] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              {importingStarter ? 'Loading...' : 'Load Sample Ops Data'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('kanban')}
            className="px-4 py-2.5 text-xs font-medium bg-[#004AAD] text-white hover:bg-[#003885] transition-colors cursor-pointer whitespace-nowrap"
          >
            Open Kanban Board
          </button>
        </div>
      </div>

      {/* 5 Dedicated Swiss Summary Widgets */}
      <section aria-label="Operational summary widgets">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 border border-slate-200 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 bg-white">
          <button
            type="button"
            onClick={() => onNavigate('tickets')}
            className="text-left p-5 hover:bg-[#EBF2FC]/50 transition-colors cursor-pointer group"
          >
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>01. IT Tickets</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#004AAD]" />
            </div>
            <div className="mt-2.5 text-3xl font-semibold text-slate-950 font-mono tabular-nums">
              {openTickets.length}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Open queue · {resolutionRate}% resolved
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-600 flex flex-wrap gap-x-2">
              <span className={urgentTickets.length > 0 ? 'text-[#B85D00] font-semibold' : ''}>
                {urgentTickets.length} high
              </span>
              <span aria-hidden="true">·</span>
              <span>{closedWithRac.length} RAC closed</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('customers')}
            className="text-left p-5 hover:bg-[#EBF2FC]/50 transition-colors cursor-pointer group"
          >
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>02. Customer CRM</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#004AAD]" />
            </div>
            <div className="mt-2.5 text-3xl font-semibold text-slate-950 font-mono tabular-nums">
              {customers.length}
            </div>
            <div className="mt-1 text-xs text-slate-500">Active & approached</div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-600 flex flex-wrap gap-x-2">
              <span className="text-[#004AAD] font-semibold">{paidAccounts.length} paid</span>
              <span aria-hidden="true">·</span>
              <span>{freeAccounts.length} free</span>
              <span aria-hidden="true">·</span>
              <span className={expiringAccounts.length > 0 ? 'text-[#B85D00] font-semibold' : ''}>
                {expiringAccounts.length} due
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('assignments')}
            className="text-left p-5 hover:bg-[#EBF2FC]/50 transition-colors cursor-pointer group"
          >
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>03. Assignments</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#004AAD]" />
            </div>
            <div className="mt-2.5 text-3xl font-semibold text-slate-950 font-mono tabular-nums">
              {activeAssignments.length}
            </div>
            <div className="mt-1 text-xs text-slate-500">Pending & active tasks</div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-600 flex flex-wrap gap-x-2">
              <span className={blockedAssignments.length > 0 ? 'text-[#B85D00] font-semibold' : ''}>
                {blockedAssignments.length} blocked
              </span>
              <span aria-hidden="true">·</span>
              <span>{completedAssignments.length} done</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('contacts')}
            className="text-left p-5 hover:bg-[#EBF2FC]/50 transition-colors cursor-pointer group"
          >
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>04. Contacts</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#004AAD]" />
            </div>
            <div className="mt-2.5 text-3xl font-semibold text-slate-950 font-mono tabular-nums">
              {contacts.length}
            </div>
            <div className="mt-1 text-xs text-slate-500">Engineers & vendors</div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-600 flex flex-wrap gap-x-2">
              <span className="text-[#004AAD] font-semibold">{engineersCount} engineers</span>
              <span aria-hidden="true">·</span>
              <span>{vendorsCount} vendors</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('knowledge')}
            className="text-left p-5 hover:bg-[#EBF2FC]/50 transition-colors cursor-pointer group"
          >
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>05. Knowledge</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#004AAD]" />
            </div>
            <div className="mt-2.5 text-3xl font-semibold text-slate-950 font-mono tabular-nums">
              {articles.length}
            </div>
            <div className="mt-1 text-xs text-slate-500">Process & SOP guides</div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-600 flex flex-wrap gap-x-2">
              <span className="text-[#004AAD] font-semibold">{knowledgeCategories}</span>
              <span>disciplines covered</span>
            </div>
          </button>
        </div>
      </section>

      {/* Main 12-Column Admin Analytics + Calendar Rail */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left 8 Columns: Traffic Analytics Charts & Live Operational Tables */}
        <div className="xl:col-span-8 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <TicketsByWeekdayChart tickets={tickets} />
            <EngineerWorkloadChart tickets={tickets} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <TicketStatusDistribution tickets={tickets} />
            <SubscriptionMixWidget customers={customers} />
          </div>

          {/* Open Tickets Table */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-950">
                Internal Ticket Queue & RAC Status
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('tickets')}
                className="text-xs font-medium text-[#004AAD] hover:underline cursor-pointer"
              >
                Open Ticketing System
              </button>
            </div>
            <div className="border border-slate-200 bg-white overflow-x-auto">
              {tickets.length === 0 ? (
                <div className="px-5 py-8 text-sm text-slate-500">
                  No IT tickets logged yet. Generate a docket to track SLA status and RAC closure.
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">Docket No.</th>
                      <th className="py-2.5 px-4">Client</th>
                      <th className="py-2.5 px-4">Engineer</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">RAC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {tickets.slice(0, 5).map((ticket) => (
                      <tr
                        key={ticket.id}
                        onClick={() => onNavigate('tickets')}
                        className="hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-4 font-mono text-xs text-[#004AAD] font-medium whitespace-nowrap">
                          {ticket.docketNumber}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-950 whitespace-nowrap">
                          {ticket.clientName}
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {ticket.primaryEngineer}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">
                          <span
                            className={
                              ticket.status === 'Closed'
                                ? 'text-slate-600'
                                : ticket.priority === 'Critical' || ticket.priority === 'High'
                                ? 'text-[#B85D00]'
                                : 'text-[#004AAD]'
                            }
                          >
                            {ticket.status} · {ticket.priority}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right text-xs text-slate-600 whitespace-nowrap">
                          {ticket.rca ? 'Recorded' : 'Pending'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          {/* Customer Subscriptions Table */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-950">
                Customer Accounts & Upcoming Renewals
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('customers')}
                className="text-xs font-medium text-[#004AAD] hover:underline cursor-pointer"
              >
                Open Customer CRM
              </button>
            </div>
            <div className="border border-slate-200 bg-white overflow-x-auto">
              {customers.length === 0 ? (
                <div className="px-5 py-8 text-sm text-slate-500">
                  No customer accounts recorded yet. Track prospects, Free/Paid plans, and renewal
                  dates.
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">Account No.</th>
                      <th className="py-2.5 px-4">Customer</th>
                      <th className="py-2.5 px-4">Plan</th>
                      <th className="py-2.5 px-4 text-right">End / Renewal Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {customers.slice(0, 5).map((acc) => {
                      const rem = daysUntil(acc.endDate);
                      const urgent = rem !== null && rem <= 30;
                      return (
                        <tr
                          key={acc.id}
                          onClick={() => onNavigate('customers')}
                          className="hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          <td className="py-3 px-4 font-mono text-xs text-[#004AAD] font-medium whitespace-nowrap">
                            {acc.accountNumber}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-950 whitespace-nowrap">
                            {acc.customerName}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                            <span
                              className={
                                acc.planType === 'Paid'
                                  ? 'text-[#004AAD] font-semibold'
                                  : 'text-slate-700 font-medium'
                              }
                            >
                              {acc.planType}
                            </span>
                            {acc.planName ? ` · ${acc.planName}` : ''}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-right tabular-nums whitespace-nowrap">
                            <span
                              className={
                                urgent ? 'text-[#B85D00] font-semibold' : 'text-slate-700'
                              }
                            >
                              {acc.endDate || '—'}
                              {rem !== null && rem <= 45
                                ? rem < 0
                                  ? ` (${Math.abs(rem)}d overdue)`
                                  : ` (${rem}d left)`
                                : ''}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </div>

        {/* Right 4 Columns: Interactive Calendar + Escalation Contacts + Assignments & SOPs */}
        <div className="xl:col-span-4 space-y-6">
          <OperationsCalendarWidget
            tickets={tickets}
            assignments={assignments}
            customers={customers}
          />

          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-950">Rapid Escalation Contacts</h2>
              <button
                type="button"
                onClick={() => onNavigate('contacts')}
                className="text-xs font-medium text-[#004AAD] hover:underline cursor-pointer"
              >
                Full Directory
              </button>
            </div>
            <div className="border border-slate-200 bg-white divide-y divide-slate-100">
              {contacts.length === 0 ? (
                <div className="p-5 text-sm text-slate-500">
                  Import your attached LISA Contacts sheet to keep engineers and vendors on speed
                  dial.
                </div>
              ) : (
                contacts.slice(0, 5).map((person) => (
                  <div key={person.id} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-950 truncate">
                        {person.name}
                      </div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">
                        {person.contactFor}
                      </div>
                    </div>
                    <a
                      href={`tel:${person.phone}`}
                      className="inline-flex items-center gap-1.5 font-mono text-xs text-[#004AAD] hover:text-[#003885] shrink-0 tabular-nums"
                    >
                      <Phone className="w-3 h-3" />
                      {person.phone}
                    </a>
                  </div>
                ))
              )}
            </div>
          </section>

          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-950">Process Knowledge Base</h2>
              <button
                type="button"
                onClick={() => onNavigate('knowledge')}
                className="text-xs font-medium text-[#004AAD] hover:underline cursor-pointer"
              >
                SOP Library
              </button>
            </div>
            <div className="border border-slate-200 bg-white divide-y divide-slate-100">
              {articles.length === 0 ? (
                <div className="p-5 text-sm text-slate-500">
                  No SOPs or training guides published yet.
                </div>
              ) : (
                articles.slice(0, 3).map((article) => (
                  <div
                    key={article.id}
                    onClick={() => onNavigate('knowledge')}
                    className="p-4 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <div className="text-xs text-[#004AAD] font-medium">{article.category}</div>
                    <div className="mt-0.5 text-sm font-medium text-slate-950">
                      {article.title}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
