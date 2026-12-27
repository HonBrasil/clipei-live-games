import type { WebSocket } from 'ws';
import { decodeValue, dumpState, encodeValue, loadState } from './live-state.ts';
import {
  AutoSpawner,
  BossGame,
  ChatActivity,
  autoBossHp,
  bossAnnouncement,
  bossHelpText,
  incomingAnnouncement,
  parseBossChatCommand,
  parseRaceChatCommand,
  RaceGame,
  DuelGame,
  parseDuelChatCommand,
  RoyaleGame,
  KiteGame,
  DefenseGame,
  TermoGame,
  AvatarRoster,
  Economy,
  Giveaway,
  giveawayOpenAnnouncement,
  ExpeditionGame,
  type ExpeditionSave,
  type WalletSave,
  type AvatarSave,
  ChallengeGame,
  parseChallengeChatCommand,
  challengeVoteAnnouncement,
  challengeStartAnnouncement,
  challengeResultAnnouncement,
  parseTermoChatCommand,
  termoHelpText,
  termoStartAnnouncement,
  termoWinAnnouncement,
  termoTimeoutAnnouncement,
  termoResultAnnouncement,
  type TermoSave,
  parseDefenseChatCommand,
  defenseHelpText,
  defenseOpenAnnouncement,
  defenseStartAnnouncement,
  defenseVoteAnnouncement,
  defenseUpgradeAnnouncement,
  defenseResultAnnouncement,
  parseKiteChatCommand,
  PenaltyGame,
  parsePenaltyChatCommand,
  FishingGame,
  parseFishingChatCommand,
  fishingCatchAnnouncement,
  fishingChatReport,
  fishingCurseAnnouncement,
  GameLoop,
  loopNextAnnouncement,
  parseLoopChatCommand,
  penaltyHelpText,
  penaltyOpenAnnouncement,
  penaltyStartAnnouncement,
  penaltyResultAnnouncement,
  kiteHelpText,
  kiteOpenAnnouncement,
  kiteStartAnnouncement,
  kiteResultAnnouncement,
  parseRoyaleChatCommand,
  royaleHelpText,
  royaleOpenAnnouncement,
  royaleStartAnnouncement,
  royaleResultAnnouncement,
  duelHelpText,
  duelOpenAnnouncement,
  duelStartAnnouncement,
  duelResultAnnouncement,
  raceHelpText,
  raceOpenAnnouncement,
  raceResultAnnouncement,
  raceStartAnnouncement,
  supportAnnouncement,
  supportDamage,
  supportLabel,
  supportName,
  supportThanks,
  type BossEvent,
} from '@clipei/games';
import {
  BOSS_SKINS,
  BOSS_SKIN_IDS,
  DEFAULT_SETTINGS,
  RACE_TRACKS,
  mergeSettings,
  type BossConfig,
  type BossSkinId,
  type BossSnapshot,
  type ChatEvent,
  type ClipRecord,
  type FightRecord,
  type RoomSettings,
  type LoopGameId,
  type SupportEvent,
  type RoomStatus,
  type ServerMessage,
  type RaceConfig,
  type RaceSnapshot,
  type RaceStatus,
  type DuelConfig,
  type DuelSnapshot,
  type DuelStatus,
  type RoyaleConfig,
  type KiteConfig,
  type DefenseConfig,
  type TermoConfig,
  type ChallengeSnapshot,
  type AvatarInfo,
  parseCommand,
  type ObsTestReply,
  type GiveawayConfig,
  type GiveawaySnapshot,
  type ExpeditionSnapshot,
  type FishCatch,
  type AuditEvent,
  type BetGameId,
  type RewardGameId,
  type AccessTier,
  type PlanFeature,
  featureName,
  tierCan,
  type AuditSave,
  type AuditSource,
  type FishReward,
  type FisherDetail,
  type ExpeditionOverview,
  type ObsTestResult,
  type ChallengeStatus,
  type ChallengeHistoryItem,
  type TermoSnapshot,
  type TermoStatus,
  type DefenseSnapshot,
  type DefenseStatus,
  type PenaltyConfig,
  type PenaltySnapshot,
  type PenaltyStatus,
  type KiteSnapshot,
  type KiteStatus,
  type RoyaleSnapshot,
  type RoyaleStatus,
  ROYALE_REGION_IDS,
} from '@clipei/shared';
import { ChatSimulator } from './simulator.ts';
import { AuditLog } from './audit.ts';
import { BetBook, GameStats, parseBetCommand, type BetOption, type GameResults } from '@clipei/games';

export type ChatSender = (text: string) => Promise<void>;

/** Integrações da plataforma (Twitch) que a sala aciona; salas demo não têm. */
export interface RoomHooks {
  /** Confirma (true) ou reembolsa (false) um resgate de pontos. */
  redemption?: (e: SupportEvent, fulfilled: boolean) => void;
  fightStarted?: () => void;
  fightEnded?: () => void;
  /** Cria o clip da vitória e devolve o link. */
  createClip?: () => Promise<{ id: string; url: string }>;
  clipSaved?: (clips: ClipRecord[]) => void;
  historySaved?: (history: FightRecord[]) => void;
  /** auditoria do canal mudou (gravada no máximo a cada 30 s) */
  auditSaved?: (save: AuditSave) => void;
}
export type HpMode = 'auto' | 'fixed';

/** Jogos guardados na troca de servidor (cada um é recriado e recebe o estado salvo). */
const LIVE_GAMES = ['game', 'race', 'duel', 'royale', 'kite', 'defense', 'termo', 'penalty'] as const;
type LiveGameKey = (typeof LIVE_GAMES)[number];
/** Campos da sala que acompanham os jogos (para não anunciar de novo o que já foi anunciado). */
const LIVE_FIELDS = [
  'lastConfig',
  'hpMode',
  'challengeStatus',
  'raceStatus',
  'duelStatus',
  'royaleStatus',
  'kiteStatus',
  'defenseStatus',
  'defenseDangerSaid',
  'termoStatus',
  'termoRound',
  'penaltyStatus',
  'giveawayNudges',
] as const;
export interface LiveRoomDump {
  v: 1;
  games: Partial<Record<LiveGameKey, Record<string, unknown>>>;
  challenge: Record<string, unknown>;
  giveaway: Record<string, unknown>;
  loop: Record<string, unknown>;
  activity: Record<string, unknown>;
  fields: Record<string, unknown>;
}

const DEFAULT_CONFIG: BossConfig = {
  skin: 'glitchador',
  name: 'Glitchador',
  maxHp: 10_000,
  durationSec: 180,
  cooldownMs: 2000,
};
const BOT_MIN_INTERVAL_MS = 1500;
/** Pescas que saem nesse intervalo vão numa mensagem só. Na tela o peixe já apareceu, então dá para juntar mais (poupa a cota do YouTube). */
const FISH_REPORT_CHAT_MS = 1200;
const FISH_REPORT_SCREEN_MS = 8000;
/** Pescas por mensagem: na tela são 4, para caber nos 200 caracteres do YouTube. */
const FISH_REPORT_CHAT_MAX = 5;
const FISH_REPORT_SCREEN_MAX = 4;
const HELP_COOLDOWN_MS = 30_000;
const STATUS_EVERY_MS = 3000;
/** Posições da corrida vão ao overlay 5x por segundo (ele interpola no meio). */
const RACE_BROADCAST_MS = 200;

/**
 * Uma sala = um canal de streamer. Guarda o jogo ativo, os overlays
 * conectados (OBS, prévia do painel), o simulador, a atividade do chat,
 * as configurações e o agendador do boss automático.
 */
/**
 * O "boss automático" virou o Temporizador dos minigames automáticos.
 * Quem tinha o boss automático ligado (e nunca mexeu no Modo Loop) passa a ter o
 * Temporizador ligado só com o Boss, no mesmo intervalo, boss e mínimo de chat.
 */
export function migrateAutoSpawn(s: RoomSettings, saved: unknown): RoomSettings {
  const raw = (saved ?? {}) as {
    loop?: unknown;
    autoSpawn?: { enabled?: boolean };
  };
  if (raw.loop !== undefined || !raw.autoSpawn?.enabled) return s;
  const a = s.autoSpawn;
  return {
    ...s,
    autoSpawn: { ...a, enabled: false },
    loop: {
      ...s.loop,
      enabled: true,
      mode: 'timer',
      intervalMin: a.intervalMin,
      bossSkin: a.skin,
      games: ['boss'],
      minChatters: a.minChatters,
      onlyLive: true,
      announce: a.warn,
      teaser: a.warn,
    },
  };
}

/** Chat simulado desliga este tempo depois do fim do jogo… */
const SIM_AFTER_GAME_MS = 4000;
/** …ou depois de tanto tempo ligado sem jogo nenhum. */
const SIM_IDLE_MS = 120_000;

export class Room {
  game: BossGame | null = null;
  race: RaceGame | null = null;
  duel: DuelGame | null = null;
  royale: RoyaleGame | null = null;
  kite: KiteGame | null = null;
  defense: DefenseGame | null = null;
  termo: TermoGame | null = null;
  /** Desafios do Chat (sempre existe: o desafio valendo convive com os outros jogos) */
  readonly challenge = new ChallengeGame();
  private challengeStatus: ChallengeStatus = 'idle';
  private lastChallengeAt = 0;
  private lastChallengeSay = 0;
  /** ranking da semana do Termo (o index liga ao banco) */
  termoSave: {
    get: () => TermoSave | null;
    set: (s: TermoSave) => void;
  } | null = null;
  /** Avatares do Chat: escolhas salvas (!trocar, !avatar) e nomes dos bots da Clipei. */
  avatarSave: {
    get: () => AvatarSave | null;
    set: (s: AvatarSave) => void;
  } | null = null;
  avatarBots: () => string[] = () => [];
  /** Lista de quem está no chat da Twitch (só com a permissão moderator:read:chatters). */
  chattersFetch: (() => Promise<{ id: string; login: string; name: string }[]>) | null = null;
  private chattersAt = 0;
  private chattersBusy = false;
  /** Último erro ao buscar quem está no chat (mostrado no painel). */
  chattersProblem: string | null = null;
  /** Moedas do canal: carteiras salvas e link da vitrine pública. */
  walletSave: {
    get: () => WalletSave | null;
    set: (w: WalletSave) => void;
  } | null = null;
  shopUrl = '';
  readonly economy = new Economy(() => this.walletSave?.get() ?? null);
  /** Sorteio do Chat. */
  readonly giveaway = new Giveaway();
  private lastGiveawayAt = 0;
  private giveawayNudges = new Set<string>();
  private lastGiveawaySay = 0;
  private lastWatchPay = Date.now();
  private lastWalletSave = 0;
  private lastShopSay = 0;
  readonly avatars = new AvatarRoster(
    () => this.avatarSave?.get() ?? null,
    (s) => this.avatarSave?.set(s),
  );
  private lastAvatarPrune = 0;
  private lastAvatarReply = 0;
  /** Expedição do Chat: progresso salvo do canal. */
  expeditionSave: {
    get: () => ExpeditionSave | null;
    set: (s: ExpeditionSave) => void;
  } | null = null;
  private readonly expReal = new ExpeditionGame(DEFAULT_SETTINGS.expedition, () => this.expeditionSave?.get() ?? null);
  /** Enquanto o chat simulado roda, uma expedição de teste (não mexe no progresso de verdade). */
  private expSim: ExpeditionGame | null = null;
  private lastExpBroadcast = 0;
  private lastExpSave = 0;
  private lastExpReply = new Map<string, number>();
  private lastExpReplyAny = 0;
  penalty: PenaltyGame | null = null;
  /** Pescaria: roda junto, a live inteira (pausa quando outro jogo começa). O servidor troca pela versão com progresso salvo. */
  fishing = new FishingGame(null);
  fishingBound = false;
  /** Modo Loop: rodízio automático de minigames. */
  readonly loop = new GameLoop();
  lastConfig: BossConfig = { ...DEFAULT_CONFIG };
  hpMode: HpMode = 'auto';
  readonly sockets = new Set<WebSocket>();
  readonly simulator: ChatSimulator;
  /** O simulador já acompanhou um jogo desde que foi ligado. */
  private simSawGame = false;
  private simIdleSince: number | null = null;
  readonly activity = new ChatActivity();
  sendChat: ChatSender | null = null;
  /** A live está no ar? (Twitch consulta a API; demo considera sempre no ar). */
  isLive: () => boolean = () => true;
  /** Teste ou assinatura em dia? Sem isso, nada de boss novo (a luta em curso termina normal). */
  entitled: () => boolean = () => true;
  /** Plano do canal (a sala demo libera tudo). */
  access: () => { tier: AccessTier; picks: readonly string[] } = () => ({ tier: 'completo', picks: [] });

  /** O plano do canal libera esse recurso? */
  can(f: PlanFeature) {
    const a = this.access();
    return tierCan(a.tier, a.picks, f);
  }

  /** Avisa no chat (no máximo a cada 60 s por recurso) que o recurso não está no plano. */
  private lockedSaid = new Map<string, number>();
  private sayLocked(f: PlanFeature) {
    const now = Date.now();
    if (now - (this.lockedSaid.get(f) ?? 0) < 60_000) return;
    this.lockedSaid.set(f, now);
    this.say(`🔒 ${featureName(f)} não faz parte do plano deste canal.`);
  }
  onSettingsChange: ((s: RoomSettings) => void) | null = null;
  hooks: RoomHooks = {};
  /** Auditoria: minigames, sorteios e sessões do canal (painel de admin). */
  audit = new AuditLog(null);
  /** O canal tem alguma plataforma para saber se está ao vivo. */
  auditLiveTracked: () => boolean = () => false;
  auditBound = false;
  private auditInit = false;
  private auditGame: string | null = null;
  private auditGiveaway = false;
  private auditSrc: { src: AuditSource; at: number } | null = null;
  private auditObsZeroAt: number | null = null;
  private auditPanelZeroAt: number | null = null;
  private lastAuditTick = 0;
  private lastAuditSave = 0;
  clips: ClipRecord[] = [];
  history: FightRecord[] = [];
  private panels = new WeakSet<WebSocket>();

  private settings: RoomSettings;
  private spawner: AutoSpawner;
  private botQueue: string[] = [];
  private botBusy = false;
  private lastSnapshot: BossSnapshot | null = null;
  private lastHelpAt = 0;
  private lastSpawnCheck = 0;
  private lastStatusAt = 0;
  private lastRaceAt = 0;
  private raceStatus: RaceStatus = 'idle';
  private duelStatus: DuelStatus = 'idle';
  private royaleStatus: RoyaleStatus = 'idle';
  private lastRoyaleAt = 0;
  private kiteStatus: KiteStatus = 'idle';
  private defenseStatus: DefenseStatus = 'idle';
  private termoStatus: TermoStatus = 'idle';
  private termoRound = 0;
  private lastTermoAt = 0;
  private lastDefenseAt = 0;
  private defenseDangerSaid = false;
  private penaltyStatus: PenaltyStatus = 'idle';
  private lastFishingAt = 0;
  private fishingPaused = false;
  private lastRankingAt = 0;
  private fishSummaryAt = new Map<string, number>();
  /** Modo só no chat: pescas esperando para sair juntas numa mensagem. */
  private fishChatBuf: FishCatch[] = [];
  private fishChatBufAt = 0;
  private fishCooldownSaid = new Map<string, number>();
  /** Página pública da pescaria (o !ranking manda o link). */
  fishingUrl = '';
  /** Página pública dos rankings (o !rankings manda). */
  rankingUrl = '';
  private rankingSaidAt = 0;
  private lastPenaltyAt = 0;
  private lastKiteAt = 0;

