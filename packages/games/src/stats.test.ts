import { describe, expect, it } from 'vitest';
import { GameStats } from './stats.ts';

const T0 = Date.UTC(2026, 11, 16, 23, 0); // quarta 20h em Brasília
const res = (ranked: [string, number][], players: string[], team: string[] = []) => ({
  ranked: ranked.map(([k, place]) => ({ key: `twitch:${k}`, name: k, place })),
  team: team.map((k) => ({ key: `twitch:${k}`, name: k })),
  players: players.map((k) => ({ key: `twitch:${k}`, name: k })),
});

describe('Ranking dos minigames', () => {
  it('soma pontos, vitórias, pódios e partidas; ordena por pontos', () => {
    const s = new GameStats(null, () => {}, T0);
    s.record(
      'race',
      res(
        [
          ['ana', 1],
          ['beto', 2],
          ['caio', 3],
        ],
        ['ana', 'beto', 'caio', 'duda'],
      ),
      T0,
    );
    s.record(
      'race',
      res(
        [
          ['beto', 1],
          ['ana', 2],
        ],
        ['ana', 'beto'],
      ),
      T0 + 1000,
    );
    const r = s.ranking('race', 'week', 10, T0 + 2000); // sem o relógio real: a semana do teste é fixa
    expect(r.map((x) => [x.name, x.score, x.wins, x.podiums, x.games])).toEqual([
      ['ana', 18, 1, 2, 2],
      ['beto', 18, 1, 2, 2],
      ['caio', 5, 0, 1, 1],
      ['duda', 1, 0, 0, 1],
    ]);
  });

  it('Geral soma todos os minigames; time vencedor e golpe final contam', () => {
    const s = new GameStats(null, () => {}, T0);
    s.record('race', res([['ana', 1]], ['ana']), T0);
    s.record('penalty', res([], ['ana', 'beto'], ['beto']), T0);
    s.record('boss', { ...res([['beto', 1]], ['beto']), finalBlow: { key: 'twitch:beto', name: 'beto' } }, T0);
    const all = s.ranking('all', 'total');
    expect(all[0]).toMatchObject({ name: 'beto', score: 6 + 11 + 3, wins: 2, games: 2 });
    expect(all[1]).toMatchObject({ name: 'ana', score: 11 + 1, games: 2 });
    expect(s.playedGames().sort()).toEqual(['boss', 'penalty', 'race']);
  });

  it('chat simulado não entra; semana zera na segunda e o geral fica', () => {
    const saves: unknown[] = [];
    const s = new GameStats(null, (x) => saves.push(x), T0);
    s.record('duel', { ranked: [{ key: 'simulator:sim-1', name: 'Bot', place: 1 }], team: [], players: [{ key: 'simulator:sim-1', name: 'Bot' }] }, T0);
    expect(s.ranking('duel', 'total')).toHaveLength(0);
    s.record('duel', res([['ana', 1]], ['ana', 'beto']), T0);
    const monday = Date.UTC(2026, 11, 21, 3, 30); // segunda 0h30 em Brasília
    expect(s.ranking('duel', 'week', 10, monday)).toHaveLength(0);
    expect(s.ranking('duel', 'total', 10, monday)[0]).toMatchObject({ name: 'ana', wins: 1 });
    expect(saves.length).toBeGreaterThan(0);
  });

  it('reset de um minigame', () => {
    const s = new GameStats(null, () => {}, T0);
    s.record('kite', res([['ana', 1]], ['ana']), T0);
    s.reset('kite', 'week');
    expect(s.ranking('kite', 'week')).toHaveLength(0);
    expect(s.ranking('kite', 'total')).toHaveLength(1);
    s.reset('kite', 'all');
    expect(s.ranking('kite', 'total')).toHaveLength(0);
  });
});
