'use server';

import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { db } from '@/lib/db';
import { Role } from '@prisma/client';

export interface UserSession {
  id: string;
  username: string;
  name: string;
  role: Role;
  professionalId: string | null;
}

const SESSION_COOKIE = 'session';

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || 'trinita-studio-local-dev-secret';
}

function signPayload(payloadB64: string): string {
  return createHmac('sha256', getSessionSecret()).update(payloadB64).digest('base64url');
}

function encodeSession(data: UserSession): string {
  const payload = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  const signature = signPayload(payload);
  return `${payload}.${signature}`;
}

function decodeSession(token: string): UserSession | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payload, signature] = parts;
  const expected = signPayload(payload);

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as UserSession;
  } catch {
    return null;
  }
}

export async function login(username: string) {
  try {
    const user = await db.user.findUnique({
      where: { username },
      include: { professional: true },
    });

    if (!user) {
      return { success: false, error: 'Usuário não encontrado' };
    }

    if (user.role === 'PROFESSIONAL' && user.professional && !user.professional.active) {
      return {
        success: false,
        error: 'Este perfil profissional foi arquivado e não possui mais acesso ativo.',
      };
    }

    const sessionData: UserSession = {
      id: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      professionalId: user.professionalId,
    };

    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE, encodeSession(sessionData), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24, // 1 day
    });

    return { success: true, user: sessionData };
  } catch (error) {
    console.error('Error logging in:', error);
    return { success: false, error: 'Erro interno do servidor' };
  }
}

export async function logout() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
  return { success: true };
}

export async function getSession(): Promise<UserSession | null> {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(SESSION_COOKIE);

  if (!sessionCookie || !sessionCookie.value) {
    return null;
  }

  return decodeSession(sessionCookie.value);
}
