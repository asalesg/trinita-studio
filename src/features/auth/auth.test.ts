import { describe, it, expect, vi, beforeEach } from 'vitest';
import { login, logout, getSession } from './actions';
import { db } from '@/lib/db';

// Mock cookies store
const cookieStore = new Map<string, any>();

vi.mock('next/headers', () => {
  return {
    cookies: async () => ({
      get: (key: string) => {
        const val = cookieStore.get(key);
        return val ? { value: val } : undefined;
      },
      set: (key: string, value: string, options: any) => {
        cookieStore.set(key, value);
      },
      delete: (key: string) => {
        cookieStore.delete(key);
      },
    }),
  };
});

describe('Auth Slices Server Actions', () => {
  beforeEach(() => {
    cookieStore.clear();
    vi.restoreAllMocks();
  });

  it('should authenticate user and set session cookie on login', async () => {
    const mockUser = {
      id: 'usr-1',
      username: 'admin',
      name: 'Administrador Geral',
      role: 'ADMIN',
      professionalId: null,
    };

    vi.spyOn(db.user, 'findUnique').mockResolvedValue(mockUser as any);

    const res = await login('admin');
    expect(res.success).toBe(true);
    expect(res.user?.username).toBe('admin');
    expect(cookieStore.has('session')).toBe(true);
    expect(cookieStore.get('session')).toContain('.');
    const session = await getSession();
    expect(session).toEqual(res.user);
  });

  it('should return error for invalid user on login', async () => {
    vi.spyOn(db.user, 'findUnique').mockResolvedValue(null);

    const res = await login('unknown');
    expect(res.success).toBe(false);
    expect(res.error).toBe('Usuário não encontrado');
    expect(cookieStore.has('session')).toBe(false);
  });

  it('should reject tampered or unsigned session cookie in getSession', async () => {
    const sessionData = {
      id: 'usr-1',
      username: 'admin',
      name: 'Administrador Geral',
      role: 'ADMIN',
      professionalId: null,
    };
    cookieStore.set('session', JSON.stringify(sessionData));

    const session = await getSession();
    expect(session).toBeNull();
  });

  it('should return null when getSession is called with no cookie', async () => {
    const session = await getSession();
    expect(session).toBeNull();
  });

  it('should block login when professional profile is archived', async () => {
    vi.spyOn(db.user, 'findUnique').mockResolvedValue({
      id: 'usr-thais',
      username: 'thais',
      name: 'Thais Almeida',
      role: 'PROFESSIONAL',
      professionalId: 'p1',
      professional: { id: 'p1', active: false },
    } as any);

    const res = await login('thais');
    expect(res.success).toBe(false);
    expect(res.error).toContain('arquivado');
    expect(cookieStore.has('session')).toBe(false);
  });

  it('should delete session cookie on logout', async () => {
    cookieStore.set('session', 'mock-session-data');
    const res = await logout();
    expect(res.success).toBe(true);
    expect(cookieStore.has('session')).toBe(false);
  });
});
