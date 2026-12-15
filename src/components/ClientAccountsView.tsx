import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Building,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  HardDrive,
  MapPin,
  Phone,
  Plus,
  Search,
  Trash2,
  User,
  Wrench,
} from 'lucide-react';
import { exportRowsToCsv, getTodayISO } from '../data/lisaContacts';
import {
  completePlannedActivityToLog,
  createClientPlannedActivity,
  createClientServiceLog,
  createServiceClient,
  deleteClientPlannedActivity,
  deleteClientServiceLog,
  deleteServiceClient,
  updateClientPlannedActivity,
  updateClientServiceLog,
  updateServiceClient,
  type PlannedActivityPayload,
  type ServiceClientPayload,
  type ServiceLogPayload,
} from '../lib/aegisStore';
import {
  FIELD_LIMITS,
  type ClientPlannedActivity,
  type ClientServiceLogEntry,
  type PlannedActivityPriority,
  type PlannedActivityStatus,
  type ServiceActivityCategory,
  type ServiceClientRecord,
  type ServiceLogStatus,
} from '../types/aegis';
import {
  ConfirmInline,
  EmptySheetState,
  Field,
  SlideOver,
  TableSkeleton,
  inputClass,
  selectClass,
} from './SwissPrimitives';

interface ClientAccountsViewProps {
  clients: ServiceClientRecord[];
  loading: boolean;
  createTrigger: number;
  onNotify?: (msg: string) => void;
}

const SERVICE_CATEGORIES: ServiceActivityCategory[] = [
  'Hardware Replacement',
  'Hardware Update',
  'Software Update',
  'Network/Security',
  'Routine Maintenance',
  'General Support',
];

const SERVICE_LOG_STATUSES: ServiceLogStatus[] = [
  'Completed',
  'In Progress',
  'Follow-Up Required',
];

const PLANNED_PRIORITIES: PlannedActivityPriority[] = ['High', 'Medium', 'Low'];
const PLANNED_STATUSES: PlannedActivityStatus[] = [
  'Scheduled',
  'In Progress',
  'Completed',
  'Postponed',
];

const COMMON_ASSETS = [
  'Reception PC-01',
  'Billing PC-02',
  'Accounts Laser Printer',
  'Main Server',
  'Core Firewall & Switch',
  'UPS Power Backup',
  'CCTV NVR System',
];

function emptyClientForm(): ServiceClientPayload {
  return {
    clientName: '',
    location: '',
    contactPerson: '',
    contactPhone: '',
    contactEmail: '',
    serviceStartDate: getTodayISO(),
    notes: '',
  };
}

function emptyServiceLogForm(): ServiceLogPayload {
  return {
    date: getTodayISO(),
    category: 'Routine Maintenance',
    affectedAsset: '',
    summary: '',
    detailedNotes: '',
    status: 'Completed',
  };
}

function emptyPlannedForm(): PlannedActivityPayload {
  const nextMonth = new Date();
  nextMonth.setDate(nextMonth.getDate() + 14);
  return {
    targetDate: nextMonth.toISOString().slice(0, 10),
    title: '',
    description: '',
    category: 'Routine Maintenance',
    affectedAsset: '',
    priority: 'Medium',
    status: 'Scheduled',
  };
}