  constructor(
    public key: string,
    public channelId: string,
    public name: string,
    public demo: boolean,
    settings: RoomSettings = DEFAULT_SETTINGS,
  ) {
    this.settings = migrateAutoSpawn(mergeSettings(DEFAULT_SETTINGS, settings), settings);
    this.expReal.config = this.settings.expedition;
    this.spawner = new AutoSpawner(this.settings.autoSpawn);
    this.simulator = new ChatSimulator(channelId, (e) => this.handleChat(e));
    this.simulator.script = () => {
      // palpites abertos: parte do chat simulado palpita
      const bk = this.bets;
      if (bk?.isOpen && Math.random() < 0.18) {
        const opts = bk.game === 'race' ? this.raceBetOptions() : bk.optionList();
        const o = opts[Math.floor(Math.random() * opts.length)];
        if (o) return `!palpite ${o.aliases[0] ?? o.label} ${[20, 50, 100, 150, 300][Math.floor(Math.random() * 5)]}`;
      }
      const pg = this.penalty;
      if (pg?.isActive) {
        const x = Math.random();
        if (pg.status === 'lobby') return x < 0.35 ? '!a' : x < 0.7 ? '!b' : 'chatter';
        return x < 0.2 ? '!esq' : x < 0.35 ? '!meio' : x < 0.55 ? '!dir' : 'chatter';
      }
      if (this.challenge.isVoting) {
        const n = this.challenge.options.length;
        return Math.random() < 0.5 ? `!${1 + Math.floor(Math.random() * n)}` : 'chatter';
      }
      const tg = this.termo;
      if (tg?.isActive) {
        if (tg.status !== 'playing' || Math.random() < 0.6) return 'chatter';
        const pool = ['casal', 'porta', 'terra', 'sonho', 'livro', 'praia', 'campo', 'tempo', 'carro', 'nuvem', 'festa', 'plano'];
        return Math.random() < 0.04 ? `!t ${tg.answer}` : `!t ${pool[Math.floor(Math.random() * pool.length)]}`;
      }
      const dg = this.defense;
      if (dg?.isActive) {
        const x = Math.random();
        if (dg.status === 'vote') return x < 0.2 ? '!fogo' : x < 0.35 ? '!gelo' : x < 0.5 ? '!muralha' : 'chatter';
        if (dg.status === 'lobby') return x < 0.25 ? '!arqueiro' : x < 0.45 ? '!mago' : x < 0.65 ? '!canhao' : 'chatter';
        return x < 0.15 ? '!atk' : x < 0.2 ? '!arqueiro' : 'chatter';
      }
      const kg = this.kite;
      if (kg?.isActive) {
        const x = Math.random();
        const models = ['', '', 'raia', 'capucheta', 'arraia', 'peixinho'];
        if (kg.status === 'lobby') return x < 0.7 ? `!pipa ${models[Math.floor(Math.random() * models.length)]}`.trim() : 'chatter';
        return x < 0.12 ? '!puxar' : x < 0.22 ? '!dibicar' : x < 0.34 ? '!descarregar' : x < 0.5 ? '!aparar' : 'chatter';
      }
      const br = this.royale;
      if (br?.isActive) {
        const x = Math.random();
        const place = ROYALE_REGION_IDS[Math.floor(Math.random() * ROYALE_REGION_IDS.length)];
        if (br.status === 'lobby') return x < 0.5 ? `!cair ${place}` : x < 0.8 ? '!entrar' : 'chatter';
        if (br.status === 'play') return x < 0.35 ? `!caixa ${place}` : x < 0.5 ? '!curar' : 'chatter';
        return 'chatter';
      }
      const d = this.duel;
      if (d?.isActive) {
        const x = Math.random();
        if (d.status === 'lobby') return x < 0.15 ? '!duelo' : 'chatter';
        if (d.status === 'fire') return x < 0.45 ? '!bang' : x < 0.75 ? (x < 0.6 ? '!1' : '!2') : 'chatter';
        return x < 0.03 ? '!bang' : x < 0.5 ? (x < 0.3 ? '!1' : '!2') : 'chatter';
      }
      const r = this.race;
      if (!r?.isActive) {
        if (this.game?.isRunning) return undefined; // boss: !atk e !ult
        // nenhum jogo na tela: só conversa (e pesca, se a pescaria estiver ligada)
        if (this.giveaway.status === 'open' && Math.random() < 0.3) return `!${this.giveaway.command}`;
        // compras na loja só quando o streamer pede (Testar → "compram na loja")
        if (this.settings.economy.enabled && this.simulator.status.shop && Math.random() < 0.05) {
          const items = Economy.catalog(this.settings.economy, {
            fishing: this.settings.fishing.enabled,
          });
          if (items.length) return `!comprar ${items[Math.floor(Math.random() * items.length)].id}`;
        }
        if (this.settings.expedition.enabled) {
          const y = Math.random();
          if (y < 0.03) return '!skill';
          if (y < 0.1) return `!classe ${['guerreiro', 'mago', 'arqueiro', 'clerigo', 'ladino'][Math.floor(Math.random() * 5)]}`;
        }
        if (this.settings.avatars.enabled && this.settings.avatars.commands) {
          const y = Math.random();
          if (y < 0.05) return '!pular';
          if (y < 0.07) return '!dançar';
        }
        if (this.settings.fishing.enabled) {
          const x = Math.random();
          return x < 0.3 ? '!pescar' : x < 0.32 ? '!peixes' : 'chatter';
        }
        return 'chatter';
      }
      if (r.status === 'lobby') return Math.random() < 0.6 ? '!correr' : 'chatter';
      return r.turboOpen && Math.random() < 0.5 ? '!turbo' : 'chatter';
    };
  }

  /** Só um minigame por vez na tela. */
  activeGame(): 'boss' | 'race' | 'duel' | 'royale' | 'kite' | 'penalty' | 'defense' | 'termo' | 'challenge' | null {
    if (this.game?.isRunning) return 'boss';
    if (this.race?.isActive) return 'race';
    if (this.duel?.isActive) return 'duel';
    if (this.royale?.isActive) return 'royale';
    if (this.kite?.isActive) return 'kite';
    if (this.penalty?.isActive) return 'penalty';
    if (this.defense?.isActive) return 'defense';
    if (this.termo?.isActive) return 'termo';
    if (this.challenge.isVoting) return 'challenge';
    return null;
  }

  private busyText(busy: NonNullable<ReturnType<Room['activeGame']>>) {
    const what = {
      boss: 'um boss na arena',
      race: 'uma corrida rolando',
      duel: 'um duelo rolando',
      royale: 'um Battle Royale rolando',
      kite: 'um Pipa Combate no céu',
      penalty: 'uma disputa de pênaltis rolando',
      defense: 'uma Defesa da Base rolando',
      termo: 'um Termo do Chat rolando',
      challenge: 'uma votação de desafio rolando',
    }[busy];
    return `Tem ${what}. Um jogo por vez: espere terminar.`;
  }

  // ─── Chat simulado (aba Testar) ────────────────────────────

  /**
   * O chat simulado é para testar um minigame: desliga sozinho alguns segundos depois
   * que o jogo termina, ou se ficar 2 min ligado sem nenhum jogo na tela.
   */
  private tickSimulator(now: number) {
    if (!this.simulator.status.running) {
      this.simSawGame = false;
      this.simIdleSince = null;
      return;
    }
    if (this.activeGame()) {
      this.simSawGame = true;
      this.simIdleSince = null;
      return;
    }
    this.simIdleSince ??= now;
    const idle = now - this.simIdleSince;
    if ((this.simSawGame && idle >= SIM_AFTER_GAME_MS) || idle >= SIM_IDLE_MS) {
      this.simulator.stop();
      this.simSawGame = false;
      this.simIdleSince = null;
      this.broadcastStatus();
    }
  }

  // ─── Modo Loop ─────────────────────────────────────────────

  private tickLoop(now: number) {
    const cfg = this.settings.loop;
    const action = this.loop.tick(now, {
      cfg,
      busy: this.activeGame() !== null,
      entitled: this.can('loop'),
      live: this.isLive(),
      overlays: this.overlayCount,
      chatters: this.activity.count(),
    });
    if (action?.type === 'expired') {
      this.updateSettings({ loop: { enabled: false } });
      this.say('🔁 Modo Loop desligado: acabou o tempo programado pelo streamer.');
    } else if (action?.type === 'scheduled') {
      if (cfg.announce && action.announce) this.say(loopNextAnnouncement(action.game, action.at - now));
    } else if (action?.type === 'warn') {
      if (cfg.announce) this.say(loopNextAnnouncement(action.game, action.at - now));
    } else if (action?.type === 'start') {
      if (!this.loopStart(action.game)) this.loop.failed(now, action.game);
    }
    if (this.loop.dirty) this.broadcastLoop();
  }

  private loopStart(game: LoopGameId): boolean {
    if (this.activeGame()) return false;
    this.markAuditSource('loop');
    switch (game) {
      case 'boss':
        this.startQuick(this.settings.loop.bossSkin);
        return true;
      case 'race':
        return this.startRace().ok;
      case 'duel':
        return this.startDuel().ok;
      case 'royale':
        return this.startRoyale().ok;
      case 'kite':
        return this.startKite().ok;
      case 'penalty':
        return this.startPenalty().ok;
      case 'defense':
        return this.startDefense().ok;
      case 'termo':
        return this.startTermo().ok;
      case 'challenge':
        return this.startChallengeVote().ok;
    }
  }

  /** Abre o próximo jogo do rodízio sem esperar a pausa. */
  loopSkip() {
    if (this.activeGame() || !this.can('loop')) return false;
    const game = this.loop.skip(Date.now(), this.settings.loop);
    if (!game) return false;
    if (!this.loopStart(game)) {
      this.loop.failed(Date.now(), game);
      this.broadcastLoop();
      return false;
    }
    this.broadcastLoop();
    return true;
  }

  loopSnapshot() {
    return this.loop.snapshot(Date.now(), this.settings.loop);
  }

  private broadcastLoop() {
    this.broadcast({ type: 'loop', state: this.loopSnapshot() });
  }

  // ─── Pescaria da Live ──────────────────────────────────────

  /** Comandos da pescaria (mods e chat). true = a mensagem era da pescaria. */
  private handleFishingChat(event: ChatEvent) {
    const mod = parseFishingChatCommand(event);
    if (mod) {
      if (mod.type === 'shoal') {
        if (this.settings.fishing.enabled && !this.activeGame()) this.fishingShoal();
      } else this.updateSettings({ fishing: { enabled: mod.type === 'on' } });
      return true;
    }
    if (!this.settings.fishing.enabled || this.fishingShouldPause() || !this.can('fishing')) return false;
    this.fishing.config = this.fishingCfg();
    this.fishing.publicUrl = this.fishingUrl;
    const action = this.fishing.handle(event);
    if (action.type === 'none') return false;
    if (action.type === 'cast')
      this.audit.activity('fishing', { kind: 'fishing', test: this.simulator.status.running || undefined }, `${event.platform}:${event.user.id}`, Date.now());
    // só no chat: sem o lago na tela, avisa (uma vez) quanto falta para lançar de novo
    if (action.type === 'cooldown' && this.fishingInChat()) {
      const key = `${event.platform}:${event.user.id}`;
      const now = Date.now();
      if (now - (this.fishCooldownSaid.get(key) ?? 0) > 20_000) {
        this.fishCooldownSaid.set(key, now);
        if (this.fishCooldownSaid.size > 2000) this.fishCooldownSaid.clear();
        this.say(`⏳ ${event.user.displayName}, sua linha volta em ${action.waitSec} s.`);
      }
    }
    if (action.type === 'say') {
      const key = `${event.platform}:${event.user.id}`;
      const now = Date.now();
      const isRanking = /^!(ranking|top)\b/i.test(event.text.trim());
      if (isRanking ? now - this.lastRankingAt > 30_000 : now - (this.fishSummaryAt.get(key) ?? 0) > 60_000) {
        if (isRanking) this.lastRankingAt = now;
        else this.fishSummaryAt.set(key, now);
        this.say(action.text);
      }
    }
    if (action.type === 'cast') this.broadcastFishing();
    return true;
  }

  /** A pescaria responde no chat: modo "só no chat" ou modo "na tela" sem nenhum OBS aberto. */
  fishingInChat() {
    return this.settings.fishing.mode === 'chat' || this.overlayCount === 0;
  }

  /** Cardume (botão do painel, !cardume dos mods ou raid). */
  fishingShoal(seconds = this.settings.gameSupport.fishing.raid.p.seconds ?? 120) {
    if (!this.settings.fishing.enabled) return false;
    this.fishing.shoal(Date.now(), seconds);
    this.say(`🐟 CARDUME NO LAGO! Por ${Math.round(seconds / 60)} min: sorte e pontos em dobro e espera pela metade. Digite !pescar!`, 'success');
    this.broadcastFishing();
    return true;
  }

  fishingStats() {
    return this.fishing.stats();
  }

  /** No modo "na tela" a pescaria pausa quando outro minigame ocupa a tela; só no chat, ela segue. */
  private fishingShouldPause() {
    return this.settings.fishing.mode !== 'chat' && !!this.activeGame();
  }

  private tickFishing(now: number) {
    const f = this.fishing;
    f.config = this.fishingCfg();
    f.support = this.settings.gameSupport.fishing;
    const enabled = this.settings.fishing.enabled;
    const paused = this.fishingShouldPause();
    if (paused !== this.fishingPaused) {
      this.fishingPaused = paused;
      if (paused) f.reelIn();
      f.dirty = true;
    }
    if (!enabled) {
      if (f.dirty) {
        f.reelIn();
        this.broadcastFishing();
      }
      return;
    }
    if (!paused) {
      // "na tela" sem nenhum OBS aberto: ninguém veria a pesca, então responde no chat
      const chatOnly = this.fishingInChat();
      const eco = this.settings.economy;
      const coinEmoji = eco.enabled ? eco.emoji : '';
      for (const c of f.update(now)) {
        if (c.curse) {
          // maldição: tira moedas da carteira (fixo + % do saldo) e sempre aparece no chat
          const def = this.settings.fishing.curses.list.find((k) => k.id === c.curse!.id);
          const bal = this.economy.get(c.key)?.c ?? 0;
          if (eco.enabled && def && bal > 0) {
            const lost = Math.min(bal, def.coins + Math.floor((bal * def.pct) / 100));
            if (lost > 0) {
              this.economy.adjust(c.key, -lost);
              c.curse.lostCoins = lost;
            }
          }
          this.say(fishingCurseAnnouncement(c, coinEmoji), 'warning');
          continue;
        }
        // loja única: peixe também rende moedas (em dobro com ouro em dobro)
        if (eco.enabled && eco.fishPct > 0 && c.points > 0 && this.earning()) {
          const coins = Math.round(((c.points * eco.fishPct) / 100) * f.coinMultiplier(c.key, now));
          if (coins > 0) c.coins = this.economy.earn(c.key, c.name, coins, now);
        }
        const order = ['raro', 'epico', 'lendario'];
        const min = this.settings.fishing.announce;
        const big = min !== 'nunca' && order.indexOf(c.rarity) >= order.indexOf(min);
        if ((chatOnly || min === 'todos') && !(big && (c.rarity === 'epico' || c.rarity === 'lendario'))) {
          // só no chat, ou na tela anunciando todos: cada pesca é contada (as que saem juntas vão na mesma mensagem)
          if (!this.fishChatBuf.length) this.fishChatBufAt = now;
          this.fishChatBuf.push(c);
        } else if (big || chatOnly) this.say(fishingCatchAnnouncement(c, coinEmoji), c.rarity === 'lendario' ? 'success' : 'info');
      }
    }
    // junta as pescas que saem quase juntas numa mensagem só (sem atrasar quem pescou sozinho)
    const inChat = this.fishingInChat();
    const reportMax = inChat ? FISH_REPORT_CHAT_MAX : FISH_REPORT_SCREEN_MAX;
    if (this.fishChatBuf.length && (now - this.fishChatBufAt >= (inChat ? FISH_REPORT_CHAT_MS : FISH_REPORT_SCREEN_MS) || this.fishChatBuf.length >= reportMax)) {
      this.say(fishingChatReport(this.fishChatBuf, reportMax, this.settings.economy.enabled ? this.settings.economy.emoji : ''));
      this.fishChatBuf = [];
    }
    if (f.dirty && now - this.lastFishingAt >= 250) this.broadcastFishing();
  }

  private broadcastFishing() {
    this.lastFishingAt = Date.now();
    this.broadcast({
      type: 'fishing',
      state: this.fishing.snapshot(Date.now(), this.fishingPaused),
    });
  }

  // ─── Avatares do Chat ──────────────────────────────────────

  private trackAvatar(event: ChatEvent) {
    const up = this.avatars.handle(event, this.settings.avatars, Date.now(), this.avatarBots());
    if (!up) return;
    this.broadcast({
      type: 'avatar',
      a: this.dress(up.a),
      ...(up.text ? { text: up.text } : {}),
      ...(up.action ? { action: up.action } : {}),
    });
    if (up.reply && Date.now() - this.lastAvatarReply > 15_000) {
      this.lastAvatarReply = Date.now();
      this.say(up.reply);
    }
  }

