import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import Fastify, { type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import websocket from '@fastify/websocket';
import fastifyStatic from '@fastify/static';
import {
  BOSS_PRESETS,
  BOSS_SKINS,
  BOSS_SKIN_IDS,
  FOUNDER_SLOTS,
  isBossSkin,
  type BossConfig,
  type RaceConfig,
  type DuelConfig,
  type RoyaleConfig,
  type KiteConfig,
  type DefenseConfig,
  type TermoConfig,
  type PublicShop,
  type PublicFishing,
  type PublicRanking,
  type RankingGameId,
  type RankingRow,
  type RankingTab,
  RANKING_TABS,
  type PlanFeature,
  featureName,
  tierFor,
  ESSENCIAL_PICKS,
  type AuditEvent,
  type AdminAudit,
  AUDIT_KEEP_DAYS,
  DEFAULT_SETTINGS,
  mergeSettings,
  type FishReward,
  type FishRewardType,
  MAX_FISH_REWARDS,
  normalizeFishReward,
  fishRewardText,
  type PublicFisher,
  fishRarityOdds,
  fishChances,
  type GiveawayConfig,
  CHALLENGE_LIMITS,
  type PenaltyConfig,
  type BossPresetKey,
  type MeResponse,
  type ConnectionHealth,
  type HealthCheck,
  type HealthTone,
  type SimulatorStatus,
  type AdminOverview,
  type SupportKind,
  cleanEmail,
  type ContactView,
  PARTNER_LINK_DAYS,
  type BillingCycle,
  type PlanId,
  type PublicPartner,
} from '@clipei/shared';
import { config, twitchConfigured } from './config.ts';
import { auditStore, flushStore, initStore, liveStore, store, type LiveSave, type StoredChannel } from './store.ts';
import { AUDIT_IMPORT_V, AuditLog } from './audit.ts';
import { isAdminAccount } from './admin.ts';
import { check as checkRate, RateLimiter } from './ratelimit.ts';
import { emailConfigured, sendEmail } from './email.ts';
import { dueReminder, markSent, reminderEmail, sentReminders } from './reminders.ts';
/** Quando a auditoria entrou no ar (10/12/2026 10:51 em Brasília): antes disso só há histórico importado. */
const AUDIT_STARTED_AT = Date.UTC(2026, 11, 10, 13, 51);
import * as billing from './billing.ts';
import * as partners from './partners.ts';
import { ipConfigured } from './infinitepay.ts';
import { DemoShow } from './demo.ts';
import * as funnel from './funnel.ts';
import { RoomManager, type LiveRoomDump, type Room } from './rooms.ts';
import { BOT_SCOPES, STREAMER_OPTIONAL_SCOPES, STREAMER_SCOPES, getChatters, authorizeUrl, ensureFresh, exchangeCode, getAppToken, getMe, helix, sendChatMessage } from './twitch/api.ts';
import { TwitchEventSub } from './twitch/eventsub.ts';
import type { EventSubSocket } from './twitch/socket.ts';
import { SUPPORT_SCOPES, createClip, createSupportSocket, deleteCustomReward, resolveRedemption, saveCustomReward, setRewardPaused, upsertReward } from './twitch/channel.ts';
import {
  KICK_SCOPES,
  KICK_BOT_SCOPES,
  kickAuthorizeUrl,
  kickConfigured,
  kickEnsureFresh,
  kickEnsureSubscriptions,
  kickApi,
  KICK_EVENTS,
  kickExchangeCode,
  kickIsLive,
  kickMe,
  kickResolveRedemption,
  kickSendChat,
  kickSetRewardPaused,
  kickUpsertReward,
  pkcePair,
  verifyKickSignature,
} from './kick/api.ts';
import { mapKickEvent } from './kick/events.ts';
import { Economy, FishingGame, GameStats } from '@clipei/games';
import { YT_BOT_SCOPES, YT_STREAMER_SCOPES, YoutubeApiError, youtubeConfigured, ytActiveBroadcast, ytAuthorizeUrl, ytEnsureFresh, ytExchangeCode, ytMe, ytSendChat } from './youtube/api.ts';
import { YoutubeChatStream } from './youtube/chat.ts';
import { mapYoutubeItem } from './youtube/events.ts';

// dados do Supabase precisam estar em memória antes de qualquer rota ou sala
await initStore();
{
  const n = billing.migrateSubscriptions();
  if (n) console.log(`[billing] ${n} assinaturas mantêm o preço antigo do Completo`);
}
await auditStore.load();

const DEMO_KEY = 'demo';
const SESSION_COOKIE = 'clipei_ch';
const OAUTH_COOKIE = 'clipei_oauth';

const app = Fastify({
  // atrás da Vercel/Railway: respeita X-Forwarded-* (protocolo, IP)
  trustProxy: true,
  logger: { level: config.isProd ? 'info' : 'warn' },
  ...(config.https ? { https: config.https } : {}),
});

await app.register(cookie, { secret: config.sessionSecret });
await app.register(websocket);

// ─── Limite de requisições ───────────────────────────────────
// Regras em ratelimit.ts. RATE_LIMIT=off desliga na hora (variável do servidor), se um dia atrapalhar uma live.
if (config.rateLimit) {
  const limiter = new RateLimiter();
  setInterval(() => limiter.sweep(), 60_000).unref();
  const header = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.split(',')[0]?.trim() || '';
  app.addHook('onRequest', async (req, reply) => {
    const path = req.url.split('?')[0]!;
    const raw = req.cookies[SESSION_COOKIE];
    const session = raw ? req.unsignCookie(raw) : null;
    const result = checkRate(limiter, req.method, path, {
      account: session?.valid && session.value ? session.value : null,
      // a Vercel informa o IP de quem acessou o site; a Railway, o IP que conectou nela
      clientIp: header(req.headers['x-vercel-forwarded-for']) || req.ip,
      originIp: header(req.headers['x-real-ip']) || req.socket.remoteAddress || req.ip,
    });
    if (result.ok) return;
    if (result.first) req.log.warn({ rule: result.rule, key: result.key, path }, 'limite de requisições atingido');
    return reply
      .code(429)
      .header('Retry-After', result.retryAfter)
      .send({ error: `Muitas requisições em pouco tempo. Aguarde ${result.retryAfter} s e tente de novo.` });
  });
}

const rooms = new RoomManager();
const demoShow = new DemoShow(rooms.ensure(DEMO_KEY, 'demo', 'Canal demo', true));

// ─── Twitch: bot + EventSub ──────────────────────────────────

async function botToken() {
  const bot = store.getBot();
  if (!bot) throw new Error('Conta do bot não conectada');
  return (await ensureFresh(bot.tokens, (t) => store.updateBotTokens(t))).accessToken;
}

const eventsub = new TwitchEventSub({
  botId: () => store.getBot()?.id ?? null,
  botToken,
  onChat: (event) => rooms.byChannelId(event.channelId)?.handleChat(event),
});

/** Situação "ao vivo" de cada canal na Twitch (consultada periodicamente). */
const liveState = new Map<string, boolean>();

/** Token do streamer sempre válido (renova sozinho). */
async function streamerToken(channelId: string) {
  const ch = store.getChannel(channelId);
  if (!ch?.tokens) throw new Error('Twitch não conectada');
  return (await ensureFresh(ch.tokens, (t) => store.updateChannelTokens(channelId, t))).accessToken;
}

const hasScope = (channelId: string, scope: string) => store.getChannel(channelId)?.tokens?.scopes.includes(scope) ?? false;

// ─── Kick: tokens, ao vivo, recompensas, inscrições ──────────

/** Token da Kick do streamer (renova sozinho; dura ~2 h). */
async function kickToken(channelId: string) {
  const ch = store.getChannel(channelId);
  if (!ch?.kick) throw new Error('Kick não conectada');
  return (await kickEnsureFresh(ch.kick.tokens, (t) => store.updateKickTokens(channelId, t))).accessToken;
}

/** Token da conta de bot da Clipei na Kick (se o admin conectou uma). */
async function kickBotToken() {
  const bot = store.getKickBot();
  if (!bot) throw new Error('Bot da Kick não conectado');
  return (await kickEnsureFresh(bot.tokens, (t) => store.updateKickBotTokens(t))).accessToken;
}

/**
 * Como o bot fala na Kick:
 *  - 'clipeibot': conta de bot conectada pelo admin (type "user" no canal do streamer)
 *  - 'bot': bot oficial do app (type "bot"; a Kick só libera para apps aprovados)
 *  - 'streamer': a própria conta do streamer (último recurso, para o jogo não ficar mudo)
 */
type KickChatAs = 'clipeibot' | 'bot' | 'streamer';
const kickChatAs = new Map<string, KickChatAs>();
/** type "bot" recusado pela Kick: não tenta de novo por um tempo. */
let kickBotTypeBlockedUntil = 0;
const isKickRefusal = (err: unknown) => [401, 403, 404].includes((err as { status?: number }).status ?? 0);

/** A Kick recusa mensagens de bot com link (NO_LINKS_ERROR): troca o link por um aviso. */
const kickClean = (t: string) => t.replace(/https?:\/\/\S+/g, 'link na bio do canal').replace(/\s{2,}/g, ' ');

async function kickSay(channelId: string, broadcasterUserId: string, rawText: string) {
  const text = kickClean(rawText);
  const errors: string[] = [];
  if (store.getKickBot()) {
    try {
      const r = await kickSendChat(await kickBotToken(), text, {
        type: 'user',
        broadcasterUserId,
      });
      kickChatAs.set(broadcasterUserId, 'clipeibot');
      return r;
    } catch (err) {
      errors.push(`bot da Clipei: ${(err as Error).message}`);
      if (!isKickRefusal(err)) throw new Error(errors.join(' · '));
    }
  }
  if (Date.now() >= kickBotTypeBlockedUntil) {
    try {
      const r = await kickSendChat(await kickToken(channelId), text, {
        type: 'bot',
      });
      kickChatAs.set(broadcasterUserId, 'bot');
      return r;
    } catch (err) {
      errors.push(`bot do app: ${(err as Error).message}`);
      if (!isKickRefusal(err)) throw new Error(errors.join(' · '));
      kickBotTypeBlockedUntil = Date.now() + 30 * 60_000;
    }
  }
  try {
    const r = await kickSendChat(await kickToken(channelId), text, {
      type: 'user',
      broadcasterUserId,
    });
    kickChatAs.set(broadcasterUserId, 'streamer');
    return r;
  } catch (err) {
    errors.push(`conta do streamer: ${(err as Error).message}`);
    throw new Error(errors.join(' · '));
  }
}

/** Kick: canal ao vivo (atualizado por evento e por consulta periódica), último evento e problemas. */
const kickLive = new Map<string, boolean>();
const SERVER_STARTED_AT = Date.now();
const kickLastEvent = new Map<string, number>();
/** Qualquer chamada da Kick no webhook (para o diagnóstico do Admin). */
const kickWebhook = { lastAt: 0, ok: 0, badSignature: 0 };
const kickProblem = new Map<string, string>();
/** Mensagens enviadas pelo bot na Kick (o webhook devolve o próprio texto do bot; ignoramos). */
const kickSent = new Set<string>();

async function syncKick(channelId: string) {
  const ch = store.getChannel(channelId);
  if (!ch?.kick || !kickConfigured()) return;
  const kickId = ch.kick.userId;
  try {
    const token = await kickToken(channelId);
    const { errors } = await kickEnsureSubscriptions(token);
    kickLive.set(kickId, await kickIsLive(token).catch(() => kickLive.get(kickId) ?? false));
    if (errors.length) kickProblem.set(kickId, `A Kick recusou alguns eventos: ${errors.join('; ').slice(0, 200)}`);
    else kickProblem.delete(kickId);
  } catch (err) {
    kickProblem.set(kickId, `Não deu para falar com a Kick: ${(err as Error).message.slice(0, 160)}`);
  }
  await syncKickReward(channelId);
}

async function syncKickReward(channelId: string) {
  const ch = store.getChannel(channelId);
  const room = rooms.byChannelId(channelId);
  if (!ch?.kick || !room || !kickConfigured()) return;
  const points = room.getSettings().support.points;
  if (!points.enabled && !ch.kick.rewardId) return;
  try {
    const id = await kickUpsertReward(await kickToken(channelId), ch.kick.rewardId ?? null, {
      enabled: points.enabled,
      cost: points.cost,
      paused: !room.game?.isRunning,
    });
    if (id !== (ch.kick.rewardId ?? null)) store.updateKickReward(channelId, id);
  } catch (err) {
    kickProblem.set(ch.kick.userId, `Recompensa de pontos na Kick: ${(err as Error).message.slice(0, 160)}`);
  }
}

// confere inscrições e status da live da Kick a cada 30 min (a Kick cancela inscrições que falham por 1 dia)
setInterval(() => {
  for (const ch of store.listChannels()) if (ch.kick) void syncKick(ch.id);
}, 30 * 60_000);

/** Situação da recompensa de pontos de cada canal (mostrada no painel). */
const rewardStatus = new Map<string, { ok: boolean; message: string }>();

async function syncReward(channelId: string) {
  void syncKickReward(channelId);
  const ch = store.getChannel(channelId);
  const room = rooms.byChannelId(channelId);
  if (!ch?.tokens || !room || !twitchConfigured()) return;
  const points = room.getSettings().support.points;
  if (!points.enabled && !ch.rewardId) return rewardStatus.delete(channelId);
  if (!hasScope(channelId, SUPPORT_SCOPES.points)) {
    rewardStatus.set(channelId, {
      ok: false,
      message: 'Reconecte a Twitch para liberar os pontos de canal.',
    });
    return;
  }
  try {
    const id = await upsertReward(channelId, await streamerToken(channelId), ch.rewardId ?? null, {
      enabled: points.enabled,
      cost: points.cost,
      paused: !room.game?.isRunning,
    });
    if (id !== (ch.rewardId ?? null)) {
      store.updateChannel(channelId, { rewardId: id });
      await supportSockets.get(channelId)?.sync(); // passa a escutar os resgates da recompensa nova
    }
    rewardStatus.set(
      channelId,
      points.enabled
        ? {
            ok: true,
            message: 'Recompensa "⚡ Apoio no Minigame" ativa no seu canal. Ela só abre enquanto um jogo está rolando.',
          }
        : { ok: true, message: 'Recompensa desativada no seu canal.' },
    );
  } catch (err) {
    rewardStatus.set(channelId, { ok: false, message: (err as Error).message });
  }
}

// ─── YouTube: live ativa, chat contínuo e bot ────────────────

interface YtWatch {
  stream: YoutubeChatStream | null;
  liveChatId: string | null;
  live: boolean;
  lastCheckAt: number;
  lastEventAt: number | null;
  problem: string | null;
  checking: boolean;
  lastSentAt: number;
}
const ytWatch = new Map<string, YtWatch>();
const ytState = (id: string) => {
  let w = ytWatch.get(id);
  if (!w)
    ytWatch.set(
      id,
      (w = {
        stream: null,
        liveChatId: null,
        live: false,
        lastCheckAt: 0,
        lastEventAt: null,
        problem: null,
        checking: false,
        lastSentAt: 0,
      }),
    );
  return w;
};
/** Procurar a live custa 1 de cota: no máximo 1 vez a cada 2 min por canal (exceto ao conectar ou pelo botão). */
const YT_CHECK_EVERY_MS = 120_000;
/** Mensagens do bot custam 20 de cota cada: limite diário do projeto todo e intervalo por canal. */
const YT_SEND_DAILY = 350;
const YT_SEND_GAP_MS = 6000;
/** Cota diária padrão do projeto no Google (unidades). */
const YT_QUOTA_LIMIT = 10_000;
const ytQuotaDay = () => new Date(Date.now() - 8 * 3600_000).toISOString().slice(0, 10); // zera à meia-noite do Pacífico
/** Estimativa do que já foi gasto hoje: procurar live = 1, abrir o chat = 5, mensagem do bot = 20. */
let ytUsage = { day: '', checks: 0, streams: 0, sends: 0 };
function ytUse(kind: 'checks' | 'streams' | 'sends') {
  const day = ytQuotaDay();
  if (ytUsage.day !== day) ytUsage = { day, checks: 0, streams: 0, sends: 0 };
  ytUsage[kind]++;
}
const ytUnits = () => (ytUsage.day === ytQuotaDay() ? ytUsage.checks + ytUsage.streams * 5 + ytUsage.sends * 20 : 0);
/** Fila curta por canal: com o intervalo entre mensagens, nada importante se perde. */
const ytQueue = new Map<string, string[]>();
const ytQueueTimer = new Map<string, ReturnType<typeof setTimeout>>();

async function ytToken(channelId: string) {
  const ch = store.getChannel(channelId);
  if (!ch?.youtube) throw new Error('YouTube não conectado');
  return (await ytEnsureFresh(ch.youtube.tokens, (t) => store.updateYoutubeTokens(channelId, t))).accessToken;
}

async function ytBotToken() {
  const bot = store.getYoutubeBot();
  if (!bot) throw new Error('Bot do YouTube não conectado');
  return (await ytEnsureFresh(bot.tokens, (t) => store.updateYoutubeBotTokens(t))).accessToken;
}

function ytStopChat(channelId: string) {
  const w = ytWatch.get(channelId);
  w?.stream?.stop();
  if (w) {
    w.stream = null;
    w.liveChatId = null;
    w.live = false;
  }
}

/** Procura a live ativa do canal e liga o chat dela. */
async function ytCheck(channelId: string, force = false, every = YT_CHECK_EVERY_MS) {
  const ch = store.getChannel(channelId);
  if (!ch?.youtube || !youtubeConfigured()) return;
  const w = ytState(channelId);
  if (w.stream || w.checking || (!force && Date.now() - w.lastCheckAt < every)) return;
  w.checking = true;
  w.lastCheckAt = Date.now();
  try {
    ytUse('checks');
    const b = await ytActiveBroadcast(await ytToken(channelId));
    w.live = Boolean(b);
    w.problem = null;
    if (!b) return;
    w.liveChatId = b.liveChatId;
    const stream = new YoutubeChatStream(b.liveChatId, {
      token: () => ytToken(channelId),
      onConnected: () => {
        w.problem = null;
        app.log.info({ channelId }, '[youtube] chat da live conectado');
      },
      onCall: () => ytUse('streams'),
      onItem: (item) => {
        w.lastEventAt = Date.now();
        // a própria mensagem do bot volta pelo chat: ignora
        if (item.authorDetails?.channelId && item.authorDetails.channelId === store.getYoutubeBot()?.channelId) return;
        const mapped = mapYoutubeItem(item, ch.youtube!.channelId);
        const room = rooms.byChannelId(channelId);
        if (!mapped || !room) return;
        if (mapped.kind === 'chat') room.handleChat(mapped.event);
        else room.handleSupport(mapped.event);
      },
      onEnded: (reason) => {
        app.log.info({ channelId, reason }, '[youtube] chat encerrado');
        ytStopChat(channelId);
      },
      onError: (message) => {
        w.problem = `Chat do YouTube: ${message.slice(0, 180)}`;
        app.log.warn({ channelId, message }, '[youtube] erro no chat');
      },
    });
    w.stream = stream;
    stream.start();
  } catch (err) {
    const e = err as Error;
    w.problem =
      e instanceof YoutubeApiError && e.reason === 'quotaExceeded'
        ? 'A cota diária do YouTube acabou. Volta a funcionar depois das 4h (horário de Brasília).'
        : `Não deu para falar com o YouTube: ${e.message.slice(0, 160)}`;
  } finally {
    w.checking = false;
  }
}

/**
 * Mensagem do bot na live do YouTube. Cada uma custa 20 de cota: no máximo uma a
 * cada 6 s por canal (as outras esperam numa fila de 3; as mais velhas saem) e um
 * teto diário para o projeto todo. Ler o chat continua funcionando mesmo no teto.
 */
async function ytSay(channelId: string, text: string) {
  const w = ytWatch.get(channelId);
  if (!w?.liveChatId) return;
  if (!store.getYoutubeBot()) {
    // sem a conta do bot não dá para escrever no chat: avisa no card do YouTube (uma vez)
    if (!w.problem) {
      w.problem = 'O bot do YouTube não está conectado: o jogo lê o chat, mas não responde. No Admin, conecte a conta do bot do YouTube.';
      app.log.warn({ channelId }, '[youtube] bot não conectado: mensagens não enviadas');
    }
    return;
  }
  const q = ytQueue.get(channelId) ?? [];
  q.push(text.slice(0, 200));
  while (q.length > 3) q.shift();
  ytQueue.set(channelId, q);
  ytFlush(channelId);
}

function ytFlush(channelId: string) {
  if (ytQueueTimer.has(channelId)) return;
  const w = ytWatch.get(channelId);
  const q = ytQueue.get(channelId);
  if (!w?.liveChatId || !q?.length) return;
  const wait = Math.max(0, YT_SEND_GAP_MS - (Date.now() - w.lastSentAt));
  ytQueueTimer.set(
    channelId,
    setTimeout(() => {
      ytQueueTimer.delete(channelId);
      const text = q.shift();
      if (!text || !w.liveChatId) return;
      if (ytUsage.day === ytQuotaDay() && ytUsage.sends >= YT_SEND_DAILY) {
        q.length = 0;
        return;
      }
      w.lastSentAt = Date.now();
      ytUse('sends');
      void ytBotToken()
        .then((token) => ytSendChat(token, w.liveChatId!, text))
        .catch((err) => {
          if (err instanceof YoutubeApiError && err.reason === 'quotaExceeded') ytUsage.sends = YT_SEND_DAILY;
          w.problem = `O bot não conseguiu falar no YouTube: ${(err as Error).message.slice(0, 160)}`;
          app.log.warn({ channelId, err: (err as Error).message }, '[youtube] falha ao enviar');
        })
        .finally(() => ytFlush(channelId));
    }, wait),
  );
}

/** Sem OBS nem painel aberto, mas com pescaria/expedição/moedas ligadas: procura a live a cada 10 min. */
const YT_CHECK_IDLE_MS = 10 * 60_000;

/**
 * Procura a live do YouTube (1 de cota por busca):
 * - a cada 2 min com OBS aberto, painel aberto ou minigame rodando;
 * - a cada 10 min se o canal tem jogos que vivem só do chat (pescaria, expedição, moedas),
 *   que funcionam sem OBS e sem ninguém abrir o painel.
 */
setInterval(() => {
  if (!youtubeConfigured()) return;
  for (const ch of store.listChannels()) {
    if (!ch.youtube) continue;
    const room = rooms.byChannelId(ch.id);
    if (!room) continue;
    const s = room.getSettings();
    if (room.overlayCount > 0 || room.panelCount > 0 || room.activeGame()) void ytCheck(ch.id);
    else if (s.fishing.enabled || s.expedition.enabled || s.economy.enabled) void ytCheck(ch.id, false, YT_CHECK_IDLE_MS);
  }
}, 30_000);

/** Uma conexão EventSub por canal para bits, subs, pontos e raids. */
const supportSockets = new Map<string, EventSubSocket>();

function startSupportEvents(channelId: string, restart = false) {
  if (!twitchConfigured() || !store.getChannel(channelId)?.tokens) return;
  const existing = supportSockets.get(channelId);
  if (existing && !restart) return;
  existing?.stop();
  const socket = createSupportSocket({
    broadcasterId: channelId,
    token: () => streamerToken(channelId),
    scopes: () => store.getChannel(channelId)?.tokens?.scopes ?? [],
    rewardId: () => store.getChannel(channelId)?.rewardId ?? null,
    onSupport: (e) => {
      const room = rooms.byChannelId(channelId);
      if (!room) return;
      // a inscrição pega todos os resgates do canal: separa as recompensas da Clipei
      if (e.kind === 'points' && e.rewardId) {
        const c = store.getChannel(channelId);
        if (e.rewardId === c?.rewardId) return room.handleSupport(e);
        const fr = c?.fishRewards?.find((r) => r.twitchId === e.rewardId);
        if (fr) room.handleFishReward(e, fr);
        return;
      }
      room.handleSupport(e);
    },
  });
  supportSockets.set(channelId, socket);
  socket.start();
}

function roomFor(ch: StoredChannel): Room {
  const room = rooms.ensure(ch.overlayKey, ch.id, ch.displayName, false, ch.settings);
  const cur = () => store.getChannel(ch.id) ?? ch;
  room.entitled = () => billing.entitled(ch.id);
  room.access = () => billing.access(ch.id);

  // o bot fala em todas as plataformas conectadas. A lista é montada a cada mensagem:
  // quem conecta o YouTube (ou a Kick) com a sala já aberta passa a receber na hora.
  const kickSend = async (text: string) => {
    const kickId = cur().kick?.userId ?? '';
    let r: Awaited<ReturnType<typeof kickSendChat>>;
    try {
      r = await kickSay(ch.id, kickId, text);
      if (kickProblem.get(kickId)?.startsWith('O bot não conseguiu')) kickProblem.delete(kickId);
    } catch (err) {
      // aparece no card da Kick em Conexões, com o motivo que a Kick deu
      kickProblem.set(kickId, `O bot não conseguiu falar no chat da Kick: ${(err as Error).message.slice(0, 220)}`);
      throw new Error(`Kick: ${(err as Error).message}`);
    }
    if (r?.data?.message_id) kickSent.add(r.data.message_id);
    kickSent.add(`text:${kickClean(text)}`);
    if (kickSent.size > 200) kickSent.delete(kickSent.values().next().value!);
  };
  room.sendChat = async (text) => {
    const c = cur();
    const bot = store.getBot();
    const senders: ((t: string) => Promise<void>)[] = [];
    if (bot && c.tokens && twitchConfigured())
      senders.push(async (t) => {
        try {
          await sendChatMessage(c.id, bot.id, t, botToken);
          twitchSendProblem.delete(c.id);
        } catch (err) {
          if (!twitchSendProblem.has(c.id))
            twitchSendProblem.set(c.id, {
              at: Date.now(),
              message: (err as Error).message.slice(0, 200),
            });
          throw err;
        }
      });
    if (c.kick && kickConfigured()) senders.push(kickSend);
    if (c.youtube && youtubeConfigured()) senders.push((t) => ytSay(c.id, t));
    const results = await Promise.allSettled(senders.map((send) => send(text)));
    for (const r of results) if (r.status === 'rejected') app.log.warn({ err: r.reason }, `falha ao enviar no chat: ${String((r.reason as Error)?.message ?? r.reason).slice(0, 300)}`);
  };

  // ao vivo em qualquer plataforma conectada
  room.isLive = () => {
    const c = cur();
    const twitch = c.tokens ? !twitchConfigured() || liveState.get(c.id) === true : false;
    const kick = c.kick ? !kickConfigured() || kickLive.get(c.kick.userId) === true : false;
    const youtube = c.youtube ? !youtubeConfigured() || ytWatch.get(c.id)?.live === true : false;
    return twitch || kick || youtube || (!c.tokens && !c.kick && !c.youtube);
  };
  if (!room.clips.length && ch.clips?.length) room.clips = ch.clips;
  if (!room.history.length && ch.history?.length) room.history = ch.history;
  // pescaria com progresso salvo no banco (uma vez por sala)
  // auditoria (uma vez por sala): canal antigo ganha o histórico de bosses e sorteios
  if (!room.auditBound) {
    const saved = auditStore.get(ch.id);
    room.audit = new AuditLog(saved);
    if (room.audit.importV < AUDIT_IMPORT_V) {
      // só o que aconteceu antes da auditoria existir (o resto já está registrado)
      const before = saved?.events.filter((e) => !e.imported).reduce((m, e) => Math.min(m, e.at), Date.now()) ?? Date.now();
      const fish = store.getFishing(ch.id);
      const exp = store.getExpedition(ch.id);
      room.audit.importOld(
        {
          boss: ch.history ?? [],
          giveaways: ch.settings?.giveaway?.history ?? [],
          challenges: ch.settings?.challenge?.history ?? [],
          fishing: Object.fromEntries(Object.entries(fish?.players ?? {}).map(([k, p]) => [k, p.lastCastAt ?? 0])),
          expedition: Object.fromEntries(Object.entries(exp?.heroes ?? {}).map(([k, h]) => [k, h.at ?? 0])),
        },
        Math.min(before, AUDIT_STARTED_AT),
      );
    }
    room.auditLiveTracked = () => {
      const c = cur();
      return Boolean((c.tokens && twitchConfigured()) || (c.kick && kickConfigured()) || (c.youtube && youtubeConfigured()));
    };
    room.auditBound = true;
  }
  if (!room.statsBound) {
    room.stats = new GameStats(store.getStats(ch.id), (st) => store.saveStats(ch.id, st));
    room.statsBound = true;
  }
  if (!room.fishingBound) {
    room.fishing = new FishingGame(store.getFishing(ch.id), (f) => store.saveFishing(ch.id, f));
    room.termoSave = {
      get: () => store.getTermo(ch.id),
      set: (t) => store.saveTermo(ch.id, t),
    };
    room.avatarSave = {
      get: () => store.getAvatars(ch.id),
      set: (a) => store.saveAvatars(ch.id, a),
    };
    // espectadores do chat simulado não são salvos
    room.expeditionSave = {
      get: () => store.getExpedition(ch.id),
      set: (e) => store.saveExpedition(ch.id, e),
    };
    room.walletSave = {
      get: () => store.getWallets(ch.id),
      set: (w) => store.saveWallets(ch.id, Object.fromEntries(Object.entries(w).filter(([k]) => !k.startsWith('simulator:')))),
    };
    room.shopUrl = `${config.webUrl}/loja/${encodeURIComponent((ch.login || ch.kick?.slug || '').toLowerCase())}`;
    room.fishingUrl = `${config.webUrl}/pesca/${encodeURIComponent((ch.login || ch.kick?.slug || '').toLowerCase())}`;
    room.rankingUrl = `${config.webUrl}/ranking/${encodeURIComponent((ch.login || ch.kick?.slug || '').toLowerCase())}`;
    room.avatarBots = () => [store.getBot()?.login, store.getKickBot()?.name].filter((n): n is string => !!n).map((n) => n.toLowerCase());
    // quem está no chat da Twitch sem falar (precisa da permissão nova; sem ela, só quem fala)
    room.chattersFetch = async () => {
      const c = store.getChannel(ch.id);
      if (!c?.tokens || c.id.startsWith('kick:') || !twitchConfigured() || !c.tokens.scopes.includes('moderator:read:chatters')) return [];
      return getChatters(await streamerToken(ch.id), c.id, 1000);
    };
    room.fishingBound = true;
  }
  let fishingWasOn = room.getSettings().fishing.enabled;
  room.onSettingsChange = (settings) => {
    store.updateChannelSettings(ch.id, settings);
    // minigames automáticos precisam saber se a live está no ar (Twitch e Kick)
    if (settings.autoSpawn.enabled || settings.loop.enabled) {
      void refreshLive();
      if (cur().kick) void syncKick(ch.id);
    }
    void syncReward(ch.id);
    // pescaria ligada: a recompensa de pontos fica aberta mesmo sem jogo
    if (settings.fishing.enabled !== fishingWasOn) {
      fishingWasOn = settings.fishing.enabled;
      if (!room.activeGame()) pauseReward(!settings.fishing.enabled);
      // recompensas da pescaria ficam pausadas com a pescaria desligada
      void syncFishRewards(ch.id).catch((err) => app.log.warn({ err }, 'falha ao sincronizar recompensas da pescaria'));
    }
  };
  const pauseReward = (paused: boolean) => {
    if (!room.getSettings().support.points.enabled) return;
    const c = cur();
    if (c.tokens && c.rewardId) {
      const rewardId = c.rewardId;
      void streamerToken(ch.id)
        .then((t) => setRewardPaused(ch.id, t, rewardId, paused))
        .catch((err) => app.log.warn({ err }, 'falha ao pausar recompensa (Twitch)'));
    }
    if (c.kick?.rewardId) {
      const rewardId = c.kick.rewardId;
      void kickToken(ch.id)
        .then((t) => kickSetRewardPaused(t, rewardId, paused))
        .catch((err) => app.log.warn({ err }, 'falha ao pausar recompensa (Kick)'));
    }
  };
  room.hooks = {
    fightStarted: () => pauseReward(false),
    fightEnded: () => pauseReward(!room.getSettings().fishing.enabled),
    redemption: (e, fulfilled) => {
      if (!e.redemptionId) return;
      const c = cur();
      if (e.platform === 'kick') {
        void kickToken(ch.id)
          .then((t) => kickResolveRedemption(t, e.redemptionId!, fulfilled))
          .catch((err) => app.log.warn({ err }, 'falha ao resolver resgate (Kick)'));
        return;
      }
      const rewardId = e.rewardId ?? c.rewardId;
      if (e.platform !== 'twitch' || !rewardId) return;
      void streamerToken(ch.id)
        .then((t) => resolveRedemption(ch.id, t, rewardId, e.redemptionId!, fulfilled))
        .catch((err) => app.log.warn({ err }, 'falha ao resolver resgate'));
    },
    // clip automático: só a Twitch tem API de clip
    createClip:
      twitchConfigured() && ch.tokens
        ? async () => {
            if (!hasScope(ch.id, SUPPORT_SCOPES.clips)) throw new Error('Falta a permissão clips:edit');
            return createClip(ch.id, await streamerToken(ch.id));
          }
        : undefined,
    clipSaved: (clips) => store.updateChannel(ch.id, { clips }),
    historySaved: (history) => store.updateChannel(ch.id, { history }),
    auditSaved: (save) => auditStore.put(ch.id, save),
  };
  return room;
}

/** Última falha do bot ao falar no chat da Twitch (some quando volta a funcionar). */
const twitchSendProblem = new Map<string, { at: number; message: string }>();

// ─── Status da conexão (painel) ──────────────────────────────

const HEALTH_RANK: Record<HealthTone, number> = {
  off: 0,
  ok: 1,
  warn: 2,
  error: 3,
};
/** Kick ao vivo sem nenhum evento por esse tempo: provavelmente pararam de chegar. */
const KICK_SILENCE_MS = 20 * 60_000;
const YT_UNITS_DAY = 10_000;

const minutesAgo = (at: number) => {
  const m = Math.max(1, Math.round((Date.now() - at) / 60_000));
  return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
};

function connectionHealth(ch: StoredChannel, room: Room): ConnectionHealth {
  const checks: HealthCheck[] = [];
  // ao vivo de verdade em alguma plataforma (sem plataforma conectada não conta)
  const live =
    (ch.tokens && twitchConfigured() && liveState.get(ch.id) === true) ||
    (ch.kick && kickConfigured() && kickLive.get(ch.kick.userId) === true) ||
    (ch.youtube && youtubeConfigured() && ytWatch.get(ch.id)?.live === true) ||
    false;
  const conexoes = { label: 'Abrir Conexões', to: '/app/conexoes' };
  const add = (c: Omit<HealthCheck, 'detail' | 'action' | 'since'> & Partial<Pick<HealthCheck, 'detail' | 'action' | 'since'>>) => checks.push({ detail: null, action: null, since: null, ...c });

  if (ch.tokens && twitchConfigured()) {
    const label = 'Twitch';
    const missing = STREAMER_SCOPES.filter((sc) => !ch.tokens!.scopes.includes(sc));
    const sendErr = twitchSendProblem.get(ch.id);
    const twitchLive = liveState.get(ch.id) === true;
    if (!store.getBot())
      add({
        id: 'twitch',
        label,
        tone: 'error',
        title: 'Bot da Twitch fora do ar',
        detail: 'O jogo não está lendo o chat da Twitch agora. A equipe da Clipei já foi avisada.',
      });
    else if (!eventsub.isListening(ch.id))
      add({
        id: 'twitch',
        label,
        tone: eventsub.lastError(ch.id) ? 'error' : 'warn',
        title: 'Chat da Twitch desconectado',
        detail: friendlyChatError(eventsub.lastError(ch.id), eventsub.connected),
        action: conexoes,
      });
    else if (sendErr)
      add({
        id: 'twitch',
        label,
        tone: 'error',
        title: 'O bot não consegue falar no chat',
        detail: `A Twitch recusou a mensagem: ${sendErr.message}. O jogo continua lendo os comandos.`,
        since: sendErr.at,
        action: conexoes,
      });
    else if (missing.length)
      add({
        id: 'twitch',
        label,
        tone: 'warn',
        title: 'Falta liberar permissões novas',
        detail: 'Reconecte a Twitch para usar tudo (apoios, espectadores que só assistem e clips).',
        action: { label: 'Reconectar', to: '/app/conexoes' },
      });
    else
      add({
        id: 'twitch',
        label,
        tone: 'ok',
        title: 'Lendo e respondendo o chat',
        detail: twitchLive ? 'Você está ao vivo na Twitch.' : 'Pronto para a próxima live.',
      });
  }

  if (ch.kick && kickConfigured()) {
    const label = 'Kick';
    const kickId = ch.kick.userId;
    const problem = kickProblem.get(kickId);
    const kickIsLive = kickLive.get(kickId) === true;
    const lastAt = kickLastEvent.get(kickId) ?? null;
    const quietSince = Math.max(lastAt ?? 0, SERVER_STARTED_AT);
    const missing = KICK_SCOPES.filter((sc) => !ch.kick!.tokens.scopes.includes(sc));
    if (problem)
      add({
        id: 'kick',
        label,
        tone: /não conseguiu falar|Não deu para falar/i.test(problem) ? 'error' : 'warn',
        title: 'A Kick está com problema',
        detail: problem,
        action: conexoes,
      });
    else if (kickIsLive && Date.now() - quietSince > KICK_SILENCE_MS)
      add({
        id: 'kick',
        label,
        tone: 'warn',
        title: `Nenhuma mensagem da Kick há ${minutesAgo(quietSince)}`,
        detail: 'Se o seu chat da Kick está movimentado, a Kick parou de entregar as mensagens. Em Conexões, desconecte e conecte a Kick de novo.',
        since: quietSince,
        action: conexoes,
      });
    else if (missing.length)
      add({
        id: 'kick',
        label,
        tone: 'warn',
        title: 'Falta liberar permissões novas',
        detail: 'Reconecte a Kick para usar tudo.',
        action: { label: 'Reconectar', to: '/app/conexoes' },
      });
    else if (kickChatAs.get(kickId) === 'streamer')
      add({
        id: 'kick',
        label,
        tone: 'warn',
        title: 'O bot está falando com a sua conta',
        detail: 'O bot da Clipei na Kick está fora agora, então as respostas saem com o seu nome. Funciona, e volta sozinho ao normal.',
      });
    else
      add({
        id: 'kick',
        label,
        tone: 'ok',
        title: 'Lendo e respondendo o chat',
        detail: kickIsLive ? `Você está ao vivo na Kick.${lastAt ? ` Última mensagem há ${minutesAgo(lastAt)}.` : ''}` : 'Pronto para a próxima live.',
      });
  }

  if (ch.youtube && youtubeConfigured()) {
    const label = 'YouTube';
    const w = ytWatch.get(ch.id);
    const units = ytUnits();
    if (w?.problem)
      add({
        id: 'youtube',
        label,
        tone: 'error',
        title: 'O YouTube está com problema',
        detail: w.problem,
        action: conexoes,
      });
    else if (w?.live && !w.stream)
      add({
        id: 'youtube',
        label,
        tone: 'warn',
        title: 'Conectando ao chat da live…',
        detail: 'Achamos a sua live; o chat conecta em alguns segundos.',
      });
    else if (units > YT_UNITS_DAY * 0.9)
      add({
        id: 'youtube',
        label,
        tone: 'warn',
        title: 'Limite diário do YouTube quase no fim',
        detail: 'O bot pode parar de responder no YouTube até as 5h (horário de Brasília). Os comandos continuam funcionando.',
      });
    else if (w?.live)
      add({
        id: 'youtube',
        label,
        tone: 'ok',
        title: 'Lendo e respondendo o chat',
        detail: 'Você está ao vivo no YouTube.',
      });
    else
      add({
        id: 'youtube',
        label,
        tone: 'ok',
        title: 'Esperando a live',
        detail: 'Quando você entrar ao vivo, o chat conecta sozinho (pode levar até 1 minuto).',
      });
  }

  const overlays = room.status().overlays;
  const obsAction = { label: 'Testar no OBS', to: '/app/overlay' };
  if (overlays > 0)
    add({
      id: 'obs',
      label: 'OBS',
      tone: 'ok',
      title: 'Overlay aberto no OBS',
      detail: overlays > 1 ? `${overlays} fontes conectadas.` : '1 fonte conectada.',
    });
  else if (live)
    add({
      id: 'obs',
      label: 'OBS',
      tone: 'error',
      title: 'Overlay fechado durante a live',
      detail: 'Os jogos não aparecem para quem assiste. Confira se a fonte de navegador da Clipei está ativa na cena.',
      action: obsAction,
    });
  else
    add({
      id: 'obs',
      label: 'OBS',
      tone: 'off',
      title: 'OBS fechado',
      detail: 'Abra o OBS com a fonte da Clipei antes de entrar ao vivo.',
      action: obsAction,
    });

  const tone = checks.reduce<HealthTone>((worst, c) => (HEALTH_RANK[c.tone] > HEALTH_RANK[worst] ? c.tone : worst), 'off');
  return {
    tone: tone === 'off' && checks.some((c) => c.tone === 'ok') ? 'ok' : tone,
    live,
    checks,
    checkedAt: Date.now(),
  };
}

/** Consulta quais canais com boss automático estão ao vivo (até 100 por chamada). */
async function refreshLive() {
  if (!twitchConfigured()) return;
  const ids = rooms
    .all()
    .filter((r) => !r.demo && (r.getSettings().autoSpawn.enabled || r.getSettings().loop.enabled))
    .map((r) => r.channelId);
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    try {
      const qs = batch.map((id) => `user_id=${encodeURIComponent(id)}`).join('&');
      const r = await helix<{ data: { user_id: string; type: string }[] }>(`/streams?${qs}&first=100`, await getAppToken());
      const online = new Set(r.data.filter((d) => d.type === 'live').map((d) => d.user_id));
      for (const id of batch) liveState.set(id, online.has(id));
    } catch (err) {
      app.log.warn({ err }, 'falha ao consultar streams ao vivo');
    }
  }
}
setInterval(() => void refreshLive(), 90_000);

