import { apiFetch } from './authApi';
import {
  FIELD_LIMITS,
  type AssignmentPriority,
  type AssignmentStatus,
  type ClientPlannedActivity,
  type ClientServiceLogEntry,
  type ContactCategory,
  type CustomerStage,
  type KnowledgeCategory,
  type OpsBundleResponse,
  type PlanType,
  type PlannedActivityPriority,
  type PlannedActivityStatus,
  type ServiceActivityCategory,
  type ServiceClientRecord,
  type ServiceLogStatus,
  type TicketPriority,
  type TicketStatus,
} from '../types/aegis';

export const OPS_CHANGED_EVENT = 'aegis-ops-changed';

function notifyOpsChanged() {
  window.dispatchEvent(new CustomEvent(OPS_CHANGED_EVENT));
}

function clampString(val: string, max: number): string {
  return val.trim().slice(0, max);
}

export function generateDocketNumber(existingCount: number): string {
  const year = new Date().getFullYear();
  const seq = String(1001 + existingCount).padStart(4, '0');
  return `AEG-${year}-${seq}`;
}

export function generateAccountNumber(existingCount: number): string {
  const year = new Date().getFullYear();
  const seq = String(1 + existingCount).padStart(3, '0');
  return `CNS-AEG-${year}-${seq}`;
}

export async function fetchAllOpsData(): Promise<OpsBundleResponse> {
  return apiFetch<OpsBundleResponse>('/api/ops/all', { method: 'GET' });
}

export interface ContactPayload {
  name: string;
  phone: string;
  contactFor: string;
  category: ContactCategory;
  availability: string;
}

export async function createContact(_uid: string, input: ContactPayload): Promise<string> {
  const cleanPhone = clampString(input.phone, FIELD_LIMITS.contact.phone).replace(
    /[^0-9+\-\s()]/g,
    ''
  );
  const res = await apiFetch<{ id: string }>('/api/ops/contacts', {
    method: 'POST',
    body: JSON.stringify({
      name: clampString(input.name, FIELD_LIMITS.contact.name),
      phone: cleanPhone,
      contactFor: clampString(input.contactFor, FIELD_LIMITS.contact.contactFor),
      category: input.category,
      availability: clampString(input.availability, FIELD_LIMITS.contact.availability),
    }),
  });
  notifyOpsChanged();
  return res.id;
}

export async function updateContact(id: string, input: ContactPayload): Promise<void> {
  const cleanPhone = clampString(input.phone, FIELD_LIMITS.contact.phone).replace(
    /[^0-9+\-\s()]/g,
    ''
  );
  await apiFetch(`/api/ops/contacts/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify({
      name: clampString(input.name, FIELD_LIMITS.contact.name),
      phone: cleanPhone,
      contactFor: clampString(input.contactFor, FIELD_LIMITS.contact.contactFor),
      category: input.category,
      availability: clampString(input.availability, FIELD_LIMITS.contact.availability),
    }),
  });
  notifyOpsChanged();
}

export async function deleteContact(id: string): Promise<void> {
  await apiFetch(`/api/ops/contacts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  notifyOpsChanged();
}

export interface AssignmentPayload {
  assignmentDate: string;
  title: string;
  assigneeName: string;
  clientName: string;
  priority: AssignmentPriority;
  status: AssignmentStatus;
  notes: string;
}

export async function createAssignment(_uid: string, input: AssignmentPayload): Promise<string> {
  const res = await apiFetch<{ id: string }>('/api/ops/assignments', {
    method: 'POST',
    body: JSON.stringify({
      assignmentDate: input.assignmentDate,
      title: clampString(input.title, FIELD_LIMITS.assignment.title),
      assigneeName: clampString(input.assigneeName, FIELD_LIMITS.assignment.assigneeName),
      clientName: clampString(input.clientName, FIELD_LIMITS.assignment.clientName),
      priority: input.priority,
      status: input.status,
      notes: clampString(input.notes, FIELD_LIMITS.assignment.notes),
    }),
  });
  notifyOpsChanged();
  return res.id;
}

export async function updateAssignment(id: string, input: AssignmentPayload): Promise<void> {
  await apiFetch(`/api/ops/assignments/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify({
      assignmentDate: input.assignmentDate,
      title: clampString(input.title, FIELD_LIMITS.assignment.title),
      assigneeName: clampString(input.assigneeName, FIELD_LIMITS.assignment.assigneeName),
      clientName: clampString(input.clientName, FIELD_LIMITS.assignment.clientName),
      priority: input.priority,
      status: input.status,
      notes: clampString(input.notes, FIELD_LIMITS.assignment.notes),
    }),
  });
  notifyOpsChanged();
}

export async function reopenAssignment(id: string): Promise<void> {
  await apiFetch(`/api/ops/assignments/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify({ status: 'In Progress' }),
  });
  notifyOpsChanged();
}

