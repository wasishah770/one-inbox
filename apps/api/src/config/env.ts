import { resolve } from 'node:path';
import { z } from 'zod';

const EnvSchema = z.object({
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
});

export interface AppEnv {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly port: number;
  readonly databaseUrl: string;
  readonly groqApiKey: string;
  readonly uploadDir: string;
  /** Null when the MCP server is switched off. */
  readonly mcpToken: string | null;
  /** Cookies are sent over HTTPS only. Off in development, which runs on plain HTTP. */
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
    secureCookies: env.NODE_ENV === 'production',
  };
}
