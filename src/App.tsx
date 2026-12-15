import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  Building2,
  ClipboardList,
  Kanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Phone,
  Plus,
  ShieldCheck,
  Ticket,
  X,
} from 'lucide-react';
import { AdminControlPanel } from './components/AdminControlPanel';
import { AuthGate } from './components/AuthGate';
import { AssignmentsView } from './components/AssignmentsView';
import { ClientAccountsView } from './components/ClientAccountsView';
import { ContactsView } from './components/ContactsView';
import { CustomersView } from './components/CustomersView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { KanbanView } from './components/KanbanView';
import { KnowledgeView } from './components/KnowledgeView';
import { OverviewView } from './components/OverviewView';
import { TicketsView } from './components/TicketsView';
import {
  OPS_CHANGED_EVENT,
  fetchAllOpsData,
  importAttachedLisaContacts,
  importStarterWorkspaceRecords,
} from './lib/aegisStore';
import {
  SESSION_EXPIRED_EVENT,
  fetchAdminOverview,
  getAuthStatus,
  logoutSession,
} from './lib/authApi';
import type {
  AssignmentRecord,
  AuthSessionResponse,
  AuthUser,
  ContactRecord,
  CustomerAccountRecord,
  KnowledgeArticleRecord,
  NavSection,
  ServiceClientRecord,
  TicketRecord,
} from './types/aegis';

interface SidebarItem {
  id: NavSection;
  label: string;
  group: 'Admin' | 'Operations' | 'Governance';
  icon: React.ComponentType<{ className?: string }>;
  ctaLabel: string;
  adminOnly?: boolean;
}

const SIDEBAR_ITEMS: SidebarItem[] = [
  {
    id: 'overview',
    label: 'Admin Dashboard',
    group: 'Admin',
    icon: LayoutDashboard,
    ctaLabel: 'New Ticket',
  },
  {
    id: 'tickets',
    label: 'Internal Tickets',
    group: 'Admin',
    icon: Ticket,
    ctaLabel: 'Generate Ticket',
  },
  {
    id: 'kanban',
    label: 'Kanban Board',
    group: 'Admin',
    icon: Kanban,
    ctaLabel: 'New Ticket',
  },
  {
    id: 'clientAccounts',
    label: 'Client Accounts',
    group: 'Admin',
    icon: Briefcase,
    ctaLabel: 'Add New Client',
  },
  {
    id: 'customers',
    label: 'Customer CRM',
    group: 'Admin',
    icon: Building2,
    ctaLabel: 'New Account',
  },
  {
    id: 'assignments',
    label: 'Daily Assignments',
    group: 'Operations',
    icon: ClipboardList,
    ctaLabel: 'Assign Task',
  },
  {
    id: 'contacts',
    label: 'Contacts Directory',
    group: 'Operations',
    icon: Phone,
    ctaLabel: 'Add Contact',
  },
  {
    id: 'knowledge',
    label: 'Process Knowledge',
    group: 'Operations',
    icon: BookOpen,
    ctaLabel: 'New Guide',
  },
  {
    id: 'admin',
    label: 'Admin Control Panel',
    group: 'Governance',
    icon: ShieldCheck,
    ctaLabel: 'Admin Panel',
    adminOnly: true,
  },
];

interface WorkspaceShellProps {
  user: AuthUser;
  sessionTimeoutMinutes: number;
  onLogout: (notice?: string) => Promise<void>;
}

