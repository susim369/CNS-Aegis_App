import nodemailer from 'nodemailer';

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

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getAdminRecipients(): string[] {
  const primary = (process.env.ADMIN_EMAIL_1 || 'sonanesushim@gmail.com').trim();
  const secondary = (process.env.ADMIN_EMAIL_2 || 'cnsages@gmail.com').trim();
  const set = new Set<string>();
  if (primary) set.add(primary);
  if (secondary) set.add(secondary);
  return Array.from(set);
}

function isSafeWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function detectEmailProvider(): EmailConfigStatus {
  const adminRecipients = getAdminRecipients();
  const fromAddress = (process.env.EMAIL_FROM || 'CNS Aegis Security <security@cnsaegis.com>').trim();
  const explicit = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  const apiKey = (process.env.EMAIL_API_KEY || '').trim();
  const webhookUrl = (process.env.EMAIL_WEBHOOK_URL || '').trim();
  const smtpHost = (process.env.SMTP_HOST || '').trim();
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();

  if (explicit === 'resend' || (!explicit && apiKey.startsWith('re_'))) {
    return {
      provider: apiKey ? 'resend' : 'unconfigured',
      configured: Boolean(apiKey),
      adminRecipients,
      fromAddress,
    };
  }
  if (explicit === 'sendgrid' || (!explicit && apiKey.startsWith('SG.'))) {
    return {
      provider: apiKey ? 'sendgrid' : 'unconfigured',
      configured: Boolean(apiKey),
      adminRecipients,
      fromAddress,
    };
  }
  if (webhookUrl && isSafeWebhookUrl(webhookUrl)) {
    return {
      provider: 'webhook',
      configured: true,
      adminRecipients,
      fromAddress,
    };
  }
  if (smtpHost && smtpUser && smtpPass) {
    return {
      provider: 'smtp',
      configured: true,
      adminRecipients,
      fromAddress,
    };
  }
  if (apiKey) {
    return {
      provider: 'resend',
      configured: true,
      adminRecipients,
      fromAddress,
    };
  }
  return {
    provider: 'unconfigured',
    configured: false,
    adminRecipients,
    fromAddress,
  };
}

async function sendEmailRaw(params: {
  to: string[];
  subject: string;
  text: string;
  html: string;
  meta?: Record<string, unknown>;
}): Promise<EmailDispatchResult> {
  const cfg = detectEmailProvider();
  const recipients = params.to.filter(Boolean);
  if (recipients.length === 0) {
    return { delivered: false, provider: cfg.provider, detail: 'No recipients configured.' };
  }

  if (!cfg.configured || cfg.provider === 'unconfigured') {
    console.info(
      `[CNS Aegis Email Alert - Pending Provider Setup] To: ${recipients.join(', ')} | Subject: ${params.subject}`
    );
    return {
      delivered: false,
      provider: 'unconfigured',
      detail: 'Logged on server (configure EMAIL_API_KEY, EMAIL_WEBHOOK_URL, or SMTP_* in Secrets for live delivery).',
    };
  }

  try {
    if (cfg.provider === 'resend') {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.EMAIL_API_KEY?.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: cfg.fromAddress,
          to: recipients,
          subject: params.subject,
          text: params.text,
          html: params.html,
        }),
      });
      if (!resp.ok) {
        const errBody = await resp.text();
        return {
          delivered: false,
          provider: 'resend',
          detail: `Resend API responded ${resp.status}: ${errBody.slice(0, 180)}`,
        };
      }
      return { delivered: true, provider: 'resend', detail: 'Delivered via Resend' };
    }

    if (cfg.provider === 'sendgrid') {
      const resp = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.EMAIL_API_KEY?.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalizations: [{ to: recipients.map((email) => ({ email })) }],
          from: { email: cfg.fromAddress.replace(/^.*<([^>]+)>$/, '$1') },
          subject: params.subject,
          content: [
            { type: 'text/plain', value: params.text },
            { type: 'text/html', value: params.html },
          ],
        }),
      });
      if (!resp.ok) {
        const errBody = await resp.text();
        return {
          delivered: false,
          provider: 'sendgrid',
          detail: `SendGrid API responded ${resp.status}: ${errBody.slice(0, 180)}`,
        };
      }
      return { delivered: true, provider: 'sendgrid', detail: 'Delivered via SendGrid' };
    }

    if (cfg.provider === 'webhook') {
      const webhookUrl = (process.env.EMAIL_WEBHOOK_URL || '').trim();
      if (!isSafeWebhookUrl(webhookUrl)) {
        return {
          delivered: false,
          provider: 'webhook',
          detail: 'Webhook URL must use HTTPS and a public hostname.',
        };
      }
      const resp = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: recipients,
          subject: params.subject,
          text: params.text,
          html: params.html,
          meta: params.meta || {},
        }),
      });
      if (!resp.ok) {
        return {
          delivered: false,
          provider: 'webhook',
          detail: `Webhook responded ${resp.status}`,
        };
      }
      return { delivered: true, provider: 'webhook', detail: 'Dispatched via HTTPS Webhook' };
    }

    if (cfg.provider === 'smtp') {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST?.trim(),
        port: Number(process.env.SMTP_PORT || 587),
        secure: String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true',
        auth: {
          user: process.env.SMTP_USER?.trim(),
          pass: process.env.SMTP_PASS?.trim(),
        },
      });
      await transporter.sendMail({
        from: cfg.fromAddress,
        to: recipients.join(', '),
        subject: params.subject,
        text: params.text,
        html: params.html,
      });
      return { delivered: true, provider: 'smtp', detail: 'Delivered via SMTP' };
    }

    return { delivered: false, provider: 'unconfigured', detail: 'No provider matched.' };
  } catch (err) {
    return {
      delivered: false,
      provider: cfg.provider,
      detail: err instanceof Error ? err.message : 'Email delivery error',
    };
  }
}

