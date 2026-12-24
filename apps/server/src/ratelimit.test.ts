import { describe, expect, it } from 'vitest';
import { check, ORIGIN_PER_MINUTE, RateLimiter, ruleFor } from './ratelimit.ts';

const anon = (ip: string, origin = ip) => ({ account: null, clientIp: ip, originIp: origin });
const logged = (id: string, ip = '1.1.1.1') => ({ account: id, clientIp: ip, originIp: ip });

describe('limite de requisições', () => {
  it('webhook da Kick, health e arquivos do site não têm limite', () => {
    expect(ruleFor('POST', '/api/webhooks/kick', false)).toBeNull();
    expect(ruleFor('GET', '/api/health', false)).toBeNull();
    expect(ruleFor('GET', '/assets/main.js', false)).toBeNull();
    expect(ruleFor('GET', '/overlay.html', false)).toBeNull();
    const l = new RateLimiter();
    for (let i = 0; i < 10_000; i++) expect(check(l, 'POST', '/api/webhooks/kick', anon('9.9.9.9')).ok).toBe(true);
    expect(l.size).toBe(0);
  });

  it('checkout: 10 por minuto por conta, e a janela zera depois de 1 minuto', () => {
    const l = new RateLimiter();
    const t0 = 1_000_000;
    for (let i = 0; i < 10; i++) expect(check(l, 'POST', '/api/billing/checkout', logged('111'), t0 + i).ok).toBe(true);
    const blocked = check(l, 'POST', '/api/billing/checkout', logged('111'), t0 + 20_000);
    expect(blocked).toMatchObject({ ok: false, rule: 'checkout', retryAfter: 40, first: true });
    // outra conta no mesmo IP não é afetada
    expect(check(l, 'POST', '/api/billing/checkout', logged('222'), t0 + 20_000).ok).toBe(true);
    // o resto do painel da conta bloqueada continua funcionando
    expect(check(l, 'GET', '/api/me', logged('111'), t0 + 20_000).ok).toBe(true);
    expect(check(l, 'POST', '/api/billing/checkout', logged('111'), t0 + 60_001).ok).toBe(true);
  });

  it('painel logado aguenta o uso normal (várias abas atualizando)', () => {
    const l = new RateLimiter();
    // 5 abas: sorteio a cada 2,5 s + conexões a cada 4 s + saúde a cada 20 s ≈ 210/min
    for (let i = 0; i < 210; i++) expect(check(l, 'GET', '/api/giveaway', logged('111'), 5_000 + i).ok).toBe(true);
    for (let i = 0; i < 389; i++) expect(check(l, 'POST', '/api/settings', logged('111'), 6_000 + i).ok).toBe(true);
    expect(check(l, 'POST', '/api/settings', logged('111'), 7_000).ok).toBe(true);
    expect(check(l, 'POST', '/api/settings', logged('111'), 7_001).ok).toBe(false);
  });

  it('sem login o limite é por IP, e páginas públicas têm contador próprio', () => {
    const l = new RateLimiter();
    for (let i = 0; i < 240; i++) expect(check(l, 'GET', '/api/public/ranking/canal', anon('2.2.2.2'), 100).ok).toBe(true);
    expect(check(l, 'GET', '/api/public/ranking/canal', anon('2.2.2.2'), 100)).toMatchObject({ ok: false, rule: 'publico' });
    expect(check(l, 'GET', '/api/public/ranking/canal', anon('3.3.3.3'), 100).ok).toBe(true);
    expect(check(l, 'GET', '/api/config', anon('2.2.2.2'), 100).ok).toBe(true);
    expect(ruleFor('POST', '/api/chat/test', false)).toMatchObject({ name: 'anonimo-escrita', perMinute: 60 });
    expect(ruleFor('GET', '/api/auth/twitch/login', false)).toMatchObject({ name: 'login' });
  });

  it('IP inventado não fura o teto do IP de origem', () => {
    const l = new RateLimiter();
    let passed = 0;
    for (let i = 0; i < ORIGIN_PER_MINUTE + 500; i++) if (check(l, 'GET', '/api/config', anon(`10.0.${i >> 8}.${i & 255}`, '7.7.7.7'), 100).ok) passed++;
    expect(passed).toBe(ORIGIN_PER_MINUTE);
    expect(check(l, 'GET', '/api/config', anon('8.8.8.8'), 100).ok).toBe(true);
  });

  it('a limpeza apaga só os contadores vencidos', () => {
    const l = new RateLimiter();
    check(l, 'GET', '/api/me', logged('1'), 0);
    check(l, 'GET', '/api/me', logged('2', '5.5.5.5'), 30_000);
    l.sweep(60_001);
    expect(l.size).toBe(2); // conta 2 + IP de origem 5.5.5.5
    l.sweep(90_001);
    expect(l.size).toBe(0);
  });
});
