import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vitest.config.js';

// The accuracy test calls the real AI models, unlike the ordinary tests. Like them, it uses the
// separate test database, so never run both at the same time.
const localEnvFile = resolve(import.meta.dirname, '../../.env.local');
if (existsSync(localEnvFile)) process.loadEnvFile(localEnvFile);
const groqApiKey = process.env.GROQ_API_KEY;
if (!groqApiKey) throw new Error('GROQ_API_KEY is not set in .env.local');

const config = mergeConfig(base, defineConfig({ test: { env: { GROQ_API_KEY: groqApiKey } } }));
// Replaced, not merged: the ordinary tests must not run here.
config.test = { ...config.test, include: ['test/eval/accuracy.eval.ts'], testTimeout: 300_000 };
export default config;