  /** A cada minuto, quem está no chat da Twitch vira avatar também. */
  private pollChatters(now: number) {
    const cfg = this.settings.avatars;
    const forAvatars = cfg.enabled && cfg.lurkers && cfg.who === 'all';
    const forExpedition = this.settings.expedition.enabled;
    if ((!forAvatars && !this.settings.economy.enabled && !forExpedition) || !this.chattersFetch || this.chattersBusy) return;
    if (now - this.chattersAt < 60_000 || this.overlayCount === 0) return;
    this.chattersAt = now;
    this.chattersBusy = true;
    this.chattersFetch()
      .then((list) => {
        this.chattersProblem = null;
        const now = Date.now();
        if (this.settings.economy.enabled) {
          const bots = new Set([...this.settings.avatars.blocked, ...this.avatarBots()]);
          for (const c of list) if (!bots.has(c.login.toLowerCase())) this.economy.present(`twitch:${c.id}`, c.name, false, now);
        }
        if (this.settings.expedition.enabled) {
          const exp = this.expedition;
          for (const c of list) if (!this.expBlocked(c.login)) exp.present(`twitch:${c.id}`, c.name, 'twitch', now);
          exp.dirty = true;
        }
        if (forAvatars && this.avatars.syncChatters(list, 'twitch', this.settings.avatars, now, this.avatarBots())) this.broadcast({ type: 'avatars', list: this.avatarList() });
      })
      .catch((err: Error) => {
        this.chattersProblem = err.message;
      })
      .finally(() => (this.chattersBusy = false));
  }

  avatarList() {
    return this.settings.avatars.enabled ? this.avatars.snapshot(this.settings.avatars).map((a) => this.dress(a)) : [];
  }

  /** Coloca os itens da loja no avatar. */
  private dress(a: AvatarInfo): AvatarInfo {
    const eq = this.settings.economy.enabled ? this.economy.equipped(a.key) : undefined;
    return eq ? { ...a, eq } : a.eq ? { ...a, eq: undefined } : a;
  }

  // ─── Expedição do Chat ─────────────────────────────────────

  /** A expedição da vez: a de teste enquanto o chat simulado roda. */
  get expedition(): ExpeditionGame {
    if (this.simulator.status.running) {
      if (!this.expSim) {
        this.expSim = new ExpeditionGame(this.settings.expedition);
        this.expSim.dirty = true;
      }
      return this.expSim;
    }
    if (this.expSim) {
      this.expSim = null;
      this.expReal.dirty = true;
    }
    return this.expReal;
  }

  private expBlocked(login: string) {
    const l = login.toLowerCase();
    return this.settings.avatars.blocked.includes(l) || this.avatarBots().includes(l);
  }

  private trackExpedition(event: ChatEvent) {
    if (this.expBlocked(event.user.login)) return;
    const exp = this.expedition;
    const res = exp.handle(event, Date.now());
    if (res.changed) exp.dirty = true;
    if (!res.reply) return;
    // respostas com intervalo: por pessoa e no geral
    const now = Date.now();
    const key = `${event.platform}:${event.user.id}`;
    if (now - (this.lastExpReply.get(key) ?? 0) < 20_000 || now - this.lastExpReplyAny < 3000) return;
    this.lastExpReply.set(key, now);
    if (this.lastExpReply.size > 2000) this.lastExpReply.clear();
    this.lastExpReplyAny = now;
    this.say(res.reply);
  }

  /** Visual de cada herói: o mesmo dos Avatares do Chat (classe, !trocar e itens da loja). */
  private expLook = (key: string) => {
    const saved = this.avatarSave?.get()?.[key];
    const eq = this.settings.economy.enabled ? this.economy.equipped(key) : undefined;
    return {
      look: saved?.c ?? null,
      variant: saved?.v ?? 0,
      ...(eq ? { eq } : {}),
    };
  };

  expeditionSnapshot(): ExpeditionSnapshot {
    return this.expedition.snapshot(Date.now(), this.expLook);
  }

  broadcastExpedition() {
    this.lastExpBroadcast = Date.now();
    this.expedition.dirty = false;
    this.broadcast({ type: 'expedition', state: this.expeditionSnapshot() });
  }

  private tickExpedition(now: number) {
    const cfg = this.settings.expedition;
    const exp = this.expedition;
    if (!cfg.enabled && !exp.dirty) return;
    const simulating = exp === this.expSim;
    const running = cfg.enabled && this.can('expedition') && (simulating || !cfg.onlyLive || this.isLive());
    const res = exp.tick(now, running);
    for (const t of res.say) this.say(t);
    if (res.coins.length && this.earning()) for (const c of res.coins) this.economy.earn(c.key, c.name, c.amount, now);
    if (exp.dirty && now - this.lastExpBroadcast >= 500) this.broadcastExpedition();
    if (!simulating && this.expReal.saveDirty && now - this.lastExpSave > 30_000) this.saveExpeditionNow();
  }

  saveExpeditionNow() {
    this.lastExpSave = Date.now();
    if (!this.expReal.saveDirty) return;
    this.expReal.saveDirty = false;
    this.expeditionSave?.set(this.expReal.snapshotSave());
  }

  expeditionOverview(): ExpeditionOverview {
    const exp = this.expedition;
    return {
      state: this.expeditionSnapshot(),
      heroes: exp.heroRows(100),
      totalHeroes: exp.heroCount(),
      hall: exp.hall(),
    };
  }

  setExpeditionPaused(paused: boolean) {
    this.expedition.setPaused(paused);
    this.say(paused ? '⏸️ Expedição pausada pelo streamer.' : '▶️ A expedição seguiu viagem!');
    this.broadcastExpedition();
  }

  resetExpedition(scope: 'season' | 'all') {
    const exp = this.expedition;
    if (scope === 'season') for (const t of exp.resetSeason(Date.now())) this.say(t);
    else exp.resetAll(Date.now());
    if (exp === this.expReal) this.saveExpeditionNow();
    this.broadcastExpedition();
  }

  // ─── Moedas e Loja ─────────────────────────────────────────

  /** Itens da pescaria comprados na loja: o efeito vale na hora. */
  private useFishingItem(key: string, name: string, id: string): { ok: true; text: string } | { ok: false; text: string } {
    const f = this.fishing;
    if (!this.settings.fishing.enabled) return { ok: false, text: '🎣 A pescaria está desligada agora.' };
    if (this.fishingShouldPause())
      return {
        ok: false,
        text: '🎣 A pescaria está pausada até o minigame terminar.',
      };
    f.config = this.fishingCfg();
    const now = Date.now();
    switch (id) {
      case 'linha-turbo': {
        if (f.isCasting(key)) return { ok: false, text: `🎣 ${name}, sua linha já está na água!` };
        const r = f.cast(key, name, undefined, now, true);
        if (r.type !== 'cast') return { ok: false, text: `🎣 ${name}, não deu para lançar agora.` };
        this.broadcastFishing();
        return {
          ok: true,
          text: `⚡ ${name} usou a Linha turbo e lançou na hora!`,
        };
      }
      case 'isca-rara': {
        const p = f.applyItem(key, name, 'bait', now);
        return {
          ok: true,
          text: `🪱 ${name} colocou a Isca rara: ${p.luckCasts} lançamentos com mais chance de peixe raro!`,
        };
      }
      case 'vara-de-ouro': {
        f.applyItem(key, name, 'rod', now);
        return {
          ok: true,
          text: `🎣✨ ${name} pegou a Vara de ouro: 30 min com o dobro de chance de peixe raro!`,
        };
      }
      case 'amuleto': {
        if (!this.fishingCfg().curses.enabled)
          return {
            ok: false,
            text: '🧿 As maldições estão desligadas neste canal: não precisa de amuleto!',
          };
        f.applyItem(key, name, 'shield', now, 30);
        return {
          ok: true,
          text: `🧿 ${name} pendurou o Amuleto: 30 min protegido das maldições!`,
        };
      }
      case 'cardume': {
        if (f.shoalActive)
          return {
            ok: false,
            text: `🐟 ${name}, já tem cardume no lago agora. Aproveita e !pescar!`,
          };
        this.fishingShoal(120);
        return {
          ok: true,
          text: `🐟 ${name} chamou um cardume para todo mundo!`,
        };
      }
      default:
        return { ok: false, text: '🛒 Esse item não está disponível agora.' };
    }
  }

  /**
   * Resgate de uma recompensa de pontos do canal da pescaria.
   * Devolve false (e os pontos voltam) quando não dá para usar agora.
   */
  handleFishReward(e: SupportEvent, r: FishReward): boolean {
    const done = (ok: boolean, text?: string) => {
      if (text) this.say(text, ok ? 'success' : 'info');
      this.hooks.redemption?.(e, ok);
      if (ok) this.broadcastFishing();
      return ok;
    };
    if (!e.user) return done(false);
    const key = `${e.platform}:${e.user.id}`;
    const name = e.user.name;
    const f = this.fishing;
    f.config = this.fishingCfg();
    if (!this.settings.fishing.enabled) return done(false, `🎣 ${name}, a pescaria está desligada agora: seus pontos voltaram.`);
    if (!this.can('fishRewards')) return done(false, `🎣 ${name}, essa recompensa não está liberada no plano do canal: seus pontos voltaram.`);
    if (this.fishingShouldPause()) return done(false, `🎣 ${name}, a pescaria está pausada até o minigame terminar: seus pontos voltaram.`);
    const now = Date.now();
    const eco = this.settings.economy;
    switch (r.type) {
      case 'gold':
        if (r.scope === 'all') {
          f.goldAll(now, r.minutes);
          return done(true, `🪙 ${name} resgatou OURO EM DOBRO para todo mundo: moedas da pesca valem o dobro por ${r.minutes} min! !pescar`);
        }
        f.applyItem(key, name, 'gold', now, r.minutes);
        return done(true, `🪙 ${name} resgatou ouro em dobro: suas moedas da pesca valem o dobro por ${r.minutes} min!`);
      case 'luck':
        f.applyItem(key, name, 'rod', now, r.minutes);
        return done(true, `🎣✨ ${name} pegou a Vara de ouro: ${r.minutes} min com o dobro de chance de peixe raro!`);
      case 'bait':
        f.applyItem(key, name, 'bait', now, r.amount);
        return done(true, `🪱 ${name} colocou a Isca rara: ${r.amount} lançamentos com mais chance de peixe raro!`);
      case 'turbo': {
        if (f.isCasting(key)) return done(false, `🎣 ${name}, sua linha já está na água: seus pontos voltaram.`);
        const res = f.cast(key, name, e.user.color, now, true);
        return res.type === 'cast' ? done(true, `⚡ ${name} lançou a linha na hora!`) : done(false);
      }
      case 'shoal':
        this.fishingShoal(r.minutes * 60);
        return done(true);
      case 'points2x':
        f.applyItem(key, name, 'points', now, r.minutes);
        return done(true, `🏆 ${name} resgatou pontos em dobro na pesca por ${r.minutes} min!`);
      case 'coins':
        if (!eco.enabled) return done(false, `🪙 ${name}, a loja está desligada: seus pontos voltaram.`);
        this.economy.earn(key, name, r.amount, now);
        return done(true, `💰 ${name} trocou pontos do canal por ${r.amount.toLocaleString('pt-BR')} ${eco.emoji} ${eco.currency}!`);
      case 'shield':
        if (!this.fishingCfg().curses.enabled) return done(false, `🧿 ${name}, as maldições estão desligadas: seus pontos voltaram.`);
        f.applyItem(key, name, 'shield', now, r.minutes);
        return done(true, `🧿 ${name} pendurou o Amuleto: ${r.minutes} min protegido das maldições!`);
    }
  }

  // ─── Gestão dos pescadores (painel) ────────────────────────

  fishers(query = '') {
    return this.fishing.fishers(query, 50);
  }

  fisherDetail(key: string): FisherDetail | null {
    const d = this.fishing.fisherByKey(key);
    if (!d) return null;
    const w = this.economy.get(key);
    return {
      ...d,
      key,
      platform: key.split(':')[0],
      coins: this.settings.economy.enabled ? (w?.c ?? 0) : null,
    };
  }

  adjustFisher(
    key: string,
    change: {
      points?: number;
      species?: { id: string; delta: number };
      reset?: 'week' | 'all';
      coins?: number;
    },
  ) {
    if (change.coins) {
      if (!this.economy.get(key)) this.economy.earn(key, this.fishing.fisherByKey(key)?.name ?? key, 0, Date.now());
      if (change.coins > 0) this.economy.earn(key, this.fishing.fisherByKey(key)?.name ?? key, Math.round(change.coins), Date.now());
      else this.economy.adjust(key, Math.round(change.coins));
      this.saveWalletsNow();
    }
    this.fishing.adjustFisher(key, change);
    this.broadcastFishing();
    return this.fisherDetail(key);
  }

  private earning() {
    return this.settings.economy.enabled && (!this.settings.economy.onlyLive || this.isLive());
  }

  private trackEconomy(event: ChatEvent) {
    const login = event.user.login.toLowerCase();
    if (this.settings.avatars.blocked.includes(login) || this.avatarBots().includes(login)) return;
    // chat simulado: espectadores de teste ganham um troco para mostrar a loja funcionando
    if (event.platform === 'simulator' && (this.simulator.status.shop || this.bets?.isOpen) && !this.economy.get(`simulator:${event.user.id}`))
      this.economy.earn(`simulator:${event.user.id}`, event.user.displayName, 3000, Date.now());
    const res = this.economy.handle(event, this.settings.economy, Date.now(), this.earning(), this.shopUrl, {
      fishing: this.settings.fishing.enabled,
      curses: this.settings.fishing.enabled && this.fishingCfg().curses.enabled,
      consume: (key, name, item) => this.useFishingItem(key, name, item.id),
    });
    if (res.reply && Date.now() - this.lastShopSay > 1500) {
      this.lastShopSay = Date.now();
      this.say(res.reply);
    }
    if (res.equipChanged && this.settings.avatars.enabled) {
      const a = this.avatars.list.get(res.equipChanged);
      if (a) this.broadcast({ type: 'avatar', a: this.dress(a), action: 'jump' });
    }
  }

  private tickEconomy(now: number) {
    const cfg = this.settings.economy;
    if (cfg.enabled && now - this.lastWatchPay >= cfg.watchMin * 60_000) {
      this.lastWatchPay = now;
      if (this.earning()) {
        // quem está na tela como avatar também conta como presente
        for (const a of this.avatars.list.values()) this.economy.present(a.key, a.name, a.sub, now);
        this.economy.payWatchers(cfg, now);
      }
    }
    if (this.economy.dirty && now - this.lastWalletSave > 20_000) {
      this.lastWalletSave = now;
      this.economy.dirty = false;
      this.walletSave?.set(this.economy.wallets());
    }
  }

  broadcastAvatars() {
    this.broadcast({ type: 'avatars', list: this.avatarList() });
  }

  // ─── Sorteio do Chat ───────────────────────────────────────

  startGiveaway(prize: string, patch: Partial<GiveawayConfig> = {}) {
    const { history: _h, ...defaults } = patch;
    void _h;
    if (Object.keys(defaults).length) this.updateSettings({ giveaway: defaults });
    const cfg = this.settings.giveaway;
    const err = this.giveaway.open(prize, cfg, Date.now());
    if (err) return { ok: false as const, error: err };
    this.giveawayNudges.clear();
    const eco = this.settings.economy;
    this.say(giveawayOpenAnnouncement(this.giveaway.prize, cfg, eco.enabled ? eco.currency : null), 'success');
    this.broadcastGiveaway();
    return { ok: true as const };
  }

  closeGiveaway() {
    if (!this.giveaway.close()) return false;
    this.sayGiveawayClosed();
    this.broadcastGiveaway();
    return true;
  }

  drawGiveaway() {
    const wasOpen = this.giveaway.status === 'open';
    const err = this.giveaway.draw(Date.now());
    if (err) return { ok: false as const, error: err };
    if (wasOpen) this.sayGiveawayClosed();
    this.broadcastGiveaway();
    return { ok: true as const };
  }

  /** O ganhador não vale: sorteia outro. */
  rerollGiveaway() {
    const w = this.giveaway.current;
    if (this.giveaway.rejectCurrent() && w) this.say(`🎲 Sorteando de novo (${w.name} ficou de fora)…`);
    return this.drawGiveaway();
  }

  finishGiveaway() {
    const item = this.giveaway.finish(Date.now());
    if (!item) return false;
    this.updateSettings({
      giveaway: {
        history: [item, ...this.settings.giveaway.history].slice(0, 20),
      },
    });
    if (item.winners.length) this.say(`🏁 Sorteio encerrado! ${item.winners.length === 1 ? 'Ganhador' : 'Ganhadores'}: ${item.winners.join(', ')}. Valeu, chat!`, 'success');
    this.broadcastGiveaway();
    return true;
  }

  cancelGiveaway() {
    if (!this.giveaway.isActive) return false;
    this.giveaway.cancel();
    this.broadcastGiveaway();
    return true;
  }

  giveawaySnapshot(): GiveawaySnapshot | null {
    return this.giveaway.isActive ? this.giveaway.snapshot(Date.now()) : null;
  }

  private broadcastGiveaway() {
    this.lastGiveawayAt = Date.now();
    this.broadcast({
      type: 'giveaway',
      state: this.giveaway.snapshot(Date.now()),
    });
  }

