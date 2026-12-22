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

/** Plain text on purpose: it reads well everywhere, and a name in it can never become markup. */
export function passwordLinkEmail(
  { to, isNewAccount, token, expiresAt }: PasswordLinkMail,
  webOrigin: string,
): { subject: string; text: string } {
  const reason = isNewAccount
    ? 'You have a new account in One Inbox. Open this link to choose your password:'
    : 'Open this link to choose a new password for One Inbox:';
  return {
    subject: isNewAccount ? 'Your One Inbox account' : 'Your new One Inbox password',
    // The part after # never reaches a server, so the secret does not end up in any log.
    text: `Hello ${to.name},

${reason}

${webOrigin}/set-password#${token}

It works once, until ${time.format(new Date(expiresAt))} (Pakistan time). Please do not forward it: whoever opens it can choose your password.

If you did not expect this email, you can ignore it.
`,
  };
}
