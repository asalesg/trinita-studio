'use server';

import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { db } from '@/lib/db';
import { verifyPassword } from '@/lib/password';
import { Role } from '@prisma/client';

export interface UserSession {
  id: string;
  username: string;
  name: string;
  role: Role;
  professionalId: string | null;
}

export type DemoPersona = 'ro' | 'thais' | 'cliente';

const ALLOWED_DEMO_PERSONAS = new Set<string>(['ro', 'thais', 'cliente']);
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

async function persistSessionCookie(sessionData: UserSession) {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, encodeSession(sessionData), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24, // 1 day
  });
}

/**
 * Public read-only visitor session (WhatsApp Status / Instagram consulta de horários).
 * Never grants write permissions or access to client personal data.
 */
export async function enterVisitorMode() {
  try {
    const visitor = await db.user.findUnique({
      where: { username: 'cliente' },
    });

    if (!visitor || visitor.role !== 'CUSTOMER') {
      return { success: false, error: 'Modo visitante indisponível no momento.' };
    }

    const sessionData: UserSession = {
      id: visitor.id,
      username: visitor.username,
      name: visitor.name,
      role: 'CUSTOMER',
      professionalId: null,
    };

    await persistSessionCookie(sessionData);
    return { success: true, user: sessionData };
  } catch (error) {
    console.error('Error entering visitor mode:', error);
    return { success: false, error: 'Erro interno do servidor' };
  }
}

/**
 * Explicitly restricted test/validation personas ('ro', 'thais', 'cliente') while the app
 * is in testing & validation phase. Rejects any other username and can be disabled via
 * DISABLE_DEMO_LOGIN=true once Google OAuth / production passwords go live.
 */
export async function loginDemoPersona(persona: DemoPersona) {
  try {
    if (process.env.DISABLE_DEMO_LOGIN === 'true') {
      return {
        success: false,
        error: 'Os acessos rápidos de teste foram desativados. Entre com seu e-mail e senha.',
      };
    }

    if (!ALLOWED_DEMO_PERSONAS.has(persona)) {
      return {
        success: false,
        error: 'Perfil não permitido para acesso de demonstração. Utilize e-mail e senha.',
      };
    }

    const user = await db.user.findUnique({
      where: { username: persona },
      include: { professional: true },
    });

    if (!user) {
      return { success: false, error: 'Usuário de teste não encontrado' };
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

    await persistSessionCookie(sessionData);
    return { success: true, user: sessionData };
  } catch (error) {
    console.error('Error logging into demo persona:', error);
    return { success: false, error: 'Erro interno do servidor' };
  }
}

export async function loginWithCredentials(input: {
  email: string;
  password: string;
  portal?: 'ADMIN' | 'PROFESSIONAL';
}) {
  try {
    const email = input.email.trim().toLowerCase();
    const password = input.password;

    if (!email || !email.includes('@')) {
      return { success: false, error: 'Informe um e-mail válido.' };
    }
    if (!password) {
      return { success: false, error: 'Informe sua senha.' };
    }

    const user = await db.user.findFirst({
      where: {
        OR: [
          { email: { equals: email, mode: 'insensitive' } },
          { professional: { email: { equals: email, mode: 'insensitive' } } },
        ],
      },
      include: { professional: true },
    });

    if (!user) {
      return {
        success: false,
        error:
          'E-mail não autorizado. Peça à administração para cadastrar este e-mail no seu perfil em Equipe.',
      };
    }

    if (user.role === 'CUSTOMER') {
      return {
        success: false,
        error: 'Visitantes não precisam de login — use o botão de consulta pública.',
      };
    }

    if (input.portal === 'ADMIN' && user.role !== 'ADMIN') {
      return {
        success: false,
        error:
          'Este e-mail pertence a uma funcionária. Use a opção Funcionárias para acessar sua agenda.',
      };
    }

    if (user.role === 'PROFESSIONAL' && user.professional && !user.professional.active) {
      return {
        success: false,
        error: 'Este perfil profissional foi arquivado e não possui mais acesso ativo.',
      };
    }

    if (!user.passwordHash) {
      return {
        success: false,
        error:
          'Este e-mail ainda não possui senha cadastrada no sistema. Defina uma senha no perfil em Equipe ou utilize a área de Testes e Validação abaixo.',
      };
    }

    if (!verifyPassword(password, user.passwordHash)) {
      return { success: false, error: 'E-mail ou senha incorretos.' };
    }

    const sessionData: UserSession = {
      id: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      professionalId: user.professionalId,
    };

    await persistSessionCookie(sessionData);
    return { success: true, user: sessionData };
  } catch (error) {
    console.error('Error logging in with credentials:', error);
    return { success: false, error: 'Erro interno ao validar suas credenciais.' };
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