  private sayGiveawayClosed() {
    const g = this.giveaway;
    this.say(`🔒 Inscrições do sorteio encerradas! ${g.entryCount} ${g.entryCount === 1 ? 'pessoa' : 'pessoas'} (${g.ticketCount} ingressos). Hora da roleta!`);
  }

  private tickGiveaway(now: number) {
    const g = this.giveaway;
    if (!g.isActive) return;
    // lembretes: na metade e no último minuto
    if (g.status === 'open' && g.endsAt) {
      const left = g.endsAt - now;
      const total = this.settings.giveaway.minutes * 60_000;
      if (total >= 4 * 60_000 && left <= total / 2 && !this.giveawayNudges.has('half')) {
        this.giveawayNudges.add('half');
        this.say(`🎁 Sorteio de ${g.prize} rolando: digite !${g.command} para entrar! Já são ${g.entryCount}.`);
      }
      if (total > 90_000 && left <= 60_000 && !this.giveawayNudges.has('last')) {
        this.giveawayNudges.add('last');
        this.say(`⏳ Último minuto para entrar no sorteio: !${g.command}`);
      }
    }
    g.update(now);
    for (const ev of g.events) {
      if (ev === 'closed') this.sayGiveawayClosed();
      if (ev === 'revealed') {
        const w = g.current;
        if (!w) continue;
        const claim = this.settings.giveaway.claimSec;
        this.say(claim > 0 ? `🎉 Parabéns @${w.name}! Você ganhou: ${g.prize}! Responda aqui no chat em ${claim}s para confirmar.` : `🎉 Parabéns @${w.name}! Você ganhou: ${g.prize}!`, 'success');
        // o avatar do ganhador comemora
        const a = this.avatars.list.get(w.key);
        if (a && this.settings.avatars.enabled) this.broadcast({ type: 'avatar', a: this.dress(a), action: 'dance' });
      }
      if (ev === 'claim-expired') {
        const w = g.current;
        if (w) this.say(`⏰ ${w.name} não respondeu a tempo. Dá para sortear de novo.`);
      }
    }
    if (g.dirty && now - this.lastGiveawayAt >= 250) this.broadcastGiveaway();
  }

  private handleGiveawayChat(event: ChatEvent) {
    const g = this.giveaway;
    const cmd = parseCommand(event.text);
    // comandos de mod: !sorteio sortear | fechar | denovo | encerrar | cancelar
    if (cmd?.name === 'sorteio' && cmd.args.length && (event.user.isMod || event.user.isBroadcaster)) {
      const a = cmd.args[0].toLowerCase();
      if (a === 'sortear' || a === 'girar') this.drawGiveaway();
      else if (a === 'fechar') this.closeGiveaway();
      else if (a === 'denovo' || a === 'outro') this.rerollGiveaway();
      else if (a === 'encerrar' || a === 'fim') this.finishGiveaway();
      else if (a === 'cancelar') this.cancelGiveaway();
      return;
    }
    if (!g.isActive) return;
    const spend = this.settings.economy.enabled ? (key: string, amount: number) => this.economy.spend(key, amount) : undefined;
    const r = g.handle(event, Date.now(), spend);
    const now = Date.now();
    if (r.type === 'claimed') {
      this.say(`✅ ${r.winner.name} confirmou! ${g.missing > 0 ? 'Bora para o próximo ganhador.' : 'Parabéns!'}`, 'success');
      this.broadcastGiveaway();
    } else if ((r.type === 'denied' || r.type === 'status') && now - this.lastGiveawaySay > 8000) {
      this.lastGiveawaySay = now;
      if (r.type === 'denied') this.say(`🎟️ ${r.name}, ${r.reason}.`);
      else
        this.say(
          g.status === 'open'
            ? `🎁 Sorteio de ${g.prize}: digite !${g.command} para entrar (${g.entryCount} ${g.entryCount === 1 ? 'pessoa' : 'pessoas'} até agora).`
            : `🎁 Sorteio de ${g.prize}: inscrições encerradas.`,
        );
    }
  }

  /** Grava as carteiras já (painel mexeu). */
  saveWalletsNow() {
    this.economy.dirty = false;
    this.lastWalletSave = Date.now();
    this.walletSave?.set(this.economy.wallets());
  }

  // ─── Desafios do Chat ──────────────────────────────────────

  /** Abre a votação (pick = ids escolhidos pelo streamer; senão sorteia). */
  startChallengeVote(pick?: string[] | null) {
    const busy = this.activeGame();
    if (busy) return { ok: false as const, error: this.busyText(busy) };
    if (this.challenge.status === 'active')
      return {
        ok: false as const,
        error: 'Tem um desafio valendo. Marque cumprido ou falhou antes de abrir outra votação.',
      };
    this.challenge.support = this.settings.gameSupport.challenge;
    const err = this.challenge.openVote(this.settings.challenge, pick ?? null);
    if (err) return { ok: false as const, error: err };
    this.afterChallengeUpdate();
    return { ok: true as const };
  }

  /** Começa um desafio direto, sem votação. */
  startChallengeDirect(id: string) {
    if (this.challenge.isVoting || this.challenge.status === 'active') return { ok: false as const, error: 'Já tem um desafio rolando.' };
    const item = this.settings.challenge.list.find((c) => c.id === id);
    if (!item) return { ok: false as const, error: 'Desafio não encontrado.' };
    this.challenge.startDirect(item);
    this.afterChallengeUpdate();
    return { ok: true as const };
  }

  finishChallenge(result: ChallengeHistoryItem['result']) {
    if (!this.challenge.finish(result)) return false;
    this.afterChallengeUpdate();
    return true;
  }

  challengeSnapshot(): ChallengeSnapshot | null {
    return this.challenge.status === 'idle' ? null : this.challenge.snapshot();
  }

  /** !sugerir: guarda para o streamer aprovar no painel. */
  private addSuggestion(text: string, name: string) {
    const c = this.settings.challenge;
    const norm = (t: string) =>
      t
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    if (c.list.some((i) => norm(i.text) === norm(text)) || c.pending.some((p) => norm(p.text) === norm(text))) return 'dup';
    if (c.pending.length >= 30) return 'full';
    this.updateSettings({
      challenge: {
        pending: [
          ...c.pending,
          {
            id: `s${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`,
            text,
            name,
            at: Date.now(),
          },
        ],
      },
    });
    return 'ok';
  }

  private broadcastChallenge() {
    this.lastChallengeAt = Date.now();
    this.broadcast({ type: 'challenge', state: this.challenge.snapshot() });
  }

  private afterChallengeUpdate() {
    const g = this.challenge;
    const prev = this.challengeStatus;
    const next = g.status;
    this.challengeStatus = next;
    if (prev !== next) {
      if (next === 'vote') {
        this.say(
          challengeVoteAnnouncement(
            g.options.map((o) => ({
              text: o.item.text,
              minutes: o.item.minutes,
            })),
            this.settings.challenge.voteSec,
          ),
        );
        this.spawner.fightStarted();
      }
      if (next === 'active' && g.current) this.say(challengeStartAnnouncement(g.current.item.text, g.current.item.minutes, g.current.votes), 'success');
      if (prev === 'vote' && next !== 'vote') this.spawner.fightEnded();
      if (next === 'done' && g.finished) {
        this.say(challengeResultAnnouncement(g.finished.text, g.finished.result), g.finished.result === 'done' ? 'success' : 'warning');
        this.updateSettings({
          challenge: {
            history: [g.finished, ...this.settings.challenge.history].slice(0, 15),
          },
        });
        g.finished = null;
      }
      this.broadcastStatus();
    }
    this.broadcastChallenge();
  }

  // ─── Termo do Chat ─────────────────────────────────────────

  startTermo(patch?: Partial<TermoConfig>) {
    const busy = this.activeGame();
    if (busy) return { ok: false as const, error: this.busyText(busy) };
    if (patch) this.updateSettings({ termo: patch });
    this.termo = new TermoGame(this.settings.termo, this.termoSave?.get() ?? null, (s) => this.termoSave?.set(s));
    this.termo.support = this.settings.gameSupport.termo;
    this.termo.start();
    this.termoStatus = 'playing';
    this.termoRound = 1;
    this.spawner.fightStarted();
    this.hooks.fightStarted?.();
    this.say(termoStartAnnouncement(this.termo.config));
    this.broadcastTermo();
    this.broadcastStatus();
    return { ok: true as const, config: this.termo.config };
  }

  skipTermo() {
    if (!this.termo?.skip()) return false;
    this.afterTermoUpdate();
    return true;
  }

  stopTermo() {
    if (!this.termo?.isActive) return false;
    this.termo.stop();
    this.afterTermoUpdate();
    return true;
  }

  termoSnapshot(): TermoSnapshot | null {
    return this.termo && this.termo.status !== 'idle' ? this.termo.snapshot(Date.now(), true) : null;
  }

  termoWeek() {
    const g = this.termo ?? new TermoGame(this.settings.termo, this.termoSave?.get() ?? null);
    const save = g.saveData;
    return {
      week: g.weekTop(10),
      lastWeek: save?.lastWeekTop ?? [],
      totalWords: save?.totalWords ?? 0,
    };
  }

  private broadcastTermo() {
    if (!this.termo) return;
    this.lastTermoAt = Date.now();
    this.broadcast({ type: 'termo', state: this.termo.snapshot() });
  }

  private afterTermoUpdate() {
    const g = this.termo;
    if (!g) return;
    const prev = this.termoStatus;
    const next = g.status;
    if (prev === next && this.termoRound === g.round) return;
    this.termoStatus = next;
    if (prev === 'playing' && next !== 'playing' && next !== 'stopped') {
      if (g.winner) this.say(termoWinAnnouncement(g.winner.name, g.answer, g.winner.points, g.round, g.config.rounds), 'success');
      else this.say(termoTimeoutAnnouncement(g.answer, g.round, g.config.rounds));
    }
    if (next === 'playing' && this.termoRound !== g.round) this.say(`🔤 Palavra ${g.round} de ${g.config.rounds}! Chute com !t e a palavra.`);
    this.termoRound = g.round;
    if (next === 'finished' || next === 'stopped') {
      if (next === 'finished') {
        this.say(termoResultAnnouncement(g.scores(3)), 'success');
        this.gameEnded('termo', g.results());
      }
      else this.say('🔤 Termo do Chat encerrado pelo streamer.', 'warning');
      this.spawner.fightEnded();
      this.hooks.fightEnded?.();
    }
    this.broadcastTermo();
    this.broadcastStatus();
  }

  // ─── Defesa da Base ────────────────────────────────────────

  startDefense(patch?: Partial<DefenseConfig>) {
    const busy = this.activeGame();
    if (busy) return { ok: false as const, error: this.busyText(busy) };
    if (patch) this.updateSettings({ defense: patch });
    this.defense = new DefenseGame(this.settings.defense);
    this.defense.support = this.settings.gameSupport.defense;
    this.defense.open();
    this.defenseStatus = 'lobby';
    this.spawner.fightStarted();
    this.hooks.fightStarted?.();
    this.broadcast({ type: 'incoming', at: null, serverNow: Date.now() });
    this.say(defenseOpenAnnouncement(this.defense.config));
    this.broadcastDefense();
    this.broadcastStatus();
    return { ok: true as const, config: this.defense.config };
  }

  defenseGo() {
    if (this.defense?.status !== 'lobby') return false;
    this.defense.startNow();
    this.afterDefenseUpdate();
    return true;
  }

  stopDefense() {
    if (!this.defense?.isActive) return false;
    this.defense.stop();
    this.afterDefenseUpdate();
    return true;
  }

  defenseSnapshot(): DefenseSnapshot | null {
    return this.defense && this.defense.status !== 'idle' ? this.defense.snapshot(Date.now(), true) : null;
  }

  private broadcastDefense() {
    if (!this.defense) return;
    this.lastDefenseAt = Date.now();
    this.broadcast({ type: 'defense', state: this.defense.snapshot() });
  }

  private afterDefenseUpdate() {
    const g = this.defense;
    if (!g) return;
    if (g.status === 'wave' && g.danger && !this.defenseDangerSaid) {
      this.defenseDangerSaid = true;
      this.say(`⚠️ A base está com ${Math.round((g.baseHp / g.baseMax) * 100)}% de vida! Tiro forte com !atk, AGORA!`, 'warning');
    }
    const prev = this.defenseStatus;
    const next = g.status;
    if (prev === next) return;
    this.defenseStatus = next;
    if (next === 'wave') this.defenseDangerSaid = false;
    if (prev === 'lobby' && next === 'wave') this.say(defenseStartAnnouncement(g.size, g.config.waves));
    if (prev === 'wave' && next === 'vote') this.say(defenseVoteAnnouncement(g.wave, g.config.waves, g.baseHp, g.baseMax));
    if (prev === 'vote' && next === 'wave' && g.lastUpgrade) this.say(defenseUpgradeAnnouncement(g.lastUpgrade, g.wave));
    if (next === 'finished' || next === 'stopped') {
      if (next === 'finished' && g.result) {
        this.say(defenseResultAnnouncement(g.result, g.wave, g.config.waves, g.kills, g.mvp(1)[0] ?? null), g.result === 'won' ? 'success' : 'warning');
        if (g.result === 'won') this.clipVictory(`Defesa da Base · ${g.config.waves} ondas`);
        this.gameEnded('defense', g.results());
      } else if (prev === 'lobby' && g.humans === 0) {
        this.say('🏰 Ninguém virou torre dessa vez. Fica para a próxima!', 'warning');
      } else {
        this.say('🏰 Defesa da Base encerrada pelo streamer.', 'warning');
      }
      this.spawner.fightEnded();
      this.hooks.fightEnded?.();
    }
    this.broadcastDefense();
    this.broadcastStatus();
  }

  // ─── Disputa de Pênaltis ───────────────────────────────────

  startPenalty(patch?: Partial<PenaltyConfig>) {
    const busy = this.activeGame();
    if (busy) return { ok: false as const, error: this.busyText(busy) };
    if (patch) this.updateSettings({ penalty: patch });
    this.penalty = new PenaltyGame(this.settings.penalty);
    this.penalty.open();
    this.penaltyStatus = 'lobby';
    this.spawner.fightStarted();
    this.hooks.fightStarted?.();
    this.broadcast({ type: 'incoming', at: null, serverNow: Date.now() });
    this.say(penaltyOpenAnnouncement(this.penalty.config));
    {
      const c = this.penalty.config;
      this.openBets(
        'penalty',
        [
          { id: 'a', label: c.teamA.name, aliases: ['a'] },
          { id: 'b', label: c.teamB.name, aliases: ['b'] },
        ],
        this.penalty.lobbyEndsAt,
      );
    }
    this.broadcastPenalty();
    this.broadcastStatus();
    return { ok: true as const, config: this.penalty.config };
  }

  penaltyGo() {
    if (this.penalty?.status !== 'lobby') return false;
    this.penalty.startNow();
    this.afterPenaltyUpdate();
    return true;
  }

  stopPenalty() {
    if (!this.penalty?.isActive) return false;
    this.penalty.stop();
    this.afterPenaltyUpdate();
    return true;
  }

  penaltySnapshot(): PenaltySnapshot | null {
    return this.penalty && this.penalty.status !== 'idle' ? this.penalty.snapshot(Date.now(), true) : null;
  }

  private broadcastPenalty() {
    if (!this.penalty) return;
    this.lastPenaltyAt = Date.now();
    this.broadcast({ type: 'penalty', state: this.penalty.snapshot() });
  }

  private afterPenaltyUpdate() {
    const g = this.penalty;
    if (!g) return;
    const prev = this.penaltyStatus;
    const next = g.status;
    if (prev === next) return;
    this.penaltyStatus = next;
    if (prev === 'lobby' && next === 'vote') {
      this.say(penaltyStartAnnouncement(g.config));
      this.closeBets();
    }
    if (next === 'finished' || next === 'stopped') {
      if (next === 'finished') {
        this.say(penaltyResultAnnouncement(g.teamName(g.winner), g.scoreline, g.config, g.mvp), 'success');
        if (g.winner !== null) this.clipVictory(`Pênaltis · ${g.teamName(g.winner)}`);
        this.gameEnded('penalty', g.results());
        this.settleBets('penalty', g.winner === null ? null : g.winner === 0 ? 'a' : 'b');
      } else if (prev === 'lobby') {
        this.say('⚽ Ninguém escolheu time dessa vez. Fica para a próxima!', 'warning');
      } else {
        this.say('⚽ Disputa de pênaltis encerrada pelo streamer.', 'warning');
      }
      if (next === 'stopped') this.settleBets('penalty', null);
      this.spawner.fightEnded();
      this.hooks.fightEnded?.();
    }
    this.broadcastPenalty();
    this.broadcastStatus();
  }

  // ─── Pipa Combate ──────────────────────────────────────────