function WorkspaceShell({
  user,
  sessionTimeoutMinutes,
  onLogout,
}: WorkspaceShellProps) {
  const initialSection = (): NavSection => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('panel') === 'admin' && user.role === 'admin') {
      return 'admin';
    }
    return 'overview';
  };

  const [section, setSection] = useState<NavSection>(initialSection);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);

  const [contacts, setContacts] = useState<ContactRecord[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [articles, setArticles] = useState<KnowledgeArticleRecord[]>([]);
  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerAccountRecord[]>([]);
  const [serviceClients, setServiceClients] = useState<ServiceClientRecord[]>([]);
  const [pendingAccessCount, setPendingAccessCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const [importingLisa, setImportingLisa] = useState(false);
  const [importingStarter, setImportingStarter] = useState(false);
  const [toast, setToast] = useState('');

  const [createTriggers, setCreateTriggers] = useState<Record<NavSection, number>>({
    overview: 0,
    tickets: 0,
    kanban: 0,
    clientAccounts: 0,
    customers: 0,
    assignments: 0,
    contacts: 0,
    knowledge: 0,
    admin: 0,
  });

  const uid = user.id;
  const lastActivityRef = useRef<number>(Date.now());

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? '' : prev)), 4500);
  }, []);

  const refreshOps = useCallback(async () => {
    try {
      const data = await fetchAllOpsData();
      setContacts([...data.contacts].sort((a, b) => a.name.localeCompare(b.name)));
      setAssignments(
        [...data.assignments].sort((a, b) => b.assignmentDate.localeCompare(a.assignmentDate))
      );
      setArticles([...data.knowledgeArticles].sort((a, b) => a.title.localeCompare(b.title)));
      setTickets([...data.tickets].sort((a, b) => b.generatedDate.localeCompare(a.generatedDate)));
      setCustomers(
        [...data.customerAccounts].sort((a, b) => a.customerName.localeCompare(b.customerName))
      );
      setServiceClients(Array.isArray(data.serviceClients) ? data.serviceClients : []);
    } catch {
      // 401 is handled globally via SESSION_EXPIRED_EVENT
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshOps();
    const onOpsChanged = () => {
      void refreshOps();
    };
    window.addEventListener(OPS_CHANGED_EVENT, onOpsChanged);
    return () => window.removeEventListener(OPS_CHANGED_EVENT, onOpsChanged);
  }, [refreshOps]);

  // Load pending access request badge count for Master Admin
  useEffect(() => {
    if (user.role !== 'admin') return;
    let cancelled = false;
    fetchAdminOverview()
      .then((res) => {
        if (!cancelled) {
          setPendingAccessCount(res.requests.filter((r) => r.status === 'pending').length);
        }
      })
      .catch(() => {
        // Ignore transient badge load errors
      });
    return () => {
      cancelled = true;
    };
  }, [user.role]);

  // Automatic idle session timeout enforcement
  useEffect(() => {
    const timeoutMs = Math.max(5, sessionTimeoutMinutes) * 60 * 1000;
    const bumpActivity = () => {
      lastActivityRef.current = Date.now();
    };

    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
    ];
    for (const evt of events) {
      window.addEventListener(evt, bumpActivity, { passive: true });
    }

    const intervalId = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= timeoutMs) {
        void onLogout(
          `Your session timed out after ${sessionTimeoutMinutes} minutes of inactivity. Please sign in again.`
        );
      }
    }, 15_000);

    return () => {
      for (const evt of events) {
        window.removeEventListener(evt, bumpActivity);
      }
      window.clearInterval(intervalId);
    };
  }, [sessionTimeoutMinutes, onLogout]);

  const handleImportLisa = async () => {
    setImportingLisa(true);
    try {
      const existingPhones = new Set(contacts.map((c) => c.phone.replace(/\s+/g, '')));
      const added = await importAttachedLisaContacts(uid, existingPhones);
      showToast(
        added > 0
          ? `Imported ${added} contacts from your LISA Tracker sheet.`
          : 'All 18 LISA Tracker contacts are already in your directory.'
      );
    } finally {
      setImportingLisa(false);
    }
  };

  const handleImportStarter = async () => {
    setImportingStarter(true);
    try {
      const added = await importStarterWorkspaceRecords(uid);
      showToast(
        `Added ${added} sample operational records across Tickets, CRM, Assignments, and Knowledge.`
      );
    } finally {
      setImportingStarter(false);
    }
  };

  const navigateAndCreate = (target: NavSection) => {
    setSection(target);
    setCreateTriggers((prev) => ({ ...prev, [target]: prev[target] + 1 }));
  };

  const handleHeaderAction = () => {
    if (section === 'admin') return;
    const target: NavSection =
      section === 'overview' || section === 'kanban' ? 'tickets' : section;
    navigateAndCreate(target);
  };

  const visibleSidebarItems = SIDEBAR_ITEMS.filter(
    (item) => !item.adminOnly || user.role === 'admin'
  );

  const activeItem =
    visibleSidebarItems.find((item) => item.id === section) || visibleSidebarItems[0];

  const countForSection = (id: NavSection): number | null => {
    switch (id) {
      case 'tickets':
        return tickets.filter((t) => t.status === 'Open' || t.status === 'In Progress').length;
      case 'clientAccounts':
        return serviceClients.length;
      case 'customers':
        return customers.length;
      case 'assignments':
        return assignments.filter((a) => a.status !== 'Completed').length;
      case 'contacts':
        return contacts.length;
      case 'knowledge':
        return articles.length;
      case 'admin':
        return pendingAccessCount;
      default:
        return null;
    }
  };

  const navGroups: Array<{ key: 'Admin' | 'Operations' | 'Governance'; heading: string }> = [
    { key: 'Admin', heading: 'Workspace & Pipelines' },
    { key: 'Operations', heading: 'Operational Sheets' },
    ...(user.role === 'admin'
      ? [{ key: 'Governance' as const, heading: 'Access Governance' }]
      : []),
  ];

  const renderSidebar = () => (
    <div className="flex flex-col h-full bg-[#004AAD] text-white">
      {/* CNS Aegis Brand Plate with Attached Logo */}
      <div className="px-5 py-4 border-b border-white/15 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            setSection('overview');
            setMobileMenuOpen(false);
          }}
          className="flex-1 flex items-center justify-start cursor-pointer"
        >
          {!logoError ? (
            <img
              src="/assets/aistudio/Logo1_1c697b4f.png"
              alt="CNS Aegis"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="h-14 w-auto object-contain"
            />
          ) : (
            <span className="text-xl font-bold tracking-tight whitespace-nowrap">
              CNS <span className="italic font-semibold text-[#FE9A00]">Aegis</span>
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-blue-100 hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Groups */}
      <nav aria-label="Workspace navigation" className="flex-1 px-3 py-5 space-y-6 overflow-y-auto">
        {navGroups.map((group) => (
          <div key={group.key}>
            <div className="px-3 mb-2 text-[11px] font-medium text-blue-200/80">
              {group.heading}
            </div>
            <div className="space-y-1">
              {visibleSidebarItems
                .filter((item) => item.group === group.key)
                .map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  const count = countForSection(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSection(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-[#004AAD] font-semibold'
                          : 'text-blue-100 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? 'text-[#FE9A00]' : 'text-blue-200'
                          }`}
                        />
                        <span className="truncate whitespace-nowrap">{item.label}</span>
                      </span>
                      {count !== null && (
                        <span
                          className={`font-mono text-xs tabular-nums shrink-0 ${
                            item.id === 'admin' && count > 0
                              ? 'px-1.5 py-0.5 bg-[#FE9A00] text-slate-950 font-bold'
                              : active
                              ? 'text-[#004AAD]'
                              : 'text-blue-200'
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
          </div>
        ))}
      </nav>

      {/* Account Footer */}
      <div className="p-4 border-t border-white/15 bg-[#003885] shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">{user.fullName}</div>
            <div className="text-[11px] font-mono text-blue-200 truncate">
              @{user.username} · {user.role === 'admin' ? 'Master Admin' : 'Team Member'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onLogout()}
            title="Logout"
            aria-label="Logout"
            className="p-2 text-blue-100 hover:text-[#FE9A00] hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-950 flex">
      {/* Royal Blue Admin Sidebar (Desktop Fixed) */}
      <aside className="hidden lg:block w-64 shrink-0 fixed inset-y-0 left-0 z-30">
        {renderSidebar()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-950/40 flex"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="w-72 max-w-[85vw] h-full">{renderSidebar()}</div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 min-w-0 flex flex-col min-h-screen">
        {/* Clean Contextual Top Bar */}
        <header className="h-16 px-4 sm:px-8 border-b border-slate-200 bg-white sticky top-0 z-20 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-[#004AAD] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
              <button
                type="button"
                onClick={() => setSection('overview')}
                className="font-semibold text-slate-950 hover:text-[#004AAD] whitespace-nowrap cursor-pointer hidden sm:inline"
              >
                CNS Aegis
              </button>
              <span aria-hidden="true" className="hidden sm:inline">
                /
              </span>
              <span className="text-slate-900 font-semibold text-sm truncate">
                {activeItem.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {section !== 'admin' && (
              <button
                type="button"
                onClick={handleHeaderAction}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#FE9A00] text-slate-950 hover:bg-[#E08700] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {activeItem.ctaLabel}
              </button>
            )}
            <button
              type="button"
              onClick={() => void onLogout()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-950 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        {/* Feedback Toast */}
        {toast && (
          <div className="px-4 sm:px-8 pt-4">
            <div className="max-w-7xl mx-auto border border-[#004AAD]/25 bg-[#EBF2FC] px-4 py-2.5 text-xs text-[#003885] flex items-center justify-between gap-4">
              <span>{toast}</span>
              <button
                type="button"
                onClick={() => setToast('')}
                className="font-medium underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Active Module Viewport */}
        <main className="flex-1 px-4 sm:px-8 py-6 sm:py-8">
          <div className="max-w-7xl mx-auto">
            {section === 'overview' && (
              <OverviewView
                contacts={contacts}
                assignments={assignments}
                articles={articles}
                tickets={tickets}
                customers={customers}
                loading={loading}
                importingLisa={importingLisa}
                importingStarter={importingStarter}
                onNavigate={setSection}
                onImportLisa={handleImportLisa}
                onImportStarter={handleImportStarter}
              />
            )}
            {section === 'tickets' && (
              <TicketsView
                uid={uid}
                currentUserName={user.fullName || user.username}
                tickets={tickets}
                contacts={contacts}
                customers={customers}
                loading={loading}
                createTrigger={createTriggers.tickets}
                onNavigate={setSection}
              />
            )}
            {section === 'kanban' && (
              <KanbanView
                tickets={tickets}
                assignments={assignments}
                loading={loading}
                onNavigateAndCreate={navigateAndCreate}
              />
            )}
            {section === 'clientAccounts' && (
              <ClientAccountsView
                clients={serviceClients}
                loading={loading}
                createTrigger={createTriggers.clientAccounts}
                onNotify={showToast}
              />
            )}
            {section === 'customers' && (
              <CustomersView
                uid={uid}
                customers={customers}
                loading={loading}
                createTrigger={createTriggers.customers}
              />
            )}
            {section === 'assignments' && (
              <AssignmentsView
                uid={uid}
                assignments={assignments}
                contacts={contacts}
                customers={customers}
                loading={loading}
                createTrigger={createTriggers.assignments}
              />
            )}
            {section === 'contacts' && (
              <ContactsView
                uid={uid}
                contacts={contacts}
                loading={loading}
                importingLisa={importingLisa}
                createTrigger={createTriggers.contacts}
                onImportLisa={handleImportLisa}
              />
            )}
            {section === 'knowledge' && (
              <KnowledgeView
                uid={uid}
                userName={user.fullName || user.username}
                articles={articles}
                loading={loading}
                createTrigger={createTriggers.knowledge}
              />
            )}
            {section === 'admin' && user.role === 'admin' && (
              <AdminControlPanel
                onPendingCountChange={setPendingAccessCount}
                onNotify={showToast}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [needsMasterSetup, setNeedsMasterSetup] = useState(false);
  const [sessionTimeoutMinutes, setSessionTimeoutMinutes] = useState(30);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sessionNotice, setSessionNotice] = useState('');

  const checkStatus = useCallback(async () => {
    try {
      const status = await getAuthStatus();
      setNeedsMasterSetup(status.needsMasterSetup);
      setSessionTimeoutMinutes(status.sessionTimeoutMinutes || 30);
      setUser(status.authenticated ? status.user : null);
    } catch {
      setUser(null);
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  useEffect(() => {
    const onExpired = () => {
      setUser(null);
      setSessionNotice('Your session has expired or been revoked. Please sign in again.');
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  const handleAuthenticated = (session: AuthSessionResponse) => {
    setSessionNotice('');
    setNeedsMasterSetup(false);
    setSessionTimeoutMinutes(session.sessionTimeoutMinutes || 30);
    setUser(session.user);
  };

  const handleLogout = useCallback(async (notice?: string) => {
    await logoutSession();
    setUser(null);
    setSessionNotice(notice || '');
  }, []);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <span className="px-2 py-1 bg-[#004AAD] text-white font-bold text-xs">
            CNS <span className="italic text-[#FE9A00]">Aegis</span>
          </span>
          <span>Verifying secure session...</span>
        </div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      {user ? (
        <WorkspaceShell
          user={user}
          sessionTimeoutMinutes={sessionTimeoutMinutes}
          onLogout={handleLogout}
        />
      ) : (
        <AuthGate
          needsMasterSetup={needsMasterSetup}
          sessionNotice={sessionNotice}
          onAuthenticated={handleAuthenticated}
        />
      )}
    </ErrorBoundary>
  );
}