export async function deleteAssignment(id: string): Promise<void> {
  await apiFetch(`/api/ops/assignments/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  notifyOpsChanged();
}

export interface KnowledgePayload {
  title: string;
  category: KnowledgeCategory;
  audience: string;
  summary: string;
  content: string;
  updatedBy: string;
}

export async function createKnowledgeArticle(
  _uid: string,
  input: KnowledgePayload
): Promise<string> {
  const res = await apiFetch<{ id: string }>('/api/ops/knowledgeArticles', {
    method: 'POST',
    body: JSON.stringify({
      title: clampString(input.title, FIELD_LIMITS.knowledge.title),
      category: input.category,
      audience: clampString(input.audience, FIELD_LIMITS.knowledge.audience),
      summary: clampString(input.summary, FIELD_LIMITS.knowledge.summary),
      content: clampString(input.content, FIELD_LIMITS.knowledge.content),
      updatedBy: clampString(input.updatedBy, FIELD_LIMITS.knowledge.updatedBy),
    }),
  });
  notifyOpsChanged();
  return res.id;
}

export async function updateKnowledgeArticle(
  id: string,
  input: KnowledgePayload
): Promise<void> {
  await apiFetch(`/api/ops/knowledgeArticles/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify({
      title: clampString(input.title, FIELD_LIMITS.knowledge.title),
      category: input.category,
      audience: clampString(input.audience, FIELD_LIMITS.knowledge.audience),
      summary: clampString(input.summary, FIELD_LIMITS.knowledge.summary),
      content: clampString(input.content, FIELD_LIMITS.knowledge.content),
      updatedBy: clampString(input.updatedBy, FIELD_LIMITS.knowledge.updatedBy),
    }),
  });
  notifyOpsChanged();
}

export async function deleteKnowledgeArticle(id: string): Promise<void> {
  await apiFetch(`/api/ops/knowledgeArticles/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  notifyOpsChanged();
}

export interface TicketPayload {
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
}

export async function createTicket(_uid: string, input: TicketPayload): Promise<string> {
  const cleanDocket = clampString(input.docketNumber, FIELD_LIMITS.ticket.docketNumber).replace(
    /[^A-Za-z0-9\-/]/g,
    ''
  );
  const res = await apiFetch<{ id: string }>('/api/ops/tickets', {
    method: 'POST',
    body: JSON.stringify({
      docketNumber: cleanDocket,
      generatedDate: input.generatedDate,
      ticketOwnerName: clampString(input.ticketOwnerName, FIELD_LIMITS.ticket.ticketOwnerName),
      clientName: clampString(input.clientName, FIELD_LIMITS.ticket.clientName),
      issueDescription: clampString(input.issueDescription, FIELD_LIMITS.ticket.issueDescription),
      primaryContact: clampString(input.primaryContact, FIELD_LIMITS.ticket.primaryContact),
      primaryEngineer: clampString(input.primaryEngineer, FIELD_LIMITS.ticket.primaryEngineer),
      priority: input.priority,
      status: input.status,
      rca: clampString(input.rca, FIELD_LIMITS.ticket.rca),
      closedDate:
        input.status === 'Closed' ? input.closedDate || input.generatedDate : input.closedDate,
    }),
  });
  notifyOpsChanged();
  return res.id;
}

export async function updateTicket(id: string, input: TicketPayload): Promise<void> {
  const cleanDocket = clampString(input.docketNumber, FIELD_LIMITS.ticket.docketNumber).replace(
    /[^A-Za-z0-9\-/]/g,
    ''
  );
  await apiFetch(`/api/ops/tickets/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify({
      docketNumber: cleanDocket,
      generatedDate: input.generatedDate,
      ticketOwnerName: clampString(input.ticketOwnerName, FIELD_LIMITS.ticket.ticketOwnerName),
      clientName: clampString(input.clientName, FIELD_LIMITS.ticket.clientName),
      issueDescription: clampString(input.issueDescription, FIELD_LIMITS.ticket.issueDescription),
      primaryContact: clampString(input.primaryContact, FIELD_LIMITS.ticket.primaryContact),
      primaryEngineer: clampString(input.primaryEngineer, FIELD_LIMITS.ticket.primaryEngineer),
      priority: input.priority,
      status: input.status,
      rca: clampString(input.rca, FIELD_LIMITS.ticket.rca),
      closedDate: input.closedDate,
    }),
  });
  notifyOpsChanged();
}