/** Liga o chat de um canal (precisa de streamer + bot conectados). */
function activateChannel(ch: StoredChannel, reconnected = false) {
  roomFor(ch);
  if (ch.tokens && twitchConfigured() && store.getBot()) {
    eventsub.listen(ch.id).catch((err) => app.log.error(err));
  }
  startSupportEvents(ch.id, reconnected);
  void syncReward(ch.id);
  if (ch.kick) void syncKick(ch.id);
  if (ch.youtube) void ytCheck(ch.id, true);
}

for (const ch of store.listChannels()) activateChannel(ch);
void refreshLive();

// ─── Jogos em andamento sobrevivem ao deploy ─────────────────
// A cada 5 s, cada sala com jogo, desafio ou sorteio rolando grava uma foto ("live:<canal>").
// No desligamento a foto final é gravada; a instância nova lê e continua dali.
// Enquanto a instância nova não decidiu o que fazer com a foto de um canal, ela não mexe nela.

const BOOT_ID = randomBytes(6).toString('hex');
/** Canais que esta instância já assumiu (restaurou, não tinha nada, ou começou algo novo). */
const liveOwned = new Set<string>();
/** Última foto gravada por canal (para só regravar quando mudou ou a cada 10 s). */
const liveWritten = new Map<string, { json: string; at: number }>();
let liveBusy = false;
const LIVE_HEARTBEAT_MS = 10_000;
/** Foto que não é atualizada há esse tempo: a instância antiga caiu. */
const LIVE_STALE_MS = 25_000;
/** Depois disso, a instância nova deixa de esperar fotos antigas. */
const LIVE_ADOPT_WINDOW_MS = 3 * 60_000;

