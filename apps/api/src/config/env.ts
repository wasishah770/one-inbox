import { resolve } from 'node:path';
import { z } from 'zod';

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    // Vercel and most hosts provide PORT; API_PORT is the local-development setting.
    PORT: z.coerce.number().int().min(1).max(65_535).optional(),
    API_PORT: z.coerce.number().int().min(1).max(65_535).default(3001),
    // Pooled connection. Never echoed in error messages because it contains a password.
    DATABASE_URL: z.url({
      protocol: /^postgres(ql)?$/,
      error: 'must be set to a postgresql:// connection string',
    }),
    // Where voice notes and images are kept in local development. Relative to the repository root.
    UPLOAD_DIR: z.string().min(1).default('.data/uploads'),
    GROQ_API_KEY: z.string({ error: 'must be set (https://console.groq.com/keys)' }).min(1),
    // Secret for the MCP server. Empty switches the MCP server off.
    MCP_TOKEN: z
      .union([z.literal(''), z.string().min(32, 'must have at least 32 characters, or be empty')])
      .default(''),
    // The mail account that sends account links. Empty switches email off.
    SMTP_HOST: z.string().default(''),
    // 465 is encrypted from the start; every other port must switch to encryption before the login.
    SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(587),
    // Also the address that people see as the sender.
    SMTP_USER: z.union([z.literal(''), z.email('must be an email address')]).default(''),
    SMTP_PASS: z.string().default(''),
    SMTP_NAME: z.string().min(1).default('One Inbox'),
    // Secret that Vercel sends with its daily job. Empty switches that address off.
    CRON_SECRET: z
      .union([z.literal(''), z.string().min(16, 'must have at least 16 characters, or be empty')])
      .default(''),
    // Set by Vercel itself.
    VERCEL: z.string().optional(),
    // One of them is set by Vercel when a Blob store is connected to the project.
    BLOB_STORE_ID: z.string().default(''),
    BLOB_READ_WRITE_TOKEN: z.string().default(''),
    // "false" only for a production build on this computer, which has no HTTPS.
    SECURE_COOKIES: z.enum(['true', 'false']).optional(),
    // Where the web app is, for links in emails.
    WEB_URL: z.url({ protocol: /^https?$/, error: 'must be a web address' }).optional(),
  })
  .superRefine((env, context) => {
    if (env.VERCEL === '1') {
      if (env.BLOB_STORE_ID === '' && env.BLOB_READ_WRITE_TOKEN === '') {
        // The disk of a function is emptied all the time, so files would be lost.
        context.addIssue({
          code: 'custom',
          path: ['BLOB_STORE_ID'],
          message: 'is missing. Connect a private Blob store to this Vercel project',
        });
      }
      if (env.SECURE_COOKIES === 'false') {
        context.addIssue({
          code: 'custom',
          path: ['SECURE_COOKIES'],
          message: 'must not be false on a public website',
        });
      }
    }
    const mail = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'] as const;
    if (mail.every((name) => env[name] === '')) return;
    const missing: string[] = mail.filter((name) => env[name] === '');
    // Without this, emails from the live website would point at the reader's own computer.
    if (env.NODE_ENV === 'production' && env.WEB_URL === undefined) missing.push('WEB_URL');
    for (const name of missing) {
      context.addIssue({ code: 'custom', path: [name], message: 'must be set to send emails' });
    }
  });

/** The account that sends emails. */
export interface MailSettings {
  readonly host: string;
  readonly port: number;
  /** Logs in to the mail server, and is the sender of every email. */
  readonly address: string;
  readonly password: string;
  readonly senderName: string;
  /** Origin of the web app, such as https://inbox.example. */
  readonly webOrigin: string;
}

export interface AppEnv {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly port: number;
  readonly databaseUrl: string;
  readonly groqApiKey: string;
  readonly uploadDir: string;
  /** Null when the MCP server is switched off. */
  readonly mcpToken: string | null;
  /** Null when the address for the daily job is switched off. */
  readonly cronSecret: string | null;
  /**
   * True on Vercel, where the app sleeps between requests, has no disk of its own, and stops
   * working on something when the time of a request is over.
   */
  readonly onVercel: boolean;
  /** Null when email is switched off. */
  readonly mail: MailSettings | null;
  /** Cookies are sent over HTTPS only. Off on this computer, which runs on plain HTTP. */
  readonly secureCookies: boolean;
}

/**
 * Validates environment variables once at startup so misconfiguration fails fast
 * with a clear message instead of surfacing later as a runtime error.
 */
export function loadEnv(source: NodeJS.ProcessEnv): AppEnv {
  const result = EnvSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  const env = result.data;
  return {
    nodeEnv: env.NODE_ENV,
    port: env.PORT ?? env.API_PORT,
    databaseUrl: env.DATABASE_URL,
    groqApiKey: env.GROQ_API_KEY,
    uploadDir: resolve(import.meta.dirname, '../../../..', env.UPLOAD_DIR),
    mcpToken: env.MCP_TOKEN === '' ? null : env.MCP_TOKEN,
    cronSecret: env.CRON_SECRET === '' ? null : env.CRON_SECRET,
    onVercel: env.VERCEL === '1',
    mail:
      env.SMTP_HOST === ''
        ? null
        : {
            host: env.SMTP_HOST,
            port: env.SMTP_PORT,
            address: env.SMTP_USER,
            password: env.SMTP_PASS,
            senderName: env.SMTP_NAME,
            webOrigin: new URL(env.WEB_URL ?? 'http://localhost:3000').origin,
          },
    secureCookies:
      env.SECURE_COOKIES === undefined
        ? env.NODE_ENV === 'production'
        : env.SECURE_COOKIES === 'true',
  };
}
