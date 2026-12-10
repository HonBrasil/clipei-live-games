import { describe, expect, it } from 'vitest';
import { chanceText, fishCatalog, fishChances, fishRarityOdds, normalizeCustomFish, normalizeFishingConfig, type ChatEvent, type FishCatch } from '@clipei/shared';
import { FishingGame, fishingChatReport } from './fishing.ts';

const T0 = Date.UTC(2026, 10, 25, 18, 0, 0);
const chat = (id: string, text: string): ChatEvent => ({
  id: `m-${Math.random()}`,
  platform: 'twitch',
  channelId: 'c',
  text,
  ts: 0,
  user: { id, login: id, displayName: id, isSub: false, isMod: false, isVip: false, isBroadcaster: false },
});

/** Pesca `n` vezes com pessoas diferentes e devolve as pescas. */
function fishMany(g: FishingGame, n: number) {
  const out: FishCatch[] = [];
  for (let i = 0; i < n; i++) {
    g.handle(chat(`p${i}`, '!pescar'), T0);
    out.push(...g.update(T0 + 20_000));
  }
  return out;
}

describe('Peixes criados pelo streamer', () => {
  it('normaliza: nome, raridade, peso em ordem, cor e id únicos', () => {
    const list = normalizeCustomFish([
      { name: '  Tilápia   do Mod ', rarity: 'lendario', min: 9, max: 3, color: '#FF00AA', emoji: '🐟' },
      { name: 'Tilápia do Mod', rarity: 'xyz' },
      { name: '' },
    ]);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ id: 'c-tilapia-do-mod', name: 'Tilápia do Mod', rarity: 'lendario', min: 3, max: 9, color: '#ff00aa', emoji: '🐟' });
    expect(list[1].id).toBe('c-tilapia-do-mod-2');
    expect(list[1].rarity).toBe('comum');
  });

  it('só os peixes do streamer: só eles saem, e raridade sem peixe nunca sai', () => {
    const g = new FishingGame(null, () => {}, Math.random, T0);
    g.config = normalizeFishingConfig({
      enabled: true,
      defaultFish: false,
      customFish: [
        { id: 'c-bagre', name: 'Bagre do Chat', rarity: 'comum', min: 1, max: 2, color: '#888888', emoji: '', chance: null },
        { id: 'c-rei', name: 'Rei do Lago', rarity: 'lendario', min: 50, max: 60, color: '#ffd23d', emoji: '👑', chance: null },
      ],
    });
    const odds = fishRarityOdds(fishCatalog(g.config));
    expect(odds.raro).toBe(0);
    expect(odds.comum + odds.lendario).toBeCloseTo(100, 0);
    const got = fishMany(g, 400);
    expect(new Set(got.map((c) => c.fish))).toEqual(new Set(['c-bagre', 'c-rei']));
    const king = got.find((c) => c.fish === 'c-rei')!;
    expect(king).toMatchObject({ fishName: 'Rei do Lago', fishEmoji: '👑', rarity: 'lendario' });
    expect(king.kg).toBeGreaterThanOrEqual(50);
    const stats = g.stats();
    expect(stats.catalog.map((f) => f.id)).toEqual(['c-bagre', 'c-rei']);
    expect(stats.records['c-rei'].kg).toBeGreaterThanOrEqual(50);
  });

  it('sem nenhum peixe, o lago volta para os padrão', () => {
    expect(fishCatalog(normalizeFishingConfig({ defaultFish: false })).length).toBeGreaterThan(10);
  });

  it('peixes padrão + do streamer juntos', () => {
    const cfg = normalizeFishingConfig({ customFish: [{ id: 'c-x', name: 'Peixe X', rarity: 'epico', min: 1, max: 2, color: '#123456', emoji: '', chance: null }] });
    const cat = fishCatalog(cfg);
    expect(cat.some((f) => f.id === 'tilapia')).toBe(true);
    expect(cat.find((f) => f.id === 'c-x')?.custom).toBe(true);
  });

  it('a coleção de uma pessoa aparece na página pública pelo nome', () => {
    const g = new FishingGame(null, () => {}, Math.random, T0);
    g.config = normalizeFishingConfig({ enabled: true });
    g.handle(chat('Ana_Gamer', '!pescar'), T0);
    g.update(T0 + 20_000);
    const f = g.fisher('@ana_gamer');
    expect(f?.name).toBe('Ana_Gamer');
    expect(f?.catches).toBe(1);
    expect(Object.values(f!.species).reduce((a, b) => a + b, 0)).toBe(1);
    expect(g.fisher('ninguem')).toBeNull();
  });
});

