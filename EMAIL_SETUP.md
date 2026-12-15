# CNS Aegis — Invite-Only Auth & Automated Email Alerts Setup

Every login attempt (successful or failed) and every new access request triggers an asynchronous email alert to both configured administrator addresses:
- `ADMIN_EMAIL_1` (default: `sonanesushim@gmail.com`)
- `ADMIN_EMAIL_2` (default: `cnsages@gmail.com`)

## Activating Live Email Delivery

Open **Settings → Secrets** in AI Studio (or configure your hosting environment variables) and add **one** of the following provider setups:

### Option A: Resend (Recommended — Fastest Setup)
```env
EMAIL_PROVIDER=resend
EMAIL_API_KEY=re_xxxxxxxxxxxxxxxxxxxx
EMAIL_FROM=CNS Aegis Security <onboarding@resend.dev>
ADMIN_EMAIL_1=sonanesushim@gmail.com
ADMIN_EMAIL_2=cnsages@gmail.com
```

### Option B: SendGrid
```env
EMAIL_PROVIDER=sendgrid
EMAIL_API_KEY=SG.xxxxxxxxxxxxxxxxxxxx
EMAIL_FROM=security@yourdomain.com
ADMIN_EMAIL_1=sonanesushim@gmail.com
ADMIN_EMAIL_2=cnsages@gmail.com
```

### Option C: Google Apps Script Web App (Zero-Cost Gmail Delivery)
1. Create a Google Apps Script at `script.google.com` with:
```javascript
function doPost(e) {
  const payload = JSON.parse(e.postData.contents);
  const recipients = Array.isArray(payload.to) ? payload.to.join(',') : payload.to;
  MailApp.sendEmail({
    to: recipients,
    subject: payload.subject,
    body: payload.text,
    htmlBody: payload.html
  });
  return ContentService.createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}
```
2. Deploy as **Web App** (Execute as: *Me*, Access: *Anyone*) and copy the `https://script.google.com/macros/s/.../exec` URL.
3. Add to Secrets:
```env
EMAIL_WEBHOOK_URL=https://script.google.com/macros/s/YOUR_DEPLOY_ID/exec
ADMIN_EMAIL_1=sonanesushim@gmail.com
ADMIN_EMAIL_2=cnsages@gmail.com
```

### Option D: SMTP (Gmail App Password / Office 365 / Zoho)
```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-sender@gmail.com
SMTP_PASS=your-16-char-app-password
EMAIL_FROM=CNS Aegis Security <your-sender@gmail.com>
```

## Master Admin Account
- On first launch, if `MASTER_ADMIN_PASSWORD` is not set in Secrets, use the inline **First-Run Master Admin Setup** form on the login page to set your Master Admin username and password (stored as a salted `scrypt` hash on the server).
- Alternatively, set `MASTER_ADMIN_USERNAME` and `MASTER_ADMIN_PASSWORD` directly in Secrets; environment variables always take precedence.
