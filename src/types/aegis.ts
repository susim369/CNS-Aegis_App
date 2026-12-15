export type NavSection =
  | 'overview'
  | 'tickets'
  | 'kanban'
  | 'customers'
  | 'clientAccounts'
  | 'assignments'
  | 'contacts'
  | 'knowledge'
  | 'admin';

export type UserRole = 'admin' | 'member';
export type UserAccountStatus = 'active' | 'suspended' | 'revoked';

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  organizationRole: string;
  role: UserRole;
  status: UserAccountStatus;
  isMaster: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface AuthStatusResponse {
  needsMasterSetup: boolean;
  sessionTimeoutMinutes: number;
  authenticated: boolean;
  user: AuthUser | null;
  expiresAt: number | null;
}

export interface AuthSessionResponse {
  user: AuthUser;
  token: string;
  expiresAt: number;
  sessionTimeoutMinutes: number;
}

export interface AccessRequestRecord {
  id: string;
  fullName: string;
  email: string;
  desiredUsername: string;
  organizationRole: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  submittedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
}

export type LoginAuditStatus =
  | 'SUCCESS'
  | 'INVALID_PASSWORD'
  | 'UNREGISTERED_USER'
  | 'ACCOUNT_SUSPENDED'
  | 'ACCOUNT_REVOKED';

export interface LoginAuditRecord {
  id: string;
  timestamp: string;
  username: string;
  status: LoginAuditStatus;
  statusLabel: string;
  ip: string;
  location: string;
  userAgent: string;
  emailStatus: 'pending' | 'sent' | 'logged_unconfigured' | 'failed';
  emailDetail: string;
}

export type EmailProviderKind = 'resend' | 'sendgrid' | 'webhook' | 'smtp' | 'unconfigured';

export interface EmailConfigStatus {
  provider: EmailProviderKind;
  configured: boolean;
  adminRecipients: string[];
  fromAddress: string;
}

export interface EmailDispatchResult {
  delivered: boolean;
  provider: EmailProviderKind;
  detail: string;
}

export interface ProvisionedCredentials {
  username: string;
  password: string;
  email: string;
  fullName: string;
}

export interface AdminOverviewResponse {
  requests: AccessRequestRecord[];
  users: AuthUser[];
  auditLogs: LoginAuditRecord[];
  emailConfig: EmailConfigStatus;
  sessionTimeoutMinutes: number;
}

export type ContactCategory = 'Engineer' | 'Vendor' | 'Consultant' | 'Support';

export interface ContactRecord {
  id: string;
  name: string;
  phone: string;
  contactFor: string;
  category: ContactCategory;
  availability: string;
  ownerId: string;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export type AssignmentPriority = 'Low' | 'Medium' | 'High' | 'Urgent';
export type AssignmentStatus = 'Pending' | 'In Progress' | 'Completed' | 'Blocked';

export interface AssignmentRecord {
  id: string;
  assignmentDate: string;
  title: string;
  assigneeName: string;
  clientName: string;
  priority: AssignmentPriority;
  status: AssignmentStatus;
  notes: string;
  ownerId: string;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export type KnowledgeCategory =
  | 'Hardware & Printers'
  | 'Network & Security'
  | 'Power & Cooling'
  | 'Client Onboarding'
  | 'Ticket Escalation'
  | 'General SOP';

export interface KnowledgeArticleRecord {
  id: string;
  title: string;
  category: KnowledgeCategory;
  audience: string;
  summary: string;
  content: string;
  updatedBy: string;
  ownerId: string;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export type TicketPriority = 'Low' | 'Medium' | 'High' | 'Critical';
export type TicketStatus = 'Open' | 'In Progress' | 'Resolved' | 'Closed';

export interface TicketRecord {
  id: string;
  docketNumber: string;
  generatedDate: string;
  ticketOwnerName: string;
  clientName: string;
  issueDescription: string;
  primaryContact: string;
  primaryEngineer: string;
  priority: TicketPriority;
  status: TicketStatus;
  rca: string;
  closedDate: string;
  ownerId: string;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export type CustomerStage =
  | 'Approached'
  | 'Proposal Sent'
  | 'Active'
  | 'Expiring Soon'
  | 'Churned';

export type PlanType = 'None' | 'Free' | 'Paid';

export interface CustomerAccountRecord {
  id: string;
  accountNumber: string;
  customerName: string;
  contactPerson: string;
  phone: string;
  email: string;
  stage: CustomerStage;
  planType: PlanType;
  planName: string;
  joiningDate: string;
  endDate: string;
  notes: string;
  ownerId: string;
  createdAt?: string | null;
  updatedAt?: string | null;
}

// =========================================================================
// Client Accounts & Service Management Types
// =========================================================================

export type ServiceActivityCategory =
  | 'Hardware Replacement'
  | 'Hardware Update'
  | 'Software Update'
  | 'Network/Security'
  | 'Routine Maintenance'
  | 'General Support';

export type ServiceLogStatus = 'Completed' | 'In Progress' | 'Follow-Up Required';

export interface ClientServiceLogEntry {
  id: string;
  date: string;
  category: ServiceActivityCategory;
  affectedAsset: string;
  summary: string;
  detailedNotes: string;
  status: ServiceLogStatus;
  sourcePlannedActivityId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export type PlannedActivityPriority = 'Low' | 'Medium' | 'High';
export type PlannedActivityStatus = 'Scheduled' | 'In Progress' | 'Completed' | 'Postponed';

export interface ClientPlannedActivity {
  id: string;
  targetDate: string;
  title: string;
  description: string;
  category: ServiceActivityCategory;
  affectedAsset: string;
  priority: PlannedActivityPriority;
  status: PlannedActivityStatus;
  completedDate?: string;
  loggedServiceId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ServiceClientRecord {
  id: string;
  clientName: string;
  location: string;
  contactPerson: string;
  contactPhone: string;
  contactEmail: string;
  serviceStartDate: string;
  notes: string;
  serviceLogs: ClientServiceLogEntry[];
  plannedActivities: ClientPlannedActivity[];
  ownerId: string;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface OpsBundleResponse {
  contacts: ContactRecord[];
  assignments: AssignmentRecord[];
  knowledgeArticles: KnowledgeArticleRecord[];
  tickets: TicketRecord[];
  customerAccounts: CustomerAccountRecord[];
  serviceClients: ServiceClientRecord[];
}

export const FIELD_LIMITS = {
  contact: {
    name: 120,
    phone: 30,
    contactFor: 300,
    availability: 120,
  },
  assignment: {
    title: 160,
    assigneeName: 120,
    clientName: 140,
    notes: 1000,
  },
  knowledge: {
    title: 160,
    audience: 100,
    summary: 300,
    content: 8000,
    updatedBy: 120,
  },
  ticket: {
    docketNumber: 40,
    ticketOwnerName: 120,
    clientName: 140,
    issueDescription: 2000,
    primaryContact: 140,
    primaryEngineer: 120,
    rca: 2000,
  },
  customer: {
    accountNumber: 40,
    customerName: 140,
    contactPerson: 120,
    phone: 30,
    email: 120,
    planName: 100,
    notes: 1000,
  },
  serviceClient: {
    clientName: 160,
    location: 240,
    contactPerson: 120,
    contactPhone: 30,
    contactEmail: 120,
    notes: 1000,
    affectedAsset: 140,
    summary: 200,
    detailedNotes: 3000,
    activityTitle: 180,
    activityDescription: 2000,
  },
} as const;