  startKite(patch?: Partial<KiteConfig>) {
    const busy = this.activeGame();
    if (busy) return { ok: false as const, error: this.busyText(busy) };
    if (patch) this.updateSettings({ kite: patch });
    this.kite = new KiteGame(this.settings.kite);
    this.kite.open();
    this.kiteStatus = 'lobby';
    this.spawner.fightStarted();
    this.hooks.fightStarted?.();
    this.broadcast({ type: 'incoming', at: null, serverNow: Date.now() });
    this.say(kiteOpenAnnouncement(this.kite.config));
    this.broadcastKite();
    this.broadcastStatus();
    return { ok: true as const, config: this.kite.config };
  }

  kiteGo() {
    if (this.kite?.status !== 'lobby') return false;
    this.kite.startNow();
    this.afterKiteUpdate();
    return true;
  }

  stopKite() {
    if (!this.kite?.isActive) return false;
    this.kite.stop();
    this.afterKiteUpdate();
    return true;
  }

  kiteSnapshot(): KiteSnapshot | null {
    return this.kite && this.kite.status !== 'idle' ? this.kite.snapshot(Date.now(), true) : null;
  }

  private broadcastKite() {
    if (!this.kite) return;
    this.lastKiteAt = Date.now();
    this.broadcast({ type: 'kite', state: this.kite.snapshot() });
  }

  private afterKiteUpdate() {
    const g = this.kite;
    if (!g) return;
    const prev = this.kiteStatus;
    const next = g.status;
    if (prev === next) return;
    this.kiteStatus = next;
    if (prev === 'lobby' && next === 'play') this.say(kiteStartAnnouncement(g.size, g.config.durationSec));
    if (next === 'finished' || next === 'stopped') {
      if (next === 'finished') {
        this.say(kiteResultAnnouncement(g.nameOf(g.winner), g.winner === null ? 0 : g.cutsOf(g.winner), g.winReason, g.topAparador()), 'success');
        if (g.winner !== null) this.clipVictory(`Pipa Combate · ${g.nameOf(g.winner)}`);
        this.gameEnded('kite', g.results());
      } else if (prev === 'lobby' && g.humans === 0) {
        this.say('🪁 Ninguém soltou pipa dessa vez. Fica para a próxima!', 'warning');
      } else {
        this.say('🪁 Pipa Combate encerrado pelo streamer.', 'warning');
      }
      this.spawner.fightEnded();
      this.hooks.fightEnded?.();
    }
    this.broadcastKite();
    this.broadcastStatus();
  }

  // ─── Battle Royale ─────────────────────────────────────────

  startRoyale(patch?: Partial<RoyaleConfig>) {
    const busy = this.activeGame();
    if (busy) return { ok: false as const, error: this.busyText(busy) };
    if (patch) this.updateSettings({ royale: patch });
    this.royale = new RoyaleGame(this.settings.royale);
    this.royale.open();
    this.royaleStatus = 'lobby';
    this.spawner.fightStarted();
    this.hooks.fightStarted?.();
    this.broadcast({ type: 'incoming', at: null, serverNow: Date.now() });
    this.say(royaleOpenAnnouncement(this.royale.config));
    this.broadcastRoyale();
    this.broadcastStatus();
    return { ok: true as const, config: this.royale.config };
  }

  royaleGo() {
    if (this.royale?.status !== 'lobby') return false;
    this.royale.startNow();
    this.afterRoyaleUpdate();
    return true;
  }

  stopRoyale() {
    if (!this.royale?.isActive) return false;
    this.royale.stop();
    this.afterRoyaleUpdate();
    return true;
  }

  royaleSnapshot(): RoyaleSnapshot | null {
    return this.royale && this.royale.status !== 'idle' ? this.royale.snapshot(Date.now(), true) : null;
  }

  private broadcastRoyale() {
    if (!this.royale) return;
    this.lastRoyaleAt = Date.now();
    this.broadcast({ type: 'royale', state: this.royale.snapshot() });
  }

  private afterRoyaleUpdate() {
    const g = this.royale;
    if (!g) return;
    const prev = this.royaleStatus;
    const next = g.status;
    if (prev === next) return;
    this.royaleStatus = next;
    if (prev === 'lobby' && next === 'drop') this.say(royaleStartAnnouncement(g.size));
    if (next === 'finished' || next === 'stopped') {
      if (next === 'finished') {
        this.say(royaleResultAnnouncement(g.nameOf(g.winner), g.winner === null ? 0 : g.killsOf(g.winner), g.size), 'success');
        if (g.winner !== null) this.clipVictory(`Battle Royale · ${g.nameOf(g.winner)}`);
        this.gameEnded('royale', g.results());
      } else if (prev === 'lobby' && g.humans === 0) {
        this.say('🪂 Ninguém embarcou dessa vez. Fica para a próxima!', 'warning');
      } else {
        this.say('🪂 Battle Royale encerrado pelo streamer.', 'warning');
      }
      this.spawner.fightEnded();
      this.hooks.fightEnded?.();
    }
    this.broadcastRoyale();
    this.broadcastStatus();
  }

  // ─── Duelo ─────────────────────────────────────────────────

  startDuel(patch?: Partial<DuelConfig>) {
    const busy = this.activeGame();
    if (busy) return { ok: false as const, error: this.busyText(busy) };
    if (patch) this.updateSettings({ duel: patch });
    this.duel = new DuelGame(this.settings.duel);
    // com palpites, a encarada dura pelo menos 15 s para o chat palpitar
    this.duel.minIntroMs = this.betsOn('duel') ? 15_000 : 0;
    this.duel.open();
    this.duelStatus = 'lobby';
    this.spawner.fightStarted();
    this.hooks.fightStarted?.();
    this.broadcast({ type: 'incoming', at: null, serverNow: Date.now() });
    this.say(duelOpenAnnouncement(this.duel.config));
    this.broadcastDuel();
    this.broadcastStatus();
    return { ok: true as const, config: this.duel.config };
  }

  stopDuel() {
    if (!this.duel?.isActive) return false;
    this.duel.stop();
    this.afterDuelUpdate();
    return true;
  }

  duelSnapshot(): DuelSnapshot | null {
    return this.duel && this.duel.status !== 'idle' ? this.duel.snapshot(Date.now(), true) : null;
  }

  private broadcastDuel() {
    if (!this.duel) return;
    this.broadcast({ type: 'duel', state: this.duel.snapshot() });
  }

  private afterDuelUpdate() {
    const d = this.duel;
    if (!d) return;
    const prev = this.duelStatus;
    const next = d.status;
    if (prev !== next) {
      this.duelStatus = next;
      const [a, b] = d.duelists;
      if (prev === 'lobby' && next === 'intro') {
        this.say(duelStartAnnouncement(a, b, d.config.cheer, d.config.cheerSec));
        const keys = d.duelistKeys;
        this.openBets(
          'duel',
          [
            { id: keys[0], label: a, aliases: ['1'] },
            { id: keys[1], label: b, aliases: ['2'] },
          ],
          Date.now() + d.introMs,
        );
      }
      if (prev === 'intro' && next !== 'intro') this.closeBets();
      if (next === 'finished' || next === 'stopped') {
        if (next === 'finished') {
          const w = d.winner;
          this.say(duelResultAnnouncement(w === null ? null : d.duelists[w], w === null ? null : d.duelists[1 - w], d.score, d.config.bestOf), 'success');
          if (w !== null) this.clipVictory(`Duelo · ${a} x ${b}`);
          this.gameEnded('duel', d.results());
          this.settleBets('duel', w === null ? null : d.duelistKeys[w]);
        } else if (prev === 'lobby') {
          this.say(a ? `🌵 Ninguém aceitou o desafio de ${a}. Fica para a próxima!` : '🌵 Ninguém apareceu para o duelo dessa vez.', 'warning');
        } else {
          this.say('🌵 Duelo encerrado pelo streamer.', 'warning');
        }
        if (next === 'stopped') this.settleBets('duel', null);
        this.spawner.fightEnded();
        this.hooks.fightEnded?.();
      }
      this.broadcastStatus();
    }
    this.broadcastDuel();
  }

  // ─── Corrida ───────────────────────────────────────────────

  /** Abre as inscrições com a configuração salva (ou a enviada). */
  startRace(patch?: Partial<RaceConfig>) {
    const busy = this.activeGame();
    if (busy && busy !== 'race') return { ok: false as const, error: this.busyText(busy) };
    if (patch) this.updateSettings({ race: patch });
    this.race?.stop();
    this.race = new RaceGame(this.settings.race);
    this.race.open();
    this.raceStatus = 'lobby';
    this.spawner.fightStarted();
    this.hooks.fightStarted?.();
    this.broadcast({ type: 'incoming', at: null, serverNow: Date.now() });
    this.say(raceOpenAnnouncement(this.race.config, RACE_TRACKS[this.race.config.track].name));
    this.openBets('race', [], this.race.lobbyEndsAt);
    this.broadcastRace();
    this.broadcastStatus();
    return { ok: true as const, config: this.race.config };
  }

  /** Fecha as inscrições e larga agora. */
  raceGo() {
    if (this.race?.status !== 'lobby') return false;
    this.race.startNow();
    this.afterRaceUpdate();
    return true;
  }

  stopRace() {
    if (!this.race?.isActive) return false;
    this.race.stop();
    this.afterRaceUpdate();
    return true;
  }

  raceSnapshot(): RaceSnapshot | null {
    return this.race && this.race.status !== 'idle' ? this.race.snapshot(Date.now(), true) : null;
  }

  private broadcastRace() {
    if (!this.race) return;
    this.lastRaceAt = Date.now();
    this.broadcast({ type: 'race', state: this.race.snapshot() });
  }

  /** Mudanças de fase: anúncios do bot, clip, fim de jogo. */
  private afterRaceUpdate() {
    const r = this.race;
    if (!r) return;
    const prev = this.raceStatus;
    const next = r.status;
    if (prev === next) return;
    this.raceStatus = next;
    if (prev === 'lobby' && next === 'running') {
      this.say(raceStartAnnouncement(r.pilots));
      if (this.bets?.game === 'race') this.bets.setOptions(this.raceBetOptions());
      this.closeBets();
    }
    if (next === 'finished' || next === 'stopped') {
      if (next === 'finished') {
        this.say(raceResultAnnouncement(r.podium(), r.humans), 'success');
        this.clipVictory(`Corrida · ${RACE_TRACKS[r.config.track].name}`);
        const res = r.results();
        this.gameEnded('race', res);
        // piloto da Clipei (CPU) venceu: ninguém podia palpitar nele, devolve
        this.settleBets('race', res.ranked.find((p) => p.place === 1)?.key ?? null);
      } else if (prev === 'lobby' && r.humans === 0) {
        this.say('🏁 Ninguém entrou na corrida dessa vez. Bora de novo daqui a pouco? !correr', 'warning');
      } else {
        this.say('🏁 Corrida encerrada pelo streamer.', 'warning');
      }
      if (next === 'stopped') this.settleBets('race', null);
      this.spawner.fightEnded();
      this.hooks.fightEnded?.();
    }
    this.broadcastRace();
    this.broadcastStatus();
  }

  // ─── Partida ───────────────────────────────────────────────

  /** Invoca um boss. Com hpMode 'auto', a vida vem do tamanho do chat ativo. */
  startBoss(config: BossConfig, hpMode: HpMode = this.hpMode) {
    this.game?.stop();
    this.hpMode = hpMode;
    const cfg = {
      ...config,
      maxHp: hpMode === 'auto' ? this.autoHp(config) : config.maxHp,
    };
    this.lastConfig = cfg;
    this.game = new BossGame(cfg);
    this.spawner.fightStarted();
    this.hooks.fightStarted?.();
    this.broadcast({ type: 'incoming', at: null, serverNow: Date.now() });
    this.dispatch(this.game.start());
    this.broadcastSnapshot();
    this.broadcastStatus();
    return cfg;
  }

  /** Invoca reaproveitando a última configuração (chat de mods e boss automático). */
  startQuick(skin?: BossSkinId | 'random') {
    const chosen = skin === 'random' ? pickOther(this.lastConfig.skin) : (skin ?? this.lastConfig.skin);
    const keepName = !skin && this.lastConfig.name !== BOSS_SKINS[this.lastConfig.skin].name;
    return this.startBoss({
      ...this.lastConfig,
      skin: chosen,
      name: keepName ? this.lastConfig.name : BOSS_SKINS[chosen].name,
    });
  }

  stopBoss() {
    if (!this.game?.isRunning) return;
    this.dispatch(this.game.stop());
    this.broadcastSnapshot();
  }

  autoHp(config: Pick<BossConfig, 'cooldownMs' | 'durationSec'> = this.lastConfig) {
    return autoBossHp({
      activeChatters: this.activity.count(),
      cooldownMs: config.cooldownMs,
      durationSec: config.durationSec,
    });
  }

