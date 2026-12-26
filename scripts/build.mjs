import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';

function run(command) {
  execSync(command, { stdio: 'inherit' });
}

run('npx prisma generate');

const databaseUrl = process.env.DATABASE_URL ?? '';
const isPostgres =
  databaseUrl.startsWith('postgres://') ||
  databaseUrl.startsWith('postgresql://') ||
  databaseUrl.startsWith('prisma+postgres://');

if (process.env.VERCEL && isPostgres) {
  console.log('Vercel Postgres detected: applying schema and ensuring initial seed...');
  run('npx prisma db push --skip-generate');
  execSync('npx tsx prisma/seed.ts --if-empty', {
    stdio: 'inherit',
    env: { ...process.env, NODE_OPTIONS: '--no-deprecation' },
  });
}

// Clear stale Turbopack font cache in Next.js 16 to avoid cached next/font/google resolution bug
rmSync('.next', { recursive: true, force: true });

run('npx next build');
