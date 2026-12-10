import { AUDIT_KEEP_DAYS, AUDIT_MAX_EVENTS, type AuditEvent, type AuditSave, type ChallengeHistoryItem, type FightRecord, type GiveawayHistoryItem } from '@clipei/shared';

/** Versão atual da importação do histórico antigo (sobe quando dá para recuperar mais coisa). */
export const AUDIT_IMPORT_V = 2;
/** Lances com menos de 30 min entre si contam como a mesma sessão reconstruída. */
const SESSION_GAP = 30 * 60_000;

/** Pessoas diferentes guardadas por sessão (só para contar). */
const MAX_IDS = 3000;
/** Deploy rápido: a sessão aberta continua se a sala voltou em até 10 min. */
const RESUME_MS = 10 * 60_000;
const DAY = 86_400_000;

interface OpenSession {
  ev: AuditEvent;
  ids: Set<string>;
  last: number;
}

/**
 * Registro do que cada canal fez: minigames (início, fim, quem abriu, quantas pessoas),
 * sorteios e sessões (pescaria, OBS aberto, live, painel aberto).
 * Sessões ficam "abertas" enquanto duram; ao fechar viram um evento com início e fim.
 */
export class AuditLog {
  private events: AuditEvent[] = [];
  private open = new Map<string, OpenSession>();
  dirty = false;
  importV = 0;

  constructor(save?: AuditSave | null, now = Date.now()) {
    if (save?.v !== 1) return;
    this.importV = save.importV ?? 1;
    this.events = Array.isArray(save.events) ? save.events.slice(0, AUDIT_MAX_EVENTS) : [];
    for (const [key, o] of Object.entries(save.open ?? {})) {
      const { ids, ...ev } = o;
      // a sala voltou logo: continua a sessão; senão fecha onde ela parou
      if (now - save.seen <= RESUME_MS) this.open.set(key, { ev, ids: new Set(ids ?? []), last: save.seen });
      else this.push({ ...ev, end: Math.max(ev.at, save.seen) });
    }
    this.prune(now);
  }

  get empty() {
    return !this.events.length && !this.open.size;
  }

  isOpen(key: string) {
    return this.open.has(key);
  }

  openEvent(key: string): AuditEvent | null {
    return this.open.get(key)?.ev ?? null;
  }

  /** Abre uma sessão (fecha a anterior com a mesma chave). */
  begin(key: string, ev: Omit<AuditEvent, 'at'>, now: number) {
    if (this.open.has(key)) this.end(key, now);
    this.open.set(key, { ev: { ...ev, at: now }, ids: new Set(), last: now });
    this.dirty = true;
  }

  /** Conta uma ação (e a pessoa) numa sessão aberta. */
  touch(key: string, user: string | null, now: number, n = 1) {
    const o = this.open.get(key);
    if (!o) return false;
    o.last = now;
    o.ev.count = (o.ev.count ?? 0) + n;
    if (user && o.ids.size < MAX_IDS) o.ids.add(user);
    o.ev.people = o.ids.size;
    this.dirty = true;
    return true;
  }

  /** Sessões de atividade (pescaria): abre na primeira ação e conta. */
  activity(key: string, ev: Omit<AuditEvent, 'at'>, user: string | null, now: number) {
    if (!this.open.has(key)) this.begin(key, ev, now);
    this.touch(key, user, now);
  }

  /** Fecha a sessão. `at` = quando ela terminou de verdade (padrão: agora). */
  end(key: string, now: number, patch: Partial<AuditEvent> = {}, at = now): AuditEvent | null {
    const o = this.open.get(key);
    if (!o) return null;
    this.open.delete(key);
    const e: AuditEvent = { ...o.ev, ...patch, end: Math.max(o.ev.at, at) };
    if (!e.people) delete e.people;
    if (!e.count) delete e.count;
    this.push(e);
    return e;
  }

  /** Fecha a sessão se ficou parada mais que `ms` (o fim é a última ação). */
  idle(key: string, now: number, ms: number) {
    const o = this.open.get(key);
    if (o && now - o.last > ms) this.end(key, now, {}, o.last);
  }

  /** Fecha na última ação conhecida (sessão que não voltou depois do deploy). */
  closeStale(key: string, now: number) {
    const o = this.open.get(key);
    if (o) this.end(key, now, {}, o.last);
  }

  /** Evento pontual (entrada no painel): sem `end` vira `end = at`. */
  add(ev: AuditEvent) {
    this.push({ ...ev, end: ev.end ?? ev.at });
  }