  handleChat(event: ChatEvent) {
    this.activity.record(`${event.platform}:${event.user.id}`);
    {
      const now = Date.now();
      const who = `${event.platform}:${event.user.id}`;
      this.audit.touch('live', who, now);
      // quem usou comando durante o minigame conta como participante
      if (event.text.trimStart().startsWith('!')) this.audit.touch('game', who, now);
      if (this.settings.expedition.enabled && this.can('expedition'))
        this.audit.activity('expedition', { kind: 'expedition', test: this.simulator.status.running || undefined }, who, now);
    }
    if (this.settings.economy.enabled) this.trackEconomy(event);
    this.handleGiveawayChat(event);
    if (this.settings.avatars.enabled) this.trackAvatar(event);
    if (this.settings.expedition.enabled) this.trackExpedition(event);

    if (this.handleBetChat(event)) return;

    // !rankings / !placar: link da página com o ranking de todos os minigames
    if (/^!(rankings|placar)\b/i.test(event.text.trim())) {
      if (this.rankingUrl && Date.now() - this.rankingSaidAt > 30_000) {
        this.rankingSaidAt = Date.now();
        const top = this.stats.ranking('all', 'week', 3);
        this.say(`🏆 Rankings da semana${top.length ? `: ${top.map((r, i) => `${['🥇', '🥈', '🥉'][i]} ${r.name} ${r.score}`).join(' · ')}` : ''}. Todos os minigames: ${this.rankingUrl}`);
      }
      return;
    }

    const loopCmd = parseLoopChatCommand(event);
    if (loopCmd) {
      if (loopCmd.type === 'skip') {
        if (!this.settings.loop.enabled) this.say('🔁 O Modo Loop está desligado. Use !loop ligar.');
        else if (!this.loopSkip()) this.say('🔁 Tem um jogo rolando: o próximo abre quando ele terminar.');
      } else {
        const on = loopCmd.type === 'on';
        if (on !== this.settings.loop.enabled) {
          this.updateSettings({ loop: { enabled: on } });
          this.say(on ? '🔁 Modo Loop ligado! Os minigames vão se revezar sozinhos.' : '🔁 Modo Loop desligado.');
        }
      }
      return;
    }

    const raceCmd = parseRaceChatCommand(event);
    if (raceCmd) {
      if (raceCmd.type === 'help') {
        if (Date.now() - this.lastHelpAt > HELP_COOLDOWN_MS) {
          this.lastHelpAt = Date.now();
          this.say(raceHelpText(this.race?.status ?? 'idle'));
        }
      } else if (raceCmd.type === 'start') {
        if (!this.can('race')) this.sayLocked('race');
        else if (!this.activeGame()) this.startRace();
      } else {
        this.stopRace();
      }
      return;
    }
    const duelCmd = parseDuelChatCommand(event);
    if (duelCmd) {
      if (duelCmd.type === 'help') {
        if (Date.now() - this.lastHelpAt > HELP_COOLDOWN_MS) {
          this.lastHelpAt = Date.now();
          this.say(duelHelpText(this.duel?.status ?? 'idle'));
        }
      } else if (duelCmd.type === 'start') {
        if (!this.can('duel')) this.sayLocked('duel');
        else if (!this.activeGame()) this.startDuel();
      } else {
        this.stopDuel();
      }
      return;
    }
    if (this.handleFishingChat(event)) return;
    const penCmd = parsePenaltyChatCommand(event);
    if (penCmd) {
      if (penCmd.type === 'help') {
        if (Date.now() - this.lastHelpAt > HELP_COOLDOWN_MS) {
          this.lastHelpAt = Date.now();
          this.say(penaltyHelpText(this.penalty?.status ?? 'idle', this.penalty?.config ?? this.settings.penalty));
        }
      } else if (penCmd.type === 'start') {
        if (!this.can('penalty')) this.sayLocked('penalty');
        else if (!this.activeGame()) this.startPenalty();
      } else {
        this.stopPenalty();
      }
      return;
    }
    if (this.penalty?.isActive) {
      this.penalty.handle(event);
      return;
    }
    const chCmd = parseChallengeChatCommand(event);
    if (chCmd) {
      if (chCmd.type === 'vote') {
        if (!this.can('challenge')) this.sayLocked('challenge');
        else this.startChallengeVote();
      } else if (chCmd.type === 'done') this.finishChallenge('done');
      else if (chCmd.type === 'failed') this.finishChallenge('failed');
      else this.finishChallenge('skipped');
      return;
    }
    {
      const act = this.challenge.handle(event, this.settings.challenge);
      if (act.type === 'voted') return;
      if (act.type === 'suggest') {
        const r = this.addSuggestion(act.text, act.name);
        if (Date.now() - this.lastChallengeSay > 8000) {
          this.lastChallengeSay = Date.now();
          this.say(
            r === 'ok'
              ? `🎯 Valeu, ${act.name}! Sugestão enviada para o streamer avaliar.`
              : r === 'dup'
                ? `🎯 ${act.name}, esse desafio já está na lista.`
                : '🎯 A caixa de sugestões está cheia. Tente mais tarde!',
          );
        }
        return;
      }
      if (act.type === 'status') {
        if (Date.now() - this.lastChallengeSay > 8000) {
          this.lastChallengeSay = Date.now();
          const c = this.challenge;
          this.say(
            c.status === 'active' && c.current
              ? `🎯 Desafio valendo: "${c.current.item.text}"${c.endsAt ? ` (faltam ${Math.max(1, Math.ceil((c.endsAt - Date.now()) / 60_000))} min)` : ''}.`
              : `🎯 Nenhum desafio valendo agora.${this.settings.challenge.suggestions !== 'off' ? ` Sugira um com !sugerir${this.settings.challenge.suggestions === 'subs' ? ' (subs)' : ''}.` : ''}`,
          );
        }
        return;
      }
      if (this.challenge.isVoting) return;
    }
    const termoCmd = parseTermoChatCommand(event);
    if (termoCmd) {
      if (termoCmd.type === 'help') {
        if (Date.now() - this.lastHelpAt > HELP_COOLDOWN_MS) {
          this.lastHelpAt = Date.now();
          this.say(termoHelpText());
        }
      } else if (termoCmd.type === 'start') {
        if (!this.can('termo')) this.sayLocked('termo');
        else if (!this.activeGame()) this.startTermo();
      } else if (termoCmd.type === 'skip') this.skipTermo();
      else this.stopTermo();
      return;
    }
    if (this.termo?.isActive) {
      this.termo.handle(event);
      if (this.termo.status !== this.termoStatus) this.afterTermoUpdate();
      return;
    }
    const defCmd = parseDefenseChatCommand(event);
    if (defCmd) {
      if (defCmd.type === 'help') {
        if (Date.now() - this.lastHelpAt > HELP_COOLDOWN_MS) {
          this.lastHelpAt = Date.now();
          this.say(defenseHelpText(this.defense?.status ?? 'idle'));
        }
      } else if (defCmd.type === 'start') {
        if (!this.can('defense')) this.sayLocked('defense');
        else if (!this.activeGame()) this.startDefense();
      } else if (defCmd.type === 'go') {
        this.defenseGo();
      } else {
        this.stopDefense();
      }
      return;
    }
    if (this.defense?.isActive) {
      this.defense.handle(event);
      return;
    }
    const kiteCmd = parseKiteChatCommand(event);
    if (kiteCmd) {
      if (kiteCmd.type === 'help') {
        if (Date.now() - this.lastHelpAt > HELP_COOLDOWN_MS) {
          this.lastHelpAt = Date.now();
          this.say(kiteHelpText(this.kite?.status ?? 'idle'));
        }
      } else if (kiteCmd.type === 'start') {
        if (!this.can('kite')) this.sayLocked('kite');
        else if (!this.activeGame()) this.startKite();
      } else {
        this.stopKite();
      }
      return;
    }
    if (this.kite?.isActive) {
      this.kite.handle(event);
      return;
    }
    const brCmd = parseRoyaleChatCommand(event);
    if (brCmd) {
      if (brCmd.type === 'help') {
        if (Date.now() - this.lastHelpAt > HELP_COOLDOWN_MS) {
          this.lastHelpAt = Date.now();
          this.say(royaleHelpText(this.royale?.status ?? 'idle'));
        }
      } else if (brCmd.type === 'start') {
        if (!this.can('royale')) this.sayLocked('royale');
        else if (!this.activeGame()) this.startRoyale();
      } else {
        this.stopRoyale();
      }
      return;
    }
    if (this.royale?.isActive) {
      this.royale.handle(event);
      return;
    }
    if (this.race?.isActive) {
      this.race.handle(event);
      return;
    }
    if (this.duel?.isActive) {
      this.duel.handle(event);
      if (this.duel.dirty) this.afterDuelUpdate();
      return;
    }

    const cmd = parseBossChatCommand(event);
    if (cmd) {
      if (cmd.type === 'help') {
        if (Date.now() - this.lastHelpAt > HELP_COOLDOWN_MS) {
          this.lastHelpAt = Date.now();
          this.say(bossHelpText(!!this.game?.isRunning));
        }
      } else if (cmd.type === 'start') {
        if (!this.can('boss')) this.sayLocked('boss');
        else if (
          !this.race?.isActive &&
          !this.duel?.isActive &&
          !this.royale?.isActive &&
          !this.kite?.isActive &&
          !this.penalty?.isActive &&
          !this.defense?.isActive &&
          !this.termo?.isActive
        )
          this.startQuick(cmd.skin);
      } else if (cmd.type === 'stop') {
        this.stopBoss();
      }
      return;
    }

    if (this.game) this.dispatch(this.game.handle(event));
  }

  /** Bits, subs, presentes, pontos de canal e raids viram golpes especiais. */
  handleSupport(e: SupportEvent) {
    // Expedição do Chat: apoio vira Fúria (convive com qualquer minigame)
    if (this.settings.expedition.enabled) {
      const sec = this.expedition.support(e, Date.now());
      if (sec > 0 && !this.activeGame() && this.settings.expedition.announce !== 'off')
        this.say(`🔥 ${e.user?.name ?? 'Alguém'} deu Fúria para a expedição: dano x2 por ${sec >= 60 ? `${Math.round(sec / 60)} min` : `${sec} s`}!`);
    }
    // moedas de bônus para quem apoiou
    if (this.settings.economy.enabled && e.user) {
      const eco = this.settings.economy;
      const bonus = e.kind === 'sub' || e.kind === 'gift' ? eco.subBonus * Math.max(1, e.kind === 'gift' ? e.amount : 1) : e.kind === 'bits' ? Math.floor((e.amount / 100) * eco.bitsPer100) : 0;
      if (bonus > 0 && this.economy.earn(`${e.platform}:${e.user.id}`, e.user.name, bonus, Date.now()))
        this.say(`${eco.emoji} ${e.user.name} ganhou ${bonus.toLocaleString('pt-BR')} ${eco.currency} pelo apoio! Gaste na !loja.`);
    }
    // votação de desafio na tela; ou, sem outro jogo, desafio valendo (raid) e sub liberando sugestão
    const ch = this.challenge;
    const otherGame = this.activeGame() && !ch.isVoting;
    if (
      ch.isVoting ||
      (!otherGame && !this.game?.isRunning && ((e.kind === 'raid' && ch.status === 'active') || ((e.kind === 'sub' || e.kind === 'gift') && this.settings.challenge.suggestions !== 'off')))
    ) {
      ch.support = this.settings.gameSupport.challenge;
      const res = ch.special(e);
      if (res.applied) {
        const icon = e.kind === 'raid' ? '⏱️' : e.kind === 'sub' || e.kind === 'gift' ? '💡' : '🗳️';
        this.say(`${icon} ${supportName(e)} (${supportLabel(e).replace('golpe especial', 'pontos do canal')}): ${res.effect}!`, 'success');
        if (e.kind === 'points') this.hooks.redemption?.(e, true);
        this.broadcastChallenge();
        return { applied: true, damage: 0 };
      }
      if (ch.isVoting) {
        if (e.kind === 'points') this.hooks.redemption?.(e, false);
        const thanks = supportThanks(e);
        if (thanks && e.kind !== 'points') this.say(thanks);
        return { applied: false, damage: 0 };
      }
    }
    if (this.penalty?.isActive) {
      this.penalty.support = this.settings.gameSupport.penalty;
      const res = this.penalty.special(e);
      if (!res.applied) {
        if (e.kind === 'points') this.hooks.redemption?.(e, false);
        const thanks = supportThanks(e);
        if (thanks && e.kind !== 'points') this.say(thanks);
        return { applied: false, damage: 0 };
      }
      const icon = e.kind === 'points' ? '🧢' : e.kind === 'bits' ? '🎯' : e.kind === 'raid' ? '📣' : '🧤';
      this.say(`${icon} ${supportName(e)} (${supportLabel(e).replace('golpe especial', 'pontos do canal')}): ${res.effect}!`, 'success');
      if (e.kind === 'points') this.hooks.redemption?.(e, true);
      this.broadcastPenalty();
      return { applied: true, damage: 0 };
    }
    if (this.termo?.isActive) {
      this.termo.support = this.settings.gameSupport.termo;
      const res = this.termo.special(e);
      if (!res.applied) {
        if (e.kind === 'points') this.hooks.redemption?.(e, false);
        const thanks = supportThanks(e);
        if (thanks && e.kind !== 'points') this.say(thanks);
        return { applied: false, damage: 0 };
      }
      const icon = e.kind === 'raid' ? '⏱️' : e.kind === 'sub' || e.kind === 'gift' ? '⚡' : '💡';
      this.say(`${icon} ${supportName(e)} (${supportLabel(e).replace('golpe especial', 'pontos do canal')}): ${res.effect}!`, 'success');
      if (e.kind === 'points') this.hooks.redemption?.(e, true);
      this.broadcastTermo();
      return { applied: true, damage: 0 };
    }
    if (this.defense?.isActive) {
      this.defense.support = this.settings.gameSupport.defense;
      const res = this.defense.special(e);
      if (!res.applied) {
        if (e.kind === 'points') this.hooks.redemption?.(e, false);
        const thanks = supportThanks(e);
        if (thanks && e.kind !== 'points') this.say(thanks);
        return { applied: false, damage: 0 };
      }
      const icon = e.kind === 'points' ? '🗼' : e.kind === 'bits' ? '☄️' : e.kind === 'raid' ? '⚔️' : '🦸';
      this.say(`${icon} ${supportName(e)} (${supportLabel(e).replace('golpe especial', 'pontos do canal')}): ${res.effect}!`, 'success');
      if (e.kind === 'points') this.hooks.redemption?.(e, true);
      this.broadcastDefense();
      return { applied: true, damage: 0 };
    }
    if (this.kite?.isActive) {
      this.kite.support = this.settings.gameSupport.kite;
      const res = this.kite.special(e);
      if (!res.applied) {
        if (e.kind === 'points') this.hooks.redemption?.(e, false);
        const thanks = supportThanks(e);
        if (thanks && e.kind !== 'points') this.say(thanks);
        return { applied: false, damage: 0 };
      }
      const icon = e.kind === 'points' ? '🎏' : e.kind === 'bits' ? '💎' : e.kind === 'raid' ? '🌪️' : '👑';
      this.say(`${icon} ${supportName(e)} (${supportLabel(e).replace('golpe especial', 'pontos do canal')}): ${res.effect}!`, 'success');
      if (e.kind === 'points') this.hooks.redemption?.(e, true);
      this.broadcastKite();
      return { applied: true, damage: 0 };
    }
    if (this.royale?.isActive) {
      this.royale.support = this.settings.gameSupport.royale;
      const res = this.royale.special(e);
      if (!res.applied) {
        if (e.kind === 'points') this.hooks.redemption?.(e, false);
        const thanks = supportThanks(e);
        if (thanks && e.kind !== 'points') this.say(thanks);
        return { applied: false, damage: 0 };
      }
      const icon = e.kind === 'points' ? '🩹' : e.kind === 'bits' ? '🦺' : e.kind === 'raid' ? '💣' : '📦';
      this.say(`${icon} ${supportName(e)} (${supportLabel(e).replace('golpe especial', 'pontos do canal')}): ${res.effect}!`, 'success');
      if (e.kind === 'points') this.hooks.redemption?.(e, true);
      this.broadcastRoyale();
      return { applied: true, damage: 0 };
    }
    if (this.duel?.isActive) {
      this.duel.support = this.settings.gameSupport.duel;
      const res = this.duel.special(e);
      if (!res.applied) {
        if (e.kind === 'points') this.hooks.redemption?.(e, false);
        const thanks = supportThanks(e);
        if (thanks && e.kind !== 'points') this.say(thanks);
        return { applied: false, damage: 0 };
      }
      const icon = e.kind === 'points' ? '🎯' : e.kind === 'bits' ? '🦺' : '✨';
      this.say(`${icon} ${supportName(e)} (${supportLabel(e).replace('golpe especial', 'pontos do canal')}): ${res.effect}!`, 'success');
      if (e.kind === 'points') this.hooks.redemption?.(e, true);
      this.afterDuelUpdate();
      return { applied: true, damage: 0 };
    }
    if (this.race?.isActive) {
      this.race.support = this.settings.gameSupport.race;
      const res = this.race.special(e);
      if (!res.applied) {
        if (e.kind === 'points') this.hooks.redemption?.(e, false);
        return { applied: false, damage: 0 };
      }
      const icon = e.kind === 'points' ? '🛡️' : e.kind === 'raid' ? '🌬️' : '🚀';
      this.say(`${icon} ${supportName(e)} (${supportLabel(e).replace('golpe especial', 'pontos do canal')}): ${res.effect}!`, 'success');
      if (e.kind === 'points') this.hooks.redemption?.(e, true);
      this.broadcastRace();
      return { applied: true, damage: 0 };
    }
    const damage = supportDamage(e, this.settings.support);
    const running = !!this.game?.isRunning;
    if (!running && this.settings.fishing.enabled && !this.fishingShouldPause()) {
      this.fishing.support = this.settings.gameSupport.fishing;
      const res = this.fishing.special(e);
      if (res.applied) {
        const icon = e.kind === 'points' ? '🎣' : e.kind === 'bits' ? '🪱' : e.kind === 'raid' ? '🐟' : '🏆';
        this.say(`${icon} ${supportName(e)} (${supportLabel(e).replace('golpe especial', 'pontos do canal')}): ${res.effect}!`, 'success');
        if (e.kind === 'points') this.hooks.redemption?.(e, true);
        this.broadcastFishing();
        return { applied: true, damage: 0 };
      }
    }
    if (damage === null || !running) {
      if (e.kind === 'points') this.hooks.redemption?.(e, false); // devolve os pontos
      const thanks = running ? null : supportThanks(e);
      if (thanks) this.say(thanks);
      return { applied: false, damage: 0 };
    }
    const events = this.game!.special({
      id: e.user ? `${e.platform}:${e.user.id}` : `${e.platform}:anon:${e.kind}`,
      name: supportName(e),
      color: e.user?.color,
      platform: e.platform,
      damage,
      kind: e.kind,
      label: supportLabel(e),
      amount: e.amount,
    });
    this.say(supportAnnouncement(e, damage, this.lastConfig.name), 'success');
    if (e.kind === 'points') this.hooks.redemption?.(e, true);
    this.dispatch(events);
    return { applied: true, damage };
  }

  /** Clip automático da vitória (opcional). */
  private clipVictory(title = this.lastConfig.name) {
    if (!this.settings.clip.enabled || !this.can('autoclip')) return;
    const bossName = title;
    if (!this.hooks.createClip) {
      this.broadcast({
        type: 'toast',
        text: '🎬 (simulação) O clip da vitória seria criado agora na Twitch.',
        tone: 'info',
      });
      return;
    }
    // espera a explosão acontecer: o clip da Twitch pega os segundos anteriores ao pedido
    setTimeout(async () => {
      try {
        const { id, url } = await this.hooks.createClip!();
        const clip: ClipRecord = { id, url, bossName, createdAt: Date.now() };
        this.clips = [clip, ...this.clips].slice(0, 20);
        this.hooks.clipSaved?.(this.clips);
        this.broadcast({ type: 'clip', clip });
        if (this.settings.clip.postInChat) this.say(bossName.startsWith('Corrida') ? `🎬 Clip da chegada: ${url}` : `🎬 Clip da vitória contra ${bossName}: ${url}`);
        else
          this.broadcast({
            type: 'toast',
            text: `🎬 Clip criado: ${url}`,
            tone: 'success',
          });
      } catch (err) {
        console.warn(`[clip] ${this.name}:`, (err as Error).message);
        this.broadcast({
          type: 'toast',
          text: '🎬 Não deu para criar o clip (a live precisa estar no ar).',
          tone: 'warning',
        });
      }
    }, 4000);
  }

