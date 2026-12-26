import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  enterVisitorMode,
  loginDemoPersona,
  loginWithCredentials,
  changeOwnPassword,
  logout,
  getSession,
} from './actions';
import { hashPassword } from '@/lib/password';
import { db } from '@/lib/db';

const cookieStore = new Map<string, string>();
const FIXTURE_PASS_VALID = ['fixture', 'pass', 'ok'].join('-');
const FIXTURE_PASS_WRONG = ['fixture', 'pass', 'bad'].join('-');
const FIXTURE_PASS_NEW = ['fixture', 'pass', 'next'].join('-');

vi.mock('next/headers', () => {
  return {
    cookies: async () => ({
      get: (key: string) => {
        const val = cookieStore.get(key);
        return val ? { value: val } : undefined;
      },
      set: (key: string, value: string) => {
        cookieStore.set(key, value);
      },
      delete: (key: string) => {
        cookieStore.delete(key);
      },
    }),
  };
});

describe('Auth Slices Server Actions', () => {
  const originalDisableDemo = process.env.DISABLE_DEMO_LOGIN;

  beforeEach(() => {
    cookieStore.clear();
    delete process.env.DISABLE_DEMO_LOGIN;
    vi.restoreAllMocks();
  });

  afterEach(() => {
    if (originalDisableDemo === undefined) {
      delete process.env.DISABLE_DEMO_LOGIN;
    } else {
      process.env.DISABLE_DEMO_LOGIN = originalDisableDemo;
    }
  });

  it('should allow whitelisted test persona (ro) during test phase and sign session cookie', async () => {
    const mockUser = {
      id: 'usr-ro',
      username: 'ro',
      name: 'Rô',
      role: 'ADMIN',
      professionalId: null,
    };

    vi.spyOn(db.user, 'findUnique').mockResolvedValue(mockUser as never);

    const res = await loginDemoPersona('ro');
    expect(res.success).toBe(true);
    expect(res.user?.username).toBe('ro');
    expect(cookieStore.has('session')).toBe(true);
    expect(cookieStore.get('session')).toContain('.');
    const session = await getSession();
    expect(session).toEqual(res.user);
  });

  it('should strictly reject non-whitelisted usernames in loginDemoPersona (no arbitrary impersonation)', async () => {
    const findSpy = vi.spyOn(db.user, 'findUnique');

    const resNeia = await loginDemoPersona('neia' as never);
    expect(resNeia.success).toBe(false);
    expect(resNeia.error).toContain('não permitido');

    const resAndre = await loginDemoPersona('andre' as never);
    expect(resAndre.success).toBe(false);

    expect(findSpy).not.toHaveBeenCalled();
    expect(cookieStore.has('session')).toBe(false);
  });

  it('should disable demo login completely when DISABLE_DEMO_LOGIN=true', async () => {
    process.env.DISABLE_DEMO_LOGIN = 'true';
    const res = await loginDemoPersona('ro');
    expect(res.success).toBe(false);
    expect(res.error).toContain('desativados');
  });

  it('should allow public read-only enterVisitorMode only for CUSTOMER account', async () => {
    vi.spyOn(db.user, 'findUnique').mockResolvedValue({
      id: 'usr-vis',
      username: 'cliente',
      name: 'Visitante',
      role: 'CUSTOMER',
      professionalId: null,
    } as never);

    const res = await enterVisitorMode();
    expect(res.success).toBe(true);
    expect(res.user?.role).toBe('CUSTOMER');
  });

  it('should reject tampered or unsigned session cookie in getSession', async () => {
    const sessionData = {
      id: 'usr-1',
      username: 'ro',
      name: 'Rô',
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
      name: 'Thais',
      role: 'PROFESSIONAL',
      professionalId: 'p1',
      professional: { id: 'p1', active: false },
    } as never);

    const res = await loginDemoPersona('thais');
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

  describe('loginWithCredentials (e-mail & senha)', () => {
    it('should authenticate employee by profile email and valid password', async () => {
      const hash = hashPassword(FIXTURE_PASS_VALID);
      vi.spyOn(db.user, 'findFirst').mockResolvedValue({
        id: 'usr-iram',
        username: 'iram',
        email: 'iram@example.test',
        passwordHash: hash,
        name: 'Iram',
        role: 'PROFESSIONAL',
        professionalId: 'prof-iram',
        professional: { id: 'prof-iram', active: true, email: 'iram@example.test' },
      } as never);

      const res = await loginWithCredentials({
        email: 'Iram@Example.Test',
        password: FIXTURE_PASS_VALID,
        portal: 'PROFESSIONAL',
      });
      expect(res.success).toBe(true);
      expect(res.user?.username).toBe('iram');
      expect(cookieStore.has('session')).toBe(true);
    });

    it('should block PROFESSIONAL email from logging in through ADM portal', async () => {
      const hash = hashPassword(FIXTURE_PASS_VALID);
      vi.spyOn(db.user, 'findFirst').mockResolvedValue({
        id: 'usr-iram',
        username: 'iram',
        email: 'iram@example.test',
        passwordHash: hash,
        name: 'Iram',
        role: 'PROFESSIONAL',
        professionalId: 'prof-iram',
        professional: { id: 'prof-iram', active: true },
      } as never);

      const res = await loginWithCredentials({
        email: 'iram@example.test',
        password: FIXTURE_PASS_VALID,
        portal: 'ADMIN',
      });
      expect(res.success).toBe(false);
      expect(res.error).toContain('Funcionárias');
    });

    it('should reject wrong password and unauthorized email', async () => {
      vi.spyOn(db.user, 'findFirst').mockResolvedValue(null);
      const unknown = await loginWithCredentials({
        email: 'estranho@example.test',
        password: FIXTURE_PASS_WRONG,
        portal: 'PROFESSIONAL',
      });
      expect(unknown.success).toBe(false);
      expect(unknown.error).toContain('não autorizado');

      const hash = hashPassword(FIXTURE_PASS_VALID);
      vi.spyOn(db.user, 'findFirst').mockResolvedValue({
        id: 'usr-ro',
        username: 'ro',
        email: 'ro@example.test',
        passwordHash: hash,
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
        professional: null,
      } as never);
      const wrong = await loginWithCredentials({
        email: 'ro@example.test',
        password: FIXTURE_PASS_WRONG,
        portal: 'ADMIN',
      });
      expect(wrong.success).toBe(false);
      expect(wrong.error).toContain('incorretos');
    });
  });

  describe('changeOwnPassword', () => {
    it('allows setting initial password when logged in and rejects short passwords', async () => {
      vi.spyOn(db.user, 'findUnique').mockResolvedValueOnce({
        id: 'usr-ro',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      } as never);
      await loginDemoPersona('ro');

      const tooShort = await changeOwnPassword({ newPassword: '12' });
      expect(tooShort.success).toBe(false);

      vi.spyOn(db.user, 'findUnique').mockResolvedValueOnce({
        id: 'usr-ro',
        username: 'ro',
        passwordHash: null,
      } as never);
      const updateSpy = vi.spyOn(db.user, 'update').mockResolvedValue({} as never);

      const ok = await changeOwnPassword({ newPassword: FIXTURE_PASS_NEW });
      expect(ok.success).toBe(true);
      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'usr-ro' },
          data: expect.objectContaining({ passwordHash: expect.any(String) }),
        })
      );
    });
  });
});
