import { describe, expect, it } from 'vitest';
import { deriveKey, hasTokens, openRow, sealRow } from './secrets.ts';

const key = deriveKey('uma-chave-de-teste-com-mais-de-32-caracteres');
const tokens = (n: string) => ({ accessToken: `acesso-${n}`, refreshToken: `renova-${n}`, expiresAt: 123, scopes: ['a', 'b'] });

function channel() {
  return {
    id: '111',
    login: 'canal',
    tokens: tokens('twitch'),
    kick: { userId: '9', slug: 'canal', tokens: tokens('kick') },
    youtube: { channelId: 'UC1', tokens: tokens('yt') },
    settings: { volume: 3 },
  };
}

describe('tokens criptografados no banco', () => {
  it('cifra os três tokens da conta e abre de volta igual', () => {
    const original = channel();
    const sealed = sealRow('channel:111', original, key);
    const text = JSON.stringify(sealed);
    expect(text).not.toContain('acesso-');
    expect(text).not.toContain('renova-');
    // o resto da linha continua legível (o admin e as consultas dependem disso)
    expect(text).toContain('"login":"canal"');
    expect(text).toContain('"slug":"canal"');
    // a linha em memória não é tocada
    expect(original.tokens.accessToken).toBe('acesso-twitch');

    const back = JSON.parse(text);
    expect(openRow('channel:111', back, [key])).toEqual({ plain: 0, sealed: 3 });
    expect(back).toEqual(original);
    // mesma ordem de campos: o servidor compara o JSON para saber o que mudou
    expect(JSON.stringify(back)).toBe(JSON.stringify(original));
  });

  it('cada gravação usa um IV novo', () => {
    const a = JSON.stringify(sealRow('bot', { id: '1', tokens: tokens('bot') }, key));
    const b = JSON.stringify(sealRow('bot', { id: '1', tokens: tokens('bot') }, key));
    expect(a).not.toBe(b);
  });

  it('linha antiga em texto puro é lida como está e marcada para regravar', () => {
    const row = channel();
    expect(openRow('channel:111', row, [key])).toEqual({ plain: 3, sealed: 0 });
    expect(row.tokens.accessToken).toBe('acesso-twitch');
    // conta só da Kick: sem tokens da Twitch
    const kickOnly = { id: 'kick:9', login: 'canal', kick: { tokens: tokens('kick') } };
    expect(openRow('channel:kick:9', kickOnly, [])).toEqual({ plain: 1, sealed: 0 });
  });

  it('não abre com a chave errada, sem chave, nem em outra conta', () => {
    const text = JSON.stringify(sealRow('channel:111', channel(), key));
    expect(() => openRow('channel:111', JSON.parse(text), [deriveKey('outra-chave-qualquer-com-32-caracteres!!')])).toThrow(/TOKEN_KEY/);
    expect(() => openRow('channel:111', JSON.parse(text), [])).toThrow(/TOKEN_KEY não foi definida/);
    // token copiado para a linha de outra conta
    expect(() => openRow('channel:222', JSON.parse(text), [key])).toThrow();
    // token da Kick colocado no lugar do da Twitch
    const swapped = JSON.parse(text);
    swapped.tokens = swapped.kick.tokens;
    expect(() => openRow('channel:111', swapped, [key])).toThrow();
  });

  it('troca de chave: abre com a antiga enquanto a nova não regravou', () => {
    const old = deriveKey('chave-antiga-com-mais-de-32-caracteres-aqui');
    const row = JSON.parse(JSON.stringify(sealRow('kickbot', { userId: '1', tokens: tokens('kb') }, old)));
    expect(openRow('kickbot', row, [key, old])).toEqual({ plain: 0, sealed: 1 });
    expect(row.tokens.refreshToken).toBe('renova-kb');
  });

  it('só as linhas de conta e de bot passam pela criptografia', () => {
    expect(hasTokens('channel:1')).toBe(true);
    expect(hasTokens('bot')).toBe(true);
    expect(hasTokens('ytbot')).toBe(true);
    expect(hasTokens('kickbot')).toBe(true);
    expect(hasTokens('wallet:1')).toBe(false);
    expect(hasTokens('fish:1')).toBe(false);
  });
});