  /** Chamado a cada 100 ms. */
  tick() {
    const now = Date.now();
    this.tickFishing(now);
    if (this.penalty?.isActive) {
      this.penalty.update(now);
      if (this.penalty.status !== this.penaltyStatus) this.afterPenaltyUpdate();
      else if (this.penalty.dirty && now - this.lastPenaltyAt >= RACE_BROADCAST_MS) this.broadcastPenalty();
    }
    if (now - this.lastAvatarPrune > 10_000) {
      this.lastAvatarPrune = now;
      this.avatars.prune(this.settings.avatars, now);
    }
    this.pollChatters(now);
    this.tickEconomy(now);
    this.tickGiveaway(now);
    this.tickExpedition(now);
    if (this.challenge.status !== 'idle') {
      this.challenge.update(now);
      if (this.challenge.status !== this.challengeStatus) this.afterChallengeUpdate();
      else if (this.challenge.dirty && now - this.lastChallengeAt >= 250) this.broadcastChallenge();
    }
    if (this.termo?.isActive) {
      this.termo.update(now);
      if (this.termo.status !== this.termoStatus || this.termo.round !== this.termoRound) this.afterTermoUpdate();
      else if (this.termo.dirty && now - this.lastTermoAt >= RACE_BROADCAST_MS) this.broadcastTermo();
      else if (now - this.lastTermoAt >= 1000) this.broadcastTermo();
    }
    if (this.defense?.isActive) {
      this.defense.update(now);
      if (this.defense.status !== this.defenseStatus || (this.defense.danger && !this.defenseDangerSaid)) this.afterDefenseUpdate();
      else if (now - this.lastDefenseAt >= RACE_BROADCAST_MS) this.broadcastDefense();
    }
    if (this.kite?.isActive) {
      this.kite.update(now);
      if (this.kite.status !== this.kiteStatus) this.afterKiteUpdate();
      else if (now - this.lastKiteAt >= RACE_BROADCAST_MS) this.broadcastKite();
    }
    if (this.royale?.isActive) {
      this.royale.update(now);
      if (this.royale.status !== this.royaleStatus) this.afterRoyaleUpdate();
      else if (now - this.lastRoyaleAt >= RACE_BROADCAST_MS) this.broadcastRoyale();
    }
    if (this.duel?.isActive) {
      this.duel.update(now);
      if (this.duel.dirty || this.duel.status !== this.duelStatus) this.afterDuelUpdate();
    }
    if (this.race?.isActive) {
      this.race.update(now);
      if (this.race.status !== this.raceStatus) this.afterRaceUpdate();
      else if (now - this.lastRaceAt >= RACE_BROADCAST_MS) this.broadcastRace();
    }
    if (this.game) {
      this.dispatch(this.game.update());
      if (this.game.dirty) this.broadcastSnapshot();
    }
    if (now - this.lastSpawnCheck >= 1000) {
      this.lastSpawnCheck = now;
      this.checkAutoSpawn();
      this.tickLoop(now);
      this.tickSimulator(now);
      this.tickBets(now);
      this.tickAudit(now);
    }
    if (now - this.lastStatusAt >= STATUS_EVERY_MS && this.sockets.size) this.broadcastStatus();
  }

  // ─── Ranking e prêmios no fim das partidas ─────────────────

  /** Ranking salvo de todos os minigames (a sala demo fica só na memória). */
  stats = new GameStats(null);
  statsBound = false;

  /** Uma partida terminou: soma no ranking e paga os prêmios em moedas. */
  private gameEnded(game: RewardGameId, r: GameResults) {
    // o chat simulado (aba Testar) fica de fora do ranking: o placar ignora quem é "simulator:"
    this.stats.record(game, r);
    this.payGameRewards(game, r);
  }

  // ─── Prêmios em moedas ─────────────────────────────────────

