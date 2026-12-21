import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverRoot = path.resolve(__dirname, '../..');

const rawNodeEnv = process.env.NODE_ENV || 'development';
export const IS_PRODUCTION = rawNodeEnv === 'production';
export const IS_DEVELOPMENT = !IS_PRODUCTION;

// Strict environment separation:
// In development, ONLY load server/.env.development.local — NEVER server/.env.
if (IS_DEVELOPMENT) {
  const devEnvPath = path.join(serverRoot, '.env.development.local');
  if (fs.existsSync(devEnvPath)) {
    dotenv.config({ path: devEnvPath, override: false });
  }
}

function requireEnv(name: string): string {
  const val = process.env[name]?.trim();
  if (!val) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return val;
}

export function verifyDatabaseUrlMatchesProjectRef(databaseUrl: string, projectRef: string): void {
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('DEV_DATABASE_URL is not a valid PostgreSQL connection URL');
  }

  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error('DEV_DATABASE_URL must use postgresql:// or postgres:// protocol');
  }

  const username = decodeURIComponent(parsed.username || '');
  const hostname = parsed.hostname.toLowerCase();
  const ref = projectRef.toLowerCase();

  // Support Supabase session/transaction pooler: username = "postgres.<project_ref>" on *.pooler.supabase.com
  const isPoolerMatch =
    hostname.endsWith('.pooler.supabase.com') &&
    username.toLowerCase().endsWith(`.${ref}`);

  // Support direct Supabase connection: db.<project_ref>.supabase.co
  const isDirectMatch = hostname === `db.${ref}.supabase.co`;

  if (!isPoolerMatch && !isDirectMatch) {
    throw new Error(
      'Database URL does not match configured DEV_SUPABASE_PROJECT_REF. Aborting for safety.'
    );
  }
}

export type AppEnv = {
  nodeEnv: string;
  isProduction: boolean;
  isDevelopment: boolean;
  port: number;
  hotelTimezone: string;
  corsAllowedOrigins: string[];
  supabaseUrl: string;
  supabaseKey: string;
  databaseUrl: string;
  devProjectRef?: string;
  allowDevMigrations: boolean;
  allowDevTests: boolean;
  sessionTtlHours: number;
  cookieSecure: boolean;
};

let cachedEnv: AppEnv | null = null;

export function loadEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;

  const port = Number(process.env.PORT || 3001);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error('Invalid PORT environment variable');
  }

  const hotelTimezone = (process.env.HOTEL_TIMEZONE || 'America/Mexico_City').trim();
  // Validate IANA timezone
  try {
    Intl.DateTimeFormat('es-MX', { timeZone: hotelTimezone });
  } catch {
    throw new Error(`Invalid HOTEL_TIMEZONE: ${hotelTimezone}`);
  }

  const defaultOrigins = IS_DEVELOPMENT ? 'http://localhost:5173' : '';
  const corsAllowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || defaultOrigins)
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const sessionTtlHours = Math.max(1, Number(process.env.SESSION_TTL_HOURS || 12));
  const cookieSecure =
    process.env.COOKIE_SECURE !== undefined
      ? process.env.COOKIE_SECURE === 'true'
      : IS_PRODUCTION;

  if (IS_DEVELOPMENT) {
    const devProjectRef = requireEnv('DEV_SUPABASE_PROJECT_REF');
    const devSecretKey = requireEnv('DEV_SUPABASE_SECRET_KEY');
    const devDatabaseUrl = requireEnv('DEV_DATABASE_URL');

    verifyDatabaseUrlMatchesProjectRef(devDatabaseUrl, devProjectRef);

    cachedEnv = {
      nodeEnv: rawNodeEnv,
      isProduction: false,
      isDevelopment: true,
      port,
      hotelTimezone,
      corsAllowedOrigins,
      supabaseUrl: `https://${devProjectRef}.supabase.co`,
      supabaseKey: devSecretKey,
      databaseUrl: devDatabaseUrl,
      devProjectRef,
      allowDevMigrations: process.env.ALLOW_DEV_MIGRATIONS === 'true',
      allowDevTests: process.env.ALLOW_DEV_TESTS === 'true',
      sessionTtlHours,
      cookieSecure,
    };
    return cachedEnv;
  }

  // Production configuration (strictly separate from DEV_* variables)
  const rawSupabaseUrl = requireEnv('SUPABASE_URL').replace(/\/rest\/v1\/?$/, '');
  const supabaseKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
  const databaseUrl = (process.env.DATABASE_URL || '').trim();

  cachedEnv = {
    nodeEnv: rawNodeEnv,
    isProduction: true,
    isDevelopment: false,
    port,
    hotelTimezone,
    corsAllowedOrigins,
    supabaseUrl: rawSupabaseUrl,
    supabaseKey,
    databaseUrl,
    allowDevMigrations: false,
    allowDevTests: false,
    sessionTtlHours,
    cookieSecure,
  };
  return cachedEnv;
}