export async function sendLoginAlertEmail(details: {
  timestamp: string;
  username: string;
  success: boolean;
  statusLabel: string;
  userAgent: string;
  ip: string;
  location: string;
}): Promise<EmailDispatchResult> {
  const statusWord = details.success ? 'SUCCESS' : 'FAILED';
  const subject = `[Security Alert] Login Attempt on Application - ${statusWord}`;
  const text = [
    `CNS Aegis Security Alert — Login Attempt (${statusWord})`,
    `------------------------------------------------------`,
    `Timestamp: ${details.timestamp}`,
    `Attempted Username: ${details.username}`,
    `Attempt Status: ${details.statusLabel}`,
    `IP / Location: ${details.ip}${details.location ? ` (${details.location})` : ''}`,
    `User Agent / Browser: ${details.userAgent}`,
  ].join('\n');

  const html = `
    <div style="font-family: 'DM Sans', Arial, sans-serif; color: #0F172A; max-width: 600px; border: 1px solid #E2E8F0;">
      <div style="background: #004AAD; color: #FFFFFF; padding: 18px 24px;">
        <strong style="font-size: 16px;">CNS <span style="color: #FE9A00; font-style: italic;">Aegis</span></strong>
        <span style="float: right; font-size: 12px; color: #EBF2FC;">Security Alert</span>
      </div>
      <div style="padding: 24px;">
        <h2 style="margin: 0 0 12px; font-size: 18px; color: ${details.success ? '#004AAD' : '#B85D00'};">
          Login Attempt: ${escapeHtml(statusWord)}
        </h2>
        <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
          <tr><td style="padding: 8px 0; color: #64748B; border-bottom: 1px solid #F1F5F9;">Timestamp</td><td style="padding: 8px 0; font-family: monospace; border-bottom: 1px solid #F1F5F9;">${escapeHtml(details.timestamp)}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748B; border-bottom: 1px solid #F1F5F9;">Attempted Username</td><td style="padding: 8px 0; font-weight: 600; border-bottom: 1px solid #F1F5F9;">${escapeHtml(details.username)}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748B; border-bottom: 1px solid #F1F5F9;">Attempt Status</td><td style="padding: 8px 0; font-weight: 600; border-bottom: 1px solid #F1F5F9;">${escapeHtml(details.statusLabel)}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748B; border-bottom: 1px solid #F1F5F9;">IP / Location</td><td style="padding: 8px 0; font-family: monospace; border-bottom: 1px solid #F1F5F9;">${escapeHtml(details.ip)}${details.location ? ` (${escapeHtml(details.location)})` : ''}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748B;">User Agent</td><td style="padding: 8px 0; font-size: 12px; color: #334155;">${escapeHtml(details.userAgent)}</td></tr>
        </table>
      </div>
    </div>
  `;

  return sendEmailRaw({
    to: getAdminRecipients(),
    subject,
    text,
    html,
    meta: { event: 'login_attempt', ...details },
  });
}