  /** Paga o fim de um minigame: 1º/2º/3º, time vencedor, golpe final e participação. */
  payGameRewards(game: RewardGameId, r: GameResults) {
    const cfg = this.settings.economy.rewards;
    const eco = this.settings.economy;
    if (!this.earning() || !cfg.enabled || cfg.off.includes(game)) return;
    const now = Date.now();
    const paid = new Map<string, { name: string; amount: number }>();
    const add = (key: string, name: string, n: number) => {
      if (n <= 0) return;
      const cur = paid.get(key) ?? { name, amount: 0 };
      cur.amount += n;
      paid.set(key, cur);
    };
    const place = [cfg.first, cfg.second, cfg.third];
    for (const p of r.ranked) add(p.key, p.name, place[p.place - 1] ?? 0);
    for (const p of r.team) if (!paid.has(p.key)) add(p.key, p.name, cfg.team);
    if (r.finalBlow) add(r.finalBlow.key, r.finalBlow.name, cfg.finalBlow);
    let others = 0;
    for (const p of r.players)
      if (!paid.has(p.key) && cfg.play > 0) {
        add(p.key, p.name, cfg.play);
        others++;
      }
    if (!paid.size) return;
    for (const [key, p] of paid) this.economy.earn(key, p.name, p.amount, now);
    this.saveWalletsNow();
    // no chat: os destaques e um resumo do resto
    const top = [...paid.values()]
      .filter((p) => p.amount > cfg.play)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 4)
      .map((p) => `${p.name} +${p.amount.toLocaleString('pt-BR')}`);
    const teamOnly = !r.ranked.length && r.team.length;
    const parts = [
      ...(teamOnly ? [`+${cfg.team.toLocaleString('pt-BR')} para cada um dos ${r.team.length} do time vencedor`] : top),
      ...(others && cfg.play ? [`+${cfg.play} para ${others === 1 ? 'quem jogou' : `os ${others} que jogaram`}`] : []),
    ];
    if (parts.length) this.say(`${eco.emoji} Prêmios em ${eco.currency}: ${parts.join(' · ')}`, 'success');
  }

  // ─── Palpites da torcida ───────────────────────────────────

  private bets: BetBook | null = null;
  private betsClearAt = 0;
  private betsSummaryDue = 0;
  private lastBetsAt = 0;
  private betHelpSaid = new Map<string, number>();

  private betsOn(game: BetGameId) {
    const eco = this.settings.economy;
    return eco.enabled && eco.bets.enabled && !eco.bets.off.includes(game);
  }

  private openBets(game: BetGameId, options: BetOption[], closesAt: number | null) {
    if (!this.betsOn(game)) return;
    this.bets = new BetBook(game, options, { min: this.settings.economy.bets.min, max: this.settings.economy.bets.max }, closesAt);
    this.betsClearAt = 0;
    const eco = this.settings.economy;
    const opts = game === 'race' ? 'o nome do piloto' : options.map((o) => `${o.aliases[0]} (${o.label})`).join(' ou ');
    this.say(`${eco.emoji} Palpites abertos! !palpite ${opts} e o valor. Ex.: !palpite ${options[0]?.aliases[0] ?? 'nome'} 50. Quem acertar divide o bolo.`);
    this.broadcastBets();
  }

  private closeBets() {
    if (!this.bets?.close()) return;
    const eco = this.settings.economy;
    if (this.bets.count) this.say(`${eco.emoji} Palpites fechados: ${this.betsLine()}.`);
    this.betsSummaryDue = 0;
    this.broadcastBets();
  }

  /** winner = id da opção vencedora; null = cancelado/empate/robô venceu (devolve). */
  private settleBets(game: BetGameId, winner: string | null) {
    const b = this.bets;
    if (!b || b.game !== game || b.status === 'settled' || b.status === 'refunded') return;
    b.close();
    const eco = this.settings.economy;
    const res = b.settle(winner);
    const now = Date.now();
    for (const p of res.payouts) this.economy.earn(p.key, p.name, p.won, now);
    if (res.payouts.length) this.saveWalletsNow();
    if (b.count) {
      if (res.refunded) this.say(`${eco.emoji} Palpites devolvidos: ${res.pool.toLocaleString('pt-BR')} ${eco.currency} voltaram para ${b.count === 1 ? 'quem palpitou' : `as ${b.count} pessoas`}.`);
      else if (!res.payouts.length)
        this.say(`${eco.emoji} Deu ${res.winner?.label}! Ninguém acertou o palpite e o bolo de ${res.pool.toLocaleString('pt-BR')} ${eco.currency} sumiu.`, 'warning');
      else
        this.say(
          `${eco.emoji} Deu ${res.winner?.label}! ${res.payouts.length === 1 ? 'Quem acertou levou' : `${res.payouts.length} pessoas dividiram`} ${res.pool.toLocaleString('pt-BR')} ${eco.currency}: ${res.payouts
            .slice(0, 3)
            .map((p) => `${p.name} +${p.won.toLocaleString('pt-BR')}`)
            .join(' · ')}`,
          'success',
        );
    }
    this.betsClearAt = now + 12_000;
    this.broadcastBets();
  }

  /** Servidor desligando: devolve palpites em aberto (o jogo volta, mas o bolo não). */
  refundOpenBets() {
    const b = this.bets;
    if (!b || b.status === 'settled' || b.status === 'refunded') return;
    const res = b.settle(null);
    for (const p of res.payouts) this.economy.earn(p.key, p.name, p.won, Date.now());
    this.bets = null;
    this.saveWalletsNow();
  }

  private betsLine() {
    const b = this.bets;
    if (!b) return '';
    const eco = this.settings.economy;
    const opts = b
      .snapshot(eco.currency, eco.emoji)
      .options.filter((o) => o.pool > 0 || b.game !== 'race')
      .map((o) => `${o.label} ${o.pool.toLocaleString('pt-BR')} (${o.people})`);
    return `${opts.join(' x ')} · bolo ${b.pool.toLocaleString('pt-BR')} ${eco.emoji}`;
  }

  /** Corrida: os pilotos de verdade inscritos até agora. */
  private raceBetOptions(): BetOption[] {
    return (this.race?.results().players ?? []).map((p, i) => ({ id: p.key, label: p.name, aliases: [String(i + 1)] }));
  }

  private handleBetChat(event: ChatEvent) {
    const cmd = parseBetCommand(event.text);
    if (!cmd) return false;
    const key = `${event.platform}:${event.user.id}`;
    const eco = this.settings.economy;
    const now = Date.now();
    const b = this.bets;
    const reply = (text: string) => {
      if (now - (this.betHelpSaid.get(key) ?? 0) < 15_000) return;
      this.betHelpSaid.set(key, now);
      if (this.betHelpSaid.size > 2000) this.betHelpSaid.clear();
      this.say(`@${event.user.displayName} ${text}`);
    };
    if (!eco.enabled) return true;
    if (!b || !b.isOpen) {
      reply(`${eco.emoji} Não tem palpite aberto agora. Eles abrem no Duelo, nos Pênaltis e na Corrida.`);
      return true;
    }
    if (b.game === 'race') b.setOptions(this.raceBetOptions());
    if ('help' in cmd) {
      const opts = b.game === 'race' ? 'o nome do piloto' : b.optionList().map((o) => `${o.aliases[0]} (${o.label})`).join(' ou ');
      reply(`${eco.emoji} !palpite ${opts} e o valor (${eco.bets.min} a ${eco.bets.max}). ${b.count ? `Agora: ${this.betsLine()}` : ''}`);
      return true;
    }
    const wallet = this.economy.get(key)?.c ?? 0;
    const already = b.betOf(key)?.amount ?? 0;
    const amount = cmd.amount === 'all' ? Math.min(wallet, eco.bets.max - already) : cmd.amount;
    const res = b.place(key, event.user.displayName, cmd.option, amount, (n) => this.economy.spend(key, n));
    if (!res.ok) {
      reply(`${eco.emoji} ${res.text}${res.reason === 'funds' ? ` Você tem ${wallet.toLocaleString('pt-BR')} ${eco.currency}.` : ''}`);
      return true;
    }
    this.broadcast({ type: 'toast', text: `${eco.emoji} ${event.user.displayName} colocou ${res.amount.toLocaleString('pt-BR')} em ${res.option.label}`, tone: 'info' });
    this.betsSummaryDue ||= now + 10_000;
    return true;
  }

  private tickBets(now: number) {
    const b = this.bets;
    if (!b) return;
    if (this.betsSummaryDue && now >= this.betsSummaryDue && b.isOpen) {
      this.betsSummaryDue = 0;
      this.queueBotMessage(`${this.settings.economy.emoji} Palpites: ${this.betsLine()}`);
    }
    if (this.betsClearAt && now >= this.betsClearAt) {
      this.bets = null;
      this.betsClearAt = 0;
      this.broadcast({ type: 'bets', state: null });
      return;
    }
    if (b.dirty && now - this.lastBetsAt >= 400) this.broadcastBets();
  }

  private broadcastBets() {
    this.lastBetsAt = Date.now();
    const eco = this.settings.economy;
    this.broadcast({ type: 'bets', state: this.bets ? this.bets.snapshot(eco.currency, eco.emoji) : null });
  }

  // ─── Auditoria ─────────────────────────────────────────────

  /** Quem vai abrir o próximo minigame (vale por 5 s). */
  markAuditSource(src: AuditSource) {
    this.auditSrc = { src, at: Date.now() };
  }

  /** Grava agora (desligamento do servidor). */
  saveAudit(now = Date.now(), force = false) {
    if (!force && !this.audit.dirty) return;
    this.audit.prune(now);
    this.audit.dirty = false;
    this.lastAuditSave = now;
    this.hooks.auditSaved?.(this.audit.toSave(now));
  }

  private tickAudit(now: number) {
    if (now - this.lastAuditTick < 1000) return;
    this.lastAuditTick = now;
    const a = this.audit;
    const test = this.simulator.status.running || undefined;
    const g = this.activeGame();

    // depois de um deploy: continua a sessão do jogo/sorteio que voltou, fecha o que não voltou
    if (!this.auditInit) {
      this.auditInit = true;
      const og = a.openEvent('game');
      if (og && og.game === g) this.auditGame = g;
      else a.closeStale('game', now);
      if (a.isOpen('giveaway') && this.giveaway.isActive) this.auditGiveaway = true;
      else a.closeStale('giveaway', now);
    }

    // minigames: início e fim pelo jogo ativo
    if (g !== this.auditGame) {
      if (this.auditGame) this.endAuditGame(now);
      if (g) {
        const src = this.auditSrc && now - this.auditSrc.at < 5000 ? this.auditSrc.src : 'chat';
        a.begin('game', { kind: 'game', game: g, source: src, test }, now);
      }
      this.auditSrc = null;
      this.auditGame = g;
    }

    // sorteios
    const gv = this.giveaway.isActive;
    if (gv !== this.auditGiveaway) {
      if (gv) a.begin('giveaway', { kind: 'giveaway', detail: this.giveaway.prize, test }, now);
      else {
        const start = a.openEvent('giveaway')?.at ?? now;
        const h = this.settings.giveaway.history[0];
        const done = h && h.at >= start - 1000 ? h : null;
        a.end('giveaway', now, {
          people: done?.entries ?? this.giveaway.entryCount,
          detail: done ? `${done.prize}${done.winners.length ? ` · ganhou ${done.winners.join(', ')}` : ' · sem ganhador'}` : `${this.giveaway.prize || 'Sorteio'} · cancelado`,
        });
      }
      this.auditGiveaway = gv;
    }

    // pescaria e expedição: sessão fecha depois de 20 min sem ninguém jogar
    a.idle('fishing', now, 20 * 60_000);
    a.idle('expedition', now, 20 * 60_000);

    // OBS aberto (1 min de tolerância para recarregar a fonte)
    if (this.overlayCount > 0) {
      if (!a.isOpen('obs')) a.begin('obs', { kind: 'obs' }, now);
      this.auditObsZeroAt = null;
    } else if (a.isOpen('obs')) {
      this.auditObsZeroAt ??= now;
      if (now - this.auditObsZeroAt > 60_000) a.end('obs', now, {}, this.auditObsZeroAt);
    }

    // painel aberto (2 min de tolerância para trocar de aba ou recarregar)
    const panels = [...this.sockets].filter((ws) => this.panels.has(ws) && ws.readyState === 1).length;
    if (panels > 0) {
      if (!a.isOpen('panel')) a.begin('panel', { kind: 'panel' }, now);
      this.auditPanelZeroAt = null;
    } else if (a.isOpen('panel')) {
      this.auditPanelZeroAt ??= now;
      if (now - this.auditPanelZeroAt > 120_000) a.end('panel', now, {}, this.auditPanelZeroAt);
    }

    // live (só canais com plataforma conectada)
    const live = this.auditLiveTracked() && this.isLive();
    if (live && !a.isOpen('live')) a.begin('live', { kind: 'live' }, now);
    else if (!live && a.isOpen('live')) a.end('live', now);

    if (a.dirty && now - this.lastAuditSave >= 30_000) this.saveAudit(now);
  }

  private endAuditGame(now: number) {
    const open = this.audit.openEvent('game');
    if (!open) return;
    const patch: Partial<AuditEvent> = {};
    // boss: o histórico tem o resultado e quem participou
    const rec = this.history[0];
    if (open.game === 'boss' && rec && rec.at >= open.at) {
      const result = { victory: 'derrotado', escaped: 'escapou', stopped: 'encerrado antes do fim' }[rec.result] ?? rec.result;
      patch.detail = `${rec.name} ${result}${rec.top ? ` · mais dano: ${rec.top}` : ''}`;
      patch.people = Math.max(open.people ?? 0, rec.participants);
    }
    this.audit.end('game', now, patch);
  }

  private checkAutoSpawn() {
    // com o Modo Loop ligado, o boss entra no rodízio em vez de vir sozinho
    if (!this.can('boss') || this.settings.loop.enabled) return;
    const signal = this.spawner.tick({
      running: this.activeGame() !== null,
      activeChatters: this.activity.count(),
      live: this.isLive(),
    });
    if (!signal) return;
    const skin = this.spawner.skin;
    if (signal.type === 'warn') {
      this.say(incomingAnnouncement(skin === 'random' ? null : BOSS_SKINS[skin].name));
      this.broadcast({
        type: 'incoming',
        at: signal.at,
        serverNow: Date.now(),
      });
    } else if (signal.type === 'postponed') {
      this.broadcast({ type: 'incoming', at: null, serverNow: Date.now() });
    } else {
      this.markAuditSource('auto');
      this.startQuick(skin);
    }
    this.broadcastStatus();
  }

  // ─── Configurações ─────────────────────────────────────────

  getSettings() {
    return this.settings;
  }

  updateSettings(patch: unknown) {
    this.settings = mergeSettings(this.settings, patch);
    this.spawner.configure(this.settings.autoSpawn);
    if (patch && typeof patch === 'object' && 'loop' in patch) {
      const lp = (patch as { loop?: Record<string, unknown> }).loop ?? {};
      // mudou o ritmo: agenda de novo com o valor novo
      if (['mode', 'intervalMin', 'gapSec', 'games', 'order'].some((k) => k in lp)) this.loop.clearSchedule();
      this.loop.dirty = true;
    }
    if (patch && typeof patch === 'object' && 'economy' in patch) this.broadcast({ type: 'avatars', list: this.avatarList() });
    if (patch && typeof patch === 'object' && 'avatars' in patch) {
      if (!this.settings.avatars.enabled) this.avatars.clear();
      // ligou ou mudou quem aparece: busca quem está no chat já
      this.chattersAt = 0;
      if (!this.settings.avatars.lurkers || this.settings.avatars.who !== 'all') this.avatars.syncChatters([], 'twitch', this.settings.avatars, Date.now());
      this.broadcast({ type: 'avatars', list: this.avatarList() });
    }
    if (patch && typeof patch === 'object' && 'expedition' in patch) {
      this.expReal.config = this.settings.expedition;
      if (this.expSim) this.expSim.config = this.settings.expedition;
      this.chattersAt = 0;
      this.broadcastExpedition();
    }
    if (patch && typeof patch === 'object' && 'fishing' in patch) {
      // posição, fundo e ranking mudam na hora no OBS
      this.fishing.config = this.fishingCfg();
      this.fishing.dirty = true;
    }
    this.broadcast({ type: 'settings', settings: this.settings });
    this.broadcastStatus();
    this.onSettingsChange?.(this.settings);
    return this.settings;
  }

  /** OBS (overlays) conectados agora. */
  /** Painéis do streamer abertos agora (prévias contam como painel). */
  get panelCount() {
    return [...this.sockets].filter((ws) => this.panels.has(ws) && ws.readyState === 1).length;
  }

  get overlayCount() {
    return [...this.sockets].filter((ws) => !this.panels.has(ws) && ws.readyState === 1).length;
  }

  // ─── Estado salvo (troca de servidor no deploy) ────────────

  /** Tem algo rolando que vale guardar (jogo, desafio ou sorteio). Chat simulado não conta. */
  persistable() {
    if (this.demo || this.simulator.status.running) return false;
    return Boolean(this.activeGame() || this.giveaway.isActive);
  }

  /** Foto do que está rolando na sala, em JSON, para outra instância do servidor continuar. */
  dumpLive(): LiveRoomDump {
    const games: LiveRoomDump['games'] = {};
    for (const k of LIVE_GAMES) {
      const g = this[k];
      if (g) games[k] = dumpState(g);
    }
    const fields: Record<string, unknown> = {};
    for (const k of LIVE_FIELDS) fields[k] = encodeValue(this[k], k);
    return {
      v: 1,
      games,
      challenge: dumpState(this.challenge),
      giveaway: dumpState(this.giveaway),
      loop: dumpState(this.loop),
      activity: dumpState(this.activity),
      fields,
    };
  }

  /** Continua o que a outra instância estava fazendo. `shift` empurra os cronômetros pelo tempo da troca. */
  restoreLive(d: LiveRoomDump, shift = 0) {
    if (d?.v !== 1) return false;
    const make: { [K in LiveGameKey]: () => NonNullable<Room[K]> } = {
      game: () => new BossGame(this.lastConfig),
      race: () => new RaceGame(this.settings.race),
      duel: () => new DuelGame(this.settings.duel),
      royale: () => new RoyaleGame(this.settings.royale),
      kite: () => new KiteGame(this.settings.kite),
      defense: () => new DefenseGame(this.settings.defense),
      termo: () => new TermoGame(this.settings.termo, this.termoSave?.get() ?? null, (s) => this.termoSave?.set(s)),
      penalty: () => new PenaltyGame(this.settings.penalty),
    };
    for (const k of LIVE_GAMES) {
      const data = d.games[k];
      (this as Record<LiveGameKey, unknown>)[k] = data ? loadState(make[k](), data, shift) : null;
    }
    loadState(this.challenge, d.challenge, shift);
    loadState(this.giveaway, d.giveaway, shift);
    loadState(this.loop, d.loop, shift);
    loadState(this.activity, d.activity, shift);
    for (const k of LIVE_FIELDS) if (k in d.fields) (this as Record<string, unknown>)[k] = decodeValue(d.fields[k], shift);
    // tudo vai de novo para o OBS e o painel
    this.lastSnapshot = null;
    for (const g of [this.game, this.race, this.duel, this.royale, this.kite, this.defense, this.termo, this.penalty, this.challenge, this.giveaway, this.loop])
      if (g && 'dirty' in g) (g as { dirty: boolean }).dirty = true;
    if (this.game) this.broadcastSnapshot();
    for (const ws of this.sockets) if (ws.readyState === 1) this.sendState(ws);
    this.broadcastStatus();
    return true;
  }

  status(): RoomStatus {
    return {
      activeChatters: this.activity.count(),
      autoHp: this.autoHp(),
      nextAutoAt: this.settings.loop.enabled ? null : this.spawner.nextAt,
      live: this.isLive(),
      overlays: [...this.sockets].filter((ws) => !this.panels.has(ws) && ws.readyState === 1).length,
      game: this.activeGame(),
      simulating: this.simulator.status.running,
      watermark: !this.demo && this.access().tier === 'gratis',
      serverNow: Date.now(),
    };
  }

  /** Configuração da pescaria valendo agora: maldições só no plano Completo. */
  fishingCfg() {
    const cfg = this.settings.fishing;
    return cfg.curses.enabled && !this.can('curses') ? { ...cfg, curses: { ...cfg.curses, enabled: false } } : cfg;
  }

  testSound() {
    this.broadcast({ type: 'sfx-test' });
  }

  private obsTests = new Map<string, { replies: ObsTestReply[]; expected: number; done: () => void }>();

  /** Manda o aviso de teste para as fontes do OBS e espera as respostas (até 3 s). */
  testObs(): Promise<ObsTestResult> {
    const targets = [...this.sockets].filter((ws) => !this.panels.has(ws) && ws.readyState === 1);
    const id = Math.random().toString(36).slice(2, 10);
    const replies: ObsTestReply[] = [];
    if (!targets.length) return Promise.resolve({ sources: 0, replies });
    return new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        this.obsTests.delete(id);
        resolve({ sources: targets.length, replies });
      };
      const timer = setTimeout(finish, 3000);
      this.obsTests.set(id, {
        replies,
        expected: targets.length,
        done: finish,
      });
      for (const ws of targets) this.send(ws, { type: 'obs-test', id });
    });
  }

  private onClientMessage(raw: unknown) {
    let msg: {
      type?: string;
      id?: string;
      obs?: unknown;
      width?: unknown;
      height?: unknown;
      active?: unknown;
    };
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (msg.type !== 'obs-pong' || typeof msg.id !== 'string') return;
    const t = this.obsTests.get(msg.id);
    if (!t) return;
    const n = (v: unknown) => Math.max(0, Math.min(10_000, Math.round(Number(v)) || 0));
    t.replies.push({
      obs: msg.obs === true,
      width: n(msg.width),
      height: n(msg.height),
      active: typeof msg.active === 'boolean' ? msg.active : null,
    });
    if (t.replies.length >= t.expected) t.done();
  }

  // ─── Conexões ──────────────────────────────────────────────

  /** kind "panel" = painel do streamer (não conta como OBS conectado). */
  attach(ws: WebSocket, kind: 'overlay' | 'panel' = 'overlay') {
    this.sockets.add(ws);
    if (kind === 'panel') this.panels.add(ws);
    else setTimeout(() => this.broadcastStatus(), 50);
    this.send(ws, {
      type: 'hello',
      channel: { name: this.name, demo: this.demo },
    });
    this.sendState(ws);
    if (kind === 'overlay') ws.on('message', (raw) => this.onClientMessage(raw));
    ws.on('close', () => {
      this.sockets.delete(ws);
      if (!this.panels.has(ws)) this.broadcastStatus();
    });
  }

  /** Tudo o que a tela precisa para desenhar o momento atual. */
  private sendState(ws: WebSocket) {
    this.send(ws, { type: 'settings', settings: this.settings });
    this.send(ws, { type: 'room', status: this.status() });
    const state = this.currentSnapshot();
    if (state) this.send(ws, { type: 'boss', state: { ...state, recentHits: [] } });
    const race = this.raceSnapshot();
    if (race) this.send(ws, { type: 'race', state: race });
    const duel = this.duelSnapshot();
    if (duel) this.send(ws, { type: 'duel', state: duel });
    const br = this.royaleSnapshot();
    if (br) this.send(ws, { type: 'royale', state: br });
    const kite = this.kiteSnapshot();
    if (kite) this.send(ws, { type: 'kite', state: kite });
    const chs = this.challengeSnapshot();
    if (chs) this.send(ws, { type: 'challenge', state: chs });
    if (this.settings.avatars.enabled) this.send(ws, { type: 'avatars', list: this.avatarList() });
    const gs = this.giveawaySnapshot();
    if (gs) this.send(ws, { type: 'giveaway', state: gs });
    const tm = this.termoSnapshot();
    if (tm) this.send(ws, { type: 'termo', state: tm });
    const def = this.defenseSnapshot();
    if (def) this.send(ws, { type: 'defense', state: def });
    const pen = this.penaltySnapshot();
    if (pen) this.send(ws, { type: 'penalty', state: pen });
    if (this.settings.fishing.enabled)
      this.send(ws, {
        type: 'fishing',
        state: this.fishing.snapshot(Date.now(), this.fishingPaused),
      });
    this.send(ws, { type: 'loop', state: this.loopSnapshot() });
    if (this.bets) this.send(ws, { type: 'bets', state: this.bets.snapshot(this.settings.economy.currency, this.settings.economy.emoji) });
    if (this.settings.expedition.enabled) this.send(ws, { type: 'expedition', state: this.expeditionSnapshot() });
  }

  currentSnapshot(): BossSnapshot | null {
    if (!this.game) return null;
    if (this.game.dirty) this.broadcastSnapshot();
    return this.lastSnapshot;
  }

  broadcast(msg: ServerMessage) {
    const raw = JSON.stringify(msg);
    for (const ws of this.sockets) if (ws.readyState === 1) ws.send(raw);
  }

  /** Pagamento aprovado/estornado: avisa o painel para recarregar a assinatura. */
  billingChanged() {
    for (const ws of this.sockets) if (this.panels.has(ws)) this.send(ws, { type: 'billing' });
    this.broadcastStatus();
  }

  private broadcastStatus() {
    this.lastStatusAt = Date.now();
    this.broadcast({ type: 'room', status: this.status() });
  }

  private broadcastSnapshot() {
    if (!this.game) return;
    const state = this.game.snapshot();
    this.lastSnapshot = state;
    this.broadcast({ type: 'boss', state });
  }

  private send(ws: WebSocket, msg: ServerMessage) {
    if (ws.readyState === 1) ws.send(JSON.stringify(msg));
  }

  private dispatch(events: BossEvent[]) {
    for (const event of events) {
      if (event.type === 'victory' || event.type === 'escaped' || event.type === 'stopped') {
        this.spawner.fightEnded();
        this.hooks.fightEnded?.();
        this.broadcastStatus();
      }
      if (event.type === 'victory') this.clipVictory();
      if (event.type === 'victory' || event.type === 'escaped' || event.type === 'stopped') {
        this.recordFight(event.type);
        if (event.type !== 'stopped' && this.game) this.gameEnded('boss', this.game.results());
      }
      const text = bossAnnouncement(event, this.lastConfig.name);
      if (!text) continue;
      const tone = event.type === 'victory' ? 'success' : event.type === 'escaped' ? 'warning' : 'info';
      this.say(text, tone);
    }
  }

  private recordFight(result: FightRecord['result']) {
    if (!this.game) return;
    const snap = this.game.snapshot();
    this.lastSnapshot = { ...snap, recentHits: [] };
    const rec: FightRecord = {
      at: Date.now(),
      skin: this.lastConfig.skin,
      name: this.lastConfig.name,
      result,
      durationMs: snap.startedAt ? Date.now() - snap.startedAt : 0,
      participants: snap.participants,
      totalHits: snap.totalHits,
      maxHp: snap.maxHp,
      finalBlow: snap.finalBlow,
      top: snap.leaderboard[0]?.name ?? null,
    };
    this.history = [rec, ...this.history].slice(0, 30);
    this.hooks.historySaved?.(this.history);
    this.broadcast({ type: 'boss', state: snap });
  }

  /** Mensagem do bot: vai para o chat (se conectado) e para o log do painel. */
  private say(text: string, tone: 'info' | 'success' | 'warning' = 'info') {
    this.broadcast({ type: 'toast', text, tone });
    this.queueBotMessage(text);
  }

  /** Fila do bot com intervalo mínimo para não tomar rate limit nem poluir o chat. */
  private queueBotMessage(text: string) {
    if (!this.sendChat || !this.settings.bot.speak) return;
    this.botQueue.push(text);
    if (this.botQueue.length > 4) this.botQueue.splice(0, this.botQueue.length - 4);
    void this.drainBotQueue();
  }

  private async drainBotQueue() {
    if (this.botBusy || !this.sendChat) return;
    this.botBusy = true;
    while (this.botQueue.length && this.sendChat) {
      const text = this.botQueue.shift()!;
      try {
        await this.sendChat(text);
      } catch (err) {
        console.warn(`[bot] falha ao enviar no canal ${this.name}:`, (err as Error).message);
      }
      await new Promise((r) => setTimeout(r, BOT_MIN_INTERVAL_MS));
    }
    this.botBusy = false;
  }
}

function pickOther(current: BossSkinId) {
  const options = BOSS_SKIN_IDS.filter((id) => id !== current);
  return options[Math.floor(Math.random() * options.length)];
}

export class RoomManager {
  private byKey = new Map<string, Room>();
  private byChannel = new Map<string, Room>();
  private loop: NodeJS.Timeout;

  constructor() {
    this.loop = setInterval(() => {
      for (const room of this.byKey.values()) room.tick();
    }, 100);
  }

  ensure(key: string, channelId: string, name: string, demo = false, settings?: RoomSettings) {
    let room = this.byChannel.get(channelId);
    if (room && room.key !== key) {
      // chave do overlay foi regenerada
      this.byKey.delete(room.key);
      room.key = key;
      for (const ws of room.sockets) ws.close(4001, 'overlay key changed');
    }
    if (!room) {
      room = new Room(key, channelId, name, demo, settings);
      this.byChannel.set(channelId, room);
    }
    room.name = name;
    this.byKey.set(key, room);
    return room;
  }

  byOverlayKey(key: string) {
    return this.byKey.get(key) ?? null;
  }

  byChannelId(channelId: string) {
    return this.byChannel.get(channelId) ?? null;
  }

  all() {
    return [...this.byChannel.values()];
  }

  dispose() {
    clearInterval(this.loop);
  }
}
