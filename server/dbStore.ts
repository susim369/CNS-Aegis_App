import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildDefaultServiceClients } from '../src/data/lisaContacts.ts';
import type {
  AssignmentRecord,
  ContactRecord,
  CustomerAccountRecord,
  KnowledgeArticleRecord,
  ServiceClientRecord,
  TicketRecord,
} from '../src/types/aegis.ts';

export type UserRole = 'admin' | 'member';
export type UserAccountStatus = 'active' | 'suspended' | 'revoked';

export interface StoredUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  organizationRole: string;
  role: UserRole;
  status: UserAccountStatus;
  passwordHash: string;
  isMaster?: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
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

export interface ServerSession {
  sessionId: string;
  userId: string;
  username: string;
  role: UserRole;
  createdAt: number;
  lastActivityAt: number;
  expiresAt: number;
}

export interface AegisDatabase {
  users: StoredUser[];
  accessRequests: AccessRequestRecord[];
  auditLogs: LoginAuditRecord[];
  ops: {
    contacts: ContactRecord[];
    assignments: AssignmentRecord[];
    knowledgeArticles: KnowledgeArticleRecord[];
    tickets: TicketRecord[];
    customerAccounts: CustomerAccountRecord[];
    serviceClients: ServiceClientRecord[];
  };
}

const PREFERRED_DATA_DIR = path.resolve(process.cwd(), 'data');
const FALLBACK_DATA_DIR = path.resolve(os.tmpdir(), 'cns-aegis-data');

let activeDataDir = PREFERRED_DATA_DIR;

function getDbFilePath(): string {
  const filePath = path.resolve(activeDataDir, 'aegis-db.json');
  if (!filePath.startsWith(activeDataDir + path.sep)) {
    throw new Error('Database path escaped confined data directory.');
  }
  return filePath;
}

function ensureStorageDir() {
  try {
    if (!fs.existsSync(activeDataDir)) {
      fs.mkdirSync(activeDataDir, { recursive: true });
    }
    fs.accessSync(activeDataDir, fs.constants.W_OK);
  } catch {
    activeDataDir = FALLBACK_DATA_DIR;
    if (!fs.existsSync(activeDataDir)) {
      fs.mkdirSync(activeDataDir, { recursive: true });
    }
  }
}

function defaultDb(): AegisDatabase {
  return {
    users: [],
    accessRequests: [],
    auditLogs: [],
    ops: {
      contacts: [],
      assignments: [],
      knowledgeArticles: [],
      tickets: [],
      customerAccounts: [],
      serviceClients: buildDefaultServiceClients(),
    },
  };
}

let cachedDb: AegisDatabase | null = null;
export const activeSessions = new Map<string, ServerSession>();

export function loadDb(): AegisDatabase {
  if (cachedDb) return cachedDb;
  ensureStorageDir();
  const dbFile = getDbFilePath();
  if (!fs.existsSync(dbFile)) {
    cachedDb = defaultDb();
    saveDb(cachedDb);
    return cachedDb;
  }
  try {
    const raw = fs.readFileSync(dbFile, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AegisDatabase>;
    const hasServiceClientsField = Array.isArray(parsed.ops?.serviceClients);
    cachedDb = {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      accessRequests: Array.isArray(parsed.accessRequests) ? parsed.accessRequests : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      ops: {
        contacts: Array.isArray(parsed.ops?.contacts) ? parsed.ops.contacts : [],
        assignments: Array.isArray(parsed.ops?.assignments) ? parsed.ops.assignments : [],
        knowledgeArticles: Array.isArray(parsed.ops?.knowledgeArticles)
          ? parsed.ops.knowledgeArticles
          : [],
        tickets: Array.isArray(parsed.ops?.tickets) ? parsed.ops.tickets : [],
        customerAccounts: Array.isArray(parsed.ops?.customerAccounts)
          ? parsed.ops.customerAccounts
          : [],
        serviceClients: hasServiceClientsField
          ? (parsed.ops!.serviceClients as ServiceClientRecord[])
          : buildDefaultServiceClients(),
      },
    };
    if (!hasServiceClientsField) {
      saveDb(cachedDb);
    }
    return cachedDb;
  } catch {
    cachedDb = defaultDb();
    return cachedDb;
  }
}

export function saveDb(db: AegisDatabase): void {
  ensureStorageDir();
  cachedDb = db;
  // Cap audit logs at 1000 recent entries
  if (db.auditLogs.length > 1000) {
    db.auditLogs = db.auditLogs.slice(0, 1000);
  }
  const dbFile = getDbFilePath();
  const tmpFile = path.resolve(activeDataDir, `aegis-db.${process.pid}.tmp`);
  if (!tmpFile.startsWith(activeDataDir + path.sep)) {
    throw new Error('Temporary database path escaped confined data directory.');
  }
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, dbFile);
}

export function revokeUserSessions(userId: string): void {
  for (const [sid, session] of activeSessions.entries()) {
    if (session.userId === userId) {
      activeSessions.delete(sid);
    }
  }
}

export function sanitizeUser(user: StoredUser) {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    organizationRole: user.organizationRole,
    role: user.role,
    status: user.status,
    isMaster: Boolean(user.isMaster),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt,
  };
}