function writeLive(room: Room, final = false) {
  const dump = room.dumpLive();
  const json = JSON.stringify(dump);
  const prev = liveWritten.get(room.channelId);
  const now = Date.now();
  if (!final && prev && prev.json === json && now - prev.at < LIVE_HEARTBEAT_MS) return null;
  liveWritten.set(room.channelId, { json, at: now });
  const save: LiveSave = { savedAt: now, final, boot: BOOT_ID, room: dump };
  return liveStore.put(room.channelId, save).catch((err) => app.log.warn({ err }, `falha ao guardar o jogo em andamento (${room.channelId})`));
}

async function adoptLive() {
  const sinceBoot = Date.now() - SERVER_STARTED_AT;
  const waiting = rooms.all().filter((r) => !r.demo && !liveOwned.has(r.channelId));
  if (!waiting.length) return;
  let saves: Record<string, LiveSave>;
  try {
    saves = await liveStore.load();
  } catch (err) {
    app.log.warn({ err }, 'falha ao ler jogos em andamento');
    return;
  }
  for (const room of waiting) {
    const id = room.channelId;
    const s = saves[id];
    const giveUp = sinceBoot > LIVE_ADOPT_WINDOW_MS;
    // começou algo novo aqui (ou não há nada salvo há tempo): esta instância assume o canal
    if (room.persistable() || !s || s.boot === BOOT_ID || giveUp) {
      if (!s && sinceBoot < LIVE_STALE_MS && !room.persistable() && !giveUp) continue; // a antiga pode ainda gravar
      liveOwned.add(id);
      if (s && s.boot !== BOOT_ID) await liveStore.remove(id).catch(() => {});
      continue;
    }
    const age = Date.now() - s.savedAt;
    if (!s.final && age < LIVE_STALE_MS) continue; // a instância antiga ainda está rodando esse jogo
    liveOwned.add(id);
    if (age > 10 * 60_000) {
      await liveStore.remove(id).catch(() => {});
      continue;
    }
    try {
      if (room.restoreLive(s.room as LiveRoomDump, age)) {
        app.log.info(
          {
            channelId: id,
            final: s.final,
            ageMs: age,
            game: room.activeGame(),
            giveaway: room.giveaway.status,
          },
          'jogo em andamento continuou depois da troca de servidor',
        );
        await writeLive(room);
      }
    } catch (err) {
      app.log.error({ err, channelId: id }, 'não deu para continuar o jogo salvo');
      await liveStore.remove(id).catch(() => {});
    }
  }
}

async function liveTick() {
  if (liveBusy) return;
  liveBusy = true;
  try {
    await adoptLive();
    for (const room of rooms.all()) {
      const id = room.channelId;
      if (room.demo || !liveOwned.has(id)) continue;
      if (room.persistable()) await writeLive(room);
      else if (liveWritten.has(id)) {
        liveWritten.delete(id);
        await liveStore.remove(id).catch((err) => app.log.warn({ err }, 'falha ao apagar jogo encerrado'));
      }
    }
  } finally {
    liveBusy = false;
  }
}
const liveTimer = setInterval(() => void liveTick(), 2000);
void liveTick();

