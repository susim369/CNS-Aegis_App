import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type {
  AssignmentRecord,
  CustomerAccountRecord,
  TicketRecord,
} from '../types/aegis';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function TicketsByWeekdayChart({ tickets }: { tickets: TicketRecord[] }) {
  const data = useMemo(() => {
    const created = [0, 0, 0, 0, 0, 0, 0];
    const closed = [0, 0, 0, 0, 0, 0, 0];
    for (const t of tickets) {
      if (t.generatedDate) {
        const d = new Date(`${t.generatedDate}T00:00:00`);
        if (!Number.isNaN(d.getTime())) created[d.getDay()] += 1;
      }
      if (t.status === 'Closed' && t.closedDate) {
        const cd = new Date(`${t.closedDate}T00:00:00`);
        if (!Number.isNaN(cd.getTime())) closed[cd.getDay()] += 1;
      }
    }
    return DAY_LABELS.map((day, idx) => ({
      day,
      created: created[idx],
      closed: closed[idx],
    }));
  }, [tickets]);

  const maxVal = Math.max(4, ...data.map((d) => Math.max(d.created, d.closed)));
  const width = 460;
  const height = 175;
  const padX = 28;
  const padTop = 18;
  const padBottom = 26;
  const chartW = width - padX * 2;
  const chartH = height - padTop - padBottom;

  const toX = (i: number) => padX + (i / (data.length - 1)) * chartW;
  const toY = (v: number) => padTop + chartH - (v / maxVal) * chartH;

  const createdLine = data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${toX(i)} ${toY(d.created)}`).join(' ');
  const closedLine = data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${toX(i)} ${toY(d.closed)}`).join(' ');
  const createdArea = `${createdLine} L ${toX(data.length - 1)} ${padTop + chartH} L ${toX(0)} ${padTop + chartH} Z`;
  const closedArea = `${closedLine} L ${toX(data.length - 1)} ${padTop + chartH} L ${toX(0)} ${padTop + chartH} Z`;

  return (
    <div className="border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-950">Tickets by Day of Week</h3>
          <p className="text-xs text-slate-500 mt-0.5">Created vs. closed ticket traffic</p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-[#004AAD] inline-block" />
            Created
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-[#FE9A00] inline-block" />
            Closed
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-44 overflow-visible"
        role="img"
        aria-label="Tickets by day of week chart"
      >
        {[0, 0.5, 1].map((step) => {
          const y = padTop + chartH * (1 - step);
          const label = Math.round(maxVal * step);
          return (
            <g key={step}>
              <line
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                stroke="#E2E8F0"
                strokeWidth="1"
              />
              <text
                x={padX - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono"
              >
                {label}
              </text>
            </g>
          );
        })}

        <path d={createdArea} fill="#004AAD" fillOpacity="0.10" />
        <path d={closedArea} fill="#FE9A00" fillOpacity="0.16" />
        <path d={createdLine} fill="none" stroke="#004AAD" strokeWidth="2.2" />
        <path d={closedLine} fill="none" stroke="#FE9A00" strokeWidth="2.2" />

        {data.map((d, i) => (
          <g key={d.day}>
            <circle cx={toX(i)} cy={toY(d.created)} r="3.5" fill="#004AAD" />
            <circle cx={toX(i)} cy={toY(d.closed)} r="3" fill="#FE9A00" />
            <text
              x={toX(i)}
              y={height - 6}
              textAnchor="middle"
              className="fill-slate-500 text-[10px] font-mono"
            >
              {d.day}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function EngineerWorkloadChart({ tickets }: { tickets: TicketRecord[] }) {
  const rows = useMemo(() => {
    const map = new Map<string, { assigned: number; resolved: number }>();
    for (const t of tickets) {
      const name = t.primaryEngineer.trim() || 'Unassigned';
      const cur = map.get(name) || { assigned: 0, resolved: 0 };
      cur.assigned += 1;
      if (t.status === 'Closed' || t.status === 'Resolved') cur.resolved += 1;
      map.set(name, cur);
    }
    return Array.from(map.entries())
      .map(([name, counts]) => ({ name, ...counts }))
      .sort((a, b) => b.assigned - a.assigned)
      .slice(0, 5);
  }, [tickets]);

  const maxCount = Math.max(1, ...rows.map((r) => r.assigned));

  return (
    <div className="border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-950">Resolved Tickets by Engineer</h3>
          <p className="text-xs text-slate-500 mt-0.5">Assigned vs. resolved workload</p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-[#004AAD] inline-block" />
            Assigned
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-[#FE9A00] inline-block" />
            Resolved
          </span>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="h-40 flex items-center justify-center text-xs text-slate-400">
          Log tickets to compare engineer assignment and closure rates.
        </div>
      ) : (
        <div className="space-y-3.5 pt-1">
          {rows.map((row) => (
            <div key={row.name} className="space-y-1.5">
              <div className="flex items-baseline justify-between text-xs">
                <span className="font-medium text-slate-900 truncate pr-2">{row.name}</span>
                <span className="font-mono text-slate-500 tabular-nums shrink-0">
                  {row.resolved}/{row.assigned} resolved
                </span>
              </div>
              <div className="grid grid-cols-1 gap-1">
                <div className="h-2 bg-slate-100 w-full overflow-hidden">
                  <div
                    className="h-full bg-[#004AAD]"
                    style={{ width: `${Math.max(6, (row.assigned / maxCount) * 100)}%` }}
                  />
                </div>
                <div className="h-2 bg-slate-100 w-full overflow-hidden">
                  <div
                    className="h-full bg-[#FE9A00]"
                    style={{
                      width:
                        row.resolved > 0
                          ? `${Math.max(6, (row.resolved / maxCount) * 100)}%`
                          : '0%',
                    }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function TicketStatusDistribution({ tickets }: { tickets: TicketRecord[] }) {
  const total = tickets.length;
  const buckets = [
    {
      label: 'Open',
      count: tickets.filter((t) => t.status === 'Open').length,
      color: '#FE9A00',
    },
    {
      label: 'In Progress',
      count: tickets.filter((t) => t.status === 'In Progress').length,
      color: '#004AAD',
    },
    {
      label: 'Resolved',
      count: tickets.filter((t) => t.status === 'Resolved').length,
      color: '#0F766E',
    },
    {
      label: 'Closed',
      count: tickets.filter((t) => t.status === 'Closed').length,
      color: '#334155',
    },
  ];

  const maxBucket = Math.max(1, ...buckets.map((b) => b.count));

  return (
    <div className="border border-slate-200 bg-white p-5">
      <div className="flex items-baseline justify-between mb-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-950">Tickets by Status</h3>
          <p className="text-xs text-slate-500 mt-0.5">Live pipeline distribution</p>
        </div>
        <span className="font-mono text-xs text-slate-500 tabular-nums">{total} total</span>
      </div>

      <div className="space-y-3.5">
        {buckets.map((b) => {
          const pct = total > 0 ? Math.round((b.count / total) * 100) : 0;
          return (
            <div key={b.label} className="space-y-1">
              <div className="flex items-baseline justify-between text-xs">
                <span className="font-medium text-slate-800">{b.label}</span>
                <span className="font-mono tabular-nums text-slate-600">
                  {b.count} <span className="text-slate-400">({pct}%)</span>
                </span>
              </div>
              <div className="h-3 bg-slate-100 w-full overflow-hidden">
                <div
                  className="h-full transition-all"
                  style={{
                    width: b.count > 0 ? `${Math.max(4, (b.count / maxBucket) * 100)}%` : '0%',
                    backgroundColor: b.color,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function SubscriptionMixWidget({ customers }: { customers: CustomerAccountRecord[] }) {
  const paid = customers.filter((c) => c.planType === 'Paid').length;
  const free = customers.filter((c) => c.planType === 'Free').length;
  const prospect = customers.filter((c) => c.planType === 'None').length;
  const total = customers.length;

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const paidLen = total > 0 ? (paid / total) * circumference : 0;
  const freeLen = total > 0 ? (free / total) * circumference : 0;
  const prospectLen = total > 0 ? (prospect / total) * circumference : 0;

  return (
    <div className="border border-slate-200 bg-white p-5">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-slate-950">CRM Plan Mix</h3>
        <p className="text-xs text-slate-500 mt-0.5">Paid, Free, and approached prospects</p>
      </div>

      <div className="flex items-center gap-6">
        <div className="relative w-28 h-28 shrink-0">
          <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
            <circle
              cx="55"
              cy="55"
              r={radius}
              fill="none"
              stroke="#F1F5F9"
              strokeWidth="12"
            />
            {paidLen > 0 && (
              <circle
                cx="55"
                cy="55"
                r={radius}
                fill="none"
                stroke="#004AAD"
                strokeWidth="12"
                strokeDasharray={`${paidLen} ${circumference - paidLen}`}
                strokeDashoffset="0"
              />
            )}
            {freeLen > 0 && (
              <circle
                cx="55"
                cy="55"
                r={radius}
                fill="none"
                stroke="#FE9A00"
                strokeWidth="12"
                strokeDasharray={`${freeLen} ${circumference - freeLen}`}
                strokeDashoffset={-paidLen}
              />
            )}
            {prospectLen > 0 && (
              <circle
                cx="55"
                cy="55"
                r={radius}
                fill="none"
                stroke="#94A3B8"
                strokeWidth="12"
                strokeDasharray={`${prospectLen} ${circumference - prospectLen}`}
                strokeDashoffset={-(paidLen + freeLen)}
              />
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-xl font-semibold font-mono tabular-nums text-slate-950">
              {total}
            </span>
            <span className="text-[10px] text-slate-500">Accounts</span>
          </div>
        </div>

        <div className="flex-1 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-slate-700">
              <span className="w-2.5 h-2.5 bg-[#004AAD] inline-block" />
              Paid Plans
            </span>
            <span className="font-mono font-semibold tabular-nums text-slate-950">{paid}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-slate-700">
              <span className="w-2.5 h-2.5 bg-[#FE9A00] inline-block" />
              Free Plans
            </span>
            <span className="font-mono font-semibold tabular-nums text-slate-950">{free}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-slate-700">
              <span className="w-2.5 h-2.5 bg-slate-400 inline-block" />
              Prospects
            </span>
            <span className="font-mono font-semibold tabular-nums text-slate-950">{prospect}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function OperationsCalendarWidget({
  tickets,
  assignments,
  customers,
}: {
  tickets: TicketRecord[];
  assignments: AssignmentRecord[];
  customers: CustomerAccountRecord[];
}) {
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const todayIso = now.toISOString().slice(0, 10);
  const [selectedIso, setSelectedIso] = useState(todayIso);

  const eventMap = useMemo(() => {
    const map = new Map<
      string,
      Array<{ type: 'Ticket' | 'Assignment' | 'Renewal'; label: string }>
    >();
    const add = (iso: string, type: 'Ticket' | 'Assignment' | 'Renewal', label: string) => {
      if (!iso) return;
      const list = map.get(iso) || [];
      list.push({ type, label });
      map.set(iso, list);
    };
    tickets.forEach((t) => add(t.generatedDate, 'Ticket', `${t.docketNumber} · ${t.clientName}`));
    assignments.forEach((a) =>
      add(a.assignmentDate, 'Assignment', `${a.assigneeName}: ${a.title}`)
    );
    customers.forEach((c) => {
      if (c.endDate) add(c.endDate, 'Renewal', `Renewal: ${c.customerName} (${c.planType})`);
    });
    return map;
  }, [tickets, assignments, customers]);

  const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const cells: Array<{ day: number | null; iso: string }> = [];
  for (let i = 0; i < firstDayOfMonth; i++) cells.push({ day: null, iso: `pad-${i}` });
  for (let d = 1; d <= daysInMonth; d++) {
    const mm = String(viewMonth + 1).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    cells.push({ day: d, iso: `${viewYear}-${mm}-${dd}` });
  }

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const selectedEvents = eventMap.get(selectedIso) || [];

  return (
    <div className="border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between mb-4">
        <button
          type="button"
          onClick={prevMonth}
          aria-label="Previous month"
          className="p-1.5 text-slate-500 hover:text-[#004AAD] hover:bg-slate-100 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="text-sm font-semibold text-slate-950">
          {MONTH_NAMES[viewMonth]} {viewYear}
        </div>
        <button
          type="button"
          onClick={nextMonth}
          aria-label="Next month"
          className="p-1.5 text-slate-500 hover:text-[#004AAD] hover:bg-slate-100 cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-slate-400 mb-2">
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
          <div key={d} className="py-1">
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {cells.map((cell) => {
          if (!cell.day) return <div key={cell.iso} className="h-8" />;
          const isSelected = cell.iso === selectedIso;
          const isToday = cell.iso === todayIso;
          const events = eventMap.get(cell.iso);
          const hasRenewal = events?.some((e) => e.type === 'Renewal');
          const hasActivity = Boolean(events && events.length > 0);
          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() => setSelectedIso(cell.iso)}
              className={`h-8 text-xs font-mono tabular-nums flex flex-col items-center justify-center transition-colors cursor-pointer relative ${
                isSelected
                  ? 'bg-[#004AAD] text-white font-semibold'
                  : isToday
                  ? 'bg-[#EBF2FC] text-[#004AAD] font-semibold'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span>{cell.day}</span>
              {hasActivity && (
                <span
                  aria-hidden="true"
                  className={`w-1 h-1 mt-0.5 ${
                    isSelected
                      ? 'bg-[#FE9A00]'
                      : hasRenewal
                      ? 'bg-[#FE9A00]'
                      : 'bg-[#004AAD]'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-4 pt-4 border-t border-slate-100">
        <div className="flex items-center justify-between text-xs mb-2">
          <span className="font-semibold text-slate-900">Schedule for {selectedIso}</span>
          <span className="font-mono text-slate-400 tabular-nums">
            {selectedEvents.length} item{selectedEvents.length === 1 ? '' : 's'}
          </span>
        </div>
        {selectedEvents.length === 0 ? (
          <p className="text-xs text-slate-400">
            No tickets, assignments, or customer renewals on this date.
          </p>
        ) : (
          <div className="space-y-2 max-h-36 overflow-y-auto">
            {selectedEvents.map((ev, idx) => (
              <div key={idx} className="text-xs flex items-baseline gap-2">
                <span
                  className={`font-semibold shrink-0 ${
                    ev.type === 'Renewal'
                      ? 'text-[#B85D00]'
                      : ev.type === 'Ticket'
                      ? 'text-[#004AAD]'
                      : 'text-slate-700'
                  }`}
                >
                  {ev.type}
                </span>
                <span className="text-slate-600 truncate">{ev.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