  private push(e: AuditEvent) {
    // mantém a lista do mais novo para o mais antigo
    const i = this.events.findIndex((x) => x.at <= e.at);
    if (i === -1) this.events.push(e);
    else this.events.splice(i, 0, e);
    if (this.events.length > AUDIT_MAX_EVENTS) this.events.length = AUDIT_MAX_EVENTS;
    this.dirty = true;
  }

  prune(now: number) {
    const min = now - AUDIT_KEEP_DAYS * DAY;
    const before = this.events.length;
    this.events = this.events.filter((e) => (e.end ?? e.at) >= min);
    if (this.events.length !== before) this.dirty = true;
  }

  /** Sessões abertas + eventos, do mais novo para o mais antigo. */
  list(): AuditEvent[] {
    const open = [...this.open.values()].map((o) => ({ ...o.ev }));
    return [...open, ...this.events].sort((a, b) => b.at - a.at);
  }

  toSave(now: number): AuditSave {
    return {
      v: 1,
      events: this.events,
      open: Object.fromEntries([...this.open].map(([k, o]) => [k, { ...o.ev, ids: [...o.ids].slice(0, MAX_IDS) }])),
      seen: now,
      importV: this.importV,
    };
  }

  /**
   * Canal que já usava a Clipei antes da auditoria: traz o que o sistema já guardava com data.
   * v1: bosses e sorteios. v2: desafios e sessões de pescaria e expedição reconstruídas
   * pelo último lance/ação de cada pessoa (dados parciais).
   */
  importOld(old: { boss: FightRecord[]; giveaways: GiveawayHistoryItem[]; challenges: ChallengeHistoryItem[]; fishing: Record<string, number>; expedition: Record<string, number> }, before: number) {
    if (this.importV < 1) this.importHistory(old.boss, old.giveaways);
    if (this.importV < 2) {
      const challenge = { done: 'cumprido', failed: 'não cumprido', timeout: 'tempo esgotado', skipped: 'pulado' } as const;
      for (const c of old.challenges)
        if (c.at < before) this.push({ kind: 'game', game: 'challenge', at: c.at, end: c.at, people: c.votes || undefined, detail: `${c.text} · ${challenge[c.result] ?? c.result}`, imported: true });
      this.importSessions('fishing', old.fishing, before);
      this.importSessions('expedition', old.expedition, before);
    }
    this.importV = AUDIT_IMPORT_V;
    this.dirty = true;
  }

  /** Agrupa "última ação de cada pessoa" em sessões (lances a menos de 30 min um do outro). */
  private importSessions(kind: 'fishing' | 'expedition', last: Record<string, number>, before: number) {
    const real = Object.entries(last).filter(([key, at]) => at > 0 && at < before && !key.startsWith('simulator:'));
    const test = Object.entries(last).filter(([key, at]) => at > 0 && at < before && key.startsWith('simulator:'));
    for (const [list, isTest] of [
      [real, false],
      [test, true],
    ] as const) {
      const times = list.map(([, at]) => at).sort((a, b) => a - b);
      let start = -1;
      let prev = -1;
      let n = 0;
      const flush = () => {
        if (start < 0) return;
        this.push({
          kind,
          at: start,
          end: prev,
          people: n,
          detail: 'Reconstruída pelo último lance de cada pessoa: pode ter durado mais e ter mais gente',
          imported: true,
          ...(isTest ? { test: true } : {}),
        });
      };
      for (const t of times) {
        if (start >= 0 && t - prev > SESSION_GAP) {
          flush();
          start = -1;
        }
        if (start < 0) {
          start = t;
          n = 0;
        }
        prev = t;
        n++;
      }
      flush();
    }
  }

  /** v1: bosses e sorteios do histórico. */
  importHistory(boss: FightRecord[], giveaways: GiveawayHistoryItem[]) {
    const result = { victory: 'Boss derrotado', escaped: 'Boss escapou', stopped: 'Encerrado antes do fim' } as const;
    for (const r of boss)
      this.push({
        kind: 'game',
        game: 'boss',
        at: r.at - (r.durationMs || 0),
        end: r.at,
        people: r.participants || undefined,
        count: r.totalHits || undefined,
        detail: `${r.name} · ${result[r.result] ?? r.result}`,
        imported: true,
      });
    for (const g of giveaways)
      this.push({
        kind: 'giveaway',
        at: g.at,
        end: g.at,
        people: g.entries || undefined,
        detail: `${g.prize}${g.winners.length ? ` · ganhou ${g.winners.join(', ')}` : ''}`,
        imported: true,
      });
  }
}