/** Desligando: grava a foto final de tudo o que esta instância estava rodando. */
async function saveLiveFinal() {
  clearInterval(liveTimer);
  const jobs: Promise<unknown>[] = [];
  for (const room of rooms.all()) {
    if (room.demo || !liveOwned.has(room.channelId)) continue;
    room.saveWalletsNow();
    room.saveExpeditionNow();
    if (room.persistable()) {
      const job = writeLive(room, true);
      if (job) jobs.push(job);
    }
  }
  await Promise.race([Promise.allSettled(jobs), new Promise((r) => setTimeout(r, 5000))]);
}

// ─── Sessão ──────────────────────────────────────────────────

function currentChannel(req: FastifyRequest): StoredChannel | null {
  const raw = req.cookies[SESSION_COOKIE];
  if (!raw) return null;
  const unsigned = req.unsignCookie(raw);
  return unsigned.valid && unsigned.value ? store.getChannel(unsigned.value) : null;
}

function currentRoom(req: FastifyRequest): Room {
  const ch = currentChannel(req);
  return ch ? roomFor(ch) : rooms.byOverlayKey(DEMO_KEY)!;
}

// auditoria: minigame aberto pelo painel do streamer
const PANEL_START = /^\/api\/(boss|race|duel|royale|kite|challenge|termo|defense|penalty)\/start$|^\/api\/loop\/skip$/;
app.addHook('preHandler', async (req) => {
  if (req.method !== 'POST' || !PANEL_START.test(req.url.split('?')[0])) return;
  const ch = currentChannel(req);
  if (ch) roomFor(ch).markAuditSource('painel');
});

/** Recurso fora do plano: mensagem para o painel (com o plano que libera). */
function planBlocked(f: PlanFeature) {
  const need = tierFor(f);
  return {
    error: `${featureName(f)} ${need === 'essencial' ? 'não está entre os minigames do seu plano. Escolha no Essencial ou assine o Completo' : 'é do plano Completo'}. Também dá para liberar tudo com um Passe.`,
    upgrade: need,
    feature: f,
  };
}

/** Entrada no painel (login), na auditoria do canal. */
function auditLogin(ch: StoredChannel, platform: string) {
  const now = Date.now();
  roomFor(ch).audit.add({ kind: 'login', at: now, end: now, detail: `pela ${platform}` });
}

// ─── Contagem do site (visita → conta) ───────────────────────
// Regras em funnel.ts: só totais por dia, sem cookie próprio e sem dado de ninguém.

const userAgent = (req: FastifyRequest) => String(req.headers['user-agent'] ?? '');

/** Tocou em "Entrar com…". Devolve a origem, que acompanha o login até a conta nova. */
function countLogin(req: FastifyRequest<{ Querystring: { de?: string } }>) {
  const src = funnel.sourceOf(req.query.de, userAgent(req));
  if (!currentChannel(req)) funnel.count('login', src, userAgent(req));
  return src;
}

/** Conta nova criada agora por este login. */
const countAccount = (req: FastifyRequest, src: unknown) => funnel.count('conta', funnel.sourceOf(src, userAgent(req)), userAgent(req));

const cookieOpts = {
  path: '/',
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: config.isProd,
  signed: true,
};

// ─── OAuth Twitch ────────────────────────────────────────────

app.get<{ Querystring: { as?: string; de?: string } }>('/api/auth/twitch/login', async (req, reply) => {
  if (!twitchConfigured()) {
    return reply.redirect(`${config.webUrl}/app?erro=twitch-nao-configurada`);
  }
  const role = req.query.as === 'bot' ? 'bot' : 'streamer';
  if (role === 'bot' && !isAdmin(currentChannel(req))) return reply.redirect(`${config.webUrl}/app?erro=sem-permissao-bot`);
  const state = randomBytes(16).toString('hex');
  reply.setCookie(OAUTH_COOKIE, JSON.stringify({ state, role, src: role === 'streamer' ? countLogin(req) : undefined }), {
    ...cookieOpts,
    maxAge: 600,
  });
  const scopes = role === 'bot' ? BOT_SCOPES : [...STREAMER_SCOPES, ...STREAMER_OPTIONAL_SCOPES];
  // force_verify no bot para permitir trocar de conta na tela da Twitch
  return reply.redirect(authorizeUrl(scopes, state, role === 'bot'));
});

app.get<{ Querystring: { code?: string; state?: string; error?: string } }>('/api/auth/twitch/callback', async (req, reply) => {
  const back = (q: string) => reply.redirect(`${config.webUrl}/app?${q}`);
  const rawCookie = req.cookies[OAUTH_COOKIE];
  reply.clearCookie(OAUTH_COOKIE, { path: '/' });

  if (req.query.error) return back('erro=autorizacao-cancelada');
  const unsigned = rawCookie ? req.unsignCookie(rawCookie) : null;
  if (!unsigned?.valid || !unsigned.value) return back('erro=sessao-expirada');
  const saved = JSON.parse(unsigned.value) as {
    state: string;
    role: 'bot' | 'streamer';
    src?: string;
  };
  if (!req.query.code || req.query.state !== saved.state) return back('erro=estado-invalido');

  try {
    const tokens = await exchangeCode(req.query.code);
    const me = await getMe(tokens.accessToken);

    if (saved.role === 'bot') {
      // só o admin da Clipei conecta a conta do bot (uma vez, vale para todos os canais)
      if (!isAdmin(currentChannel(req))) return back('erro=sem-permissao-bot');
      store.setBot({
        id: me.id,
        login: me.login,
        displayName: me.display_name,
        tokens,
      });
      // reinicia o EventSub com a nova conta do bot
      eventsub.stop();
      for (const ch of store.listChannels()) activateChannel(ch);
      return back('conectado=bot');
    }

    const previous = currentChannel(req);
    const isNew = !previous && !store.getChannel(me.id);
    let ch = store.upsertChannel({
      id: me.id,
      login: me.login,
      displayName: me.display_name,
      avatar: me.profile_image_url,
      tokens,
    });
    // entrou antes só com a Kick: junta tudo na conta da Twitch
    if (previous && (previous.id.startsWith('kick:') || previous.id.startsWith('yt:'))) ch = store.mergeInto(previous.id, ch.id) ?? ch;
    store.captureEmail(ch.id, me.email, 'twitch');
    activateChannel(ch, true);
    auditLogin(ch, 'Twitch');
    if (isNew) countAccount(req, saved.src);
    reply.setCookie(SESSION_COOKIE, ch.id, {
      ...cookieOpts,
      maxAge: 60 * 60 * 24 * 30,
    });
    return back('conectado=streamer');
  } catch (err) {
    req.log.error(err);
    return back('erro=falha-twitch');
  }
});

// ─── OAuth YouTube (Google) ──────────────────────────────────

const YT_OAUTH_COOKIE = 'clipei_yt_oauth';

app.get<{ Querystring: { as?: string; de?: string } }>('/api/auth/youtube/login', async (req, reply) => {
  if (!youtubeConfigured()) return reply.redirect(`${config.webUrl}/app?erro=youtube-nao-configurado`);
  const role = req.query.as === 'bot' ? 'bot' : 'streamer';
  if (role === 'bot' && !isAdmin(currentChannel(req))) return reply.redirect(`${config.webUrl}/app?erro=sem-permissao-bot`);
  const state = randomBytes(16).toString('hex');
  reply.setCookie(YT_OAUTH_COOKIE, JSON.stringify({ state, role, src: role === 'streamer' ? countLogin(req) : undefined }), {
    ...cookieOpts,
    maxAge: 600,
  });
  return reply.redirect(ytAuthorizeUrl(state, role === 'bot' ? YT_BOT_SCOPES : YT_STREAMER_SCOPES));
});

app.get<{ Querystring: { code?: string; state?: string; error?: string } }>('/api/auth/youtube/callback', async (req, reply) => {
  const back = (q: string) => reply.redirect(`${config.webUrl}/app?${q}`);
  const raw = req.cookies[YT_OAUTH_COOKIE];
  reply.clearCookie(YT_OAUTH_COOKIE, { path: '/' });
  if (req.query.error) return back('erro=autorizacao-cancelada');
  const unsigned = raw ? req.unsignCookie(raw) : null;
  if (!unsigned?.valid || !unsigned.value) return back('erro=sessao-expirada');
  const saved = JSON.parse(unsigned.value) as {
    state: string;
    role: 'bot' | 'streamer';
    src?: string;
  };
  if (!req.query.code || req.query.state !== saved.state) return back('erro=estado-invalido');

  try {
    const tokens = await ytExchangeCode(req.query.code);
    const me = await ytMe(tokens.accessToken);

    if (saved.role === 'bot') {
      if (!isAdmin(currentChannel(req))) return back('erro=sem-permissao-bot');
      store.setYoutubeBot({ channelId: me.id, name: me.title, tokens });
      return back('conectado=bot-youtube');
    }

    const link = {
      channelId: me.id,
      name: me.title,
      handle: me.handle,
      avatar: me.avatar,
      tokens,
    };
    // logado: liga o YouTube na conta atual · YouTube já ligado: entra nela · senão: conta nova só do YouTube
    const session = currentChannel(req);
    let ch: StoredChannel;
    if (session) {
      store.setYoutube(session.id, link);
      ch = store.getChannel(session.id)!;
    } else {
      const existing = store.getChannelByYoutubeId(me.id);
      if (existing) {
        store.setYoutube(existing.id, link);
        ch = store.getChannel(existing.id)!;
      } else {
        ch = store.createYoutubeAccount(link);
        countAccount(req, saved.src);
      }
    }
    ytStopChat(ch.id);
    activateChannel(ch);
    auditLogin(ch, 'YouTube');
    reply.setCookie(SESSION_COOKIE, ch.id, {
      ...cookieOpts,
      maxAge: 60 * 60 * 24 * 30,
    });
    return back('conectado=youtube');
  } catch (err) {
    req.log.error(err);
    return back('erro=falha-youtube');
  }
});

app.post('/api/auth/youtube/disconnect', async (req, reply) => {
  const ch = currentChannel(req);
  if (!ch?.youtube) return reply.code(400).send({ error: 'YouTube não está conectado' });
  if (ch.id.startsWith('yt:'))
    return reply.code(400).send({
      error: 'Sua conta entrou pelo YouTube. Conecte a Twitch antes de desligar o YouTube.',
    });
  ytStopChat(ch.id);
  ytWatch.delete(ch.id);
  store.setYoutube(ch.id, undefined);
  roomFor(store.getChannel(ch.id)!);
  return { ok: true };
});

/** Botão "Procurar live agora" no painel. */
app.post('/api/youtube/check', async (req, reply) => {
  const ch = currentChannel(req);
  if (!ch?.youtube) return reply.code(400).send({ error: 'YouTube não está conectado' });
  await ytCheck(ch.id, true);
  const w = ytWatch.get(ch.id);
  return {
    live: w?.live ?? false,
    chatConnected: Boolean(w?.stream),
    problem: w?.problem ?? null,
  };
});

// ─── OAuth Kick (OAuth 2.1 + PKCE) ───────────────────────────

const KICK_OAUTH_COOKIE = 'clipei_kick_oauth';

app.get<{ Querystring: { as?: string; de?: string } }>('/api/auth/kick/login', async (req, reply) => {
  if (!kickConfigured()) return reply.redirect(`${config.webUrl}/app?erro=kick-nao-configurada`);
  const role = req.query.as === 'bot' ? 'bot' : 'streamer';
  if (role === 'bot' && !isAdmin(currentChannel(req))) return reply.redirect(`${config.webUrl}/app?erro=sem-permissao-bot`);
  const state = randomBytes(16).toString('hex');
  const { verifier, challenge } = pkcePair();
  reply.setCookie(KICK_OAUTH_COOKIE, JSON.stringify({ state, verifier, role, src: role === 'streamer' ? countLogin(req) : undefined }), { ...cookieOpts, maxAge: 600 });
  return reply.redirect(kickAuthorizeUrl(state, challenge, role === 'bot' ? KICK_BOT_SCOPES : KICK_SCOPES));
});

app.get<{ Querystring: { code?: string; state?: string; error?: string } }>('/api/auth/kick/callback', async (req, reply) => {
  const back = (q: string) => reply.redirect(`${config.webUrl}/app?${q}`);
  const raw = req.cookies[KICK_OAUTH_COOKIE];
  reply.clearCookie(KICK_OAUTH_COOKIE, { path: '/' });
  if (req.query.error) return back('erro=autorizacao-cancelada');
  const unsigned = raw ? req.unsignCookie(raw) : null;
  if (!unsigned?.valid || !unsigned.value) return back('erro=sessao-expirada');
  const saved = JSON.parse(unsigned.value) as {
    state: string;
    verifier: string;
    role?: 'bot' | 'streamer';
    src?: string;
  };
  if (!req.query.code || req.query.state !== saved.state) return back('erro=estado-invalido');

  try {
    const tokens = await kickExchangeCode(req.query.code, saved.verifier);
    const me = await kickMe(tokens.accessToken);

    if (saved.role === 'bot') {
      if (!isAdmin(currentChannel(req))) return back('erro=sem-permissao-bot');
      store.setKickBot({ userId: me.id, name: me.name, tokens });
      kickChatAs.clear();
      for (const [id, msg] of kickProblem) if (msg.startsWith('O bot não conseguiu')) kickProblem.delete(id);
      return back('conectado=bot-kick');
    }

    kickLive.set(me.id, me.live);
    const link = {
      userId: me.id,
      name: me.name,
      slug: me.slug,
      avatar: me.avatar,
      tokens,
      rewardId: null as string | null,
    };

    // 1) logado: liga a Kick na conta atual  2) Kick já ligada a uma conta: entra nela  3) senão: conta nova só da Kick
    const session = currentChannel(req);
    let ch: StoredChannel;
    if (session) {
      link.rewardId = session.kick?.userId === me.id ? (session.kick.rewardId ?? null) : null;
      store.setKick(session.id, link);
      ch = store.getChannel(session.id)!;
    } else {
      const existing = store.getChannelByKickId(me.id);
      if (existing) {
        link.rewardId = existing.kick?.rewardId ?? null;
        store.setKick(existing.id, link);
        ch = store.getChannel(existing.id)!;
      } else {
        ch = store.createKickAccount(link);
        countAccount(req, saved.src);
      }
    }
    store.captureEmail(ch.id, me.email, 'kick');
    activateChannel(ch);
    auditLogin(ch, 'Kick');
    reply.setCookie(SESSION_COOKIE, ch.id, {
      ...cookieOpts,
      maxAge: 60 * 60 * 24 * 30,
    });
    return back('conectado=kick');
  } catch (err) {
    req.log.error(err);
    return back('erro=falha-kick');
  }
});

app.post('/api/admin/kick-bot/disconnect', async (req, reply) => {
  if (!isAdmin(currentChannel(req))) return reply.code(403).send({ error: 'Só o admin.' });
  store.setKickBot(null);
  kickChatAs.clear();
  return { ok: true };
});

app.post('/api/auth/kick/disconnect', async (req, reply) => {
  const ch = currentChannel(req);
  if (!ch?.kick) return reply.code(400).send({ error: 'Kick não está conectada' });
  if (ch.id.startsWith('kick:'))
    return reply.code(400).send({
      error: 'Sua conta entrou pela Kick. Conecte a Twitch antes de desligar a Kick.',
    });
  store.setKick(ch.id, undefined);
  roomFor(store.getChannel(ch.id)!);
  return { ok: true };
});

// ─── Webhook da Kick ─────────────────────────────────────────
// A assinatura é feita sobre o corpo cru, então esta rota lê o corpo como texto.

const seenKickMessages = new Set<string>();

