'use server';

import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { db } from '@/lib/db';
import { verifyPassword } from '@/lib/password';
import { ProfessionalType, Role } from '@prisma/client';

export interface UserSession {
  id: string;
  username: string;
  name: string;
  role: Role;
  professionalId: string | null;
}

export interface LoginEmployeeOption {
  username: string;
  name: string;
  type: ProfessionalType;
  specialties: ProfessionalType[];
  hasEmail: boolean;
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

    await persistSessionCookie(sessionData);
    return { success: true, user: sessionData };
  } catch (error) {
    console.error('Error logging in:', error);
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
          'E-mail não autorizado. Peça à Rô ou Néia para cadastrar este e-mail no seu perfil em Equipe.',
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
          'Senha ainda não cadastrada para este e-mail. Peça à Rô ou Néia para definir uma senha no seu perfil ou entre com Google quando ativado.',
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

export async function getLoginEmployeeOptions(): Promise<LoginEmployeeOption[]> {
  try {
    const professionals = await db.professional.findMany({
      where: { active: true },
      select: {
        name: true,
        type: true,
        specialties: true,
        email: true,
        user: {
          select: {
            username: true,
            role: true,
            email: true,
          },
        },
      },
      orderBy: [{ type: 'asc' }, { name: 'asc' }],
    });

    return professionals
      .filter((p) => p.user && p.user.role === 'PROFESSIONAL')
      .map((p) => ({
        username: p.user!.username,
        name: p.name,
        type: p.type,
        specialties: p.specialties && p.specialties.length > 0 ? p.specialties : [p.type],
        hasEmail: Boolean(p.email || p.user?.email),
      }));
  } catch (error) {
    console.error('Error loading login employee options:', error);
    return [];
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