export async function sendAccessRequestAlertEmail(details: {
  fullName: string;
  email: string;
  desiredUsername: string;
  organizationRole: string;
  reason: string;
  timestamp: string;
  adminPanelUrl: string;
}): Promise<EmailDispatchResult> {
  const subject = `[Access Request] New User Awaiting Approval - ${details.fullName}`;
  const text = [
    `CNS Aegis — New Invite-Only Access Request`,
    `------------------------------------------`,
    `Full Name: ${details.fullName}`,
    `Email Address: ${details.email}`,
    `Requested Username: ${details.desiredUsername}`,
    `Organization / Role: ${details.organizationRole}`,
    `Reason for Access: ${details.reason}`,
    `Timestamp: ${details.timestamp}`,
    `Admin Control Panel: ${details.adminPanelUrl}`,
  ].join('\n');

  const safeUrl =
    details.adminPanelUrl.startsWith('http://') || details.adminPanelUrl.startsWith('https://')
      ? details.adminPanelUrl
      : '#';

  const html = `
    <div style="font-family: 'DM Sans', Arial, sans-serif; color: #0F172A; max-width: 600px; border: 1px solid #E2E8F0;">
      <div style="background: #004AAD; color: #FFFFFF; padding: 18px 24px;">
        <strong style="font-size: 16px;">CNS <span style="color: #FE9A00; font-style: italic;">Aegis</span></strong>
        <span style="float: right; font-size: 12px; color: #EBF2FC;">Access Request</span>
      </div>
      <div style="padding: 24px;">
        <h2 style="margin: 0 0 12px; font-size: 18px; color: #004AAD;">New User Awaiting Admin Approval</h2>
        <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
          <tr><td style="padding: 8px 0; color: #64748B; border-bottom: 1px solid #F1F5F9;">Full Name</td><td style="padding: 8px 0; font-weight: 600; border-bottom: 1px solid #F1F5F9;">${escapeHtml(details.fullName)}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748B; border-bottom: 1px solid #F1F5F9;">Email</td><td style="padding: 8px 0; border-bottom: 1px solid #F1F5F9;">${escapeHtml(details.email)}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748B; border-bottom: 1px solid #F1F5F9;">Requested Username</td><td style="padding: 8px 0; font-family: monospace; font-weight: 600; border-bottom: 1px solid #F1F5F9;">${escapeHtml(details.desiredUsername)}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748B; border-bottom: 1px solid #F1F5F9;">Organization / Role</td><td style="padding: 8px 0; border-bottom: 1px solid #F1F5F9;">${escapeHtml(details.organizationRole)}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748B; border-bottom: 1px solid #F1F5F9;">Reason for Access</td><td style="padding: 8px 0; border-bottom: 1px solid #F1F5F9;">${escapeHtml(details.reason)}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748B;">Submitted At</td><td style="padding: 8px 0; font-family: monospace;">${escapeHtml(details.timestamp)}</td></tr>
        </table>
        <div style="margin-top: 20px;">
          <a href="${escapeHtml(safeUrl)}" style="display: inline-block; background: #FE9A00; color: #0F172A; font-weight: 600; text-decoration: none; padding: 10px 18px; font-size: 13px;">
            Review in Admin Control Panel
          </a>
        </div>
      </div>
    </div>
  `;

  return sendEmailRaw({
    to: getAdminRecipients(),
    subject,
    text,
    html,
    meta: { event: 'access_request', ...details },
  });
}

export async function sendUserCredentialsEmail(details: {
  toEmail: string;
  fullName: string;
  username: string;
  password: string;
  loginUrl: string;
}): Promise<EmailDispatchResult> {
  const subject = `CNS Aegis — Your Account Credentials Have Been Approved`;
  const text = [
    `Hello ${details.fullName},`,
    ``,
    `Your access request for CNS Aegis has been approved by the administrator.`,
    `Username: ${details.username}`,
    `Password: ${details.password}`,
    `Sign In URL: ${details.loginUrl}`,
    ``,
    `Please keep these credentials confidential.`,
  ].join('\n');

  const safeUrl =
    details.loginUrl.startsWith('http://') || details.loginUrl.startsWith('https://')
      ? details.loginUrl
      : '#';

  const html = `
    <div style="font-family: 'DM Sans', Arial, sans-serif; color: #0F172A; max-width: 600px; border: 1px solid #E2E8F0;">
      <div style="background: #004AAD; color: #FFFFFF; padding: 18px 24px;">
        <strong style="font-size: 16px;">CNS <span style="color: #FE9A00; font-style: italic;">Aegis</span></strong>
      </div>
      <div style="padding: 24px;">
        <h2 style="margin: 0 0 12px; font-size: 18px; color: #004AAD;">Access Approved</h2>
        <p style="font-size: 14px; color: #334155;">Hello ${escapeHtml(details.fullName)}, your invite-only CNS Aegis account is now active.</p>
        <div style="background: #F8FAFC; border: 1px solid #E2E8F0; padding: 14px; font-family: monospace; font-size: 13px; margin: 16px 0;">
          <div><strong>Username:</strong> ${escapeHtml(details.username)}</div>
          <div style="margin-top: 6px;"><strong>Password:</strong> ${escapeHtml(details.password)}</div>
        </div>
        <a href="${escapeHtml(safeUrl)}" style="display: inline-block; background: #004AAD; color: #FFFFFF; font-weight: 600; text-decoration: none; padding: 10px 18px; font-size: 13px;">
          Sign In to CNS Aegis
        </a>
      </div>
    </div>
  `;

  return sendEmailRaw({
    to: [details.toEmail],
    subject,
    text,
    html,
    meta: { event: 'credentials_dispatch', username: details.username },
  });
}