export async function reopenTicket(id: string): Promise<void> {
  await apiFetch(`/api/ops/tickets/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify({ status: 'In Progress', closedDate: '' }),
  });
  notifyOpsChanged();
}

export async function deleteTicket(id: string): Promise<void> {
  await apiFetch(`/api/ops/tickets/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  notifyOpsChanged();
}

export interface CustomerAccountPayload {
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
}

export async function createCustomerAccount(
  _uid: string,
  input: CustomerAccountPayload
): Promise<string> {
  const cleanAccount = clampString(
    input.accountNumber,
    FIELD_LIMITS.customer.accountNumber
  ).replace(/[^A-Za-z0-9\-/]/g, '');
  const cleanPhone = clampString(input.phone, FIELD_LIMITS.customer.phone).replace(
    /[^0-9+\-\s()]/g,
    ''
  );
  const res = await apiFetch<{ id: string }>('/api/ops/customerAccounts', {
    method: 'POST',
    body: JSON.stringify({
      accountNumber: cleanAccount,
      customerName: clampString(input.customerName, FIELD_LIMITS.customer.customerName),
      contactPerson: clampString(input.contactPerson, FIELD_LIMITS.customer.contactPerson),
      phone: cleanPhone,
      email: clampString(input.email, FIELD_LIMITS.customer.email),
      stage: input.stage,
      planType: input.planType,
      planName: clampString(input.planName, FIELD_LIMITS.customer.planName),
      joiningDate: input.joiningDate,
      endDate: input.endDate,
      notes: clampString(input.notes, FIELD_LIMITS.customer.notes),
    }),
  });
  notifyOpsChanged();
  return res.id;
}

export async function updateCustomerAccount(
  id: string,
  input: CustomerAccountPayload
): Promise<void> {
  const cleanAccount = clampString(
    input.accountNumber,
    FIELD_LIMITS.customer.accountNumber
  ).replace(/[^A-Za-z0-9\-/]/g, '');
  const cleanPhone = clampString(input.phone, FIELD_LIMITS.customer.phone).replace(
    /[^0-9+\-\s()]/g,
    ''
  );
  await apiFetch(`/api/ops/customerAccounts/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify({
      accountNumber: cleanAccount,
      customerName: clampString(input.customerName, FIELD_LIMITS.customer.customerName),
      contactPerson: clampString(input.contactPerson, FIELD_LIMITS.customer.contactPerson),
      phone: cleanPhone,
      email: clampString(input.email, FIELD_LIMITS.customer.email),
      stage: input.stage,
      planType: input.planType,
      planName: clampString(input.planName, FIELD_LIMITS.customer.planName),
      joiningDate: input.joiningDate,
      endDate: input.endDate,
      notes: clampString(input.notes, FIELD_LIMITS.customer.notes),
    }),
  });
  notifyOpsChanged();
}

export async function deleteCustomerAccount(id: string): Promise<void> {
  await apiFetch(`/api/ops/customerAccounts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  notifyOpsChanged();
}

export async function importAttachedLisaContacts(
  _uid: string,
  _existingPhones: Set<string>
): Promise<number> {
  const res = await apiFetch<{ added: number }>('/api/ops/import-lisa', {
    method: 'POST',
  });
  notifyOpsChanged();
  return res.added;
}

export async function importCustomContacts(
  _uid: string,
  rows: ContactPayload[]
): Promise<number> {
  if (rows.length === 0) return 0;
  const res = await apiFetch<{ added: number }>('/api/ops/import-contacts', {
    method: 'POST',
    body: JSON.stringify({ rows }),
  });
  notifyOpsChanged();
  return res.added;
}

export async function importStarterWorkspaceRecords(_uid: string): Promise<number> {
  const res = await apiFetch<{ added: number }>('/api/ops/import-starter', {
    method: 'POST',
  });
  notifyOpsChanged();
  return res.added;
}

// =========================================================================
// Client Accounts & Service Management Store Methods
// =========================================================================

export interface ServiceClientPayload {
  clientName: string;
  location: string;
  contactPerson: string;
  contactPhone: string;
  contactEmail: string;
  serviceStartDate: string;
  notes: string;
}

export async function createServiceClient(
  input: ServiceClientPayload
): Promise<ServiceClientRecord> {
  const res = await apiFetch<{ id: string; client: ServiceClientRecord }>(
    '/api/ops/serviceClients',
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
  notifyOpsChanged();
  return res.client;
}

export async function updateServiceClient(
  clientId: string,
  input: ServiceClientPayload
): Promise<ServiceClientRecord> {
  const res = await apiFetch<{ client: ServiceClientRecord }>(
    `/api/ops/serviceClients/${encodeURIComponent(clientId)}`,
    {
      method: 'PUT',
      body: JSON.stringify(input),
    }
  );
  notifyOpsChanged();
  return res.client;
}

export async function deleteServiceClient(clientId: string): Promise<void> {
  await apiFetch(`/api/ops/serviceClients/${encodeURIComponent(clientId)}`, {
    method: 'DELETE',
  });
  notifyOpsChanged();
}

export interface ServiceLogPayload {
  date: string;
  category: ServiceActivityCategory;
  affectedAsset: string;
  summary: string;
  detailedNotes: string;
  status: ServiceLogStatus;
}

export async function createClientServiceLog(
  clientId: string,
  input: ServiceLogPayload
): Promise<ClientServiceLogEntry> {
  const res = await apiFetch<{ entry: ClientServiceLogEntry }>(
    `/api/ops/serviceClients/${encodeURIComponent(clientId)}/logs`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
  notifyOpsChanged();
  return res.entry;
}

export async function updateClientServiceLog(
  clientId: string,
  logId: string,
  input: ServiceLogPayload
): Promise<ClientServiceLogEntry> {
  const res = await apiFetch<{ entry: ClientServiceLogEntry }>(
    `/api/ops/serviceClients/${encodeURIComponent(clientId)}/logs/${encodeURIComponent(logId)}`,
    {
      method: 'PUT',
      body: JSON.stringify(input),
    }
  );
  notifyOpsChanged();
  return res.entry;
}

export async function deleteClientServiceLog(clientId: string, logId: string): Promise<void> {
  await apiFetch(
    `/api/ops/serviceClients/${encodeURIComponent(clientId)}/logs/${encodeURIComponent(logId)}`,
    {
      method: 'DELETE',
    }
  );
  notifyOpsChanged();
}

export interface PlannedActivityPayload {
  targetDate: string;
  title: string;
  description: string;
  category: ServiceActivityCategory;
  affectedAsset: string;
  priority: PlannedActivityPriority;
  status: PlannedActivityStatus;
}

export async function createClientPlannedActivity(
  clientId: string,
  input: PlannedActivityPayload
): Promise<ClientPlannedActivity> {
  const res = await apiFetch<{ activity: ClientPlannedActivity }>(
    `/api/ops/serviceClients/${encodeURIComponent(clientId)}/planned`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
  notifyOpsChanged();
  return res.activity;
}

export async function updateClientPlannedActivity(
  clientId: string,
  activityId: string,
  input: PlannedActivityPayload
): Promise<ClientPlannedActivity> {
  const res = await apiFetch<{ activity: ClientPlannedActivity }>(
    `/api/ops/serviceClients/${encodeURIComponent(clientId)}/planned/${encodeURIComponent(activityId)}`,
    {
      method: 'PUT',
      body: JSON.stringify(input),
    }
  );
  notifyOpsChanged();
  return res.activity;
}

export async function deleteClientPlannedActivity(
  clientId: string,
  activityId: string
): Promise<void> {
  await apiFetch(
    `/api/ops/serviceClients/${encodeURIComponent(clientId)}/planned/${encodeURIComponent(activityId)}`,
    {
      method: 'DELETE',
    }
  );
  notifyOpsChanged();
}

export async function completePlannedActivityToLog(
  clientId: string,
  activityId: string,
  completionDate?: string
): Promise<{ activity: ClientPlannedActivity; logEntry: ClientServiceLogEntry }> {
  const res = await apiFetch<{ activity: ClientPlannedActivity; logEntry: ClientServiceLogEntry }>(
    `/api/ops/serviceClients/${encodeURIComponent(clientId)}/planned/${encodeURIComponent(activityId)}/complete`,
    {
      method: 'POST',
      body: JSON.stringify({ completionDate }),
    }
  );
  notifyOpsChanged();
  return res;
}