function formatServiceTenure(startDateIso: string): string {
  if (!startDateIso) return 'New account';
  const start = new Date(`${startDateIso}T00:00:00`);
  if (Number.isNaN(start.getTime())) return startDateIso;
  const now = new Date();
  const diffDays = Math.max(0, Math.floor((now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
  if (diffDays < 30) return `${diffDays} day${diffDays === 1 ? '' : 's'} active`;
  const months = Math.round(diffDays / 30);
  if (months < 12) return `${months} month${months === 1 ? '' : 's'} active`;
  const years = (diffDays / 365).toFixed(1);
  return `${years} yrs active`;
}

function daysUntilLabel(targetIso: string): { label: string; overdue: boolean } {
  if (!targetIso) return { label: '', overdue: false };
  const today = new Date(`${getTodayISO()}T00:00:00`);
  const target = new Date(`${targetIso}T00:00:00`);
  if (Number.isNaN(target.getTime())) return { label: targetIso, overdue: false };
  const diff = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diff < 0) return { label: `${Math.abs(diff)}d overdue`, overdue: true };
  if (diff === 0) return { label: 'Due today', overdue: false };
  return { label: `In ${diff}d`, overdue: false };
}

export function ClientAccountsView({
  clients,
  loading,
  createTrigger,
  onNotify,
}: ClientAccountsViewProps) {
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [activeSubTab, setActiveSubTab] = useState<'logs' | 'planner'>('logs');

  // Service Log Filters & Sort
  const [logSearch, setLogSearch] = useState('');
  const [logCategoryFilter, setLogCategoryFilter] = useState<'All' | ServiceActivityCategory>('All');
  const [logAssetFilter, setLogAssetFilter] = useState('All');
  const [logDateFrom, setLogDateFrom] = useState('');
  const [logDateTo, setLogDateTo] = useState('');
  const [logSortDir, setLogSortDir] = useState<'desc' | 'asc'>('desc');

  // Planned Activity Filter
  const [planStatusFilter, setPlanStatusFilter] = useState<'All' | 'Upcoming' | PlannedActivityStatus>('All');
  const [completingId, setCompletingId] = useState<string | null>(null);

  // Client Create/Edit Drawer
  const [clientDrawerOpen, setClientDrawerOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ServiceClientRecord | null>(null);
  const [clientForm, setClientForm] = useState<ServiceClientPayload>(emptyClientForm);
  const [confirmDeleteClientId, setConfirmDeleteClientId] = useState<string | null>(null);

  // Service Log Create/Edit Drawer
  const [logDrawerOpen, setLogDrawerOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<ClientServiceLogEntry | null>(null);
  const [logForm, setLogForm] = useState<ServiceLogPayload>(emptyServiceLogForm);
  const [confirmDeleteLogId, setConfirmDeleteLogId] = useState<string | null>(null);

  // Planned Activity Create/Edit Drawer
  const [planDrawerOpen, setPlanDrawerOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<ClientPlannedActivity | null>(null);
  const [planForm, setPlanForm] = useState<PlannedActivityPayload>(emptyPlannedForm);
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Keep a valid client selected at all times
  useEffect(() => {
    if (clients.length === 0) {
      setSelectedClientId('');
      return;
    }
    if (!selectedClientId || !clients.some((c) => c.id === selectedClientId)) {
      setSelectedClientId(clients[0].id);
    }
  }, [clients, selectedClientId]);

  // Reset per-client filters when switching client accounts
  useEffect(() => {
    setLogSearch('');
    setLogCategoryFilter('All');
    setLogAssetFilter('All');
    setLogDateFrom('');
    setLogDateTo('');
    setPlanStatusFilter('All');
  }, [selectedClientId]);

  useEffect(() => {
    if (createTrigger > 0) {
      openCreateClient();
    }
  }, [createTrigger]);

  const activeClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) || clients[0] || null,
    [clients, selectedClientId]
  );

  // Distinct tracked assets for the currently selected client
  const trackedAssets = useMemo(() => {
    if (!activeClient) return [];
    const set = new Set<string>();
    for (const log of activeClient.serviceLogs) {
      if (log.affectedAsset.trim()) set.add(log.affectedAsset.trim());
    }
    for (const act of activeClient.plannedActivities) {
      if (act.affectedAsset.trim()) set.add(act.affectedAsset.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activeClient]);

  const assetSuggestions = useMemo(() => {
    return Array.from(new Set([...trackedAssets, ...COMMON_ASSETS]));
  }, [trackedAssets]);

  const filteredLogs = useMemo(() => {
    if (!activeClient) return [];
    const q = logSearch.trim().toLowerCase();
    const list = activeClient.serviceLogs.filter((entry) => {
      if (logCategoryFilter !== 'All' && entry.category !== logCategoryFilter) return false;
      if (logAssetFilter !== 'All' && entry.affectedAsset.trim() !== logAssetFilter) return false;
      if (logDateFrom && entry.date < logDateFrom) return false;
      if (logDateTo && entry.date > logDateTo) return false;
      if (!q) return true;
      return (
        entry.summary.toLowerCase().includes(q) ||
        entry.detailedNotes.toLowerCase().includes(q) ||
        entry.affectedAsset.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        entry.date.includes(q)
      );
    });
    return [...list].sort((a, b) =>
      logSortDir === 'desc' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)
    );
  }, [activeClient, logSearch, logCategoryFilter, logAssetFilter, logDateFrom, logDateTo, logSortDir]);

  const filteredPlanned = useMemo(() => {
    if (!activeClient) return [];
    const list = activeClient.plannedActivities.filter((act) => {
      if (planStatusFilter === 'All') return true;
      if (planStatusFilter === 'Upcoming') {
        return act.status === 'Scheduled' || act.status === 'In Progress';
      }
      return act.status === planStatusFilter;
    });
    return [...list].sort((a, b) => {
      // Keep non-completed items first chronologically, completed at bottom
      if (a.status === 'Completed' && b.status !== 'Completed') return 1;
      if (a.status !== 'Completed' && b.status === 'Completed') return -1;
      return a.targetDate.localeCompare(b.targetDate);
    });
  }, [activeClient, planStatusFilter]);

  const upcomingPlannedCount = useMemo(() => {
    if (!activeClient) return 0;
    return activeClient.plannedActivities.filter(
      (a) => a.status === 'Scheduled' || a.status === 'In Progress'
    ).length;
  }, [activeClient]);

  const hasLogFilters =
    Boolean(logSearch.trim()) ||
    logCategoryFilter !== 'All' ||
    logAssetFilter !== 'All' ||
    Boolean(logDateFrom) ||
    Boolean(logDateTo);

  // =========================================================================
  // Client Account Handlers
  // =========================================================================

  const openCreateClient = () => {
    setEditingClient(null);
    setClientForm(emptyClientForm());
    setFormError('');
    setConfirmDeleteClientId(null);
    setClientDrawerOpen(true);
  };

  const openEditClient = (client: ServiceClientRecord) => {
    setEditingClient(client);
    setClientForm({
      clientName: client.clientName,
      location: client.location,
      contactPerson: client.contactPerson,
      contactPhone: client.contactPhone,
      contactEmail: client.contactEmail,
      serviceStartDate: client.serviceStartDate,
      notes: client.notes,
    });
    setFormError('');
    setConfirmDeleteClientId(null);
    setClientDrawerOpen(true);
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!clientForm.clientName.trim()) {
      setFormError('Client Name is required.');
      return;
    }
    setSaving(true);
    try {
      if (editingClient) {
        await updateServiceClient(editingClient.id, clientForm);
        onNotify?.(`Updated client account "${clientForm.clientName.trim()}".`);
      } else {
        const created = await createServiceClient(clientForm);
        setSelectedClientId(created.id);
        setActiveSubTab('logs');
        onNotify?.(`Created client account "${created.clientName}".`);
      }
      setClientDrawerOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save client account.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClient = async (clientId: string) => {
    setSaving(true);
    try {
      await deleteServiceClient(clientId);
      setClientDrawerOpen(false);
      onNotify?.('Client account removed.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to delete client account.');
    } finally {
      setSaving(false);
    }
  };

  // =========================================================================
  // Service Log Handlers
  // =========================================================================

  const openCreateLog = () => {
    setEditingLog(null);
    setLogForm(emptyServiceLogForm());
    setFormError('');
    setConfirmDeleteLogId(null);
    setLogDrawerOpen(true);
  };

  const openEditLog = (entry: ClientServiceLogEntry) => {
    setEditingLog(entry);
    setLogForm({
      date: entry.date,
      category: entry.category,
      affectedAsset: entry.affectedAsset,
      summary: entry.summary,
      detailedNotes: entry.detailedNotes,
      status: entry.status,
    });
    setFormError('');
    setConfirmDeleteLogId(null);
    setLogDrawerOpen(true);
  };

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClient) return;
    setFormError('');
    if (!logForm.date || !logForm.summary.trim()) {
      setFormError('Date and Summary / Component Changed are required.');
      return;
    }
    setSaving(true);
    try {
      if (editingLog) {
        await updateClientServiceLog(activeClient.id, editingLog.id, logForm);
        onNotify?.(`Updated service entry for ${activeClient.clientName}.`);
      } else {
        await createClientServiceLog(activeClient.id, logForm);
        onNotify?.(`Logged new service entry under ${activeClient.clientName}.`);
      }
      setLogDrawerOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save service entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLog = async (logId: string) => {
    if (!activeClient) return;
    setSaving(true);
    try {
      await deleteClientServiceLog(activeClient.id, logId);
      setLogDrawerOpen(false);
      onNotify?.('Service log entry removed.');
    } finally {
      setSaving(false);
    }
  };

  // =========================================================================
  // Planned Activity Handlers + One-Click Completion Automation
  // =========================================================================

  const openCreatePlan = () => {
    setEditingPlan(null);
    setPlanForm(emptyPlannedForm());
    setFormError('');
    setConfirmDeletePlanId(null);
    setPlanDrawerOpen(true);
  };

  const openEditPlan = (act: ClientPlannedActivity) => {
    setEditingPlan(act);
    setPlanForm({
      targetDate: act.targetDate,
      title: act.title,
      description: act.description,
      category: act.category || 'Routine Maintenance',
      affectedAsset: act.affectedAsset || '',
      priority: act.priority,
      status: act.status,
    });
    setFormError('');
    setConfirmDeletePlanId(null);
    setPlanDrawerOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClient) return;
    setFormError('');
    if (!planForm.targetDate || !planForm.title.trim()) {
      setFormError('Target Date and Activity Title are required.');
      return;
    }
    setSaving(true);
    try {
      if (editingPlan) {
        await updateClientPlannedActivity(activeClient.id, editingPlan.id, planForm);
        onNotify?.(`Updated planned activity for ${activeClient.clientName}.`);
      } else {
        await createClientPlannedActivity(activeClient.id, planForm);
        onNotify?.(`Added planned activity to ${activeClient.clientName} roadmap.`);
      }
      setPlanDrawerOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save planned activity.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePlan = async (activityId: string) => {
    if (!activeClient) return;
    setSaving(true);
    try {
      await deleteClientPlannedActivity(activeClient.id, activityId);
      setPlanDrawerOpen(false);
      onNotify?.('Planned activity removed.');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkAsCompleted = async (act: ClientPlannedActivity) => {
    if (!activeClient || completingId) return;
    setCompletingId(act.id);
    try {
      const today = getTodayISO();
      await completePlannedActivityToLog(activeClient.id, act.id, today);
      onNotify?.(
        `Marked "${act.title}" as Completed and automatically added it to ${activeClient.clientName}'s Service Log (${today}).`
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to complete activity.');
    } finally {
      setCompletingId(null);
    }
  };

  const handleExportClientLogs = () => {
    if (!activeClient) return;
    const slug = activeClient.clientName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    exportRowsToCsv(
      `${slug || 'client'}-service-log-${getTodayISO()}.csv`,
      ['Date', 'Category', 'Affected Asset / Device', 'Summary / Component Changed', 'Detailed Notes', 'Status'],
      filteredLogs.map((l) => [
        l.date,
        l.category,
        l.affectedAsset,
        l.summary,
        l.detailedNotes,
        l.status,
      ])
    );
  };

  return (
    <div className="space-y-6">
      {/* Module Top Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-[#004AAD] mb-1">
            Multi-Client Service & Maintenance Management
          </p>
          <h1 className="text-2xl font-semibold text-slate-950 tracking-tight">
            Client Accounts
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Isolated chronological service logs, hardware asset histories, and annual maintenance
            roadmaps for each managed client.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openCreateClient}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#004AAD] text-white hover:bg-[#003885] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add New Client
          </button>
        </div>
      </div>

      {loading ? (
        <TableSkeleton rows={6} />
      ) : clients.length === 0 ? (
        <EmptySheetState
          title="No client accounts configured yet"
          description="Create your first client account to track chronological maintenance logs, hardware replacements, software updates, and upcoming scheduled roadmaps."
          actionLabel="Add New Client"
          onAction={openCreateClient}
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Multi-Client Switcher Sidebar (Left Rail on xl, Compact Tab Strip below xl) */}
          <aside className="xl:col-span-3 border border-slate-200 bg-white">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">
                Client Directory ({clients.length})
              </span>
              <button
                type="button"
                onClick={openCreateClient}
                className="text-xs font-semibold text-[#004AAD] hover:underline cursor-pointer"
              >
                + New
              </button>
            </div>

            <div className="flex xl:flex-col overflow-x-auto xl:overflow-x-visible divide-x xl:divide-x-0 xl:divide-y divide-slate-200">
              {clients.map((client) => {
                const isSelected = activeClient?.id === client.id;
                const upcoming = client.plannedActivities.filter(
                  (a) => a.status === 'Scheduled' || a.status === 'In Progress'
                ).length;
                return (
                  <button
                    key={client.id}
                    type="button"
                    onClick={() => setSelectedClientId(client.id)}
                    className={`min-w-[230px] xl:min-w-0 w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#004AAD] text-white'
                        : 'bg-white text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-semibold leading-snug truncate">
                        {client.clientName}
                      </span>
                      <span
                        className={`font-mono text-[11px] tabular-nums shrink-0 ${
                          isSelected ? 'text-[#FE9A00]' : 'text-[#004AAD]'
                        }`}
                      >
                        {client.serviceLogs.length} logs
                      </span>
                    </div>
                    <div
                      className={`mt-1 text-xs truncate ${
                        isSelected ? 'text-blue-100' : 'text-slate-500'
                      }`}
                    >
                      {client.contactPerson || 'No contact set'}
                    </div>
                    <div
                      className={`mt-2 flex items-center justify-between text-[11px] font-mono ${
                        isSelected ? 'text-blue-200' : 'text-slate-400'
                      }`}
                    >
                      <span>Since {client.serviceStartDate}</span>
                      <span>{upcoming} planned</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Active Client Account Workspace */}
          {activeClient && (
            <section className="xl:col-span-9 space-y-6 min-w-0">
              {/* A. CLIENT OVERVIEW HEADER */}
              <div className="border border-slate-200 bg-white">
                <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-slate-200">
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Building className="w-5 h-5 text-[#004AAD] shrink-0" />
                      <h2 className="text-xl font-bold text-slate-950 tracking-tight">
                        {activeClient.clientName}
                      </h2>
                      <span className="font-mono text-xs text-[#004AAD] bg-[#EBF2FC] px-2 py-0.5 font-semibold">
                        {formatServiceTenure(activeClient.serviceStartDate)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs text-slate-600 pt-1">
                      <div className="flex items-start gap-2">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span>{activeClient.location || 'Location not specified'}</span>
                      </div>
                      <div className="flex items-start gap-2">
                        <User className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span>
                          <strong className="text-slate-800">
                            {activeClient.contactPerson || 'Primary Contact Unassigned'}
                          </strong>
                          {activeClient.contactPhone ? ` · ${activeClient.contactPhone}` : ''}
                          {activeClient.contactEmail ? ` · ${activeClient.contactEmail}` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          Service Start Date:{' '}
                          <span className="font-mono font-semibold text-slate-900">
                            {activeClient.serviceStartDate}
                          </span>
                        </span>
                      </div>
                    </div>

                    {activeClient.notes && (
                      <p className="text-xs text-slate-500 pt-1 leading-relaxed max-w-3xl">
                        {activeClient.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditClient(activeClient)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:border-[#004AAD] hover:text-[#004AAD] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit Client
                    </button>
                  </div>
                </div>

                {/* Quick Summary Metrics Strip */}
                <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200">
                  <div className="p-4">
                    <div className="text-xs text-slate-500">Total Services Logged</div>
                    <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#004AAD]">
                      {activeClient.serviceLogs.length}
                    </div>
                  </div>
                  <div className="p-4">
                    <div className="text-xs text-slate-500">Upcoming Planned Activities</div>
                    <div
                      className={`mt-1 text-2xl font-bold font-mono tabular-nums ${
                        upcomingPlannedCount > 0 ? 'text-[#B85D00]' : 'text-slate-950'
                      }`}
                    >
                      {upcomingPlannedCount}
                    </div>
                  </div>
                  <div className="p-4">
                    <div className="text-xs text-slate-500">Hardware Assets Tracked</div>
                    <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-950">
                      {trackedAssets.length}
                    </div>
                  </div>
                  <div className="p-4">
                    <div className="text-xs text-slate-500">Service Start Date</div>
                    <div className="mt-1.5 text-base font-bold font-mono tabular-nums text-slate-950">
                      {activeClient.serviceStartDate}
                    </div>
                  </div>
                </div>
              </div>

              {/* Sub-Tab Bar: Chronological Service Log vs Planned Activities / Roadmap */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200">
                <div className="flex items-center gap-6 overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('logs')}
                    className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-2 ${
                      activeSubTab === 'logs'
                        ? 'border-[#004AAD] text-[#004AAD]'
                        : 'border-transparent text-slate-500 hover:text-slate-950'
                    }`}
                  >
                    <Wrench className="w-4 h-4" />
                    <span>Service & Maintenance Log</span>
                    <span className="font-mono text-xs text-slate-400">
                      ({activeClient.serviceLogs.length})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('planner')}
                    className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-2 ${
                      activeSubTab === 'planner'
                        ? 'border-[#004AAD] text-[#004AAD]'
                        : 'border-transparent text-slate-500 hover:text-slate-950'
                    }`}
                  >
                    <ClipboardCheck className="w-4 h-4" />
                    <span>Planned Activities / Roadmap</span>
                    <span className="font-mono text-xs text-[#B85D00]">
                      ({upcomingPlannedCount} upcoming)
                    </span>
                  </button>
                </div>

                <div className="pb-2 flex items-center gap-2 shrink-0">
                  {activeSubTab === 'logs' ? (
                    <>
                      <button
                        type="button"
                        onClick={handleExportClientLogs}
                        disabled={filteredLogs.length === 0}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Export CSV
                      </button>
                      <button
                        type="button"
                        onClick={openCreateLog}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-[#FE9A00] text-slate-950 hover:bg-[#E08700] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Service Entry
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={openCreatePlan}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-[#FE9A00] text-slate-950 hover:bg-[#E08700] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Planned Activity
                    </button>
                  )}
                </div>
              </div>

              {/* B. CHRONOLOGICAL SERVICE & MAINTENANCE LOG */}
              {activeSubTab === 'logs' && (
                <div className="space-y-4">
                  {/* Search & Filter Controls (Date Range, Category, Asset Name, Sort) */}
                  <div className="border border-slate-200 bg-white p-4 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="search"
                          value={logSearch}
                          onChange={(e) => setLogSearch(e.target.value)}
                          placeholder="Search summary, notes, asset..."
                          className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 focus:border-[#004AAD] focus:outline-none"
                        />
                      </div>

                      <select
                        value={logCategoryFilter}
                        onChange={(e) =>
                          setLogCategoryFilter(e.target.value as 'All' | ServiceActivityCategory)
                        }
                        aria-label="Filter by activity category"
                        className="px-3 py-2 text-xs bg-white border border-slate-300 focus:border-[#004AAD] focus:outline-none"
                      >
                        <option value="All">All Categories</option>
                        {SERVICE_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>

                      <select
                        value={logAssetFilter}
                        onChange={(e) => setLogAssetFilter(e.target.value)}
                        aria-label="Filter by affected asset"
                        className="px-3 py-2 text-xs bg-white border border-slate-300 focus:border-[#004AAD] focus:outline-none"
                      >
                        <option value="All">All Assets / Devices</option>
                        {trackedAssets.map((asset) => (
                          <option key={asset} value={asset}>
                            {asset}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => setLogSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                      >
                        <ArrowDownUp className="w-3.5 h-3.5 text-[#004AAD]" />
                        {logSortDir === 'desc' ? 'Newest to Oldest' : 'Oldest to Newest'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100">
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                        <label className="inline-flex items-center gap-2">
                          <span className="text-slate-500">From:</span>
                          <input
                            type="date"
                            value={logDateFrom}
                            onChange={(e) => setLogDateFrom(e.target.value)}
                            className="px-2.5 py-1 text-xs font-mono border border-slate-300 bg-white focus:border-[#004AAD] focus:outline-none"
                          />
                        </label>
                        <label className="inline-flex items-center gap-2">
                          <span className="text-slate-500">To:</span>
                          <input
                            type="date"
                            value={logDateTo}
                            onChange={(e) => setLogDateTo(e.target.value)}
                            className="px-2.5 py-1 text-xs font-mono border border-slate-300 bg-white focus:border-[#004AAD] focus:outline-none"
                          />
                        </label>
                        {hasLogFilters && (
                          <button
                            type="button"
                            onClick={() => {
                              setLogSearch('');
                              setLogCategoryFilter('All');
                              setLogAssetFilter('All');
                              setLogDateFrom('');
                              setLogDateTo('');
                            }}
                            className="text-xs font-medium text-[#004AAD] hover:underline cursor-pointer"
                          >
                            Clear filters
                          </button>
                        )}
                      </div>
                      <span className="font-mono text-xs text-slate-400">
                        Showing {filteredLogs.length} of {activeClient.serviceLogs.length} entries
                      </span>
                    </div>
                  </div>

                  {/* Chronological Table */}
                  {filteredLogs.length === 0 ? (
                    <EmptySheetState
                      title={
                        activeClient.serviceLogs.length === 0
                          ? `No service entries logged for ${activeClient.clientName}`
                          : 'No matching service log entries'
                      }
                      description={
                        activeClient.serviceLogs.length === 0
                          ? 'Record hardware replacements, software patches, printer repairs, or routine maintenance visits to build a complete service history.'
                          : 'Try adjusting your date range, category, asset filter, or search text.'
                      }
                      actionLabel="Add Service Entry"
                      onAction={openCreateLog}
                    />
                  ) : (
                    <div className="border border-slate-200 bg-white overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                            <th className="py-2.5 px-4 whitespace-nowrap">Date</th>
                            <th className="py-2.5 px-4 whitespace-nowrap">Category</th>
                            <th className="py-2.5 px-4 whitespace-nowrap">Affected Asset</th>
                            <th className="py-2.5 px-4">Summary & Technical Notes</th>
                            <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {filteredLogs.map((entry) => (
                            <tr
                              key={entry.id}
                              onClick={() => openEditLog(entry)}
                              className="hover:bg-slate-50 transition-colors cursor-pointer align-top"
                            >
                              <td className="py-3.5 px-4 font-mono text-slate-700 font-medium tabular-nums whitespace-nowrap">
                                {entry.date}
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                <span
                                  className={`font-semibold ${
                                    entry.category === 'Hardware Replacement'
                                      ? 'text-[#B85D00]'
                                      : entry.category === 'Network/Security'
                                      ? 'text-[#004AAD]'
                                      : 'text-slate-800'
                                  }`}
                                >
                                  {entry.category}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                {entry.affectedAsset ? (
                                  <span className="inline-flex items-center gap-1.5 font-mono text-slate-800">
                                    <HardDrive className="w-3.5 h-3.5 text-slate-400" />
                                    {entry.affectedAsset}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 max-w-md">
                                <div className="font-semibold text-sm text-slate-950">
                                  {entry.summary}
                                </div>
                                {entry.detailedNotes && (
                                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                                    {entry.detailedNotes}
                                  </p>
                                )}
                                {entry.sourcePlannedActivityId && (
                                  <div className="text-[11px] font-mono text-[#004AAD] mt-1">
                                    Completed from Planned Roadmap
                                  </div>
                                )}
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                <span
                                  className={`font-mono font-semibold ${
                                    entry.status === 'Completed'
                                      ? 'text-emerald-700'
                                      : entry.status === 'Follow-Up Required'
                                      ? 'text-[#B85D00]'
                                      : 'text-[#004AAD]'
                                  }`}
                                >
                                  {entry.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* C. ANNUAL & FUTURE ACTIVITY PLANNER (ROADMAP) */}
              {activeSubTab === 'planner' && (
                <div className="space-y-4">
                  {/* Status Filter */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200">
                      {(
                        ['All', 'Upcoming', 'Scheduled', 'In Progress', 'Completed', 'Postponed'] as const
                      ).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setPlanStatusFilter(st)}
                          className={`px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            planStatusFilter === st
                              ? 'bg-white text-[#004AAD] shadow-xs'
                              : 'text-slate-600 hover:text-slate-950'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                    <span className="text-xs text-slate-500">
                      Use <strong>Mark as Completed</strong> to automatically record finished tasks
                      in the Service Log.
                    </span>
                  </div>

                  {filteredPlanned.length === 0 ? (
                    <EmptySheetState
                      title={`No planned activities for ${activeClient.clientName}`}
                      description="Schedule preventive maintenance, firewall audits, antivirus renewals, or hardware upgrades throughout the year."
                      actionLabel="Add Planned Activity"
                      onAction={openCreatePlan}
                    />
                  ) : (
                    <div className="border border-slate-200 bg-white divide-y divide-slate-200">
                      {filteredPlanned.map((act) => {
                        const dueInfo = daysUntilLabel(act.targetDate);
                        const isCompleted = act.status === 'Completed';
                        return (
                          <div
                            key={act.id}
                            className={`p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4 ${
                              isCompleted ? 'bg-slate-50/60' : 'bg-white'
                            }`}
                          >
                            <div className="space-y-1.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                                <span className="font-mono font-semibold text-[#004AAD] tabular-nums">
                                  Target: {act.targetDate}
                                </span>
                                {!isCompleted && dueInfo.label && (
                                  <span
                                    className={`font-mono font-semibold ${
                                      dueInfo.overdue ? 'text-red-700' : 'text-slate-500'
                                    }`}
                                  >
                                    ({dueInfo.label})
                                  </span>
                                )}
                                <span
                                  className={`font-semibold ${
                                    act.priority === 'High'
                                      ? 'text-[#B85D00]'
                                      : act.priority === 'Medium'
                                      ? 'text-[#004AAD]'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  {act.priority} Priority
                                </span>
                                <span
                                  className={`font-mono uppercase font-semibold ${
                                    isCompleted
                                      ? 'text-emerald-700'
                                      : act.status === 'Postponed'
                                      ? 'text-slate-500'
                                      : 'text-slate-800'
                                  }`}
                                >
                                  [{act.status}]
                                </span>
                              </div>

                              <h3
                                className={`text-base font-semibold tracking-tight ${
                                  isCompleted ? 'text-slate-600 line-through' : 'text-slate-950'
                                }`}
                              >
                                {act.title}
                              </h3>

                              {act.description && (
                                <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
                                  {act.description}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] text-slate-500">
                                <span>Category: {act.category || 'Routine Maintenance'}</span>
                                {act.affectedAsset && (
                                  <span className="font-mono">Asset: {act.affectedAsset}</span>
                                )}
                                {isCompleted && act.completedDate && (
                                  <span className="font-mono text-emerald-700 font-semibold">
                                    Completed & logged on {act.completedDate}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {!isCompleted ? (
                                <button
                                  type="button"
                                  disabled={completingId === act.id}
                                  onClick={() => void handleMarkAsCompleted(act)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#004AAD] text-white hover:bg-[#003885] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  {completingId === act.id
                                    ? 'Logging...'
                                    : 'Mark as Completed'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setActiveSubTab('logs')}
                                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#004AAD] border border-[#004AAD]/30 bg-[#EBF2FC] hover:bg-[#dce8fa] cursor-pointer whitespace-nowrap"
                                >
                                  View in Service Log
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditPlan(act)}
                                className="px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                              >
                                Edit
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* SLIDE-OVER 1: ADD / EDIT CLIENT ACCOUNT */}
      <SlideOver
        open={clientDrawerOpen}
        title={editingClient ? `Edit ${editingClient.clientName}` : 'Add New Client Account'}
        subtitle="Each client account maintains its own isolated service log and maintenance roadmap."
        onClose={() => setClientDrawerOpen(false)}
        footer={
          <div className="w-full flex items-center justify-between gap-3">
            <div>
              {editingClient && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteClientId(editingClient.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#B85D00] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Client
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setClientDrawerOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="service-client-form"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold bg-[#004AAD] text-white hover:bg-[#003885] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving...' : editingClient ? 'Save Client' : 'Create Client Account'}
              </button>
            </div>
          </div>
        }
      >
        <form id="service-client-form" onSubmit={handleSaveClient} className="space-y-4">
          {confirmDeleteClientId && (
            <ConfirmInline
              message="Delete this client account and all of its service logs & planned activities?"
              onCancel={() => setConfirmDeleteClientId(null)}
              onConfirm={() => void handleDeleteClient(confirmDeleteClientId)}
            />
          )}
          {formError && (
            <div className="border border-[#FE9A00] bg-[#FFF7E6] px-4 py-3 text-xs text-[#92400E]">
              {formError}
            </div>
          )}

          <Field label="Client Name" required>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.serviceClient.clientName}
              value={clientForm.clientName}
              onChange={(e) => setClientForm({ ...clientForm, clientName: e.target.value })}
              className={inputClass}
              placeholder="e.g. Surya Ashirwad Hospital"
            />
          </Field>

          <Field label="Service Start Date" required>
            <input
              type="date"
              required
              value={clientForm.serviceStartDate}
              onChange={(e) => setClientForm({ ...clientForm, serviceStartDate: e.target.value })}
              className={`${inputClass} font-mono`}
            />
          </Field>

          <Field label="Location / Address">
            <input
              type="text"
              maxLength={FIELD_LIMITS.serviceClient.location}
              value={clientForm.location}
              onChange={(e) => setClientForm({ ...clientForm, location: e.target.value })}
              className={inputClass}
              placeholder="Street address, area, city"
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Primary Contact Person">
              <input
                type="text"
                maxLength={FIELD_LIMITS.serviceClient.contactPerson}
                value={clientForm.contactPerson}
                onChange={(e) => setClientForm({ ...clientForm, contactPerson: e.target.value })}
                className={inputClass}
                placeholder="e.g. Dr. Sarika"
              />
            </Field>
            <Field label="Contact Phone">
              <input
                type="tel"
                maxLength={FIELD_LIMITS.serviceClient.contactPhone}
                value={clientForm.contactPhone}
                onChange={(e) => setClientForm({ ...clientForm, contactPhone: e.target.value })}
                className={`${inputClass} font-mono`}
                placeholder="Phone number"
              />
            </Field>
          </div>

          <Field label="Contact Email">
            <input
              type="email"
              maxLength={FIELD_LIMITS.serviceClient.contactEmail}
              value={clientForm.contactEmail}
              onChange={(e) => setClientForm({ ...clientForm, contactEmail: e.target.value })}
              className={inputClass}
              placeholder="contact@clientdomain.org"
            />
          </Field>

          <Field label="Infrastructure Scope / Account Notes">
            <textarea
              rows={3}
              maxLength={FIELD_LIMITS.serviceClient.notes}
              value={clientForm.notes}
              onChange={(e) => setClientForm({ ...clientForm, notes: e.target.value })}
              className={inputClass}
              placeholder="Workstation count, servers, printers, SLA coverage..."
            />
          </Field>
        </form>
      </SlideOver>

      {/* SLIDE-OVER 2: ADD / EDIT SERVICE LOG ENTRY */}
      <SlideOver
        open={logDrawerOpen}
        title={editingLog ? 'Edit Service Log Entry' : 'Add Service Entry'}
        subtitle={activeClient ? `Client: ${activeClient.clientName}` : undefined}
        onClose={() => setLogDrawerOpen(false)}
        footer={
          <div className="w-full flex items-center justify-between gap-3">
            <div>
              {editingLog && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteLogId(editingLog.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#B85D00] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Entry
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setLogDrawerOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="service-log-form"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold bg-[#004AAD] text-white hover:bg-[#003885] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving...' : editingLog ? 'Save Changes' : 'Log Service Entry'}
              </button>
            </div>
          </div>
        }
      >
        <form id="service-log-form" onSubmit={handleSaveLog} className="space-y-4">
          {confirmDeleteLogId && (
            <ConfirmInline
              message="Remove this service log entry permanently?"
              onCancel={() => setConfirmDeleteLogId(null)}
              onConfirm={() => void handleDeleteLog(confirmDeleteLogId)}
            />
          )}
          {formError && (
            <div className="border border-[#FE9A00] bg-[#FFF7E6] px-4 py-3 text-xs text-[#92400E]">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Service Date" required>
              <input
                type="date"
                required
                value={logForm.date}
                onChange={(e) => setLogForm({ ...logForm, date: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </Field>
            <Field label="Status" required>
              <select
                value={logForm.status}
                onChange={(e) =>
                  setLogForm({ ...logForm, status: e.target.value as ServiceLogStatus })
                }
                className={selectClass}
              >
                {SERVICE_LOG_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Activity Category" required>
            <select
              value={logForm.category}
              onChange={(e) =>
                setLogForm({ ...logForm, category: e.target.value as ServiceActivityCategory })
              }
              className={selectClass}
            >
              {SERVICE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Affected Asset / Device" hint="Optional">
            <input
              type="text"
              list="client-assets-list"
              maxLength={FIELD_LIMITS.serviceClient.affectedAsset}
              value={logForm.affectedAsset}
              onChange={(e) => setLogForm({ ...logForm, affectedAsset: e.target.value })}
              className={inputClass}
              placeholder='e.g. "Reception PC-01", "Accounts Laser Printer", "Main Server"'
            />
            <datalist id="client-assets-list">
              {assetSuggestions.map((asset) => (
                <option key={asset} value={asset} />
              ))}
            </datalist>
          </Field>

          <Field label="Summary / Component Changed" required>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.serviceClient.summary}
              value={logForm.summary}
              onChange={(e) => setLogForm({ ...logForm, summary: e.target.value })}
              className={inputClass}
              placeholder='e.g. "Replaced CPU fan", "Updated Windows OS & Antivirus"'
            />
          </Field>

          <Field label="Detailed Notes">
            <textarea
              rows={5}
              maxLength={FIELD_LIMITS.serviceClient.detailedNotes}
              value={logForm.detailedNotes}
              onChange={(e) => setLogForm({ ...logForm, detailedNotes: e.target.value })}
              className={inputClass}
              placeholder="Technical details, part serial numbers, firmware versions, or engineer observations..."
            />
          </Field>
        </form>
      </SlideOver>

      {/* SLIDE-OVER 3: ADD / EDIT PLANNED ACTIVITY */}
      <SlideOver
        open={planDrawerOpen}
        title={editingPlan ? 'Edit Planned Activity' : 'Add Planned Activity'}
        subtitle={activeClient ? `Roadmap for ${activeClient.clientName}` : undefined}
        onClose={() => setPlanDrawerOpen(false)}
        footer={
          <div className="w-full flex items-center justify-between gap-3">
            <div>
              {editingPlan && (
                <button
                  type="button"
                  onClick={() => setConfirmDeletePlanId(editingPlan.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#B85D00] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Activity
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setPlanDrawerOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="planned-activity-form"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold bg-[#004AAD] text-white hover:bg-[#003885] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving...' : editingPlan ? 'Save Activity' : 'Schedule Activity'}
              </button>
            </div>
          </div>
        }
      >
        <form id="planned-activity-form" onSubmit={handleSavePlan} className="space-y-4">
          {confirmDeletePlanId && (
            <ConfirmInline
              message="Remove this planned activity from the roadmap?"
              onCancel={() => setConfirmDeletePlanId(null)}
              onConfirm={() => void handleDeletePlan(confirmDeletePlanId)}
            />
          )}
          {formError && (
            <div className="border border-[#FE9A00] bg-[#FFF7E6] px-4 py-3 text-xs text-[#92400E]">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Target / Scheduled Date" required>
              <input
                type="date"
                required
                value={planForm.targetDate}
                onChange={(e) => setPlanForm({ ...planForm, targetDate: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </Field>
            <Field label="Priority" required>
              <select
                value={planForm.priority}
                onChange={(e) =>
                  setPlanForm({ ...planForm, priority: e.target.value as PlannedActivityPriority })
                }
                className={selectClass}
              >
                {PLANNED_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Activity Title" required>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.serviceClient.activityTitle}
              value={planForm.title}
              onChange={(e) => setPlanForm({ ...planForm, title: e.target.value })}
              className={inputClass}
              placeholder='e.g. "Quarterly Preventive Maintenance", "Annual Firewall & Backup Audit"'
            />
          </Field>

          <Field label="Description & Checklist">
            <textarea
              rows={4}
              maxLength={FIELD_LIMITS.serviceClient.activityDescription}
              value={planForm.description}
              onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
              className={inputClass}
              placeholder="Outline planned checks, parts needed, downtime window, or compliance verification steps..."
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Activity Category">
              <select
                value={planForm.category}
                onChange={(e) =>
                  setPlanForm({ ...planForm, category: e.target.value as ServiceActivityCategory })
                }
                className={selectClass}
              >
                {SERVICE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Status" required>
              <select
                value={planForm.status}
                onChange={(e) =>
                  setPlanForm({ ...planForm, status: e.target.value as PlannedActivityStatus })
                }
                className={selectClass}
              >
                {PLANNED_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Affected Asset / Device" hint="Optional">
            <input
              type="text"
              list="client-assets-list"
              maxLength={FIELD_LIMITS.serviceClient.affectedAsset}
              value={planForm.affectedAsset}
              onChange={(e) => setPlanForm({ ...planForm, affectedAsset: e.target.value })}
              className={inputClass}
              placeholder="Target workstation, printer, firewall, or server"
            />
          </Field>
        </form>
      </SlideOver>
    </div>
  );
}
