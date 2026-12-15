import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  constantTimeEqual,
  createSignedSessionToken,
  generateSessionId,
  generateStrongPassword,
  hashPassword,
  isStrongEnoughPassword,
  verifyPassword,
  verifySignedSessionToken,
} from './server/authCrypto.ts';
import {
  activeSessions,
  loadDb,
  revokeUserSessions,
  sanitizeUser,
  saveDb,
  type LoginAuditRecord,
  type ServerSession,
  type StoredUser,
  type UserAccountStatus,
  type UserRole,
} from './server/dbStore.ts';
import {
  detectEmailProvider,
  sendAccessRequestAlertEmail,
  sendLoginAlertEmail,
  sendUserCredentialsEmail,
} from './server/emailService.ts';
import {
  ATTACHED_LISA_CONTACTS,
  buildStarterOpsBundle,
} from './src/data/lisaContacts.ts';

const PORT = Number(process.env.PORT || 3000);
const COOKIE_NAME = 'aegis_session';
const SESSION_TIMEOUT_MINUTES = Math.max(
  5,
  Math.min(480, Number(process.env.SESSION_TIMEOUT_MINUTES || 30))
);
const SESSION_TIMEOUT_MS = SESSION_TIMEOUT_MINUTES * 60 * 1000;

const ENV_MASTER_USERNAME = (process.env.MASTER_ADMIN_USERNAME || 'admin').trim().toLowerCase();
const ENV_MASTER_PASSWORD = (process.env.MASTER_ADMIN_PASSWORD || '').trim();

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

function clamp(val: unknown, max: number): string {
  return String(val ?? '').trim().slice(0, max);
}

function normalizeUsername(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 40);
}

function formatReadableTimestamp(date = new Date()): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return `${date.toISOString()} (${tz})`;
}

function extractClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'Unknown';
}