await app.register(async (kickRoutes) => {
  kickRoutes.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => done(null, body));

  kickRoutes.post('/api/webhooks/kick', async (req, reply) => {
    const h = req.headers;
    const messageId = String(h['kick-event-message-id'] ?? '');
    const timestamp = String(h['kick-event-message-timestamp'] ?? '');
    const signature = String(h['kick-event-signature'] ?? '');
    const type = String(h['kick-event-type'] ?? '');
    const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});

    kickWebhook.lastAt = Date.now();
    if (!messageId || !signature || !(await verifyKickSignature(messageId, timestamp, rawBody, signature))) {
      kickWebhook.badSignature++;
      return reply.code(401).send({ error: 'assinatura inválida' });
    }
    kickWebhook.ok++;
    // entrega "pelo menos uma vez": ignora repetidos
    if (seenKickMessages.has(messageId)) return { ok: true, duplicate: true };
    seenKickMessages.add(messageId);
    if (seenKickMessages.size > 5000) seenKickMessages.delete(seenKickMessages.values().next().value!);

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return reply.code(400).send({ error: 'json inválido' });
    }
    const mapped = mapKickEvent(type, payload);
    if (!mapped) return { ok: true, ignored: type };

    kickLastEvent.set(mapped.broadcasterId, Date.now());
    const account = store.getChannelByKickId(mapped.broadcasterId);
    if (!account) return { ok: true, ignored: 'canal não conectado' };
    const room = roomFor(account);

    switch (mapped.kind) {
      case 'chat':
        // a própria mensagem do bot volta pelo webhook: ignora
        if (kickSent.has(mapped.event.id) || kickSent.has(`text:${mapped.event.text}`)) break;
        room.handleChat(mapped.event);
        break;
      case 'support':
        room.handleSupport(mapped.event);
        break;
      case 'redemption':
        if (mapped.status === 'pending' && mapped.rewardId && mapped.rewardId === account.kick?.rewardId) {
          room.handleSupport(mapped.event);
        }
        break;
      case 'live':
        kickLive.set(mapped.broadcasterId, mapped.live);
        break;
    }
    return { ok: true };
  });
});

/** Excluir a conta: apaga canal, conexões, configurações, clips e histórico (LGPD / política de privacidade). */
app.post<{ Body: { confirm?: string } }>('/api/account/delete', async (req, reply) => {
  const ch = currentChannel(req);
  if (!ch) return reply.code(401).send({ error: 'Entre na sua conta' });
  if (req.body?.confirm !== 'EXCLUIR') return reply.code(400).send({ error: 'Confirmação inválida' });
  ytStopChat(ch.id);
  ytWatch.delete(ch.id);
  supportSockets.get(ch.id)?.stop();
  supportSockets.delete(ch.id);
  if (ch.tokens) eventsub.unlisten(ch.id);
  const room = rooms.byChannelId(ch.id);
  if (room) for (const ws of room.sockets) ws.close(4001, 'account deleted');
  store.removeChannel(ch.id);
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
  req.log.info({ channelId: ch.id }, 'conta excluída pelo usuário');
  return { ok: true };
});

/** E-mail para os avisos da assinatura. Corpo: { email } ('' remove e para os avisos). */
app.post<{ Body: { email?: unknown } }>('/api/account/email', async (req, reply) => {
  const ch = currentChannel(req);
  if (!ch) return reply.code(401).send({ error: 'Entre na sua conta' });
  const raw = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
  const email = raw ? cleanEmail(raw) : '';
  if (email === null) return reply.code(400).send({ error: 'Esse e-mail não parece válido. Confira e tente de novo.' });
  store.setEmail(ch.id, email);
  return { ok: true, contact: contactView(ch.id) };
});

function contactView(id: string): ContactView {
  const c = store.getChannel(id)?.contact;
  return { email: c?.email ?? '', source: c?.source ?? null };
}

app.post('/api/auth/logout', async (_req, reply) => {
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
  return { ok: true };
});

// ─── Painel ──────────────────────────────────────────────────

app.get('/api/me', async (req): Promise<MeResponse> => {
  const ch = currentChannel(req);
  if (ch) applyPartnerCookie(req, ch);
  if (ch && isAdmin(ch)) partners.enrollAdmin(ch.id);
  const room = currentRoom(req);
  const bot = store.getBot();
  return {
    demo: !ch,
    channel: ch
      ? {
          id: ch.id,
          login: ch.login,
          displayName: ch.displayName,
          avatar: ch.avatar,
        }
      : null,
    contact: ch ? contactView(ch.id) : null,
    overlayKey: room.key,
    twitch: {
      configured: twitchConfigured(),
      streamerConnected: Boolean(ch),
      botConnected: Boolean(bot),
      botName: bot?.displayName ?? null,
      chatListening: ch ? eventsub.isListening(ch.id) : false,
      chatError: ch ? friendlyChatError(eventsub.lastError(ch.id), eventsub.connected) : null,
    },
    simulator: room.simulator.status,
    settings: room.getSettings(),
    status: room.status(),
    clips: room.clips,
    history: room.history,
    missingScopes: ch?.tokens ? STREAMER_SCOPES.filter((sc) => !ch.tokens!.scopes.includes(sc)) : [],
    pointsReward: ch?.tokens ? (rewardStatus.get(ch.id) ?? null) : null,
    kick: {
      configured: kickConfigured(),
      connected: Boolean(ch?.kick),
      name: ch?.kick?.name ?? null,
      slug: ch?.kick?.slug ?? null,
      live: ch?.kick ? kickLive.get(ch.kick.userId) === true : false,
      lastEventAt: ch?.kick ? (kickLastEvent.get(ch.kick.userId) ?? null) : null,
      problem: ch?.kick ? (kickProblem.get(ch.kick.userId) ?? null) : null,
      missingScopes: ch?.kick ? KICK_SCOPES.filter((sc) => !ch.kick!.tokens.scopes.includes(sc)) : [],
      chatAs: ch?.kick ? (kickChatAs.get(ch.kick.userId) ?? null) : null,
      botConnected: Boolean(store.getKickBot()),
      botName: store.getKickBot()?.name ?? null,
    },
    youtube: (() => {
      const w = ch ? ytWatch.get(ch.id) : undefined;
      const ytBot = store.getYoutubeBot();
      return {
        configured: youtubeConfigured(),
        connected: Boolean(ch?.youtube),
        name: ch?.youtube?.name ?? null,
        handle: ch?.youtube?.handle ?? null,
        live: w?.live ?? false,
        chatConnected: Boolean(w?.stream),
        lastEventAt: w?.lastEventAt ?? null,
        problem: w?.problem ?? null,
        botConnected: Boolean(ytBot),
        botName: ytBot?.name ?? null,
      };
    })(),
    primary: ch ? (ch.id.startsWith('kick:') ? 'kick' : ch.id.startsWith('yt:') ? 'youtube' : 'twitch') : null,
    admin: isAdmin(ch),
    billing: ch ? billing.view(ch.id) : null,
    founderSlotsLeft: billing.founderSlotsLeft(),
    partner: ch?.partner?.active ? { code: ch.partner.code, accepted: ch.partner.acceptedAt !== null } : null,
    referral: ch ? partners.activeReferral(ch.id) : null,
    checkout: {
      enabled: ipConfigured(),
      adminTest: ipConfigured() && !!ch && isAdmin(ch),
    },
  };
});

app.get('/api/connection', async (req, reply): Promise<ConnectionHealth | void> => {
  const ch = currentChannel(req);
  if (!ch) return reply.code(401).send({ error: 'Entre com a sua conta.' });
  return connectionHealth(ch, roomFor(ch));
});

// ─── Parceiros ───────────────────────────────────────────────
// Regras em partners.ts. Quem abre /p/<código> guarda a indicação num cookie assinado;
// ela passa para a conta no primeiro acesso ao painel depois do login.

const PARTNER_COOKIE = 'clipei_ref';

function partnerCookie(req: FastifyRequest): { code: string; at: number } | null {
  const raw = req.cookies[PARTNER_COOKIE];
  const unsigned = raw ? req.unsignCookie(raw) : null;
  if (!unsigned?.valid || !unsigned.value) return null;
  const [code, at] = unsigned.value.split('.');
  return code && Number(at) ? { code, at: Number(at) } : null;
}

function applyPartnerCookie(req: FastifyRequest, ch: StoredChannel) {
  const saved = partnerCookie(req);
  if (saved) partners.refer(ch.id, partners.partnerByCode(saved.code), saved.at);
}

const publicPartner = (c: StoredChannel): PublicPartner => ({ code: c.partner!.code, name: c.displayName, avatar: c.avatar ?? null });

/** Parceiro do código (arte do OBS confere se a parceria continua ativa). Não conta visita. */
app.get<{ Params: { code: string } }>('/api/public/partner/:code', async (req, reply) => {
  const partner = partners.partnerByCode(req.params.code);
  if (!partner) return reply.code(404).send({ error: 'Este link de parceiro não está ativo.' });
  reply.header('cache-control', 'public, max-age=60');
  return publicPartner(partner);
});

/** Alguém abriu o link do parceiro: guarda a indicação e conta a visita. */
app.post<{ Params: { code: string } }>('/api/public/partner/:code/visit', async (req, reply) => {
  const partner = partners.partnerByCode(req.params.code);
  if (!partner) return reply.code(404).send({ error: 'Este link de parceiro não está ativo.' });
  const ch = currentChannel(req);
  const now = Date.now();
  const before = partnerCookie(req);
  // recarregar a página não conta de novo; o próprio parceiro também não
  const again = before?.code === partner.partner!.code && now - before.at < 86_400_000;
  if (!again && ch?.id !== partner.id) partners.countClick(partner);
  reply.setCookie(PARTNER_COOKIE, `${partner.partner!.code}.${now}`, { ...cookieOpts, maxAge: PARTNER_LINK_DAYS * 86_400 });
  const problem = ch ? partners.refer(ch.id, partner, now) : null;
  return { partner: publicPartner(partner), problem };
});

/** O site avisa que alguém abriu uma página de venda (só soma no total do dia). Conta logada não entra. */
app.post<{ Body: { passo?: unknown; de?: unknown } }>('/api/public/contar', async (req, reply) => {
  const step = req.body?.passo;
  // login e conta são contados pelo servidor, no próprio login
  if (!funnel.isFunnelStep(step) || step === 'login' || step === 'conta') return reply.code(400).send({ error: 'Passo inválido' });
  if (!currentChannel(req)) funnel.count(step, funnel.sourceOf(req.body?.de, userAgent(req)), userAgent(req));
  return { ok: true };
});

/** Modo demo: já abre com um minigame rolando e o chat simulado. */
app.post<{ Body: { proximo?: boolean } }>('/api/demo/play', async (req) => demoShow.play(req.body?.proximo === true));

/** Código digitado na página do Plano. */
app.post<{ Body: { code?: unknown } }>('/api/billing/referral', async (req, reply) => {
  const ch = currentChannel(req);
  if (!ch) return reply.code(401).send({ error: 'Entre com a sua conta.' });
  const partner = partners.partnerByCode(req.body?.code);
  const problem = partners.refer(ch.id, partner);
  if (problem)
    return reply.code(400).send({
      error: {
        invalid: 'Não achamos esse código. Confira com quem indicou.',
        self: 'Você não pode usar o seu próprio código.',
        paid: 'O desconto de parceiro vale só no primeiro pagamento, e esta conta já assinou antes.',
      }[problem],
    });
  return { ok: true, referral: partners.activeReferral(ch.id) };
});

app.get('/api/partner', async (req, reply) => {
  const ch = currentChannel(req);
  const view = ch && partners.view(ch.id);
  return view ?? reply.code(403).send({ error: 'Esta área é só para parceiros convidados.' });
});

app.post('/api/partner/accept', async (req, reply) => {
  const ch = currentChannel(req);
  if (!ch || !partners.accept(ch.id)) return reply.code(403).send({ error: 'Esta área é só para parceiros convidados.' });
  return partners.view(ch.id);
});

/** Convidar, trocar o código ou encerrar uma parceria. */
app.post<{ Body: { channelId?: string; action?: string; code?: unknown } }>('/api/admin/partner', async (req, reply) => {
  if (!isAdmin(currentChannel(req))) return reply.code(403).send({ error: 'Só administradores da Clipei' });
  const id = String(req.body?.channelId ?? '');
  if (req.body?.action === 'remove') {
    if (!partners.remove(id)) return reply.code(404).send({ error: 'Esse canal não é parceiro.' });
  } else if (req.body?.action === 'invite') {
    const r = partners.invite(id, req.body.code);
    if (!r.ok) return reply.code(400).send({ error: r.error });
  } else return reply.code(400).send({ error: 'Ação inválida' });
  rooms.byChannelId(id)?.billingChanged();
  return { ok: true, partners: partners.adminList() };
});

// ─── Planos ──────────────────────────────────────────────────

app.post<{ Body: { cycle?: string; plan?: string; pass?: string; test?: boolean } }>('/api/billing/checkout', async (req, reply) => {
  const ch = currentChannel(req);
  if (!ch) return reply.code(401).send({ error: 'Entre com a sua conta para assinar.' });
  const b = req.body ?? {};
  const cycle = b.cycle === 'yearly' ? 'yearly' : 'monthly';
  const product: billing.Product =
    b.pass === 'pass24h' || b.pass === 'pass7d' ? { kind: 'pass', pass: b.pass } : { kind: 'plan', plan: b.plan === 'essencial' ? 'essencial' : 'completo', cycle };
  // o Essencial só faz sentido com os minigames escolhidos
  if (product.kind === 'plan' && product.plan === 'essencial' && (store.subscription(ch.id)?.picks?.length ?? 0) < ESSENCIAL_PICKS)
    return reply.code(400).send({ error: `Escolha os ${ESSENCIAL_PICKS} minigames do Essencial antes de assinar.` });
  // teste de R$ 1,00: só para o admin conferir a integração (a InfinitePay não tem ambiente de teste)
  const test = b.test === true && isAdmin(ch);
  try {
    const checkout = await billing.createCheckout(ch.id, product, test);
    if (!checkout)
      return reply.code(503).send({
        error: 'O pagamento online chega em breve. Enquanto isso, fale com a equipe da Clipei para liberar sua assinatura.',
      });
    return checkout;
  } catch (err) {
    app.log.error({ err }, `infinitepay: falha ao abrir o checkout: ${(err as Error).message}`);
    return reply.code(502).send({
      error: 'Não deu para abrir o pagamento agora. Tente de novo em instantes.',
    });
  }
});

type IpReturn = {
  order_nsu?: string;
  transaction_nsu?: string;
  slug?: string;
  invoice_slug?: string;
  receipt_url?: string;
};
const ipRef = (b: IpReturn) => ({
  orderNsu: b.order_nsu,
  transactionNsu: b.transaction_nsu,
  slug: b.slug ?? b.invoice_slug,
  receiptUrl: b.receipt_url ?? null,
});

/** Minigames do Essencial (pode escolher antes de assinar). */
app.post<{ Body: { picks?: string[] } }>('/api/billing/picks', async (req, reply) => {
  const ch = currentChannel(req);
  if (!ch) return reply.code(401).send({ error: 'Entre com a sua conta.' });
  const r = billing.setPicks(ch.id, req.body?.picks);
  if (!r.ok) return reply.code(400).send({ error: r.error });
  rooms.byChannelId(ch.id)?.billingChanged();
  return { ok: true, billing: billing.view(ch.id) };
});

