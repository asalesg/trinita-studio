import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

function resolveSqliteDemoUrl(): string | undefined {
  const configuredUrl = process.env.DATABASE_URL ?? '';
  const isVercel = Boolean(process.env.VERCEL);

  // Only activate ephemeral /tmp copy when running SQLite on Vercel serverless
  if (!isVercel || (configuredUrl && !configuredUrl.startsWith('file:'))) {
    return undefined;
  }

  const tmpDbPath = '/tmp/trinita-demo.db';
  if (!fs.existsSync(tmpDbPath)) {
    const bundledDemo = path.join(process.cwd(), 'prisma', 'demo.db');
    if (fs.existsSync(bundledDemo)) {
      fs.copyFileSync(bundledDemo, tmpDbPath);
    }
  }

  return `file:${tmpDbPath}`;
}

const prismaClientSingleton = () => {
  const demoUrl = resolveSqliteDemoUrl();
  if (demoUrl) {
    return new PrismaClient({
      datasources: {
        db: { url: demoUrl },
      },
    });
  }
  return new PrismaClient();
};

declare global {
  var prismaGlobal: undefined | ReturnType<typeof prismaClientSingleton>;
}

export const db = globalThis.prismaGlobal ?? prismaClientSingleton();

if (process.env.NODE_ENV !== 'production') {
  globalThis.prismaGlobal = db;
}
