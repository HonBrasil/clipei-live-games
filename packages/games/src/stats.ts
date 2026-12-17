import type { RankingGameId, RankingRow } from '@clipei/shared';
import { fishingWeek } from './fishing.ts';
import type { GameResults } from './results.ts';

/** Placar de uma pessoa num minigame: vitórias, pódios, partidas e pontos. */
export interface StatLine {
  w: number;
  p: number;
  g: number;
  s: number;
}

export interface StatPlayer {
  name: string;
  /** última partida */
  at: number;
  week: StatLine;
  total: StatLine;
}

export interface GameStatsSave {
  v: 1;
  /** semana atual (mesma virada da pescaria: segunda 0h em Brasília) */
  week: string;
  games: Partial<Record<RankingGameId, Record<string, StatPlayer>>>;
}

/** Pontos do ranking: colocação, time vencedor, golpe final e 1 por jogar. */
export const RANK_POINTS = { place: [10, 6, 4], team: 5, finalBlow: 3, play: 1 } as const;

/** Pessoas guardadas por minigame (as mais fracas e antigas saem primeiro). */
const MAX_PLAYERS = 1500;

const zero = (): StatLine => ({ w: 0, p: 0, g: 0, s: 0 });

export function emptyStats(now = Date.now()): GameStatsSave {
  return { v: 1, week: fishingWeek(now), games: {} };
}

/**
 * Ranking salvo de todos os minigames do canal. Cada partida que termina soma pontos para
 * quem jogou (o chat simulado e os robôs ficam de fora). Semana zera toda segunda.
 */
export class GameStats {
  readonly save: GameStatsSave;

  constructor(
    save: GameStatsSave | null,
    private persist: (s: GameStatsSave) => void = () => {},
    now = Date.now(),
  ) {
    this.save = save?.v === 1 ? save : emptyStats(now);
    this.rollWeek(now);
  }

  /** Registra o fim de uma partida. Devolve quantas pessoas entraram no placar. */
  record(game: RankingGameId, r: GameResults, now = Date.now()) {
    this.rollWeek(now);
    const table = (this.save.games[game] ??= {});
    const delta = new Map<string, { name: string; line: StatLine }>();
    const get = (key: string, name: string) => {
      let d = delta.get(key);
      if (!d) delta.set(key, (d = { name, line: zero() }));
      d.name = name;
      return d.line;
    };
    for (const p of r.players) get(p.key, p.name).s += RANK_POINTS.play;
    for (const p of r.ranked) {
      const l = get(p.key, p.name);
      l.s += RANK_POINTS.place[p.place - 1] ?? 0;
      if (p.place <= 3) l.p++;
      if (p.place === 1) l.w++;
    }
    for (const p of r.team) {
      const l = get(p.key, p.name);
      l.s += RANK_POINTS.team;
      l.w++;
    }
    if (r.finalBlow) get(r.finalBlow.key, r.finalBlow.name).s += RANK_POINTS.finalBlow;
    let n = 0;
    for (const [key, d] of delta) {
      // chat simulado (aba Testar) não entra no ranking da live
      if (key.startsWith('simulator:')) continue;
      const pl = (table[key] ??= { name: d.name, at: now, week: zero(), total: zero() });
      pl.name = d.name.slice(0, 25);
      pl.at = now;
      for (const line of [pl.week, pl.total]) {
        line.g++;
        line.w += d.line.w;
        line.p += d.line.p;
        line.s += d.line.s;
      }
      n++;
    }
    if (!n) return 0;
    this.prune(game);
    this.persist(this.save);
    return n;
  }

  /** Ranking de um minigame, ou de todos somados ('all'). */
  ranking(game: RankingGameId | 'all', period: 'week' | 'total', limit = 10, now = Date.now()): RankingRow[] {
    this.rollWeek(now);
    const sum = new Map<string, RankingRow>();
    const tables = game === 'all' ? Object.values(this.save.games) : [this.save.games[game] ?? {}];
    for (const table of tables)
      for (const [key, pl] of Object.entries(table ?? {})) {
        const l = pl[period];
        if (!l.g) continue;
        const row = sum.get(key) ?? { key, name: pl.name, score: 0, wins: 0, podiums: 0, games: 0, at: 0 };
        row.score += l.s;
        row.wins += l.w;
        row.podiums += l.p;
        row.games += l.g;
        if (pl.at > row.at) {
          row.at = pl.at;
          row.name = pl.name;
        }
        sum.set(key, row);
      }
    return [...sum.values()].sort((a, b) => b.score - a.score || b.wins - a.wins || b.podiums - a.podiums || a.games - b.games || b.at - a.at).slice(0, limit);
  }

  /** Minigames com alguém no placar (semana ou geral). */
  playedGames(period: 'week' | 'total' = 'total'): RankingGameId[] {
    return (Object.keys(this.save.games) as RankingGameId[]).filter((g) => Object.values(this.save.games[g] ?? {}).some((p) => p[period].g > 0));
  }

  /** Apaga o placar de um minigame (ou de todos). */
  reset(game: RankingGameId | 'all', period: 'week' | 'all') {
    const games = game === 'all' ? (Object.keys(this.save.games) as RankingGameId[]) : [game];
    for (const g of games) {
      if (period === 'all') delete this.save.games[g];
      else for (const p of Object.values(this.save.games[g] ?? {})) p.week = zero();
    }
    this.persist(this.save);
  }

  private rollWeek(now: number) {
    const wk = fishingWeek(now);
    if (this.save.week === wk) return;
    for (const table of Object.values(this.save.games)) for (const p of Object.values(table ?? {})) p.week = zero();
    this.save.week = wk;
    this.persist(this.save);
  }

  private prune(game: RankingGameId) {
    const table = this.save.games[game];
    if (!table) return;
    const keys = Object.keys(table);
    if (keys.length <= MAX_PLAYERS) return;
    keys
      .sort((a, b) => table[a].total.s - table[b].total.s || table[a].at - table[b].at)
      .slice(0, keys.length - MAX_PLAYERS)
      .forEach((k) => delete table[k]);
  }
}