/** Volta do checkout (/app/plano?order_nsu=…&transaction_nsu=…&slug=…): confere na hora, sem esperar o webhook. */
app.post<{ Body: IpReturn }>('/api/billing/confirm', async (req, reply) => {
  const ch = currentChannel(req);
  if (!ch) return reply.code(401).send({ error: 'Entre para continuar.' });
  if (!ipConfigured()) return reply.code(503).send({ error: 'Pagamento online não configurado.' });
  try {
    const out = await billing.processPayment(ipRef(req.body ?? {}), ch.id);
    if (!out.ok) return reply.code(400).send({ error: 'Não reconhecemos esse pagamento para o seu canal.' });
    if (out.result === 'activated') onPaid(ch.id, out.partnerId);
    return { result: out.result, billing: billing.view(ch.id) };
  } catch (err) {
    app.log.warn({ err }, `infinitepay: falha ao conferir pagamento: ${(err as Error).message}`);
    return reply.code(502).send({
      error: 'Ainda não deu para confirmar o pagamento. Ele aparece aqui sozinho assim que a InfinitePay avisar.',
    });
  }
});

/**
 * Webhook da InfinitePay (o endereço vai em cada link criado). Não tem assinatura:
 * todo aviso é conferido em /payment_check antes de liberar. Fora de 2xx, a InfinitePay tenta de novo.
 */
app.post<{ Body: IpReturn }>('/api/webhooks/infinitepay', async (req, reply) => {
  const body = req.body ?? {};
  if (!ipConfigured() || !body.order_nsu) return { ok: true, ignored: true };
  try {
    const out = await billing.processPayment(ipRef(body));
    if (out.ok && out.result === 'activated' && out.channelId) onPaid(out.channelId, out.partnerId);
    app.log.info(`infinitepay: pedido ${String(body.order_nsu).slice(0, 60)} → ${out.ok ? out.result : `erro: ${out.error}`}`);
    if (!out.ok) return reply.code(400).send({ ok: false });
    // ainda não confirmado na InfinitePay: pede para avisar de novo
    if (out.result === 'pending') return reply.code(400).send({ ok: false, pending: true });
    return { ok: true };
  } catch (err) {
    app.log.error({ err }, `infinitepay: falha ao processar o webhook: ${(err as Error).message}`);
    return reply.code(500).send({ ok: false });
  }
});

/** Pagamento aprovado: atualiza o painel do canal e libera os jogos na hora. */
function onPaid(channelId: string, partnerId?: string | null) {
  rooms.byChannelId(channelId)?.billingChanged();
  // recompensas de pontos da pescaria voltam (ou pausam) conforme o plano
  void syncFishRewards(channelId).catch(() => {});
  // quem indicou ganhou (ou perdeu) dias do Completo
  if (partnerId) onPaid(partnerId);
}

app.post<{ Body: { channelId?: string; action?: string } }>('/api/admin/subscription', async (req, reply) => {
  if (!isAdmin(currentChannel(req))) return reply.code(403).send({ error: 'Só administradores da Clipei' });
  const id = String(req.body?.channelId ?? '');
  if (!store.getChannel(id)) return reply.code(404).send({ error: 'Canal não encontrado' });
  const action = req.body?.action;
  let partnerId: string | null = null;
  /** pagamento feito por fora: se a conta veio pelo link de um parceiro, a venda conta para ele */
  const paid = (plan: PlanId, cycle: BillingCycle) => {
    const referred = partners.activeReferral(id);
    billing.activate(id, cycle, { plan });
    if (referred) partnerId = partners.creditSale(id, { plan, cycle, paymentId: null });
  };
  if (action === 'monthly' || action === 'yearly') paid('completo', action);
  else if (action === 'ess-monthly' || action === 'ess-yearly') paid('essencial', action === 'ess-yearly' ? 'yearly' : 'monthly');
  else if (action === 'pass24h' || action === 'pass7d') billing.activatePass(id, action);
  else if (action === 'courtesy') billing.activate(id, 'monthly', { courtesy: true });
  else if (action === 'trial7') billing.extendTrial(id, 7);
  else if (action === 'expire') billing.expire(id);
  else if (action === 'refund') {
    // a devolução em si é feita no app/conta da InfinitePay; aqui só desconta o período
    const last = store.subscription(id)?.payments?.find((r) => r.status === 'approved');
    if (!last || !billing.markRefunded(id, last.id))
      return reply.code(400).send({
        error: 'Nenhum pagamento online para marcar como devolvido',
      });
    partnerId = partners.refundSale(last.id);
  } else return reply.code(400).send({ error: 'Ação inválida' });
  onPaid(id, partnerId);
  return { ok: true, billing: billing.view(id) };
});

app.get('/api/boss', async (req) => ({
  state: currentRoom(req).currentSnapshot(),
  config: currentRoom(req).lastConfig,
  hpMode: currentRoom(req).hpMode,
  presets: BOSS_PRESETS,
}));

app.post<{
  Body: Partial<Omit<BossConfig, 'skin'>> & {
    preset?: BossPresetKey | 'auto';
    skin?: string;
  };
}>('/api/boss/start', async (req, reply) => {
  const body = req.body ?? {};
  const room = currentRoom(req);
  const hpMode = body.preset === 'auto' ? 'auto' : 'fixed';
  const presetHp = body.preset && body.preset !== 'auto' ? BOSS_PRESETS[body.preset]?.maxHp : undefined;
  // "random" sorteia um boss diferente do último
  const skin = body.skin === 'random' ? pickOther(room.lastConfig.skin) : isBossSkin(body.skin) ? body.skin : room.lastConfig.skin;
  const cfg: BossConfig = {
    skin,
    name:
      String(body.name ?? '')
        .trim()
        .slice(0, 32) || BOSS_SKINS[skin].name,
    maxHp: clampInt(body.maxHp ?? presetHp ?? room.lastConfig.maxHp, 100, 10_000_000),
    durationSec: clampInt(body.durationSec ?? room.lastConfig.durationSec, 0, 3600),
    cooldownMs: clampInt(body.cooldownMs ?? room.lastConfig.cooldownMs, 0, 60_000),
  };
  if (!Number.isFinite(cfg.maxHp)) return reply.code(400).send({ error: 'Vida inválida' });
  if (!room.can('boss')) return reply.code(402).send(planBlocked('boss'));
  if (room.race?.isActive)
    return reply.code(409).send({
      error: 'Tem uma corrida rolando. Encerre a corrida antes de invocar o boss.',
    });
  if (room.duel?.isActive)
    return reply.code(409).send({
      error: 'Tem um duelo rolando. Espere terminar para invocar o boss.',
    });
  if (room.royale?.isActive)
    return reply.code(409).send({
      error: 'Tem um Battle Royale rolando. Espere terminar para invocar o boss.',
    });
  if (room.kite?.isActive)
    return reply.code(409).send({
      error: 'Tem um Pipa Combate no céu. Espere terminar para invocar o boss.',
    });
  if (room.penalty?.isActive)
    return reply.code(409).send({
      error: 'Tem uma disputa de pênaltis rolando. Espere terminar para invocar o boss.',
    });
  if (room.defense?.isActive)
    return reply.code(409).send({
      error: 'Tem uma Defesa da Base rolando. Espere terminar para invocar o boss.',
    });
  if (room.termo?.isActive)
    return reply.code(409).send({
      error: 'Tem um Termo do Chat rolando. Espere terminar para invocar o boss.',
    });
  if (room.challenge.isVoting)
    return reply.code(409).send({
      error: 'Tem uma votação de desafio rolando. Espere terminar para invocar o boss.',
    });
  const started = room.startBoss(cfg, hpMode);
  return { ok: true, config: started, hpMode };
});

app.post('/api/settings', async (req) => ({
  settings: currentRoom(req).updateSettings(req.body ?? {}),
}));

/** Simula um apoio (bits, sub, presente, pontos, raid) para testar sem gastar nada. */
app.post<{
  Body: {
    kind?: SupportKind;
    amount?: number;
    name?: string;
    unit?: 'bits' | 'kicks';
  };
}>('/api/simulate/support', async (req, reply) => {
  const kinds: SupportKind[] = ['bits', 'sub', 'gift', 'points', 'raid'];
  const kind = req.body?.kind;
  if (!kind || !kinds.includes(kind)) return reply.code(400).send({ error: 'Tipo de apoio inválido' });
  const name = String(req.body?.name ?? 'ApoiadorTeste').slice(0, 25);
  const amount = Math.max(1, Math.min(100_000, Math.round(Number(req.body?.amount) || 1)));
  return currentRoom(req).handleSupport({
    kind,
    amount,
    platform: 'simulator',
    unit: req.body?.unit === 'kicks' ? 'kicks' : undefined,
    user: { id: `sim-${name.toLowerCase()}`, name },
  });
});

app.post('/api/sound/test', async (req) => {
  currentRoom(req).testSound();
  return { ok: true };
});

// ─── Corrida ─────────────────────────────────────────────────

app.post<{ Body: Partial<RaceConfig> }>('/api/race/start', async (req, reply) => {
  const room = currentRoom(req);
  if (!room.can('race')) return reply.code(402).send(planBlocked('race'));
  const res = room.startRace(req.body && Object.keys(req.body).length ? req.body : undefined);
  if (!res.ok) return reply.code(409).send({ error: res.error });
  return res;
});

app.post<{ Body: Partial<DuelConfig> }>('/api/duel/start', async (req, reply) => {
  const room = currentRoom(req);
  if (!room.can('duel')) return reply.code(402).send(planBlocked('duel'));
  const res = room.startDuel(req.body && Object.keys(req.body).length ? req.body : undefined);
  if (!res.ok) return reply.code(409).send({ error: res.error });
  return res;
});

app.post('/api/duel/stop', async (req) => ({
  ok: currentRoom(req).stopDuel(),
}));

app.post<{ Body: Partial<RoyaleConfig> }>('/api/royale/start', async (req, reply) => {
  const room = currentRoom(req);
  if (!room.can('royale')) return reply.code(402).send(planBlocked('royale'));
  const res = room.startRoyale(req.body && Object.keys(req.body).length ? req.body : undefined);
  if (!res.ok) return reply.code(409).send({ error: res.error });
  return res;
});

app.post('/api/royale/go', async (req) => ({
  ok: currentRoom(req).royaleGo(),
}));

app.post('/api/royale/stop', async (req) => ({
  ok: currentRoom(req).stopRoyale(),
}));

app.post<{ Body: Partial<KiteConfig> }>('/api/kite/start', async (req, reply) => {
  const room = currentRoom(req);
  if (!room.can('kite')) return reply.code(402).send(planBlocked('kite'));
  const res = room.startKite(req.body && Object.keys(req.body).length ? req.body : undefined);
  if (!res.ok) return reply.code(409).send({ error: res.error });
  return res;
});

app.post<{ Body: { pick?: string[] } }>('/api/challenge/vote', async (req, reply) => {
  const room = currentRoom(req);
  if (!room.can('challenge')) return reply.code(402).send(planBlocked('challenge'));
  const pick = Array.isArray(req.body?.pick) ? req.body.pick.map(String).slice(0, 5) : null;
  const res = room.startChallengeVote(pick);
  if (!res.ok) return reply.code(409).send({ error: res.error });
  return res;
});

app.post<{ Body: { id?: string } }>('/api/challenge/start', async (req, reply) => {
  const room = currentRoom(req);
  if (!room.can('challenge')) return reply.code(402).send(planBlocked('challenge'));
  const res = room.startChallengeDirect(String(req.body?.id ?? ''));
  if (!res.ok) return reply.code(409).send({ error: res.error });
  return res;
});

app.post<{ Body: { result?: string } }>('/api/challenge/finish', async (req) => {
  const r = req.body?.result;
  const result = r === 'done' || r === 'failed' || r === 'skipped' ? r : 'skipped';
  return { ok: currentRoom(req).finishChallenge(result) };
});

/** Aprova (vira desafio da lista) ou recusa uma sugestão do chat. */
app.post<{ Body: { id?: string; action?: string; minutes?: number } }>('/api/challenge/suggestion', async (req, reply) => {
  const room = currentRoom(req);
  const c = room.getSettings().challenge;
  const sug = c.pending.find((p) => p.id === req.body?.id);
  if (!sug) return reply.code(404).send({ error: 'Sugestão não encontrada.' });
  const pending = c.pending.filter((p) => p.id !== sug.id);
  if (req.body?.action === 'approve') {
    if (c.list.length >= CHALLENGE_LIMITS.items)
      return reply.code(400).send({
        error: `A lista já tem ${CHALLENGE_LIMITS.items} desafios. Apague algum antes.`,
      });
    const minutes = Math.max(0, Math.min(120, Math.round(Number(req.body.minutes ?? 5)) || 0));
    room.updateSettings({
      challenge: {
        pending,
        list: [
          ...c.list,
          {
            id: `u${Date.now().toString(36)}`,
            text: sug.text,
            minutes,
            enabled: true,
            by: sug.name,
          },
        ],
      },
    });
  } else room.updateSettings({ challenge: { pending } });
  return { ok: true, challenge: room.getSettings().challenge };
});

app.post<{ Body: Partial<TermoConfig> }>('/api/termo/start', async (req, reply) => {
  const room = currentRoom(req);
  if (!room.can('termo')) return reply.code(402).send(planBlocked('termo'));
  const res = room.startTermo(req.body && Object.keys(req.body).length ? req.body : undefined);
  if (!res.ok) return reply.code(409).send({ error: res.error });
  return res;
});

app.post('/api/termo/skip', async (req) => ({
  ok: currentRoom(req).skipTermo(),
}));

app.post('/api/termo/stop', async (req) => ({
  ok: currentRoom(req).stopTermo(),
}));

app.get('/api/termo/ranking', async (req) => currentRoom(req).termoWeek());

app.post<{ Body: Partial<DefenseConfig> }>('/api/defense/start', async (req, reply) => {
  const room = currentRoom(req);
  if (!room.can('defense')) return reply.code(402).send(planBlocked('defense'));
  const res = room.startDefense(req.body && Object.keys(req.body).length ? req.body : undefined);
  if (!res.ok) return reply.code(409).send({ error: res.error });
  return res;
});

app.post('/api/defense/go', async (req) => ({
  ok: currentRoom(req).defenseGo(),
}));

app.post('/api/defense/stop', async (req) => ({
  ok: currentRoom(req).stopDefense(),
}));

app.post('/api/kite/go', async (req) => ({ ok: currentRoom(req).kiteGo() }));

app.post('/api/kite/stop', async (req) => ({
  ok: currentRoom(req).stopKite(),
}));

app.post<{ Body: Partial<PenaltyConfig> }>('/api/penalty/start', async (req, reply) => {
  const room = currentRoom(req);
  if (!room.can('penalty')) return reply.code(402).send(planBlocked('penalty'));
  const res = room.startPenalty(req.body && Object.keys(req.body).length ? req.body : undefined);
  if (!res.ok) return reply.code(409).send({ error: res.error });
  return res;
});

app.post('/api/penalty/go', async (req) => ({
  ok: currentRoom(req).penaltyGo(),
}));

app.post('/api/fishing/shoal', async (req, reply) => {
  const room = currentRoom(req);
  if (room.activeGame())
    return reply.code(409).send({
      error: 'Tem outro jogo rolando: a pescaria volta quando ele terminar.',
    });
  if (!room.fishingShoal()) return reply.code(400).send({ error: 'Ligue a pescaria primeiro.' });
  return { ok: true };
});

app.post('/api/loop/skip', async (req, reply) => {
  const room = currentRoom(req);
  if (!room.getSettings().loop.enabled) return reply.code(400).send({ error: 'Ligue o Modo Loop primeiro.' });
  if (!room.loopSkip())
    return reply.code(409).send({
      error: 'Tem um jogo rolando: o próximo abre quando ele terminar.',
    });
  return { ok: true };
});

app.get('/api/fishing/stats', async (req) => {
  const room = currentRoom(req);
  return {
    ...room.fishingStats(),
    publicUrl: room.fishingUrl || `${config.webUrl}/pesca/demo`,
  };
});

