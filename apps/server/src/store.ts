import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { cleanEmail, newTrial, type AuditSave, type ClipRecord, type ContactSource, type FightRecord, type FunnelCounts, type FishReward, type PartnerSale, type RoomSettings, type Subscription } from '@clipei/shared';
import type { AvatarSave, ExpeditionSave, FishingSave, GameStatsSave, TermoSave, WalletSave } from '@clipei/games';
import { config } from './config.ts';
import { SupabaseKv } from './kv.ts';
import { deriveKey, hasTokens, openRow, sealRow } from './secrets.ts';

/**
 * Armazenamento simples em JSON para o MVP.
 * Próxima etapa: trocar por Postgres (as funções abaixo já isolam o acesso).
 */

export interface OAuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  scopes: string[];
}

/** Canal da Kick ligado a uma conta Clipei. */
export interface KickLink {
  userId: string;
  name: string;
  slug: string;
  avatar?: string;
  tokens: OAuthTokens;
  rewardId?: string | null;
}

/** Canal do YouTube ligado a uma conta Clipei. */
export interface YoutubeLink {
  channelId: string;
  name: string;
  handle: string | null;
  avatar?: string;
  tokens: OAuthTokens;
}

/** Conta do bot no YouTube (um canal da Clipei, escreve em todos os chats). */
export interface StoredYoutubeBot {
  channelId: string;
  name: string;
  tokens: OAuthTokens;
}

/** E-mail do streamer para os avisos da assinatura (vencimento). */
export interface Contact {
  /** vazio = o streamer removeu o e-mail na página Conta (não preencher de novo pelo login) */
  email: string;
  source: ContactSource;
  at: number;
}

/**
 * Conta de streamer na Clipei. O id é o id da Twitch (contas antigas e de quem
 * entra pela Twitch) ou "kick:<id>" para quem entra só pela Kick.
 */
/** Dados do parceiro, guardados no canal dele. */
export interface PartnerRecord {
  code: string;
  /** false = parceria encerrada (o histórico fica) */
  active: boolean;
  invitedAt: number;
  acceptedAt: number | null;
  clicks: number;
  sales: PartnerSale[];
}

export interface StoredChannel {
  id: string;
  login: string;
  displayName: string;
  avatar?: string;
  overlayKey: string;
  /** Tokens da Twitch (ausente em contas só da Kick). */
  tokens?: OAuthTokens;
  kick?: KickLink;
  youtube?: YoutubeLink;
  connectedAt: number;
  settings?: RoomSettings;
  /** Recompensa de pontos criada pela Clipei no canal. */
  rewardId?: string | null;
  /** Recompensas de pontos da pescaria criadas pelo painel (Twitch). */
  fishRewards?: FishReward[];
  clips?: ClipRecord[];
  history?: FightRecord[];
  /** Teste/assinatura. Criada no primeiro acesso (teste de 7 dias). */
  subscription?: Subscription;
  contact?: Contact;
  /** Parceiro convidado pela Clipei (link de indicação). */
  partner?: PartnerRecord;
}

export interface StoredBot {
  id: string;
  login: string;
  displayName: string;
  tokens: OAuthTokens;
}

/** Conta de bot da Clipei na Kick (fala nos chats com type "user"). */
export interface StoredKickBot {
  userId: string;
  name: string;
  tokens: OAuthTokens;
}

interface StoreShape {
  channels: Record<string, StoredChannel>;
  bot: StoredBot | null;
  ytBot?: StoredYoutubeBot | null;
  kickBot?: StoredKickBot | null;
  /** progresso da Pescaria por canal (chave própria no banco: não regrava o canal a cada peixe) */
  fishing?: Record<string, FishingSave>;
  /** ranking da semana do Termo do Chat por canal */
  termo?: Record<string, TermoSave>;
  avatars?: Record<string, AvatarSave>;
  wallets?: Record<string, WalletSave>;
  expedition?: Record<string, ExpeditionSave>;
  stats?: Record<string, GameStatsSave>;
  /** totais por dia do site (visitas, logins, contas): só números, sem dado de ninguém */
  funnel?: Record<string, FunnelCounts>;
}

