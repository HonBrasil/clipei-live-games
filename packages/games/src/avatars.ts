import { AVATAR_CLASSES, findAvatarClass, parseCommand, type AvatarAction, type AvatarClassId, type AvatarInfo, type AvatarsConfig, type ChatEvent } from '@clipei/shared';

/** Escolhas que ficam salvas: variante (!trocar) e classe (!avatar mago). */
export type AvatarSave = Record<string, { v: number; c: AvatarClassId | null }>;

export interface AvatarUpdate {
  a: AvatarInfo;
  text?: string;
  action?: AvatarAction;
  /** Resposta do bot (ex.: lista de classes). */
  reply?: string;
}

const ACTION_COOLDOWN_MS = 2500;
const MAX_SAVED = 5000;

const clean = (t: string) =>
  t
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);

/**
 * Avatares do Chat: quem está na tela, as escolhas de cada um e os comandos
 * (!pular, !dançar, !acenar, !trocar, !avatar <classe>, !entrar, !sair).
 * Não consome a mensagem: os minigames continuam recebendo tudo.
 */
export class AvatarRoster {
  readonly list = new Map<string, AvatarInfo>();
  private joined = new Set<string>();
  private lastAction = new Map<string, number>();
  private save: AvatarSave | null = null;

  constructor(
    private load: () => AvatarSave | null,
    private persist?: (s: AvatarSave) => void,
  ) {}

  private choices(): AvatarSave {
    return (this.save ??= this.load() ?? {});
  }

  private choose(key: string, patch: Partial<{ v: number; c: AvatarClassId | null }>) {
    const all = this.choices();
    const cur = all[key] ?? { v: 0, c: null };
    all[key] = { ...cur, ...patch };
    const keys = Object.keys(all);
    if (keys.length > MAX_SAVED) for (const k of keys.slice(0, keys.length - MAX_SAVED)) delete all[k];
    this.persist?.(all);
  }

  handle(e: ChatEvent, cfg: AvatarsConfig, now: number, extraBlocked: string[] = []): AvatarUpdate | null {
    const u = e.user;
    const login = (u.login || u.displayName).toLowerCase();
    if (cfg.blocked.includes(login) || cfg.blocked.includes(u.displayName.toLowerCase()) || extraBlocked.includes(login)) return null;
    const key = `${e.platform}:${u.id}`;
    const cmd = parseCommand(e.text);
    const name = cmd?.name;

    if (cfg.who === 'join') {
      if (name === 'entrar' || (name === 'avatar' && !this.joined.has(key))) this.joined.add(key);
      if (!this.joined.has(key)) return null;
    }
    if (cfg.who === 'subs' && !u.isSub && !u.isBroadcaster && !u.isMod) return null;

    const saved = this.choices()[key];
    const prev = this.list.get(key);
    const a: AvatarInfo = {
      key,
      name: u.displayName || u.login,
      platform: e.platform,
      sub: u.isSub,
      mod: u.isMod || u.isBroadcaster,
      variant: saved?.v ?? 0,
      cls: saved?.c ?? null,
      lastAt: now,
    };

    if (name === 'sair' && (cfg.who === 'join' || prev)) {
      this.list.delete(key);
      this.joined.delete(key);
      return { a, action: 'leave' };
    }
    this.list.set(key, a);

    if (cfg.commands && name) {
      const ready = now - (this.lastAction.get(key) ?? -Infinity) >= ACTION_COOLDOWN_MS;
      const act = (action: AvatarAction): AvatarUpdate => {
        this.lastAction.set(key, now);
        return { a, action };
      };
      if (name === 'pular') return ready ? act('jump') : { a };
      if (name === 'dancar' || name === 'danca') return ready ? act('dance') : { a };
      if (name === 'acenar' || name === 'oi') return ready ? act('wave') : { a };
      if (name === 'trocar') {
        if (!ready) return { a };
        a.variant += 1;
        this.choose(key, { v: a.variant });
        return act('jump');
      }
      if (name === 'avatar') {
        const word = cmd.args.join(' ');
        if (!word) return { a, reply: avatarClassList(a.name) };
        if (['aleatorio', 'aleatória', 'aleatoria', 'sortear', 'random'].includes(word.toLowerCase())) {
          a.cls = null;
          this.choose(key, { c: null });
          return act('jump');
        }
        const cls = findAvatarClass(word);
        if (!cls) return { a, reply: avatarClassList(a.name) };
        a.cls = cls;
        this.choose(key, { c: cls });
        return act('jump');
      }
    }
    return cmd && !cfg.bubbleCommands ? { a } : { a, text: clean(e.text) };
  }

  /**
   * Quem está no chat sem falar (lista da Twitch). Entram como "lurkers" até
   * completar a lotação, quem saiu do chat sai da tela e quem está no chat não some
   * por ficar quieto. Devolve se a lista mudou.
   */
  syncChatters(chatters: { id: string; login: string; name: string }[], platform: AvatarInfo['platform'], cfg: AvatarsConfig, now: number, extraBlocked: string[] = []): boolean {
    if (!cfg.lurkers || cfg.who !== 'all') return this.dropLurkers();
    const blocked = new Set([...cfg.blocked, ...extraBlocked]);
    const present = new Set<string>();
    let changed = false;
    let room = cfg.max - [...this.list.values()].filter((a) => !a.lurker).length;
    for (const c of chatters) {
      if (blocked.has(c.login.toLowerCase()) || blocked.has(c.name.toLowerCase())) continue;
      const key = `${platform}:${c.id}`;
      present.add(key);
      const cur = this.list.get(key);
      if (cur) {
        cur.lastAt = now;
        if (cur.lurker) room--;
        continue;
      }
      if (room <= 0) continue;
      const saved = this.choices()[key];
      this.list.set(key, { key, name: c.name, platform, sub: false, mod: false, variant: saved?.v ?? 0, cls: saved?.c ?? null, lastAt: now, lurker: true });
      room--;
      changed = true;
    }
    for (const [k, a] of this.list)
      if (a.lurker && a.platform === platform && !present.has(k)) {
        this.list.delete(k);
        changed = true;
      }
    return changed || present.size > 0;
  }

  private dropLurkers() {
    let changed = false;
    for (const [k, a] of this.list)
      if (a.lurker) {
        this.list.delete(k);
        changed = true;
      }
    return changed;
  }

  /** Remove quem ficou quieto por mais de idleMin; devolve as chaves removidas. */
  prune(cfg: AvatarsConfig, now: number): string[] {
    const gone: string[] = [];
    for (const [k, a] of this.list)
      if (now - a.lastAt > cfg.idleMin * 60_000) {
        this.list.delete(k);
        this.joined.delete(k);
        gone.push(k);
      }
    for (const [k, t] of this.lastAction) if (now - t > 60_000) this.lastAction.delete(k);
    return gone;
  }

  /** Quem falou primeiro, depois quem só está no chat; até o máximo da tela. */
  snapshot(cfg: AvatarsConfig): AvatarInfo[] {
    return [...this.list.values()].sort((x, y) => Number(!!x.lurker) - Number(!!y.lurker) || y.lastAt - x.lastAt).slice(0, cfg.max);
  }

  clear() {
    this.list.clear();
    this.joined.clear();
  }
}

export function avatarClassList(name: string) {
  return `🎭 ${name}, escolha o seu personagem: ${AVATAR_CLASSES.map((c) => c.id).join(', ')}. Ex.: !avatar mago (ou !avatar aleatorio). !trocar sorteia outro visual.`;
}
