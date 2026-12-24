import { describe, expect, it } from 'vitest';
import { isAdminAccount } from './admin.ts';

const tokens = { accessToken: 'a' };

describe('admin da Clipei', () => {
  const byLogin = { logins: ['dono'], ids: [], isProd: true };

  it('conta da Twitch com o login listado é admin', () => {
    expect(isAdminAccount({ id: '123', login: 'Dono', tokens }, byLogin)).toBe(true);
    expect(isAdminAccount({ id: '456', login: 'outro', tokens }, byLogin)).toBe(false);
    expect(isAdminAccount(null, byLogin)).toBe(false);
  });

  it('conta só da Kick ou do YouTube com o mesmo nome não é admin', () => {
    expect(isAdminAccount({ id: 'kick:99', login: 'dono' }, byLogin)).toBe(false);
    expect(isAdminAccount({ id: 'yt:UCabc', login: 'dono' }, byLogin)).toBe(false);
    // mesmo que a conta tenha um campo de tokens
    expect(isAdminAccount({ id: 'kick:99', login: 'dono', tokens }, byLogin)).toBe(false);
  });

  it('com ADMIN_IDS, só o id conta (o login pode ter mudado de dono)', () => {
    const byId = { logins: ['dono'], ids: ['123'], isProd: true };
    expect(isAdminAccount({ id: '123', login: 'nome-novo', tokens }, byId)).toBe(true);
    expect(isAdminAccount({ id: '777', login: 'dono', tokens }, byId)).toBe(false);
  });

  it('sem nenhuma lista: qualquer conta em desenvolvimento, ninguém em produção', () => {
    expect(isAdminAccount({ id: 'kick:1', login: 'x' }, { logins: [], ids: [], isProd: false })).toBe(true);
    expect(isAdminAccount({ id: '1', login: 'x', tokens }, { logins: [], ids: [], isProd: true })).toBe(false);
  });
});