const FILE = resolve(config.dataDir, 'store.json');
/** Em produção os dados ficam no Supabase; sem as variáveis, num JSON local (desenvolvimento). */
const remote = config.supabase.url && config.supabase.secret ? new SupabaseKv(config.supabase.url, config.supabase.secret) : null;
let data: StoreShape = remote ? { channels: {}, bot: null } : load();

function load(): StoreShape {
  try {
    if (existsSync(FILE)) return JSON.parse(readFileSync(FILE, 'utf8'));
  } catch (err) {
    console.error('[store] arquivo corrompido, começando do zero', err);
  }
  return { channels: {}, bot: null };
}

/** Chaves para abrir os tokens do banco (a atual e, durante uma troca, a antiga). */
const tokenKeys = [config.tokens.key, config.tokens.oldKey].filter(Boolean).map(deriveKey);
/** Chave para gravar os tokens cifrados; null = grava em texto puro. */
const sealKey = config.tokens.key && !config.tokens.plaintext ? tokenKeys[0]! : null;

/** Carrega tudo do Supabase antes do servidor começar (chamado uma vez no início). */
export async function initStore() {
  if (!remote) return;
  const rows = await remote.all();
  const next: StoreShape = { channels: {}, bot: null };
  /** linhas gravadas no formato errado (texto puro com a chave ligada, ou o contrário): regravar */
  const rewrite: string[] = [];
  for (const r of rows) {
    // jogos em andamento: lidos e apagados por conta própria (liveStore), fora da sincronização geral
    if (r.key.startsWith(LIVE_PREFIX) || r.key.startsWith(AUDIT_PREFIX)) continue;
    if (hasTokens(r.key)) {
      // falha aqui derruba a inicialização de propósito: melhor não subir do que subir sem os tokens
      const found = openRow(r.key, r.value, tokenKeys);
      if (sealKey ? found.plain > 0 || (config.tokens.oldKey && found.sealed > 0) : found.sealed > 0) rewrite.push(r.key);
    }
    if (r.key === 'bot') next.bot = r.value as StoredBot;
    else if (r.key === 'ytbot') next.ytBot = r.value as StoredYoutubeBot;
    else if (r.key === 'kickbot') next.kickBot = r.value as StoredKickBot;
    else if (r.key.startsWith('fish:')) (next.fishing ??= {})[r.key.slice(5)] = r.value as FishingSave;
    else if (r.key.startsWith('termo:')) (next.termo ??= {})[r.key.slice(6)] = r.value as TermoSave;
    else if (r.key.startsWith('avatars:')) (next.avatars ??= {})[r.key.slice(8)] = r.value as AvatarSave;
    else if (r.key.startsWith('wallet:')) (next.wallets ??= {})[r.key.slice(7)] = r.value as WalletSave;
    else if (r.key.startsWith('expedition:')) (next.expedition ??= {})[r.key.slice(11)] = r.value as ExpeditionSave;
    else if (r.key.startsWith('stats:')) (next.stats ??= {})[r.key.slice(6)] = r.value as GameStatsSave;
    else if (r.key.startsWith('funnel:')) (next.funnel ??= {})[r.key.slice(7)] = r.value as FunnelCounts;
    else if (r.key.startsWith('channel:')) next.channels[r.key.slice(8)] = r.value as StoredChannel;
    persisted.set(r.key, JSON.stringify(r.value));
  }
  data = next;
  console.log(`[store] Supabase: ${Object.keys(next.channels).length} canais carregados`);
  if (rewrite.length) {
    for (const k of rewrite) persisted.delete(k);
    console.log(`[store] tokens: regravando ${rewrite.length} linhas ${sealKey ? 'com criptografia' : 'em texto puro'}`);
    save();
  }
}

// ─── Gravação ────────────────────────────────────────────────
// No Supabase só vai o que mudou (compara com o último JSON gravado), em lote.

