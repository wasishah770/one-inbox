import type { PasswordLink } from '@one-inbox/shared';

export interface PasswordLinkMail {
  readonly to: { readonly name: string; readonly address: string };
  /** False for someone who forgot the password of an account they already use. */
  readonly isNewAccount: boolean;
  readonly token: string;
  readonly expiresAt: string;
}

/** Sends emails to staff. A failed email is an answer, not an error: the work itself is saved. */
export abstract class Mailer {
  abstract sendPasswordLink(mail: PasswordLinkMail): Promise<PasswordLink['delivery']>;
}

/** For when no mail account is set up: admins pass the links on themselves. */
export class NoMailer extends Mailer {
  sendPasswordLink(): Promise<'NOT_SENT'> {
    return Promise.resolve('NOT_SENT');
  }
}
