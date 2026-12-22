import { LOGO_PNG } from './logo.js';
import type { PasswordLinkMail } from './mailer.js';

const time = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Karachi',
});

const LOGO_ID = 'logo@one-inbox';

// The colours of the web app.
const INK = '#1c1b18';
const PENCIL = '#55544d';
const LINE = '#e3e2dc';
const PAPER = '#f4f3ef';
const MARKER = '#ffe100';
const FONT = "'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

interface Email {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
  readonly attachments: {
    readonly filename: string;
    readonly content: Buffer;
    readonly contentType: string;
    readonly contentDisposition: 'inline';
    readonly cid: string;
  }[];
}

/** The same message twice: as a designed page, and as plain text for programs that prefer it. */
export function passwordLinkEmail(
  { to, isNewAccount, token, expiresAt }: PasswordLinkMail,
  webOrigin: string,
): Email {
  const words = isNewAccount
    ? {
        subject: 'Set up your One Inbox account',
        title: 'Welcome to One Inbox',
        reason: 'An account has been created for you. Choose a password to start using it.',
        button: 'Choose your password',
      }
    : {
        subject: 'Reset your One Inbox password',
        title: 'Reset your password',
        reason: 'An admin has sent you a link to choose a new password for One Inbox.',
        button: 'Choose a new password',
      };
  // The part after # never reaches a server, so the secret does not end up in any log.
  const link = `${webOrigin}/set-password#${token}`;
  const expiry = `${time.format(new Date(expiresAt))} (Pakistan time)`;
  const login = `You log in with: ${to.address}`;
  const safety =
    'Please do not forward this email: whoever opens the link can choose your password.';
  const ignore = 'If you did not expect this email, you can ignore it.';

  return {
    subject: words.subject,
    text: `${words.title}

Hello ${to.name},

${words.reason}

${words.button}:
${link}

${login}
The link works once, until ${expiry}.

${safety} ${ignore}

One Inbox, Itehad Town
`,
    html: page({
      title: words.title,
      preview: words.reason,
      body: `
        ${paragraph(`Hello ${escapeHtml(to.name)},`)}
        ${paragraph(words.reason)}
        ${button(words.button, link)}
        ${details([
          ['Your login email', to.address],
          ['Link works once, until', expiry],
        ])}
        ${paragraph('If the button does not work, copy this address into your browser:', true)}
        <p style="margin:0 0 24px;font-size:13px;line-height:20px;word-break:break-all;"><a href="${escapeHtml(link)}" style="color:${INK};">${escapeHtml(link)}</a></p>
        ${paragraph(safety, true)}`,
      footer: ignore,
    }),
    attachments: [
      {
        filename: 'one-inbox.png',
        content: LOGO_PNG,
        contentType: 'image/png',
        contentDisposition: 'inline',
        cid: LOGO_ID,
      },
    ],
  };
}

/** Names are typed by people, so nothing in them may become markup. */
function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// Mail programs ignore style sheets and modern layout, so this uses tables and inline styles.

function paragraph(html: string, small = false): string {
  const size = small
    ? `margin:0 0 8px;font-size:13px;line-height:20px;color:${PENCIL};`
    : `margin:0 0 16px;font-size:16px;line-height:25px;color:${INK};`;
  return `<p style="${size}">${html}</p>`;
}

function button(label: string, link: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 28px;"><tr>
          <td bgcolor="${INK}" style="border-radius:6px;"><a href="${escapeHtml(link)}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:700;line-height:20px;color:#ffffff;text-decoration:none;">${label}</a></td>
        </tr></table>`;
}

function details(rows: [label: string, value: string][]): string {
  const cells = rows.map(
    ([label, value], index) =>
      `<tr><td style="padding:12px 16px;${
        index === 0 ? '' : `border-top:1px solid ${LINE};`
      }font-family:${FONT};font-size:14px;line-height:21px;color:${INK};"><span style="color:${PENCIL};">${label}</span><br><strong>${escapeHtml(value)}</strong></td></tr>`,
  );
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAPER}" style="margin:0 0 24px;border-radius:6px;">${cells.join('')}</table>`;
}

function page(parts: { title: string; preview: string; body: string; footer: string }): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${parts.title}</title>
</head>
<body style="margin:0;padding:0;background:${PAPER};">
  <div style="display:none;max-height:0;overflow:hidden;">${parts.preview}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAPER}"><tr><td align="center" style="padding:32px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
      <tr><td bgcolor="${MARKER}" style="padding:20px 32px 20px 24px;border-radius:8px 8px 0 0;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="padding-right:4px;"><img src="cid:${LOGO_ID}" width="40" height="40" alt="" style="display:block;border:0;"></td>
          <td style="font-family:${FONT};font-size:20px;font-weight:800;line-height:24px;color:${INK};">One Inbox</td>
        </tr></table>
      </td></tr>
      <tr><td bgcolor="#ffffff" style="padding:36px 32px 28px;border:1px solid ${LINE};border-top:0;border-radius:0 0 8px 8px;font-family:${FONT};">
        <h1 style="margin:0 0 20px;font-size:26px;line-height:32px;font-weight:800;color:${INK};">${parts.title}</h1>
        ${parts.body}
      </td></tr>
      <tr><td style="padding:20px 32px;font-family:${FONT};font-size:12px;line-height:19px;color:${PENCIL};">
        ${parts.footer}<br>One Inbox, the staff inbox of Itehad Town
      </td></tr>
    </table>
  </td></tr></table>
</body>
</html>
`;
}