const persisted = new Map<string, string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let chain: Promise<void> = Promise.resolve();

function save() {
  if (!remote) {
    mkdirSync(config.dataDir, { recursive: true });
    const tmp = `${FILE}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2));
    renameSync(tmp, FILE); // escrita atômica
    return;
  }
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    chain = chain.then(flush);
  }, 250);
}

async function flush() {
  if (!remote) return;
  const current = new Map<string, string>();
  for (const [id, ch] of Object.entries(data.channels)) current.set(`channel:${id}`, JSON.stringify(ch));
  if (data.bot) current.set('bot', JSON.stringify(data.bot));
  if (data.ytBot) current.set('ytbot', JSON.stringify(data.ytBot));
  if (data.kickBot) current.set('kickbot', JSON.stringify(data.kickBot));
  for (const [id, f] of Object.entries(data.fishing ?? {})) if (data.channels[id]) current.set(`fish:${id}`, JSON.stringify(f));
  for (const [id, t] of Object.entries(data.termo ?? {})) if (data.channels[id]) current.set(`termo:${id}`, JSON.stringify(t));
  for (const [id, t] of Object.entries(data.avatars ?? {})) if (data.channels[id]) current.set(`avatars:${id}`, JSON.stringify(t));
  for (const [id, t] of Object.entries(data.wallets ?? {})) if (data.channels[id]) current.set(`wallet:${id}`, JSON.stringify(t));
  for (const [id, t] of Object.entries(data.expedition ?? {})) if (data.channels[id]) current.set(`expedition:${id}`, JSON.stringify(t));
  for (const [id, t] of Object.entries(data.stats ?? {})) if (data.channels[id]) current.set(`stats:${id}`, JSON.stringify(t));
  for (const [day, f] of Object.entries(data.funnel ?? {})) current.set(`funnel:${day}`, JSON.stringify(f));
  const changed = [...current].filter(([k, json]) => persisted.get(k) !== json).map(([key, json]) => ({ key, json }));
  const removed = [...persisted.keys()].filter((k) => !current.has(k));
  if (!changed.length && !removed.length) return;
  try {
    // `persisted` guarda o JSON em texto puro (o IV muda a cada gravação); só o que vai ao banco é cifrado
    await remote.upsert(sealKey ? changed.map((c) => (hasTokens(c.key) ? { key: c.key, json: JSON.stringify(sealRow(c.key, JSON.parse(c.json), sealKey)) } : c)) : changed);
    await remote.remove(removed);
    for (const { key, json } of changed) persisted.set(key, json);
    for (const k of removed) persisted.delete(k);
  } catch (err) {
    console.error('[store] falha ao gravar no Supabase, tentando de novo em 5 s', err);
    setTimeout(save, 5000);
  }
}

/** Grava o que estiver pendente (desligamento do servidor). */
export async function flushStore() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
    chain = chain.then(flush);
  }
  await chain;
}

export const store = {
  getChannel: (id: string) => data.channels[id] ?? null,
  getChannelByKickId: (kickUserId: string) => Object.values(data.channels).find((c) => c.kick?.userId === kickUserId) ?? null,
  getChannelByYoutubeId: (ytChannelId: string) => Object.values(data.channels).find((c) => c.youtube?.channelId === ytChannelId) ?? null,
  getChannelByOverlayKey: (key: string) => Object.values(data.channels).find((c) => c.overlayKey === key) ?? null,
  listChannels: () => Object.values(data.channels),
  upsertChannel(input: Omit<StoredChannel, 'overlayKey' | 'connectedAt' | 'settings' | 'rewardId' | 'clips' | 'kick' | 'youtube' | 'contact' | 'partner'>) {
    const existing = data.channels[input.id];
    data.channels[input.id] = {
      ...input,
      contact: existing?.contact,
      partner: existing?.partner,
      kick: existing?.kick,
      youtube: existing?.youtube,
      settings: existing?.settings,
      rewardId: existing?.rewardId ?? null,
      clips: existing?.clips ?? [],
      history: existing?.history,
      // reconectar não reinicia o teste
      subscription: existing?.subscription ?? newTrial(),
      overlayKey: existing?.overlayKey ?? newOverlayKey(),
      connectedAt: existing?.connectedAt ?? Date.now(),
    };
    save();
    return data.channels[input.id];
  },
  updateKickTokens(id: string, tokens: OAuthTokens) {
    const ch = data.channels[id];
    if (!ch?.kick) return;
    ch.kick.tokens = tokens;
    save();
  },
  updateKickReward(id: string, rewardId: string | null) {
    const ch = data.channels[id];
    if (!ch?.kick) return;
    ch.kick.rewardId = rewardId;
    save();
  },
  updateChannelTokens(id: string, tokens: OAuthTokens) {
    const ch = data.channels[id];
    if (!ch) return;
    ch.tokens = tokens;
    save();
  },
  /** Assinatura do canal; quem ainda não tem ganha o teste a partir de agora. */
  subscription(id: string): Subscription | null {
    const ch = data.channels[id];
    if (!ch) return null;
    if (!ch.subscription) {
      ch.subscription = newTrial();
      save();
    }
    return ch.subscription;
  },
  updateSubscription(id: string, patch: Partial<Subscription>) {
    const sub = store.subscription(id);
    if (!sub) return null;
    Object.assign(sub, patch);
    save();
    return sub;
  },
  /**
   * E-mail que veio do login numa plataforma. Não troca o que o streamer digitou (ou removeu)
   * na página Conta, nem o e-mail que veio de outra plataforma.
   */
  captureEmail(id: string, value: unknown, source: Exclude<ContactSource, 'manual'>) {
    const ch = data.channels[id];
    const email = cleanEmail(value);
    if (!ch || !email) return;
    if (ch.contact && ch.contact.source !== source) return;
    if (ch.contact?.email === email) return;
    ch.contact = { email, source, at: Date.now() };
    save();
  },
  /** E-mail digitado na página Conta ('' = remover e não receber avisos). */
  setEmail(id: string, email: string) {
    const ch = data.channels[id];
    if (!ch) return;
    ch.contact = { email, source: 'manual', at: Date.now() };
    save();
  },
  funnel: () => data.funnel ?? {},
  setFunnel(day: string, counts: FunnelCounts, dropBefore: string) {
    const all = (data.funnel ??= {});
    all[day] = counts;
    for (const d of Object.keys(all)) if (d < dropBefore) delete all[d];
    save();
  },
  foundersUsed: () => Object.values(data.channels).filter((c) => c.subscription?.founderNumber != null).length,
  updateChannelSettings(id: string, settings: RoomSettings) {
    const ch = data.channels[id];
    if (!ch) return;
    ch.settings = settings;
    save();
  },
  setYoutube(id: string, yt: YoutubeLink | undefined) {
    const ch = data.channels[id];
    if (!ch) return;
    // um canal do YouTube só pode estar ligado a uma conta Clipei
    for (const other of Object.values(data.channels)) if (other !== ch && yt && other.youtube?.channelId === yt.channelId) delete other.youtube;
    ch.youtube = yt;
    save();
  },
  updateYoutubeTokens(id: string, tokens: OAuthTokens) {
    const ch = data.channels[id];
    if (!ch?.youtube) return;
    ch.youtube.tokens = tokens;
    save();
  },
  /** Cria conta Clipei só com o YouTube (id "yt:<canal>"). */
  createYoutubeAccount(yt: YoutubeLink) {
    const id = `yt:${yt.channelId}`;
    const existing = data.channels[id];
    data.channels[id] = {
      id,
      login: (yt.handle ?? yt.name).replace(/^@/, '').toLowerCase(),
      displayName: yt.name,
      avatar: yt.avatar,
      overlayKey: existing?.overlayKey ?? newOverlayKey(),
      connectedAt: existing?.connectedAt ?? Date.now(),
      settings: existing?.settings,
      clips: existing?.clips ?? [],
      subscription: existing?.subscription ?? newTrial(),
      partner: existing?.partner,
      youtube: yt,
    };
    save();
    return data.channels[id];
  },
  getKickBot: () => data.kickBot ?? null,
  setKickBot(bot: StoredKickBot | null) {
    data.kickBot = bot;
    save();
  },
  updateKickBotTokens(tokens: OAuthTokens) {
    if (!data.kickBot) return;
    data.kickBot.tokens = tokens;
    save();
  },
  getYoutubeBot: () => data.ytBot ?? null,
  setYoutubeBot(bot: StoredYoutubeBot | null) {
    data.ytBot = bot;
    save();
  },
  updateYoutubeBotTokens(tokens: OAuthTokens) {
    if (!data.ytBot) return;
    data.ytBot.tokens = tokens;
    save();
  },
  setKick(id: string, kick: KickLink | undefined) {
    const ch = data.channels[id];
    if (!ch) return;
    // um canal da Kick só pode estar ligado a uma conta Clipei
    for (const other of Object.values(data.channels)) if (other !== ch && other.kick?.userId === kick?.userId) delete other.kick;
    ch.kick = kick;
    save();
  },
  /**
   * Quem entrou só com a Kick e depois conecta a Twitch: a conta "kick:<id>"
   * vira a conta da Twitch, levando Kick, configurações, URL do overlay e clips.
   */
  mergeInto(fromId: string, intoId: string) {
    const from = data.channels[fromId];
    const into = data.channels[intoId];
    if (!from || !into || from === into) return into ?? null;
    into.kick = into.kick ?? from.kick;
    into.youtube = into.youtube ?? from.youtube;
    into.settings = into.settings ?? from.settings;
    into.subscription = into.subscription ?? from.subscription;
    into.contact = into.contact ?? from.contact;
    into.partner = into.partner ?? from.partner;
    if (into.subscription && !into.subscription.referral && from.subscription?.referral) into.subscription.referral = from.subscription.referral;
    // indicações e vendas que apontavam para a conta antiga
    for (const c of Object.values(data.channels)) {
      if (c.subscription?.referral?.partnerId === fromId) c.subscription.referral.partnerId = intoId;
      for (const s of c.partner?.sales ?? []) if (s.channelId === fromId) s.channelId = intoId;
    }
    into.overlayKey = from.overlayKey;
    into.clips = [...(from.clips ?? []), ...(into.clips ?? [])].slice(0, 20);
    if (data.fishing?.[fromId]) {
      data.fishing[intoId] ??= data.fishing[fromId];
      delete data.fishing[fromId];
    }
    if (data.termo?.[fromId]) {
      data.termo[intoId] ??= data.termo[fromId];
      delete data.termo[fromId];
    }
    if (data.avatars?.[fromId]) {
      data.avatars[intoId] ??= data.avatars[fromId];
      delete data.avatars[fromId];
    }
    if (data.expedition?.[fromId]) {
      data.expedition[intoId] ??= data.expedition[fromId];
      delete data.expedition[fromId];
    }
    if (data.wallets?.[fromId]) {
      data.wallets[intoId] ??= data.wallets[fromId];
      delete data.wallets[fromId];
    }
    delete data.channels[fromId];
    save();
    return into;
  },
  /** Cria conta Clipei só com a Kick (id "kick:<id>"). */
  createKickAccount(kick: KickLink) {
    const id = `kick:${kick.userId}`;
    const existing = data.channels[id];
    data.channels[id] = {
      id,
      login: kick.slug,
      displayName: kick.name,
      avatar: kick.avatar,
      overlayKey: existing?.overlayKey ?? newOverlayKey(),
      connectedAt: existing?.connectedAt ?? Date.now(),
      settings: existing?.settings,
      clips: existing?.clips ?? [],
      partner: existing?.partner,
      kick,
    };
    save();
    return data.channels[id];
  },
  updateChannel(id: string, patch: Partial<Pick<StoredChannel, 'rewardId' | 'clips' | 'history' | 'fishRewards'>>) {
    const ch = data.channels[id];
    if (!ch) return;
    Object.assign(ch, patch);
    save();
  },
  regenerateOverlayKey(id: string) {
    const ch = data.channels[id];
    if (!ch) return null;
    ch.overlayKey = newOverlayKey();
    save();
    return ch.overlayKey;
  },
  /** Cria ou altera os dados de parceiro do canal. */
  updatePartner(id: string, patch: Partial<PartnerRecord>) {
    const ch = data.channels[id];
    if (!ch) return null;
    ch.partner = { code: '', active: true, invitedAt: Date.now(), acceptedAt: null, clicks: 0, sales: [], ...ch.partner, ...patch };
    save();
    return ch.partner;
  },
  getChannelByPartnerCode: (code: string) => Object.values(data.channels).find((c) => c.partner?.code === code) ?? null,
  removeChannel(id: string) {
    delete data.channels[id];
    // a venda continua contando para o parceiro, sem a identificação de quem saiu
    for (const c of Object.values(data.channels)) for (const s of c.partner?.sales ?? []) if (s.channelId === id) s.channelId = '';
    if (data.fishing) delete data.fishing[id];
    if (data.termo) delete data.termo[id];
    if (data.avatars) delete data.avatars[id];
    if (data.wallets) delete data.wallets[id];
    if (data.expedition) delete data.expedition[id];
    if (data.stats) delete data.stats[id];
    save();
  },
  getFishing: (id: string) => data.fishing?.[id] ?? null,
  /** O objeto da pescaria é o mesmo que o jogo altera: só marca para gravar. */
  saveFishing(id: string, f: FishingSave) {
    (data.fishing ??= {})[id] = f;
    save();
  },
  getStats: (id: string) => data.stats?.[id] ?? null,
  /** Ranking dos minigames: o objeto é o mesmo que o jogo altera, só marca para gravar. */
  saveStats(id: string, s: GameStatsSave) {
    (data.stats ??= {})[id] = s;
    save();
  },
  getWallets: (id: string) => data.wallets?.[id] ?? null,
  saveWallets(id: string, w: WalletSave) {
    (data.wallets ??= {})[id] = w;
    save();
  },
  /** Canal pela página pública da loja (/loja/<login>). */
  getChannelByLogin: (login: string) => {
    const l = login.toLowerCase();
    const all = Object.values(data.channels);
    // conta da Twitch primeiro: uma conta só da Kick ou do YouTube com o mesmo nome não toma o endereço dela
    return all.find((c) => c.tokens && c.login.toLowerCase() === l) ?? all.find((c) => c.login.toLowerCase() === l) ?? all.find((c) => c.kick?.slug.toLowerCase() === l) ?? null;
  },
  getExpedition: (id: string) => data.expedition?.[id] ?? null,
  saveExpedition(id: string, e: ExpeditionSave) {
    (data.expedition ??= {})[id] = e;
    save();
  },
  getAvatars: (id: string) => data.avatars?.[id] ?? null,
  saveAvatars(id: string, a: AvatarSave) {
    (data.avatars ??= {})[id] = a;
    save();
  },
  getTermo: (id: string) => data.termo?.[id] ?? null,
  saveTermo(id: string, t: TermoSave) {
    (data.termo ??= {})[id] = t;
    save();
  },
  getBot: () => data.bot,
  setBot(bot: StoredBot | null) {
    data.bot = bot;
    save();
  },
  updateBotTokens(tokens: OAuthTokens) {
    if (!data.bot) return;
    data.bot.tokens = tokens;
    save();
  },
};

function newOverlayKey() {
  return randomBytes(12).toString('base64url');
}

// ─── Jogos em andamento (troca de servidor no deploy) ────────
// Cada canal com jogo/sorteio rolando tem uma linha "live:<id>". A instância que
// está saindo grava a versão final; a que está entrando lê e continua de onde parou.

const LIVE_PREFIX = 'live:';
const LIVE_FILE = resolve(config.dataDir, 'live.json');

export interface LiveSave {
  /** quando foi gravado (ms) */
  savedAt: number;
  /** gravado no desligamento: pode continuar na hora */
  final: boolean;
  /** instância que gravou */
  boot: string;
  room: unknown;
}

function readLiveFile(): Record<string, LiveSave> {
  try {
    if (existsSync(LIVE_FILE)) return JSON.parse(readFileSync(LIVE_FILE, 'utf8'));
  } catch {
    /* arquivo ruim: ignora */
  }
  return {};
}

function writeLiveFile(all: Record<string, LiveSave>) {
  mkdirSync(config.dataDir, { recursive: true });
  const tmp = `${LIVE_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(all));
  renameSync(tmp, LIVE_FILE);
}

export const liveStore = {
  async load(): Promise<Record<string, LiveSave>> {
    if (!remote) return readLiveFile();
    const rows = await remote.byPrefix(LIVE_PREFIX);
    return Object.fromEntries(rows.map((r) => [r.key.slice(LIVE_PREFIX.length), r.value as LiveSave]));
  },
  async put(channelId: string, save: LiveSave) {
    if (!remote) {
      const all = readLiveFile();
      all[channelId] = save;
      return writeLiveFile(all);
    }
    await remote.upsert([{ key: LIVE_PREFIX + channelId, json: JSON.stringify(save) }]);
  },
  async remove(channelId: string) {
    if (!remote) {
      const all = readLiveFile();
      if (!(channelId in all)) return;
      delete all[channelId];
      return writeLiveFile(all);
    }
    await remote.remove([LIVE_PREFIX + channelId]);
  },
};

// ─── Auditoria por canal ("audit:<canal>") ───────────────────
// Fica fora da sincronização geral (é grande e muda pouco): cada sala grava a sua,
// no máximo a cada 30 s, e o servidor junta as pendentes num lote a cada 15 s.

const AUDIT_PREFIX = 'audit:';
const AUDIT_FILE = resolve(config.dataDir, 'audit.json');
const auditData = new Map<string, AuditSave>();
const auditDirty = new Set<string>();
let auditTimer: ReturnType<typeof setTimeout> | null = null;

function writeAuditFile() {
  mkdirSync(config.dataDir, { recursive: true });
  const tmp = `${AUDIT_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(Object.fromEntries(auditData)));
  renameSync(tmp, AUDIT_FILE);
}

export const auditStore = {
  async load() {
    try {
      if (!remote) {
        if (existsSync(AUDIT_FILE)) for (const [k, v] of Object.entries(JSON.parse(readFileSync(AUDIT_FILE, 'utf8')) as Record<string, AuditSave>)) auditData.set(k, v);
      } else for (const r of await remote.byPrefix(AUDIT_PREFIX)) auditData.set(r.key.slice(AUDIT_PREFIX.length), r.value as AuditSave);
    } catch (err) {
      console.error('[store] falha ao carregar a auditoria', err);
    }
  },
  get: (channelId: string) => auditData.get(channelId) ?? null,
  put(channelId: string, save: AuditSave) {
    auditData.set(channelId, save);
    auditDirty.add(channelId);
    if (!auditTimer) auditTimer = setTimeout(() => void auditStore.flush(), 15_000);
  },
  async flush() {
    if (auditTimer) clearTimeout(auditTimer);
    auditTimer = null;
    if (!auditDirty.size) return;
    const ids = [...auditDirty];
    auditDirty.clear();
    try {
      if (!remote) return writeAuditFile();
      await remote.upsert(ids.map((id) => ({ key: AUDIT_PREFIX + id, json: JSON.stringify(auditData.get(id)) })));
    } catch (err) {
      console.error('[store] falha ao gravar a auditoria, tentando de novo', err);
      for (const id of ids) auditDirty.add(id);
      if (!auditTimer) auditTimer = setTimeout(() => void auditStore.flush(), 30_000);
    }
  },
};