/** Página pública da pescaria: ranking, recordes e o catálogo de peixes do canal. */
/** Próxima segunda 0h em Brasília (virada da semana dos rankings). */
function nextWeekReset(now = Date.now()) {
  const br = new Date(now - 3 * 3600_000);
  const day = (br.getUTCDay() + 6) % 7; // segunda = 0
  return Date.UTC(br.getUTCFullYear(), br.getUTCMonth(), br.getUTCDate() - day + 7) + 3 * 3600_000;
}

/** Ranking de uma aba (todos somados, um minigame ou a pescaria). */
function rankingRows(room: Room, tab: RankingTab, period: 'week' | 'total', limit: number): RankingRow[] {
  if (tab !== 'fishing') return room.stats.ranking(tab, period, limit);
  room.fishing.config = room.fishingCfg();
  return room.fishing.fishers('', 2000)
    .filter((f) => (period === 'week' ? f.week : f.total) > 0 && !f.key.startsWith('simulator:'))
    .map((f) => ({ key: f.key, name: f.name, score: period === 'week' ? f.week : f.total, wins: 0, podiums: 0, games: f.catches, at: 0 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Ranking público dos minigames: página e modo OBS (/ranking/<login>). */
app.get<{ Params: { login: string }; Querystring: { jogo?: string; periodo?: string; limite?: string } }>('/api/public/ranking/:login', async (req, reply): Promise<PublicRanking | undefined> => {
  // /ranking/demo mostra a sala de demonstração
  const ch = req.params.login === 'demo' ? null : store.getChannelByLogin(req.params.login);
  if (!ch && req.params.login !== 'demo') {
    reply.code(404).send({ error: 'Canal não encontrado' });
    return;
  }
  const room = ch ? roomFor(ch) : rooms.byOverlayKey(DEMO_KEY)!;
  const tab = (RANKING_TABS as string[]).includes(String(req.query.jogo)) ? (req.query.jogo as RankingTab) : 'all';
  const period = req.query.periodo === 'geral' || req.query.periodo === 'total' ? 'total' : 'week';
  const limit = Math.max(3, Math.min(50, Number(req.query.limite) || 10));
  const tabs = RANKING_TABS.map((id) => ({ id, players: id === 'all' ? 0 : rankingRows(room, id, period, 2000).length })).map((t) => ({
    ...t,
    players: t.id === 'all' ? room.stats.ranking('all', period, 5000).length : t.players,
  }));
  reply.header('cache-control', 'public, max-age=10');
  return {
    channel: ch?.displayName ?? 'Demo',
    login: ch?.login ?? 'demo',
    tab,
    period,
    rows: rankingRows(room, tab, period, limit),
    tabs: tabs.filter((t) => t.players > 0 || t.id === 'all'),
    resetsAt: nextWeekReset(),
    updatedAt: Date.now(),
  };
});

/** Zerar o ranking (painel). */
app.post<{ Body: { tab?: string; period?: string } }>('/api/ranking/reset', async (req, reply) => {
  const ch = currentChannel(req);
  if (!ch) return reply.code(401).send({ error: 'Entre com a sua conta.' });
  const room = roomFor(ch);
  const tab = req.body?.tab;
  const period = req.body?.period === 'all' ? 'all' : 'week';
  if (tab === 'fishing') return reply.code(400).send({ error: 'O ranking da pescaria se zera na aba Pescadores.' });
  if (tab !== 'all' && !(RANKING_TABS as string[]).includes(String(tab))) return reply.code(400).send({ error: 'Minigame inválido' });
  room.stats.reset(tab as RankingGameId | 'all', period);
  return { ok: true };
});

app.get<{ Params: { login: string } }>('/api/public/fishing/:login', async (req, reply) => {
  const ch = req.params.login === 'demo' ? null : store.getChannelByLogin(req.params.login);
  if (!ch && req.params.login !== 'demo') return reply.code(404).send({ error: 'Canal não encontrado.' });
  const room = ch ? roomFor(ch) : rooms.byOverlayKey(DEMO_KEY)!;
  const cfg = room.fishingCfg();
  const eco = room.getSettings().economy;
  room.fishing.config = cfg;
  const stats = room.fishingStats();
  reply.header('cache-control', 'public, max-age=20');
  return {
    channel: ch ? { name: ch.displayName || ch.login, login: ch.login } : { name: 'Canal de exemplo', login: 'demo' },
    enabled: cfg.enabled,
    mode: cfg.mode,
    cooldownSec: cfg.cooldownSec,
    stats: {
      ...stats,
      weekTop: room.fishing.rank('week', 20),
      allTime: room.fishing.rank('total', 20),
    },
    odds: fishRarityOdds(stats.catalog),
    chances: fishChances(stats.catalog),
    shop: {
      on: eco.enabled,
      currency: eco.currency,
      emoji: eco.emoji,
      pct: eco.fishPct,
      url: room.shopUrl || `${config.webUrl}/loja/demo`,
      items: eco.enabled
        ? Economy.catalog(eco, {
            fishing: cfg.enabled,
            curses: cfg.enabled && cfg.curses.enabled,
          }).filter((i) => i.slot === 'pesca')
        : [],
    },
    curses: cfg.curses.enabled ? cfg.curses : { ...cfg.curses, list: [] },
  } satisfies PublicFishing;
});

/** Coleção de uma pessoa (busca pelo nome no chat). */
app.get<{ Params: { login: string }; Querystring: { nome?: string } }>('/api/public/fishing/:login/pescador', async (req, reply) => {
  const ch = req.params.login === 'demo' ? null : store.getChannelByLogin(req.params.login);
  if (!ch && req.params.login !== 'demo') return reply.code(404).send({ error: 'Canal não encontrado.' });
  const room = ch ? roomFor(ch) : rooms.byOverlayKey(DEMO_KEY)!;
  const f = room.fishing.fisher(String(req.query.nome ?? '').slice(0, 40));
  if (!f) return reply.code(404).send({ error: 'Ninguém com esse nome pescou neste canal ainda.' });
  reply.header('cache-control', 'public, max-age=15');
  return f satisfies PublicFisher;
});

// ─── Pescadores (o streamer mexe na pesca de alguém) ───────

app.get<{ Querystring: { q?: string } }>('/api/fishing/players', async (req) => ({
  rows: currentRoom(req).fishers(String(req.query.q ?? '').slice(0, 40)),
}));

app.get<{ Querystring: { key?: string } }>('/api/fishing/player', async (req, reply) => {
  const d = currentRoom(req).fisherDetail(String(req.query.key ?? ''));
  if (!d) return reply.code(404).send({ error: 'Essa pessoa ainda não pescou aqui.' });
  return d;
});

app.post<{
  Body: {
    key?: string;
    points?: number;
    coins?: number;
    species?: { id?: string; delta?: number };
    reset?: string;
  };
}>('/api/fishing/player/adjust', async (req, reply) => {
  const room = currentRoom(req);
  const key = String(req.body?.key ?? '');
  if (!room.fishing.fisherByKey(key)) return reply.code(404).send({ error: 'Essa pessoa ainda não pescou aqui.' });
  const b = req.body ?? {};
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0);
  const d = room.adjustFisher(key, {
    points: num(b.points) || undefined,
    coins: num(b.coins) || undefined,
    species: b.species?.id ? { id: String(b.species.id), delta: num(b.species.delta) } : undefined,
    reset: b.reset === 'week' || b.reset === 'all' ? b.reset : undefined,
  });
  return { ok: true, player: d };
});

// ─── Recompensas de pontos do canal da pescaria (Twitch) ───

const FISH_REWARD_COLOR: Record<FishRewardType, string> = {
  gold: '#F5B700',
  luck: '#E0A82E',
  bait: '#C2185B',
  turbo: '#1E88E5',
  shoal: '#00ACC1',
  points2x: '#7E57C2',
  coins: '#43A047',
  shield: '#6A1B9A',
};

/** Cria/atualiza na Twitch as recompensas da pescaria (todas ou só uma). */
async function syncFishRewards(channelId: string, onlyId?: string) {
  const ch = store.getChannel(channelId);
  const list = (ch?.fishRewards ?? []).map((r) => ({ ...r }));
  if (!ch?.tokens || !list.length) return list;
  const settings = rooms.byChannelId(channelId)?.getSettings() ?? mergeSettings(DEFAULT_SETTINGS, ch.settings);
  if (!hasScope(channelId, SUPPORT_SCOPES.points)) {
    for (const r of list) r.error = 'Reconecte a Twitch para liberar os pontos do canal.';
  } else {
    const token = await streamerToken(channelId);
    for (const r of list) {
      if (onlyId && r.id !== onlyId) continue;
      try {
        r.twitchId = await saveCustomReward(channelId, token, r.twitchId, {
          title: r.title,
          cost: r.cost,
          prompt: `🎣 ${fishRewardText(r, settings.economy.currency)} Use na pescaria da live (!pescar).`,
          enabled: r.enabled,
          // pescaria desligada ou plano sem pontos do canal: pausada na Twitch
          paused: !settings.fishing.enabled || !(rooms.byChannelId(channelId)?.can('fishRewards') ?? true),
          color: FISH_REWARD_COLOR[r.type],
          cooldownSec: r.cooldownSec,
        });
        r.error = null;
      } catch (err) {
        r.error = (err as Error).message;
      }
    }
  }
  store.updateChannel(channelId, { fishRewards: list });
  return list;
}

function fishRewardsPayload(ch: StoredChannel) {
  const fresh = store.getChannel(ch.id) ?? ch;
  return {
    rewards: fresh.fishRewards ?? [],
    twitch: {
      connected: !!fresh.tokens,
      scope: hasScope(ch.id, SUPPORT_SCOPES.points),
      login: fresh.login,
    },
    max: MAX_FISH_REWARDS,
  };
}

app.get('/api/fishing/rewards', async (req) => {
  const ch = currentChannel(req);
  if (!ch)
    return {
      rewards: [],
      twitch: { connected: false, scope: false, login: 'demo' },
      max: MAX_FISH_REWARDS,
      demo: true,
    };
  return fishRewardsPayload(ch);
});

app.post<{ Body: Partial<FishReward> }>('/api/fishing/rewards', async (req, reply) => {
  const ch = currentChannel(req);
  if (!ch) return reply.code(401).send({ error: 'Entre com a sua Twitch para criar recompensas.' });
  const list = ch.fishRewards ?? [];
  if (list.length >= MAX_FISH_REWARDS)
    return reply.code(400).send({
      error: `Máximo de ${MAX_FISH_REWARDS} recompensas da pescaria.`,
    });
  const r = normalizeFishReward(req.body);
  if (list.some((x) => x.title.toLowerCase() === r.title.toLowerCase())) return reply.code(400).send({ error: 'Já tem uma recompensa com esse nome.' });
  store.updateChannel(ch.id, { fishRewards: [...list, r] });
  const synced = await syncFishRewards(ch.id, r.id);
  const saved = synced.find((x) => x.id === r.id);
  // a Twitch recusou: não guarda uma recompensa que não existe lá
  if (saved?.error && !saved.twitchId) {
    store.updateChannel(ch.id, { fishRewards: list });
    return reply.code(400).send({ error: saved.error });
  }
  return fishRewardsPayload(ch);
});

app.patch<{ Params: { id: string }; Body: Partial<FishReward> }>('/api/fishing/rewards/:id', async (req, reply) => {
  const ch = currentChannel(req);
  if (!ch) return reply.code(401).send({ error: 'Entre com a sua Twitch.' });
  const list = ch.fishRewards ?? [];
  const prev = list.find((x) => x.id === req.params.id);
  if (!prev) return reply.code(404).send({ error: 'Recompensa não encontrada.' });
  const r = normalizeFishReward(req.body, prev);
  if (list.some((x) => x.id !== r.id && x.title.toLowerCase() === r.title.toLowerCase())) return reply.code(400).send({ error: 'Já tem uma recompensa com esse nome.' });
  store.updateChannel(ch.id, {
    fishRewards: list.map((x) => (x.id === r.id ? r : x)),
  });
  const synced = await syncFishRewards(ch.id, r.id);
  const saved = synced.find((x) => x.id === r.id);
  if (saved?.error) return reply.code(400).send({ error: saved.error, ...fishRewardsPayload(ch) });
  return fishRewardsPayload(ch);
});

app.delete<{ Params: { id: string } }>('/api/fishing/rewards/:id', async (req, reply) => {
  const ch = currentChannel(req);
  if (!ch) return reply.code(401).send({ error: 'Entre com a sua Twitch.' });
  const list = ch.fishRewards ?? [];
  const r = list.find((x) => x.id === req.params.id);
  if (!r) return reply.code(404).send({ error: 'Recompensa não encontrada.' });
  if (r.twitchId && ch.tokens) {
    try {
      await deleteCustomReward(ch.id, await streamerToken(ch.id), r.twitchId);
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  }
  store.updateChannel(ch.id, {
    fishRewards: list.filter((x) => x.id !== r.id),
  });
  return fishRewardsPayload(ch);
});

app.post('/api/fishing/rewards/sync', async (req, reply) => {
  const ch = currentChannel(req);
  if (!ch) return reply.code(401).send({ error: 'Entre com a sua Twitch.' });
  await syncFishRewards(ch.id);
  return fishRewardsPayload(ch);
});

app.post('/api/penalty/stop', async (req) => ({
  ok: currentRoom(req).stopPenalty(),
}));

app.post('/api/race/go', async (req) => ({ ok: currentRoom(req).raceGo() }));

app.post('/api/race/stop', async (req) => ({
  ok: currentRoom(req).stopRace(),
}));

// ─── Sorteio do Chat ───────────────────────────────────────

app.get('/api/giveaway', async (req) => {
  const room = currentRoom(req);
  return {
    state: room.giveawaySnapshot(),
    entrants: room.giveaway
      .entrantList()
      .slice(0, 500)
      .map((e) => ({
        key: e.key,
        name: e.name,
        tickets: e.tickets,
        platform: e.platform,
      })),
  };
});

app.post<{ Body: { prize?: string; config?: Partial<GiveawayConfig> } }>('/api/giveaway/start', async (req, reply) => {
  const room = currentRoom(req);
  if (!room.can('giveaway')) return reply.code(402).send(planBlocked('giveaway'));
  const res = room.startGiveaway(String(req.body?.prize ?? ''), req.body?.config ?? {});
  if (!res.ok) return reply.code(409).send({ error: res.error });
  return res;
});

for (const [path, fn] of [
  ['close', (r: Room) => ({ ok: r.closeGiveaway() })],
  ['draw', (r: Room) => r.drawGiveaway()],
  ['reroll', (r: Room) => r.rerollGiveaway()],
  ['finish', (r: Room) => ({ ok: r.finishGiveaway() })],
  ['cancel', (r: Room) => ({ ok: r.cancelGiveaway() })],
] as const) {
  app.post(`/api/giveaway/${path}`, async (req, reply) => {
    const res = fn(currentRoom(req));
    if ('error' in res && res.error) return reply.code(409).send({ error: res.error });
    return res;
  });
}

app.post<{ Body: { key?: string } }>('/api/giveaway/remove', async (req) => ({
  ok: currentRoom(req).giveaway.remove(String(req.body?.key ?? '')),
}));

// ─── Expedição do Chat ─────────────────────────────────────

app.get('/api/expedition', async (req) => currentRoom(req).expeditionOverview());

app.post<{ Body: { paused?: boolean } }>('/api/expedition/pause', async (req) => {
  const room = currentRoom(req);
  room.setExpeditionPaused(req.body?.paused !== false);
  return { ok: true };
});

app.post<{ Body: { scope?: string } }>('/api/expedition/reset', async (req) => {
  const room = currentRoom(req);
  room.resetExpedition(req.body?.scope === 'all' ? 'all' : 'season');
  return { ok: true };
});

// ─── Moedas e Loja ─────────────────────────────────────────

app.get<{ Querystring: { q?: string } }>('/api/economy/wallets', async (req) => {
  const room = currentRoom(req);
  const all = room.economy.wallets();
  const list = Object.values(all);
  return {
    rows: room.economy.top(50, req.query.q ?? ''),
    viewers: list.length,
    coins: list.reduce((a, w) => a + w.c, 0),
    items: list.reduce((a, w) => a + w.i.length, 0),
    shopUrl: room.shopUrl,
  };
});

app.post<{ Body: { key?: string; amount?: number } }>('/api/economy/adjust', async (req, reply) => {
  const room = currentRoom(req);
  const w = room.economy.adjust(String(req.body?.key ?? ''), Number(req.body?.amount ?? 0));
  if (!w) return reply.code(404).send({ error: 'Espectador não encontrado.' });
  room.saveWalletsNow();
  return { ok: true, coins: w.c };
});

app.post('/api/economy/reset', async (req) => {
  const room = currentRoom(req);
  room.economy.reset();
  room.saveWalletsNow();
  room.broadcastAvatars();
  return { ok: true };
});

/** Vitrine pública da loja: o link que o bot manda no !loja. */
app.get<{ Params: { login: string } }>('/api/public/shop/:login', async (req, reply) => {
  // /loja/demo mostra a loja da sala de demonstração (exemplo na landing)
  const ch = req.params.login === 'demo' ? null : store.getChannelByLogin(req.params.login);
  if (!ch && req.params.login !== 'demo') return reply.code(404).send({ error: 'Canal não encontrado.' });
  const room = ch ? roomFor(ch) : rooms.byOverlayKey(DEMO_KEY)!;
  const cfg = room.getSettings().economy;
  const all = room.getSettings();
  reply.header('cache-control', 'public, max-age=30');
  return {
    channel: ch ? { name: ch.displayName || ch.login, login: ch.login } : { name: 'Canal de exemplo', login: 'demo' },
    enabled: cfg.enabled,
    currency: cfg.currency,
    emoji: cfg.emoji,
    watchMin: cfg.watchMin,
    perWatch: cfg.perWatch,
    perMessage: cfg.perMessage,
    items: Economy.catalog(cfg, { fishing: all.fishing.enabled }),
    top: room.economy.top(10).map((r) => ({ name: r.name, coins: r.coins })),
    fishing: {
      on: all.fishing.enabled,
      pct: cfg.fishPct,
      url: room.fishingUrl || `${config.webUrl}/pesca/demo`,
    },
    expedition: {
      on: all.expedition.enabled,
      perKill: all.expedition.coinsPerKill,
    },
  } satisfies PublicShop;
});

/** Botão "Testar no OBS": as fontes mostram um aviso e respondem com o tamanho e se estão no OBS. */
app.post('/api/overlay/test', async (req) => currentRoom(req).testObs());

app.post('/api/boss/stop', async (req) => {
  currentRoom(req).stopBoss();
  return { ok: true };
});

app.post<{ Body: Partial<SimulatorStatus> }>('/api/simulator', async (req) => {
  return { status: currentRoom(req).simulator.configure(req.body ?? {}) };
});

app.post('/api/overlay/regenerate', async (req, reply) => {
  const ch = currentChannel(req);
  if (!ch) return reply.code(400).send({ error: 'O canal demo não tem chave própria' });
  const key = store.regenerateOverlayKey(ch.id)!;
  roomFor({ ...ch, overlayKey: key });
  return { overlayKey: key };
});

app.post('/api/chat/test', async (req, reply) => {
  const room = currentRoom(req);
  const ch = currentChannel(req);
  const can = ch && ((store.getBot() && ch.tokens) || ch.kick || (ch.youtube && store.getYoutubeBot()));
  if (!room.sendChat || !can) return reply.code(400).send({ error: 'Conecte o canal e a conta do bot primeiro' });
  await room.sendChat('👋 Clipei Live Games conectado! Os minigames do chat estão prontos.');
  return { ok: true };
});

// ─── Painel de administração ─────────────────────────────────

/**
 * Diagnóstico da Kick: se os webhooks estão chegando e quais eventos cada canal
 * tem inscritos na Kick. `fix` recria as inscrições que faltarem.
 */
app.get<{ Querystring: { fix?: string } }>('/api/admin/kick', async (req, reply) => {
  if (!isAdmin(currentChannel(req))) return reply.code(403).send({ error: 'Só administradores da Clipei' });
  const fix = req.query.fix === '1';
  const channels = [];
  for (const ch of store.listChannels()) {
    if (!ch.kick) continue;
    const row = {
      name: ch.kick.name ?? ch.kick.slug,
      slug: ch.kick.slug,
      events: [] as string[],
      missing: [] as string[],
      lastEventAt: kickLastEvent.get(ch.kick.userId) ?? null,
      live: kickLive.get(ch.kick.userId) ?? null,
      error: null as string | null,
    };
    try {
      if (fix) await syncKick(ch.id);
      const token = await kickToken(ch.id);
      const subs = await kickApi<{ data: { event: string }[] }>('/events/subscriptions', token);
      row.events = [...new Set(subs.data.map((s) => s.event))];
      row.missing = KICK_EVENTS.filter((e) => !row.events.includes(e));
    } catch (err) {
      row.error = (err as Error).message.slice(0, 200);
    }
    if (kickProblem.get(ch.kick.userId)) row.error = kickProblem.get(ch.kick.userId)!;
    channels.push(row);
  }
  return {
    webhook: kickWebhook,
    serverStartedAt: SERVER_STARTED_AT,
    channels,
  };
});

/** Última atividade e minigames da semana (tabela do admin). */
function auditSummary(events: AuditEvent[]) {
  const now = Date.now();
  const active = events.filter((e) => e.kind !== 'obs' && !e.test);
  return {
    lastActiveAt: active.length ? Math.max(...active.map((e) => (e.end === undefined ? now : e.end))) : null,
    games7d: active.filter((e) => e.kind === 'game' && e.at >= now - 7 * 86_400_000).length,
  };
}

app.get<{ Params: { id: string } }>('/api/admin/audit/:id', async (req, reply): Promise<AdminAudit | undefined> => {
  if (!isAdmin(currentChannel(req))) {
    reply.code(403).send({ error: 'Só administradores da Clipei' });
    return;
  }
  const c = store.getChannel(req.params.id);
  if (!c) {
    reply.code(404).send({ error: 'Canal não encontrado' });
    return;
  }
  const room = rooms.byChannelId(c.id);
  return {
    channel: {
      id: c.id,
      displayName: c.displayName,
      login: c.login,
      connectedAt: c.connectedAt,
      platforms: [...(c.tokens ? ['twitch' as const] : []), ...(c.kick ? ['kick' as const] : []), ...(c.youtube ? ['youtube' as const] : [])],
    },
    events: room?.audit.list() ?? new AuditLog(auditStore.get(c.id)).list(),
    now: Date.now(),
    keepDays: AUDIT_KEEP_DAYS,
  };
});

app.get('/api/admin/overview', async (req, reply): Promise<AdminOverview | undefined> => {
  if (!isAdmin(currentChannel(req))) {
    reply.code(403).send({ error: 'Só administradores da Clipei' });
    return;
  }
  const bot = store.getBot();
  return {
    openAdmin: !config.twitch.botAdmins.length && !config.twitch.adminIds.length,
    platforms: {
      twitch: twitchConfigured(),
      kick: kickConfigured(),
      youtube: youtubeConfigured(),
    },
    youtubeQuota: {
      day: ytQuotaDay(),
      units: ytUnits(),
      limit: YT_QUOTA_LIMIT,
      sends: ytUsage.day === ytQuotaDay() ? ytUsage.sends : 0,
      sendLimit: YT_SEND_DAILY,
      checks: ytUsage.day === ytQuotaDay() ? ytUsage.checks : 0,
      streams: ytUsage.day === ytQuotaDay() ? ytUsage.streams : 0,
    },
    bot: {
      connected: Boolean(bot),
      name: bot?.displayName ?? null,
      login: bot?.login ?? null,
      missingScopes: bot ? BOT_SCOPES.filter((sc) => !bot.tokens.scopes.includes(sc)) : BOT_SCOPES,
    },
    channels: store
      .listChannels()
      .map((c) => {
        const room = rooms.byChannelId(c.id);
        return {
          id: c.id,
          displayName: c.displayName,
          login: c.login,
          platforms: [...(c.tokens ? ['twitch' as const] : []), ...(c.kick ? ['kick' as const] : [])],
          chatListening: c.tokens ? eventsub.isListening(c.id) : false,
          overlays: room?.status().overlays ?? 0,
          fights: (room?.history ?? c.history ?? []).length,
          lastFightAt: (room?.history ?? c.history ?? [])[0]?.at ?? null,
          ...auditSummary(room?.audit.list() ?? new AuditLog(auditStore.get(c.id)).list()),
          connectedAt: c.connectedAt,
          billing: billing.view(c.id)!,
          email: c.contact?.email ?? '',
          remindersSent: c.subscription ? sentReminders(c.subscription) : [],
          referredBy: (c.subscription?.referral && store.getChannel(c.subscription.referral.partnerId)?.partner?.code) || null,
        };
      })
      .sort((a, b) => b.connectedAt - a.connectedAt),
    partners: partners.adminList(),
    founders: { used: store.foundersUsed(), total: FOUNDER_SLOTS },
    emailReady: emailConfigured(),
    funnel: funnel.list(),
  };
});

// ─── Avisos de vencimento por e-mail ─────────────────────────
// Regras em reminders.ts. Confere a cada 15 min; cada aviso sai uma vez por período pago.

/** tentativas que falharam nesta execução do servidor: para de insistir depois de 3 (e-mail recusado etc.) */
const reminderFailures = new Map<string, number>();

async function sendDueReminders(now = Date.now()) {
  if (!emailConfigured()) return;
  for (const ch of store.listChannels()) {
    const sub = ch.subscription;
    const to = ch.contact?.email;
    if (!sub || !to) continue;
    const stage = dueReminder(sub, now);
    if (stage === null) continue;
    const key = `venc-${ch.id}-${sub.periodEnd}-${stage}`;
    if ((reminderFailures.get(key) ?? 0) >= 3) continue;
    try {
      const mail = reminderEmail({ name: ch.displayName, sub, now, webUrl: config.webUrl });
      await sendEmail({ to, ...mail, idempotencyKey: key });
      store.updateSubscription(ch.id, { reminders: markSent(sub, stage) });
      app.log.info({ channelId: ch.id, stage }, 'aviso de vencimento enviado');
    } catch (err) {
      reminderFailures.set(key, (reminderFailures.get(key) ?? 0) + 1);
      app.log.error({ channelId: ch.id, stage, err: (err as Error).message }, 'falha ao enviar o aviso de vencimento');
    }
  }
}
if (emailConfigured()) {
  setTimeout(() => void sendDueReminders(), 60_000).unref();
  setInterval(() => void sendDueReminders(), 15 * 60_000).unref();
} else if (config.isProd) {
  app.log.warn('e-mail não configurado (RESEND_API_KEY e EMAIL_FROM): os avisos de vencimento não serão enviados');
}

app.get('/api/health', async () => ({
  ok: true,
  eventsub: eventsub.connected,
  storage: config.supabase.url && config.supabase.secret ? 'supabase' : 'arquivo',
  twitch: twitchConfigured(),
}));

/** O site (Vercel) pergunta aqui onde fica o WebSocket do jogo. */
app.get('/api/config', async () => ({
  wsUrl: config.publicWsUrl || null,
  platforms: {
    twitch: twitchConfigured(),
    kick: kickConfigured(),
    youtube: youtubeConfigured(),
  },
}));

// ─── WebSocket do overlay ────────────────────────────────────

app.get<{ Querystring: { key?: string; client?: string } }>('/ws', { websocket: true }, (socket, req) => {
  const key = req.query.key ?? '';
  let room = rooms.byOverlayKey(key);
  if (!room) {
    const ch = store.getChannelByOverlayKey(key);
    if (ch) room = roomFor(ch);
  }
  if (!room) {
    socket.close(4004, 'overlay key inválida');
    return;
  }
  // a prévia do painel (iframe) não conta como OBS conectado
  room.attach(socket, req.query.client === 'panel' || req.query.client === 'preview' ? 'panel' : 'overlay');
});

// ─── Front estático (produção) ───────────────────────────────

if (existsSync(config.webDist)) {
  await app.register(fastifyStatic, { root: config.webDist });
  // rotas do site/painel (/, /entrar, /app/...) caem no index.html do React
  app.setNotFoundHandler((req, reply) => {
    if (req.method === 'GET' && !req.url.startsWith('/api') && !req.url.startsWith('/ws')) return reply.sendFile('index.html');
    return reply.code(404).send({ error: 'não encontrado' });
  });
}

function pickOther(current: BossConfig['skin']) {
  const options = BOSS_SKIN_IDS.filter((id) => id !== current);
  return options[Math.floor(Math.random() * options.length)];
}

/** Admin da Clipei (regras em admin.ts): sempre uma conta da Twitch, pelo id ou pelo login. */
function isAdmin(ch: StoredChannel | null) {
  return isAdminAccount(ch, { logins: config.twitch.botAdmins, ids: config.twitch.adminIds, isProd: config.isProd });
}

/** Explica em português por que o chat ainda não está conectado. */
function friendlyChatError(raw: string | null, connected: boolean) {
  if (!raw) return connected ? null : 'Abrindo conexão com a Twitch…';
  if (/403/.test(raw)) return 'A Twitch negou a permissão para o bot. Clique em "Conectar com Twitch" de novo e aceite as permissões.';
  if (/401/.test(raw)) return 'O login do bot expirou. A equipe da Clipei já foi avisada; tente de novo em alguns minutos.';
  if (/429/.test(raw)) return 'Muitas conexões de teste seguidas. Espere 1 minuto e recarregue.';
  return `A Twitch respondeu: ${raw.slice(0, 160)}`;
}

function clampInt(v: unknown, min: number, max: number) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : NaN;
}

// ─── Start ───────────────────────────────────────────────────

let shuttingDown = false;
const shutdown = async () => {
  if (shuttingDown) return;
  shuttingDown = true;
  rooms.dispose(); // para os jogos aqui antes de fotografar
  for (const r of rooms.all()) r.saveAudit(Date.now(), true);
  // palpites em aberto não sobrevivem ao reinício: devolve as moedas antes de gravar
  for (const r of rooms.all()) r.refundOpenBets();
  await auditStore.flush();
  eventsub.stop();
  await saveLiveFinal();
  await app.close();
  await flushStore();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await app.listen({ port: config.port, host: '0.0.0.0' });
const proto = config.https ? 'https' : 'http';
console.log(`\n  🎮 Clipei Live Games — servidor em ${proto}://localhost:${config.port}`);
console.log(`  Painel: ${config.webUrl}`);
console.log(`  Twitch: ${twitchConfigured() ? 'configurada ✅' : 'faltando TWITCH_CLIENT_ID/SECRET no .env ⚠️'}`);
{
  // só diz o que falta (nunca mostra os valores)
  const missing = [!config.kick.clientId && 'KICK_CLIENT_ID', !config.kick.clientSecret && 'KICK_CLIENT_SECRET'].filter(Boolean);
  console.log(`  Kick: ${missing.length ? `faltando ${missing.join(' e ')} (vazio) ⚠️` : `configurada ✅ (retorno: ${config.kick.redirectUri})`}`);
  const gMissing = [!config.google.clientId && 'GOOGLE_CLIENT_ID', !config.google.clientSecret && 'GOOGLE_CLIENT_SECRET'].filter(Boolean);
  console.log(
    `  YouTube: ${gMissing.length ? `faltando ${gMissing.join(' e ')} (vazio) ⚠️` : config.google.enabled ? `configurado ✅ (retorno: ${config.google.redirectUri})` : 'chaves ok, desligado até YOUTUBE_ENABLED=true (em breve) ⏸️'}\n`,
  );
}
