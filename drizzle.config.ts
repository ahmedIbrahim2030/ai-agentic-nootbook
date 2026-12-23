import { defineConfig } from 'drizzle-kit';

const databaseUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DIRECT_URL or DATABASE_URL is required to connect to the database.');
}

export default defineConfig({
  schema: './db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: databaseUrl,
  },
  tablesFilter: ['!pg_stat_monitor*', '!pg_stat_statements*'],
});