function extractClientLocation(req: Request): string {
  const city =
    (req.headers['x-appengine-city'] as string) ||
    (req.headers['x-vercel-ip-city'] as string) ||
    (req.headers['cf-ipcity'] as string) ||
    '';
  const region =
    (req.headers['x-appengine-region'] as string) ||
    (req.headers['x-vercel-ip-country-region'] as string) ||
    '';
  const country =
    (req.headers['x-appengine-country'] as string) ||
    (req.headers['cf-ipcountry'] as string) ||
    (req.headers['x-vercel-ip-country'] as string) ||
    '';
  return [city, region, country].filter(Boolean).join(', ');
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function setSessionCookie(res: Response, signedToken: string, maxAgeSeconds: number) {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(signedToken)}`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned',
    `Max-Age=${maxAgeSeconds}`,
  ];
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res: Response) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
  );
}

// Simple sliding-window in-memory rate limiter for auth endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  entry.count += 1;
  return entry.count <= maxRequests;
}

function getMasterUserFromDb(): StoredUser | undefined {
  const db = loadDb();
  return db.users.find((u) => u.role === 'admin' && u.isMaster);
}

function needsMasterSetup(): boolean {
  if (ENV_MASTER_PASSWORD.length > 0) return false;
  return !getMasterUserFromDb();
}

function getEnvMasterUserObject(): StoredUser {
  const now = new Date().toISOString();
  return {
    id: 'master_env_admin',
    username: ENV_MASTER_USERNAME,
    fullName: 'Master Administrator',
    email: process.env.ADMIN_EMAIL_1 || 'sonanesushim@gmail.com',
    organizationRole: 'CNS Aegis Master Admin',
    role: 'admin',
    status: 'active',
    passwordHash: '',
    isMaster: true,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };
}

interface AuthedRequest extends Request {
  session?: ServerSession;
  currentUser?: ReturnType<typeof sanitizeUser>;
}

function resolveSession(req: Request, res: Response): {
  session: ServerSession;
  user: ReturnType<typeof sanitizeUser>;
} | null {
  const authHeader = req.headers.authorization;
  let rawToken = '';
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.slice(7).trim();
  }
  if (!rawToken) {
    const cookies = parseCookies(req.headers.cookie);
    rawToken = cookies[COOKIE_NAME] || '';
  }
  if (!rawToken) return null;

  const sessionId = verifySignedSessionToken(rawToken);
  if (!sessionId) return null;

  const session = activeSessions.get(sessionId);
  if (!session) return null;

  const now = Date.now();
  if (now > session.expiresAt) {
    activeSessions.delete(sessionId);
    clearSessionCookie(res);
    return null;
  }

  let matchedUser: StoredUser | undefined;
  if (session.userId === 'master_env_admin' && ENV_MASTER_PASSWORD.length > 0) {
    matchedUser = getEnvMasterUserObject();
  } else {
    const db = loadDb();
    matchedUser = db.users.find((u) => u.id === session.userId);
  }

  if (!matchedUser || matchedUser.status !== 'active') {
    activeSessions.delete(sessionId);
    clearSessionCookie(res);
    return null;
  }

  // Sliding session timeout refresh
  session.lastActivityAt = now;
  session.expiresAt = now + SESSION_TIMEOUT_MS;
  return { session, user: sanitizeUser(matchedUser) };
}

function verifyCsrfHeader(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return next();
  }
  const xrw = req.headers['x-requested-with'];
  if (xrw === 'XMLHttpRequest') {
    return next();
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return next();
    } catch {
      // fall through
    }
  }
  return res.status(403).json({ error: 'Invalid request origin.' });
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const resolved = resolveSession(req, res);
  if (!resolved) {
    return res.status(401).json({ error: 'Authentication required or session expired.' });
  }
  req.session = resolved.session;
  req.currentUser = resolved.user;
  return next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.currentUser || req.currentUser.role !== 'admin') {
    return res.status(403).json({ error: 'Master Admin privileges required.' });
  }
  return next();
}

function buildAppBaseUrl(req: Request): string {
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'localhost:3000';
  return `${proto}://${host}`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Apply CSRF origin / custom header check on all API mutations
  app.use('/api', verifyCsrfHeader);

  // =========================================================================
  // 1. AUTHENTICATION & INVITE-ONLY ACCESS ROUTES
  // =========================================================================

  app.get('/api/auth/status', (req: Request, res: Response) => {
    const resolved = resolveSession(req, res);
    res.json({
      needsMasterSetup: needsMasterSetup(),
      sessionTimeoutMinutes: SESSION_TIMEOUT_MINUTES,
      authenticated: Boolean(resolved),
      user: resolved?.user || null,
      expiresAt: resolved?.session.expiresAt || null,
    });
  });

  // One-time atomic Master Admin bootstrap (only active when MASTER_ADMIN_PASSWORD env is unset & no master exists)
  app.post('/api/auth/bootstrap-admin', (req: Request, res: Response) => {
    if (!needsMasterSetup()) {
      return res.status(409).json({
        error: 'Master Admin account is already configured.',
      });
    }

    const username = normalizeUsername(req.body?.username || 'admin');
    const password = String(req.body?.password ?? '');
    const fullName = clamp(req.body?.fullName || 'Master Administrator', 120);
    const email = clamp(
      req.body?.email || process.env.ADMIN_EMAIL_1 || 'sonanesushim@gmail.com',
      120
    );

    if (username.length < 3) {
      return res.status(400).json({ error: 'Username must be at least 3 characters (letters, numbers, ., _, -).' });
    }
    const pwErr = isStrongEnoughPassword(password);
    if (pwErr) return res.status(400).json({ error: pwErr });

    const db = loadDb();
    const now = new Date().toISOString();
    const masterUser: StoredUser = {
      id: makeId('usr'),
      username,
      fullName,
      email,
      organizationRole: 'CNS Aegis Master Admin',
      role: 'admin',
      status: 'active',
      passwordHash: hashPassword(password),
      isMaster: true,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
    };

    db.users.unshift(masterUser);
    saveDb(db);

    const sessionId = generateSessionId();
    const nowMs = Date.now();
    const session: ServerSession = {
      sessionId,
      userId: masterUser.id,
      username: masterUser.username,
      role: 'admin',
      createdAt: nowMs,
      lastActivityAt: nowMs,
      expiresAt: nowMs + SESSION_TIMEOUT_MS,
    };
    activeSessions.set(sessionId, session);
    const signedToken = createSignedSessionToken(sessionId);
    setSessionCookie(res, signedToken, SESSION_TIMEOUT_MINUTES * 60);

    return res.status(201).json({
      user: sanitizeUser(masterUser),
      token: signedToken,
      expiresAt: session.expiresAt,
      sessionTimeoutMinutes: SESSION_TIMEOUT_MINUTES,
    });
  });

  // Standard Username & Password Login (with mandatory async dual-admin email alert on EVERY attempt)
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const ip = extractClientIp(req);
    if (!checkRateLimit(`login:${ip}`, 30, 15 * 60 * 1000)) {
      return res.status(429).json({
        error: 'Too many login attempts. Please wait a few minutes before retrying.',
      });
    }

    const attemptedUsernameRaw = clamp(req.body?.username, 60);
    const username = normalizeUsername(attemptedUsernameRaw);
    const password = String(req.body?.password ?? '');
    const userAgent = clamp(req.headers['user-agent'] || 'Unknown Browser', 300);
    const location = extractClientLocation(req);
    const timestamp = formatReadableTimestamp();

    const db = loadDb();
    let authenticatedUser: StoredUser | null = null;
    let auditStatus: LoginAuditRecord['status'] = 'UNREGISTERED_USER';
    let statusLabel = 'Unregistered User';

    // Check ENV Master Admin override first (always takes precedence if configured)
    if (ENV_MASTER_PASSWORD.length > 0 && username === ENV_MASTER_USERNAME) {
      if (constantTimeEqual(password, ENV_MASTER_PASSWORD)) {
        authenticatedUser = getEnvMasterUserObject();
        auditStatus = 'SUCCESS';
        statusLabel = 'Success';
      } else {
        auditStatus = 'INVALID_PASSWORD';
        statusLabel = 'Invalid Password';
      }
    } else {
      const found = db.users.find((u) => u.username.toLowerCase() === username);
      if (!found) {
        auditStatus = 'UNREGISTERED_USER';
        statusLabel = 'Unregistered User';
      } else if (found.status === 'suspended') {
        auditStatus = 'ACCOUNT_SUSPENDED';
        statusLabel = 'Account Suspended';
      } else if (found.status === 'revoked') {
        auditStatus = 'ACCOUNT_REVOKED';
        statusLabel = 'Account Revoked';
      } else if (!verifyPassword(password, found.passwordHash)) {
        auditStatus = 'INVALID_PASSWORD';
        statusLabel = 'Invalid Password';
      } else {
        authenticatedUser = found;
        found.lastLoginAt = new Date().toISOString();
        found.updatedAt = found.lastLoginAt;
        auditStatus = 'SUCCESS';
        statusLabel = 'Success';
      }
    }

    const auditEntry: LoginAuditRecord = {
      id: makeId('aud'),
      timestamp,
      username: attemptedUsernameRaw || '(empty)',
      status: auditStatus,
      statusLabel,
      ip,
      location: location || 'Not reported by proxy',
      userAgent,
      emailStatus: 'pending',
      emailDetail: 'Dispatching security alert...',
    };

    db.auditLogs.unshift(auditEntry);
    saveDb(db);

    // Mandatory non-blocking async security alert to BOTH admin emails
    void sendLoginAlertEmail({
      timestamp,
      username: attemptedUsernameRaw || '(empty)',
      success: auditStatus === 'SUCCESS',
      statusLabel,
      userAgent,
      ip,
      location,
    }).then((result) => {
      const liveDb = loadDb();
      const entry = liveDb.auditLogs.find((a) => a.id === auditEntry.id);
      if (entry) {
        entry.emailStatus = result.delivered
          ? 'sent'
          : result.provider === 'unconfigured'
          ? 'logged_unconfigured'
          : 'failed';
        entry.emailDetail = result.detail;
        saveDb(liveDb);
      }
    });

    if (!authenticatedUser) {
      const publicMessage =
        auditStatus === 'ACCOUNT_SUSPENDED' || auditStatus === 'ACCOUNT_REVOKED'
          ? 'This account has been suspended or revoked. Contact the administrator.'
          : 'Invalid credentials or account pending admin approval.';
      return res.status(401).json({ error: publicMessage });
    }

    const sessionId = generateSessionId();
    const nowMs = Date.now();
    const session: ServerSession = {
      sessionId,
      userId: authenticatedUser.id,
      username: authenticatedUser.username,
      role: authenticatedUser.role,
      createdAt: nowMs,
      lastActivityAt: nowMs,
      expiresAt: nowMs + SESSION_TIMEOUT_MS,
    };
    activeSessions.set(sessionId, session);
    const signedToken = createSignedSessionToken(sessionId);
    setSessionCookie(res, signedToken, SESSION_TIMEOUT_MINUTES * 60);

    return res.json({
      user: sanitizeUser(authenticatedUser),
      token: signedToken,
      expiresAt: session.expiresAt,
      sessionTimeoutMinutes: SESSION_TIMEOUT_MINUTES,
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    let rawToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    if (!rawToken) {
      rawToken = parseCookies(req.headers.cookie)[COOKIE_NAME] || '';
    }
    const sid = verifySignedSessionToken(rawToken);
    if (sid) activeSessions.delete(sid);
    clearSessionCookie(res);
    return res.json({ ok: true });
  });

  // Public Invite-Only Access Request submission (no password created; alerts BOTH admins)
  app.post('/api/auth/request-access', (req: Request, res: Response) => {
    const ip = extractClientIp(req);
    if (!checkRateLimit(`req:${ip}`, 15, 15 * 60 * 1000)) {
      return res.status(429).json({
        error: 'Too many access requests submitted. Please wait and try again.',
      });
    }

    const fullName = clamp(req.body?.fullName, 120);
    const email = clamp(req.body?.email, 120);
    const desiredUsername = normalizeUsername(req.body?.desiredUsername);
    const organizationRole = clamp(req.body?.organizationRole, 120);
    const reason = clamp(req.body?.reason, 600);

    if (!fullName || !email || !email.includes('@') || desiredUsername.length < 3 || !organizationRole || !reason) {
      return res.status(400).json({
        error:
          'Please complete Full Name, valid Email Address, Desired Username (3+ chars), Organization/Role, and Reason for Access.',
      });
    }

    const db = loadDb();
    const existingUser = db.users.find((u) => u.username.toLowerCase() === desiredUsername);
    if (existingUser) {
      return res.status(409).json({
        error: 'That username is already provisioned. Please choose a different desired username.',
      });
    }

    const timestamp = formatReadableTimestamp();
    const requestRecord = {
      id: makeId('req'),
      fullName,
      email,
      desiredUsername,
      organizationRole,
      reason,
      status: 'pending' as const,
      submittedAt: timestamp,
      reviewedAt: null,
      reviewedBy: null,
    };

    db.accessRequests.unshift(requestRecord);
    saveDb(db);

    const adminPanelUrl = `${buildAppBaseUrl(req)}/?panel=admin`;

    // Mandatory non-blocking async email alert to BOTH admins
    void sendAccessRequestAlertEmail({
      fullName,
      email,
      desiredUsername,
      organizationRole,
      reason,
      timestamp,
      adminPanelUrl,
    });

    return res.status(201).json({
      ok: true,
      requestId: requestRecord.id,
      message:
        'Your request has been submitted. The administrator will review your request and share your login credentials upon approval.',
    });
  });

  // =========================================================================
  // 2. PROTECTED MASTER ADMIN CONTROL PANEL ROUTES
  // =========================================================================

  app.get('/api/admin/overview', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    const db = loadDb();
    res.json({
      requests: db.accessRequests,
      users: db.users.map(sanitizeUser),
      auditLogs: db.auditLogs.slice(0, 200),
      emailConfig: detectEmailProvider(),
      sessionTimeoutMinutes: SESSION_TIMEOUT_MINUTES,
    });
  });

  app.post(
    '/api/admin/requests/:id/approve',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const db = loadDb();
      const target = db.accessRequests.find((r) => r.id === req.params.id);
      if (!target) return res.status(404).json({ error: 'Access request not found.' });
      if (target.status !== 'pending') {
        return res.status(400).json({ error: 'This request has already been processed.' });
      }

      const username = normalizeUsername(req.body?.username || target.desiredUsername);
      const role: UserRole = req.body?.role === 'admin' ? 'admin' : 'member';
      const rawPassword =
        req.body?.generatePassword === true
          ? generateStrongPassword(16)
          : String(req.body?.password ?? '');

      if (username.length < 3) {
        return res.status(400).json({ error: 'Username must be at least 3 characters.' });
      }
      const pwErr = isStrongEnoughPassword(rawPassword);
      if (pwErr) return res.status(400).json({ error: pwErr });

      if (db.users.some((u) => u.username.toLowerCase() === username)) {
        return res.status(409).json({ error: 'Username is already in use.' });
      }

      const now = new Date().toISOString();
      const newUser: StoredUser = {
        id: makeId('usr'),
        username,
        fullName: target.fullName,
        email: target.email,
        organizationRole: target.organizationRole,
        role,
        status: 'active',
        passwordHash: hashPassword(rawPassword),
        createdAt: now,
        updatedAt: now,
        lastLoginAt: null,
      };

      db.users.unshift(newUser);
      target.status = 'approved';
      target.reviewedAt = formatReadableTimestamp();
      target.reviewedBy = req.currentUser?.username || 'admin';
      saveDb(db);

      return res.status(201).json({
        user: sanitizeUser(newUser),
        provisionedCredentials: {
          username: newUser.username,
          password: rawPassword,
          email: newUser.email,
          fullName: newUser.fullName,
        },
      });
    }
  );

  app.post(
    '/api/admin/requests/:id/reject',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const db = loadDb();
      const target = db.accessRequests.find((r) => r.id === req.params.id);
      if (!target) return res.status(404).json({ error: 'Access request not found.' });
      target.status = 'rejected';
      target.reviewedAt = formatReadableTimestamp();
      target.reviewedBy = req.currentUser?.username || 'admin';
      saveDb(db);
      return res.json({ ok: true });
    }
  );

  app.post('/api/admin/users', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const fullName = clamp(req.body?.fullName, 120);
    const email = clamp(req.body?.email, 120);
    const username = normalizeUsername(req.body?.username);
    const organizationRole = clamp(req.body?.organizationRole || 'CNS Aegis Team', 120);
    const role: UserRole = req.body?.role === 'admin' ? 'admin' : 'member';
    const rawPassword =
      req.body?.generatePassword === true
        ? generateStrongPassword(16)
        : String(req.body?.password ?? '');

    if (!fullName || !email || username.length < 3) {
      return res.status(400).json({ error: 'Full name, email, and username (3+ chars) are required.' });
    }
    const pwErr = isStrongEnoughPassword(rawPassword);
    if (pwErr) return res.status(400).json({ error: pwErr });

    const db = loadDb();
    if (db.users.some((u) => u.username.toLowerCase() === username)) {
      return res.status(409).json({ error: 'Username already exists.' });
    }

    const now = new Date().toISOString();
    const newUser: StoredUser = {
      id: makeId('usr'),
      username,
      fullName,
      email,
      organizationRole,
      role,
      status: 'active',
      passwordHash: hashPassword(rawPassword),
      createdAt: now,
      updatedAt: now,
      lastLoginAt: null,
    };

    db.users.unshift(newUser);
    saveDb(db);

    return res.status(201).json({
      user: sanitizeUser(newUser),
      provisionedCredentials: {
        username: newUser.username,
        password: rawPassword,
        email: newUser.email,
        fullName: newUser.fullName,
      },
    });
  });

  app.patch(
    '/api/admin/users/:id/status',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const nextStatus = String(req.body?.status ?? '') as UserAccountStatus;
      if (!['active', 'suspended', 'revoked'].includes(nextStatus)) {
        return res.status(400).json({ error: 'Invalid user status.' });
      }
      const db = loadDb();
      const target = db.users.find((u) => u.id === req.params.id);
      if (!target) return res.status(404).json({ error: 'User not found.' });
      if (target.isMaster && nextStatus !== 'active') {
        return res.status(400).json({ error: 'Master Admin account cannot be suspended or revoked.' });
      }

      target.status = nextStatus;
      target.updatedAt = new Date().toISOString();
      saveDb(db);

      if (nextStatus !== 'active') {
        revokeUserSessions(target.id);
      }

      return res.json({ user: sanitizeUser(target) });
    }
  );

  app.post(
    '/api/admin/users/:id/reset-password',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const db = loadDb();
      const target = db.users.find((u) => u.id === req.params.id);
      if (!target) return res.status(404).json({ error: 'User not found.' });

      const rawPassword =
        req.body?.generatePassword === true
          ? generateStrongPassword(16)
          : String(req.body?.password ?? '');
      const pwErr = isStrongEnoughPassword(rawPassword);
      if (pwErr) return res.status(400).json({ error: pwErr });

      target.passwordHash = hashPassword(rawPassword);
      target.updatedAt = new Date().toISOString();
      saveDb(db);
      revokeUserSessions(target.id);

      return res.json({
        user: sanitizeUser(target),
        provisionedCredentials: {
          username: target.username,
          password: rawPassword,
          email: target.email,
          fullName: target.fullName,
        },
      });
    }
  );

  app.post(
    '/api/admin/email/test',
    requireAuth,
    requireAdmin,
    async (req: AuthedRequest, res: Response) => {
      const result = await sendLoginAlertEmail({
        timestamp: formatReadableTimestamp(),
        username: req.currentUser?.username || 'admin',
        success: true,
        statusLabel: 'Test Security Alert from Admin Panel',
        userAgent: clamp(req.headers['user-agent'] || 'Admin Test', 300),
        ip: extractClientIp(req),
        location: extractClientLocation(req),
      });
      return res.json(result);
    }
  );

  app.post(
    '/api/admin/email/send-credentials',
    requireAuth,
    requireAdmin,
    async (req: AuthedRequest, res: Response) => {
      const toEmail = clamp(req.body?.email, 120);
      const fullName = clamp(req.body?.fullName, 120);
      const username = clamp(req.body?.username, 60);
      const password = String(req.body?.password ?? '');
      if (!toEmail || !username || !password) {
        return res.status(400).json({ error: 'Email, username, and password are required.' });
      }
      const result = await sendUserCredentialsEmail({
        toEmail,
        fullName: fullName || username,
        username,
        password,
        loginUrl: buildAppBaseUrl(req),
      });
      return res.json(result);
    }
  );

  // =========================================================================
  // 3. AUTHENTICATED OPERATIONAL DATA ROUTES (ALL 5 CNS AEGIS SHEETS)
  // =========================================================================

  const VALID_COLLECTIONS = new Set([
    'contacts',
    'assignments',
    'knowledgeArticles',
    'tickets',
    'customerAccounts',
  ] as const);

  type OpsCollectionName =
    | 'contacts'
    | 'assignments'
    | 'knowledgeArticles'
    | 'tickets'
    | 'customerAccounts';

  app.get('/api/ops/all', requireAuth, (_req: AuthedRequest, res: Response) => {
    const db = loadDb();
    res.json(db.ops);
  });

  app.post('/api/ops/import-lisa', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const existingPhones = new Set(db.ops.contacts.map((c) => c.phone.replace(/\s+/g, '')));
    let added = 0;
    for (const row of ATTACHED_LISA_CONTACTS) {
      const normalized = row.phone.replace(/\s+/g, '');
      if (existingPhones.has(normalized)) continue;
      existingPhones.add(normalized);
      db.ops.contacts.push({
        id: makeId('lisa'),
        name: row.name,
        phone: row.phone,
        contactFor: row.contactFor,
        category: row.category,
        availability: row.availability,
        ownerId: req.currentUser?.id || 'admin',
      });
      added++;
    }
    db.ops.contacts.sort((a, b) => a.name.localeCompare(b.name));
    saveDb(db);
    res.json({ added, contacts: db.ops.contacts });
  });

  app.post('/api/ops/import-contacts', requireAuth, (req: AuthedRequest, res: Response) => {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    const db = loadDb();
    const existingPhones = new Set(db.ops.contacts.map((c) => c.phone.replace(/\s+/g, '')));
    let added = 0;
    for (const row of rows.slice(0, 100)) {
      const name = clamp(row?.name, 120);
      const phone = clamp(row?.phone, 30).replace(/[^0-9+\-\s()]/g, '');
      const contactFor = clamp(row?.contactFor, 300);
      if (!name || phone.length < 5 || !contactFor) continue;
      const normalized = phone.replace(/\s+/g, '');
      if (existingPhones.has(normalized)) continue;
      existingPhones.add(normalized);
      const category = ['Engineer', 'Vendor', 'Consultant', 'Support'].includes(row?.category)
        ? row.category
        : 'Vendor';
      db.ops.contacts.push({
        id: makeId('csv'),
        name,
        phone,
        contactFor,
        category,
        availability: clamp(row?.availability || 'Standard Hours', 120),
        ownerId: req.currentUser?.id || 'admin',
      });
      added++;
    }
    db.ops.contacts.sort((a, b) => a.name.localeCompare(b.name));
    saveDb(db);
    res.json({ added, contacts: db.ops.contacts });
  });

  app.post('/api/ops/import-starter', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const bundle = buildStarterOpsBundle();
    const ownerId = req.currentUser?.id || 'admin';
    let count = 0;
    for (const t of bundle.tickets) {
      db.ops.tickets.unshift({ id: makeId('tkt'), ...t, ownerId });
      count++;
    }
    for (const c of bundle.customers) {
      db.ops.customerAccounts.unshift({ id: makeId('acc'), ...c, ownerId });
      count++;
    }
    for (const a of bundle.assignments) {
      db.ops.assignments.unshift({ id: makeId('asg'), ...a, ownerId });
      count++;
    }
    for (const k of bundle.knowledge) {
      db.ops.knowledgeArticles.unshift({ id: makeId('sop'), ...k, ownerId });
      count++;
    }
    saveDb(db);
    res.json({ added: count, ops: db.ops });
  });

  function sanitizeOpsPayload(
    col: OpsCollectionName,
    raw: unknown
  ): Record<string, unknown> {
    const body = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
    switch (col) {
      case 'contacts':
        return {
          ...(body.name !== undefined ? { name: clamp(body.name, 120) } : {}),
          ...(body.phone !== undefined
            ? { phone: clamp(body.phone, 30).replace(/[^0-9+\-\s()]/g, '') }
            : {}),
          ...(body.contactFor !== undefined ? { contactFor: clamp(body.contactFor, 300) } : {}),
          ...(body.category !== undefined &&
          ['Engineer', 'Vendor', 'Consultant', 'Support'].includes(String(body.category))
            ? { category: String(body.category) }
            : {}),
          ...(body.availability !== undefined
            ? { availability: clamp(body.availability, 120) }
            : {}),
        };
      case 'assignments':
        return {
          ...(body.assignmentDate !== undefined
            ? { assignmentDate: clamp(body.assignmentDate, 30) }
            : {}),
          ...(body.title !== undefined ? { title: clamp(body.title, 160) } : {}),
          ...(body.assigneeName !== undefined
            ? { assigneeName: clamp(body.assigneeName, 120) }
            : {}),
          ...(body.clientName !== undefined ? { clientName: clamp(body.clientName, 140) } : {}),
          ...(body.priority !== undefined &&
          ['Low', 'Medium', 'High', 'Urgent'].includes(String(body.priority))
            ? { priority: String(body.priority) }
            : {}),
          ...(body.status !== undefined &&
          ['Pending', 'In Progress', 'Completed', 'Blocked'].includes(String(body.status))
            ? { status: String(body.status) }
            : {}),
          ...(body.notes !== undefined ? { notes: clamp(body.notes, 1000) } : {}),
        };
      case 'knowledgeArticles':
        return {
          ...(body.title !== undefined ? { title: clamp(body.title, 160) } : {}),
          ...(body.category !== undefined ? { category: clamp(body.category, 80) } : {}),
          ...(body.audience !== undefined ? { audience: clamp(body.audience, 100) } : {}),
          ...(body.summary !== undefined ? { summary: clamp(body.summary, 300) } : {}),
          ...(body.content !== undefined ? { content: clamp(body.content, 8000) } : {}),
          ...(body.updatedBy !== undefined ? { updatedBy: clamp(body.updatedBy, 120) } : {}),
        };
      case 'tickets':
        return {
          ...(body.docketNumber !== undefined
            ? { docketNumber: clamp(body.docketNumber, 40).replace(/[^A-Za-z0-9\-/]/g, '') }
            : {}),
          ...(body.generatedDate !== undefined
            ? { generatedDate: clamp(body.generatedDate, 30) }
            : {}),
          ...(body.ticketOwnerName !== undefined
            ? { ticketOwnerName: clamp(body.ticketOwnerName, 120) }
            : {}),
          ...(body.clientName !== undefined ? { clientName: clamp(body.clientName, 140) } : {}),
          ...(body.issueDescription !== undefined
            ? { issueDescription: clamp(body.issueDescription, 2000) }
            : {}),
          ...(body.primaryContact !== undefined
            ? { primaryContact: clamp(body.primaryContact, 140) }
            : {}),
          ...(body.primaryEngineer !== undefined
            ? { primaryEngineer: clamp(body.primaryEngineer, 120) }
            : {}),
          ...(body.priority !== undefined &&
          ['Low', 'Medium', 'High', 'Critical'].includes(String(body.priority))
            ? { priority: String(body.priority) }
            : {}),
          ...(body.status !== undefined &&
          ['Open', 'In Progress', 'Resolved', 'Closed'].includes(String(body.status))
            ? { status: String(body.status) }
            : {}),
          ...(body.rca !== undefined ? { rca: clamp(body.rca, 2000) } : {}),
          ...(body.closedDate !== undefined ? { closedDate: clamp(body.closedDate, 30) } : {}),
        };
      case 'customerAccounts':
        return {
          ...(body.accountNumber !== undefined
            ? { accountNumber: clamp(body.accountNumber, 40).replace(/[^A-Za-z0-9\-/]/g, '') }
            : {}),
          ...(body.customerName !== undefined
            ? { customerName: clamp(body.customerName, 140) }
            : {}),
          ...(body.contactPerson !== undefined
            ? { contactPerson: clamp(body.contactPerson, 120) }
            : {}),
          ...(body.phone !== undefined
            ? { phone: clamp(body.phone, 30).replace(/[^0-9+\-\s()]/g, '') }
            : {}),
          ...(body.email !== undefined ? { email: clamp(body.email, 120) } : {}),
          ...(body.stage !== undefined &&
          ['Approached', 'Proposal Sent', 'Active', 'Expiring Soon', 'Churned'].includes(
            String(body.stage)
          )
            ? { stage: String(body.stage) }
            : {}),
          ...(body.planType !== undefined &&
          ['None', 'Free', 'Paid'].includes(String(body.planType))
            ? { planType: String(body.planType) }
            : {}),
          ...(body.planName !== undefined ? { planName: clamp(body.planName, 100) } : {}),
          ...(body.joiningDate !== undefined ? { joiningDate: clamp(body.joiningDate, 30) } : {}),
          ...(body.endDate !== undefined ? { endDate: clamp(body.endDate, 30) } : {}),
          ...(body.notes !== undefined ? { notes: clamp(body.notes, 1000) } : {}),
        };
    }
  }

  // =========================================================================
  // 3B. CLIENT ACCOUNTS & SERVICE MANAGEMENT ROUTES (ISOLATED PER CLIENT)
  // =========================================================================

  const SERVICE_CATEGORIES = new Set([
    'Hardware Replacement',
    'Hardware Update',
    'Software Update',
    'Network/Security',
    'Routine Maintenance',
    'General Support',
  ]);
  const SERVICE_LOG_STATUSES = new Set(['Completed', 'In Progress', 'Follow-Up Required']);
  const PLANNED_PRIORITIES = new Set(['Low', 'Medium', 'High']);
  const PLANNED_STATUSES = new Set(['Scheduled', 'In Progress', 'Completed', 'Postponed']);

  app.post('/api/ops/serviceClients', requireAuth, (req: AuthedRequest, res: Response) => {
    const clientName = clamp(req.body?.clientName, 160);
    const serviceStartDate = clamp(req.body?.serviceStartDate, 30) || new Date().toISOString().slice(0, 10);
    if (!clientName) {
      return res.status(400).json({ error: 'Client Name is required.' });
    }
    const db = loadDb();
    const now = new Date().toISOString();
    const client = {
      id: makeId('scl'),
      clientName,
      location: clamp(req.body?.location, 240),
      contactPerson: clamp(req.body?.contactPerson, 120),
      contactPhone: clamp(req.body?.contactPhone, 30).replace(/[^0-9+\-\s()]/g, ''),
      contactEmail: clamp(req.body?.contactEmail, 120),
      serviceStartDate,
      notes: clamp(req.body?.notes, 1000),
      serviceLogs: [],
      plannedActivities: [],
      ownerId: req.currentUser?.id || 'admin',
      createdAt: now,
      updatedAt: now,
    };
    db.ops.serviceClients.push(client);
    saveDb(db);
    return res.status(201).json({ id: client.id, client });
  });

  app.put('/api/ops/serviceClients/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const target = db.ops.serviceClients.find((c) => c.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'Client account not found.' });

    const clientName = clamp(req.body?.clientName, 160);
    if (!clientName) return res.status(400).json({ error: 'Client Name is required.' });

    target.clientName = clientName;
    target.location = clamp(req.body?.location, 240);
    target.contactPerson = clamp(req.body?.contactPerson, 120);
    target.contactPhone = clamp(req.body?.contactPhone, 30).replace(/[^0-9+\-\s()]/g, '');
    target.contactEmail = clamp(req.body?.contactEmail, 120);
    target.serviceStartDate = clamp(req.body?.serviceStartDate, 30) || target.serviceStartDate;
    target.notes = clamp(req.body?.notes, 1000);
    target.updatedAt = new Date().toISOString();
    saveDb(db);
    return res.json({ client: target });
  });

  app.delete('/api/ops/serviceClients/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const idx = db.ops.serviceClients.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Client account not found.' });
    db.ops.serviceClients.splice(idx, 1);
    saveDb(db);
    return res.json({ ok: true });
  });

  app.post('/api/ops/serviceClients/:id/logs', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const client = db.ops.serviceClients.find((c) => c.id === req.params.id);
    if (!client) return res.status(404).json({ error: 'Client account not found.' });

    const date = clamp(req.body?.date, 30) || new Date().toISOString().slice(0, 10);
    const summary = clamp(req.body?.summary, 200);
    if (!summary) return res.status(400).json({ error: 'Summary / Component Changed is required.' });

    const rawCat = String(req.body?.category ?? 'General Support');
    const category = (SERVICE_CATEGORIES.has(rawCat) ? rawCat : 'General Support') as
      | 'Hardware Replacement'
      | 'Hardware Update'
      | 'Software Update'
      | 'Network/Security'
      | 'Routine Maintenance'
      | 'General Support';
    const rawStatus = String(req.body?.status ?? 'Completed');
    const status = (SERVICE_LOG_STATUSES.has(rawStatus) ? rawStatus : 'Completed') as
      | 'Completed'
      | 'In Progress'
      | 'Follow-Up Required';

    const now = new Date().toISOString();
    const entry = {
      id: makeId('slog'),
      date,
      category,
      affectedAsset: clamp(req.body?.affectedAsset, 140),
      summary,
      detailedNotes: clamp(req.body?.detailedNotes, 3000),
      status,
      createdAt: now,
      updatedAt: now,
    };
    client.serviceLogs.unshift(entry);
    client.updatedAt = now;
    saveDb(db);
    return res.status(201).json({ entry });
  });

  app.put(
    '/api/ops/serviceClients/:id/logs/:logId',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const db = loadDb();
      const client = db.ops.serviceClients.find((c) => c.id === req.params.id);
      if (!client) return res.status(404).json({ error: 'Client account not found.' });
      const entry = client.serviceLogs.find((l) => l.id === req.params.logId);
      if (!entry) return res.status(404).json({ error: 'Service log entry not found.' });

      const summary = clamp(req.body?.summary, 200);
      if (!summary) return res.status(400).json({ error: 'Summary / Component Changed is required.' });

      const rawCat = String(req.body?.category ?? entry.category);
      const rawStatus = String(req.body?.status ?? entry.status);
      const now = new Date().toISOString();

      entry.date = clamp(req.body?.date, 30) || entry.date;
      entry.category = (SERVICE_CATEGORIES.has(rawCat) ? rawCat : entry.category) as typeof entry.category;
      entry.affectedAsset = clamp(req.body?.affectedAsset, 140);
      entry.summary = summary;
      entry.detailedNotes = clamp(req.body?.detailedNotes, 3000);
      entry.status = (SERVICE_LOG_STATUSES.has(rawStatus) ? rawStatus : entry.status) as typeof entry.status;
      entry.updatedAt = now;
      client.updatedAt = now;
      saveDb(db);
      return res.json({ entry });
    }
  );

  app.delete(
    '/api/ops/serviceClients/:id/logs/:logId',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const db = loadDb();
      const client = db.ops.serviceClients.find((c) => c.id === req.params.id);
      if (!client) return res.status(404).json({ error: 'Client account not found.' });
      const idx = client.serviceLogs.findIndex((l) => l.id === req.params.logId);
      if (idx === -1) return res.status(404).json({ error: 'Service log entry not found.' });
      client.serviceLogs.splice(idx, 1);
      client.updatedAt = new Date().toISOString();
      saveDb(db);
      return res.json({ ok: true });
    }
  );

  app.post(
    '/api/ops/serviceClients/:id/planned',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const db = loadDb();
      const client = db.ops.serviceClients.find((c) => c.id === req.params.id);
      if (!client) return res.status(404).json({ error: 'Client account not found.' });

      const targetDate = clamp(req.body?.targetDate, 30);
      const title = clamp(req.body?.title, 180);
      if (!targetDate || !title) {
        return res.status(400).json({ error: 'Target Date and Activity Title are required.' });
      }

      const rawCat = String(req.body?.category ?? 'Routine Maintenance');
      const rawPri = String(req.body?.priority ?? 'Medium');
      const rawStatus = String(req.body?.status ?? 'Scheduled');
      const now = new Date().toISOString();

      const activity = {
        id: makeId('plan'),
        targetDate,
        title,
        description: clamp(req.body?.description, 2000),
        category: (SERVICE_CATEGORIES.has(rawCat) ? rawCat : 'Routine Maintenance') as
          | 'Hardware Replacement'
          | 'Hardware Update'
          | 'Software Update'
          | 'Network/Security'
          | 'Routine Maintenance'
          | 'General Support',
        affectedAsset: clamp(req.body?.affectedAsset, 140),
        priority: (PLANNED_PRIORITIES.has(rawPri) ? rawPri : 'Medium') as 'Low' | 'Medium' | 'High',
        status: (PLANNED_STATUSES.has(rawStatus) ? rawStatus : 'Scheduled') as
          | 'Scheduled'
          | 'In Progress'
          | 'Completed'
          | 'Postponed',
        createdAt: now,
        updatedAt: now,
      };
      client.plannedActivities.push(activity);
      client.updatedAt = now;
      saveDb(db);
      return res.status(201).json({ activity });
    }
  );

  app.put(
    '/api/ops/serviceClients/:id/planned/:activityId',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const db = loadDb();
      const client = db.ops.serviceClients.find((c) => c.id === req.params.id);
      if (!client) return res.status(404).json({ error: 'Client account not found.' });
      const activity = client.plannedActivities.find((a) => a.id === req.params.activityId);
      if (!activity) return res.status(404).json({ error: 'Planned activity not found.' });

      const title = clamp(req.body?.title, 180);
      if (!title) return res.status(400).json({ error: 'Activity Title is required.' });

      const rawCat = String(req.body?.category ?? activity.category);
      const rawPri = String(req.body?.priority ?? activity.priority);
      const rawStatus = String(req.body?.status ?? activity.status);
      const now = new Date().toISOString();

      activity.targetDate = clamp(req.body?.targetDate, 30) || activity.targetDate;
      activity.title = title;
      activity.description = clamp(req.body?.description, 2000);
      activity.category = (SERVICE_CATEGORIES.has(rawCat) ? rawCat : activity.category) as typeof activity.category;
      activity.affectedAsset = clamp(req.body?.affectedAsset, 140);
      activity.priority = (PLANNED_PRIORITIES.has(rawPri) ? rawPri : activity.priority) as typeof activity.priority;
      activity.status = (PLANNED_STATUSES.has(rawStatus) ? rawStatus : activity.status) as typeof activity.status;
      activity.updatedAt = now;
      client.updatedAt = now;
      saveDb(db);
      return res.json({ activity });
    }
  );

  app.delete(
    '/api/ops/serviceClients/:id/planned/:activityId',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const db = loadDb();
      const client = db.ops.serviceClients.find((c) => c.id === req.params.id);
      if (!client) return res.status(404).json({ error: 'Client account not found.' });
      const idx = client.plannedActivities.findIndex((a) => a.id === req.params.activityId);
      if (idx === -1) return res.status(404).json({ error: 'Planned activity not found.' });
      client.plannedActivities.splice(idx, 1);
      client.updatedAt = new Date().toISOString();
      saveDb(db);
      return res.json({ ok: true });
    }
  );

  // One-click workflow automation: mark Planned Activity as Completed AND copy to Completed Service Log
  app.post(
    '/api/ops/serviceClients/:id/planned/:activityId/complete',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const db = loadDb();
      const client = db.ops.serviceClients.find((c) => c.id === req.params.id);
      if (!client) return res.status(404).json({ error: 'Client account not found.' });
      const activity = client.plannedActivities.find((a) => a.id === req.params.activityId);
      if (!activity) return res.status(404).json({ error: 'Planned activity not found.' });

      const completionDate =
        clamp(req.body?.completionDate, 30) || new Date().toISOString().slice(0, 10);
      const now = new Date().toISOString();

      let logEntry = activity.loggedServiceId
        ? client.serviceLogs.find((l) => l.id === activity.loggedServiceId) || null
        : null;

      if (!logEntry) {
        logEntry = {
          id: makeId('slog'),
          date: completionDate,
          category: activity.category || 'Routine Maintenance',
          affectedAsset: activity.affectedAsset || '',
          summary: activity.title,
          detailedNotes:
            activity.description ||
            `Completed from Planned Activity originally scheduled for ${activity.targetDate}.`,
          status: 'Completed',
          sourcePlannedActivityId: activity.id,
          createdAt: now,
          updatedAt: now,
        };
        client.serviceLogs.unshift(logEntry);
      }

      activity.status = 'Completed';
      activity.completedDate = completionDate;
      activity.loggedServiceId = logEntry.id;
      activity.updatedAt = now;
      client.updatedAt = now;
      saveDb(db);

      return res.json({ activity, logEntry });
    }
  );

  app.post('/api/ops/:collection', requireAuth, (req: AuthedRequest, res: Response) => {
    const col = req.params.collection as OpsCollectionName;
    if (!VALID_COLLECTIONS.has(col)) {
      return res.status(400).json({ error: 'Unknown operational collection.' });
    }
    const db = loadDb();
    const id = makeId(col.slice(0, 3));
    const now = new Date().toISOString();
    const item = {
      ...sanitizeOpsPayload(col, req.body),
      id,
      ownerId: req.currentUser?.id || 'admin',
      createdAt: now,
      updatedAt: now,
    };
    const list = db.ops[col] as unknown as Array<Record<string, unknown>>;
    list.unshift(item);
    saveDb(db);
    return res.status(201).json({ id, item });
  });

  app.put('/api/ops/:collection/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const col = req.params.collection as OpsCollectionName;
    if (!VALID_COLLECTIONS.has(col)) {
      return res.status(400).json({ error: 'Unknown operational collection.' });
    }
    const db = loadDb();
    const list = db.ops[col] as unknown as Array<Record<string, unknown>>;
    const idx = list.findIndex((item) => item.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Record not found.' });
    list[idx] = {
      ...list[idx],
      ...sanitizeOpsPayload(col, req.body),
      id: req.params.id,
      ownerId: list[idx].ownerId,
      updatedAt: new Date().toISOString(),
    };
    saveDb(db);
    return res.json({ item: list[idx] });
  });

  app.delete('/api/ops/:collection/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const col = req.params.collection as OpsCollectionName;
    if (!VALID_COLLECTIONS.has(col)) {
      return res.status(400).json({ error: 'Unknown operational collection.' });
    }
    const db = loadDb();
    const list = db.ops[col] as unknown as Array<Record<string, unknown>>;
    const idx = list.findIndex((item) => item.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Record not found.' });
    list.splice(idx, 1);
    saveDb(db);
    return res.json({ ok: true });
  });

  // =========================================================================
  // 4. FRONTEND STATIC / VITE MIDDLEWARE
  // =========================================================================

  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd =
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.K_SERVICE) ||
    (fs.existsSync(path.resolve(distDir, 'index.html')) && process.env.npm_lifecycle_event === 'start');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CNS Aegis server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
