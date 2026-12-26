import { execSync } from 'node:child_process';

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
  run('npx tsx prisma/seed.ts --if-empty');
}

run('npx next build');
