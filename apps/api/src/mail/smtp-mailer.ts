import { Logger } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import type { MailSettings } from '../config/env.js';
import { Mailer, type PasswordLinkMail } from './mailer.js';
import { passwordLinkEmail } from './password-link-email.js';

/** An admin waits for the answer, so a silent mail server must not take minutes. */
const TIMEOUT_MS = 8_000;

/** Domains reserved for examples (RFC 2606 and 6761). The sample staff use one; mail would bounce. */
const SAMPLE_ADDRESS = /[@.](example(\.(com|net|org))?|test|invalid|localhost)$/i;

export class SmtpMailer extends Mailer {
  private readonly logger = new Logger(SmtpMailer.name);
  private readonly transport;

  constructor(private readonly settings: MailSettings) {
    super();
    const { host, port, address, password } = settings;
    this.transport = createTransport({
      host,
      port,
      secure: port === 465,
      // Refuse a server without encryption instead of sending the password in the open.
      requireTLS: true,
      auth: { user: address, pass: password },
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      dnsTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS,
    });
  }

  async sendPasswordLink(mail: PasswordLinkMail): Promise<'SENT' | 'FAILED' | 'NOT_SENT'> {
    if (SAMPLE_ADDRESS.test(mail.to.address)) return 'NOT_SENT';
    const { address, senderName, webOrigin } = this.settings;
    try {
      await this.transport.sendMail({
        from: { name: senderName, address },
        to: { name: mail.to.name, address: mail.to.address },
        ...passwordLinkEmail(mail, webOrigin),
      });
      return 'SENT';
    } catch (error) {
      this.logger.error(`An email could not be sent (${reasonFor(error)})`);
      return 'FAILED';
    }
  }
}

/** Only the codes: the full answer of a mail server can contain addresses. */
function reasonFor(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown reason';
  const code = 'code' in error ? String(error.code) : error.name;
  return 'responseCode' in error && typeof error.responseCode === 'number'
    ? `${code}, answer ${String(error.responseCode)}`
    : code;
}