describe('Pescaria só no chat', () => {
  const c = (name: string, rarity: FishCatch['rarity'], fishName: string, extra: Partial<FishCatch> = {}): FishCatch => ({
    id: 1,
    key: `twitch:${name}`,
    name,
    color: '#fff',
    fish: 'x',
    fishName,
    fishColor: '#fff',
    rarity,
    kg: 3.2,
    points: 86,
    firstTime: false,
    at: 0,
    ...extra,
  });

  it('uma pesca: frase completa', () => {
    expect(fishingChatReport([c('Ana', 'raro', 'Tucunaré', { firstTime: true })])).toBe('🎣 Ana pescou 🔵 Tucunaré (Raro) de 3,2 kg · +86 pts · NOVO na coleção!');
    expect(fishingChatReport([c('Beto', 'lixo', 'Bota velha')])).toMatch(/Beto puxou a linha e veio… 🗑️ Bota velha/);
  });

  it('várias juntas viram uma mensagem só, com limite', () => {
    const list = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((n) => c(n, 'comum', 'Tilápia', { kg: 0.8, points: 9 }));
    const text = fishingChatReport(list);
    expect(text.startsWith('🎣 A: ⚪ Tilápia 800 g +9 · B:')).toBe(true);
    expect(text.endsWith('· e mais 2')).toBe(true);
  });

  it('peixe com emoji usa o emoji', () => {
    expect(fishingChatReport([c('Ana', 'lendario', 'Rei do Lago', { fishEmoji: '👑' })])).toMatch(/pescou 👑 Rei do Lago \(Lendário\)/);
  });
});

describe('Chance personalizada', () => {
  it('peixe com chance fixa sai perto da chance escolhida, e a sorte puxa raros para cima', () => {
    const cfg = normalizeFishingConfig({
      enabled: true,
      customFish: [{ id: 'c-rei', name: 'Rei do Lago', rarity: 'lendario', min: 50, max: 60, color: '#ffd23d', emoji: '👑', chance: 10 }],
    });
    expect(fishChances(fishCatalog(cfg))['c-rei']).toBe(10);
    // o resto (90%) se divide pela raridade: a soma dá 100
    const total = Object.values(fishChances(fishCatalog(cfg))).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(100, 0);
    const g = new FishingGame(null, () => {}, Math.random, T0);
    g.config = cfg;
    const got = fishMany(g, 3000);
    const kings = got.filter((x) => x.fish === 'c-rei').length / got.length;
    expect(kings).toBeGreaterThan(0.07);
    expect(kings).toBeLessThan(0.13);
  });

  it('chances fixas que passam de 100% dividem os 100%', () => {
    const cfg = normalizeFishingConfig({
      defaultFish: false,
      customFish: [
        { id: 'c-a', name: 'A', rarity: 'comum', min: 1, max: 2, color: '#111111', emoji: '', chance: 90 },
        { id: 'c-b', name: 'B', rarity: 'raro', min: 1, max: 2, color: '#222222', emoji: '', chance: 90 },
      ],
    });
    expect(fishChances(fishCatalog(cfg))).toEqual({ 'c-a': 50, 'c-b': 50 });
  });

  it('normaliza a chance: vazio = automática, limites de 0,01% a 100%', () => {
    const [a, b, c] = normalizeCustomFish([
      { name: 'A', chance: null },
      { name: 'B', chance: 0.001 },
      { name: 'C', chance: 250 },
    ]);
    expect(a.chance).toBeNull();
    expect(b.chance).toBe(0.01);
    expect(c.chance).toBe(100);
    expect(chanceText(0.05)).toBe('0,05%');
    expect(chanceText(2.5)).toBe('2,5%');
  });
});

