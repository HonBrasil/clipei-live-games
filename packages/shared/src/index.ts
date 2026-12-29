// ─────────────────────────────────────────────────────────────
//  Clipei Live Games — tipos compartilhados entre servidor e front
// ─────────────────────────────────────────────────────────────

/** Plataformas de onde chegam mensagens de chat. */
export type Platform = 'twitch' | 'kick' | 'youtube' | 'simulator';

/** Quem mandou a mensagem, já normalizado para todas as plataformas. */
export interface ChatUser {
  id: string;
  login: string;
  displayName: string;
  color?: string;
  isSub: boolean;
  isMod: boolean;
  isVip: boolean;
  isBroadcaster: boolean;
}

/**
 * Evento único de chat. Cada adaptador (Twitch, Kick, YouTube) converte a
 * mensagem original para este formato — os jogos nunca sabem de onde veio.
 */
export interface ChatEvent {
  id: string;
  platform: Platform;
  /** ID do canal do streamer na plataforma de origem. */
  channelId: string;
  user: ChatUser;
  text: string;
  ts: number;
}

export interface ParsedCommand {
  name: string;
  args: string[];
}

/** Extrai `!comando arg1 arg2` de uma mensagem. Retorna null se não for comando. */
export function parseCommand(text: string, prefix = '!'): ParsedCommand | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith(prefix)) return null;
  const parts = trimmed.slice(prefix.length).split(/\s+/).filter(Boolean);
  const name = parts.shift()?.toLowerCase();
  if (!name) return null;
  // remove acentos para aceitar "!atáque", "!ataque" etc.
  const normalized = name.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return { name: normalized, args: parts };
}

// ─── Boss coletivo ──────────────────────────────────────────

export type BossStatus = 'idle' | 'running' | 'victory' | 'escaped';
export type BossPhase = 1 | 2 | 3;

/** Catálogo de bosses que o streamer pode escolher (o visual fica no front). */
export const BOSS_SKINS = {
  glitchador: {
    name: 'Glitchador',
    title: 'O Ciclope Glitch',
    emoji: '👁️',
    intro: 'saiu de um bug no servidor',
  },
  gosmao: {
    name: 'Gosmão',
    title: 'O Rei Slime',
    emoji: '🟢',
    intro: 'escorregou para dentro da live',
  },
  brasa: {
    name: 'Brasa',
    title: 'O Dragão Ancião',
    emoji: '🐉',
    intro: 'desceu da montanha cuspindo fogo',
  },
  ossudo: {
    name: 'Rei Ossudo',
    title: 'O Monarca Esqueleto',
    emoji: '💀',
    intro: 'levantou da cripta',
  },
  mechaz: {
    name: 'Mecha-Z',
    title: 'O Robô de Guerra',
    emoji: '🤖',
    intro: 'foi ativado em modo de combate',
  },
} as const;

export type BossSkinId = keyof typeof BOSS_SKINS;
export const BOSS_SKIN_IDS = Object.keys(BOSS_SKINS) as BossSkinId[];

export function isBossSkin(v: unknown): v is BossSkinId {
  return typeof v === 'string' && v in BOSS_SKINS;
}

export interface BossConfig {
  /** Visual do boss (personagem). */
  skin: BossSkinId;
  name: string;
  maxHp: number;
  /** Tempo limite em segundos. 0 = sem limite. */
  durationSec: number;
  /** Intervalo mínimo entre ataques de um mesmo espectador. */
  cooldownMs: number;
}

export const BOSS_PRESETS = {
  facil: { label: 'Fácil', maxHp: 2_000, hint: 'até 30 pessoas no chat' },
  medio: { label: 'Médio', maxHp: 10_000, hint: '30 a 150 pessoas' },
  epico: { label: 'Épico', maxHp: 50_000, hint: '150 a 800 pessoas' },
  lendario: { label: 'Lendário', maxHp: 200_000, hint: '800+ pessoas' },
} as const;

export type BossPresetKey = keyof typeof BOSS_PRESETS;

export interface BossHit {
  /** Chave estável do espectador (plataforma:id) — vira o mini-herói na arena. */
  id: string;
  name: string;
  color?: string;
  platform: Platform;
  damage: number;
  crit: boolean;
  ult: boolean;
  /** Golpe vindo de apoio (bits, sub, presente, pontos, raid). */
  special?: SupportKind;
  /** Texto curto do apoio, ex.: "500 bits", "5 subs de presente". */
  label?: string;
  /** Quantidade (bits, subs presenteados, espectadores do raid) para dimensionar o efeito. */
  amount?: number;
}

// ─── Apoios (bits, subs, pontos de canal, raid) ─────────────

export type SupportKind = 'bits' | 'sub' | 'gift' | 'points' | 'raid';

/** Evento de apoio já normalizado (Twitch hoje; Kick/YouTube depois). */
export interface SupportEvent {
  kind: SupportKind;
  platform: Platform;
  user: { id: string; name: string; color?: string } | null; // null = anônimo
  /** bits, meses de sub, quantidade de presentes ou espectadores do raid */
  amount: number;
  /** resgate de pontos: para confirmar ou reembolsar */
  redemptionId?: string;
  /** resgate de pontos: qual recompensa foi resgatada */
  rewardId?: string;
  /** moeda do apoio tipo "bits": Bits (Twitch) ou Kicks (Kick) */
  unit?: 'bits' | 'kicks';
  /** como mostrar o apoio no chat, ex.: "Super Chat de R$ 10,00" (YouTube) */
  label?: string;
}

export interface SupportSettings {
  bits: { enabled: boolean; damagePerBit: number };
  subs: { enabled: boolean; damagePerSub: number };
  points: { enabled: boolean; cost: number; damage: number };
  raid: { enabled: boolean; damagePerViewer: number };
}

// ─── Apoios por minigame (tudo editável pelo streamer) ───────

export type SupportGameId = 'race' | 'duel' | 'royale' | 'kite' | 'penalty' | 'fishing' | 'defense' | 'termo' | 'challenge';
export const SUPPORT_GAME_IDS: SupportGameId[] = ['race', 'duel', 'royale', 'kite', 'penalty', 'fishing', 'defense', 'termo', 'challenge'];
/** Presentes (gift) seguem a regra de sub. */
export type SupportRuleKind = 'bits' | 'sub' | 'points' | 'raid';
export const SUPPORT_RULE_KINDS: SupportRuleKind[] = ['bits', 'sub', 'points', 'raid'];

export interface SupportParamDef {
  key: string;
  /** texto antes do campo, ex.: "Foguete de" */
  label: string;
  /** texto depois do campo, ex.: "s a cada 100 bits" */
  suffix?: string;
  min: number;
  max: number;
  step: number;
  def: number;
  /** lista fechada (vira um seletor) */
  options?: { value: number; label: string }[];
}

export interface SupportKindDef {
  /** o que acontece, curto: "Foguete", "Colete nível 3" */
  effect: string;
  detail: string;
  params: SupportParamDef[];
}

/** Bits e raids podem ter mínimo (a partir de X bits / X pessoas). */
export const SUPPORT_MIN: Partial<Record<SupportRuleKind, { label: string; suffix: string; max: number; step: number }>> = {
  bits: { label: 'A partir de', suffix: 'bits', max: 100_000, step: 50 },
  raid: {
    label: 'A partir de',
    suffix: 'pessoas no raid',
    max: 10_000,
    step: 1,
  },
};

/** O que cada apoio faz em cada jogo, e o que o streamer pode ajustar. Sem entrada = não tem efeito naquele jogo. */
export const GAME_SUPPORT: Record<SupportGameId, Partial<Record<SupportRuleKind, SupportKindDef>>> = {
  race: {
    bits: {
      effect: 'Foguete',
      detail: 'Quem apoiou dispara na pista. Se não estiver correndo, joga uma casca de banana no líder.',
      params: [
        {
          key: 'secPer100',
          label: 'Foguete de',
          suffix: 's a cada 100 bits',
          min: 0.25,
          max: 5,
          step: 0.25,
          def: 0.75,
        },
        {
          key: 'maxSec',
          label: 'No máximo',
          suffix: 's de foguete',
          min: 1,
          max: 15,
          step: 0.5,
          def: 6,
        },
      ],
    },
    sub: {
      effect: 'Foguete + escudo',
      detail: 'Sub ou presente: foguete e escudo para quem apoiou (presentes somam tempo de foguete).',
      params: [
        {
          key: 'rocketSec',
          label: 'Foguete de',
          suffix: 's',
          min: 1,
          max: 10,
          step: 0.5,
          def: 3.5,
        },
      ],
    },
    points: {
      effect: 'Escudo',
      detail: 'Protege da próxima casca de banana ou óleo.',
      params: [],
    },
    raid: {
      effect: 'Vento a favor',
      detail: 'Todo mundo acelera junto.',
      params: [
        {
          key: 'sec',
          label: 'Vento de',
          suffix: 's',
          min: 1,
          max: 10,
          step: 0.5,
          def: 2.5,
        },
      ],
    },
  },
  duel: {
    bits: {
      effect: 'Colete',
      detail: 'O duelista aguenta 1 tiro.',
      params: [],
    },
    sub: {
      effect: 'Revólver dourado',
      detail: 'O primeiro tiro do duelista não erra.',
      params: [],
    },
    points: {
      effect: 'Mira',
      detail: 'Mais chance de acertar.',
      params: [
        {
          key: 'aimPct',
          label: 'Mira de +',
          suffix: '% de acerto',
          min: 5,
          max: 40,
          step: 5,
          def: 15,
        },
      ],
    },
  },
  royale: {
    bits: {
      effect: 'Colete',
      detail: 'Escudo para quem apoiou.',
      params: [
        {
          key: 'shield',
          label: 'Colete de',
          suffix: '% de escudo',
          min: 25,
          max: 100,
          step: 25,
          def: 100,
        },
      ],
    },
    sub: {
      effect: 'Caixa de suprimentos',
      detail: 'Cai do lado de quem apoiou: arma lendária, colete e curativo.',
      params: [],
    },
    points: {
      effect: 'Curativo extra',
      detail: 'Usado com !curar.',
      params: [
        {
          key: 'maxBandages',
          label: 'Até',
          suffix: 'curativos por pessoa',
          min: 1,
          max: 6,
          step: 1,
          def: 3,
        },
      ],
    },
    raid: {
      effect: 'Bombardeio',
      detail: 'Explosões aleatórias dentro da zona.',
      params: [
        {
          key: 'bombs',
          label: '',
          suffix: 'bombas',
          min: 2,
          max: 20,
          step: 1,
          def: 8,
        },
        {
          key: 'damage',
          label: 'de',
          suffix: 'de dano cada',
          min: 10,
          max: 100,
          step: 5,
          def: 35,
        },
      ],
    },
  },
  fishing: {
    bits: {
      effect: 'Isca rara',
      detail: 'Os próximos lançamentos de quem apoiou têm mais chance de peixe raro, épico e lendário.',
      params: [
        {
          key: 'casts',
          label: 'Vale para',
          suffix: 'lançamentos',
          min: 1,
          max: 10,
          step: 1,
          def: 3,
        },
      ],
    },
    sub: {
      effect: 'Vara de ouro',
      detail: 'Chance em dobro de peixe raro para quem apoiou, por um tempo.',
      params: [
        {
          key: 'minutes',
          label: 'Por',
          suffix: 'minutos',
          min: 5,
          max: 120,
          step: 5,
          def: 30,
        },
      ],
    },
    points: {
      effect: 'Lançamento na hora',
      detail: 'Pula a espera e lança a linha na mesma hora, com chance maior de peixe raro.',
      params: [],
    },
    raid: {
      effect: 'Cardume',
      detail: 'Todo mundo pesca com chance de peixe raro e pontos em dobro, e a espera cai pela metade.',
      params: [
        {
          key: 'seconds',
          label: 'Por',
          suffix: 'segundos',
          min: 30,
          max: 600,
          step: 30,
          def: 120,
        },
      ],
    },
  },
  penalty: {
    bits: {
      effect: 'Chute colocado',
      detail: 'No próximo pênalti do time de quem apoiou, o goleiro tem menos chance de defender.',
      params: [
        {
          key: 'reducePct',
          label: 'Defesa',
          suffix: '% mais difícil',
          min: 20,
          max: 100,
          step: 10,
          def: 60,
        },
      ],
    },
    sub: {
      effect: 'Paredão',
      detail: 'Na próxima defesa do time de quem apoiou, o goleiro também alcança o canto ao lado do pulo.',
      params: [
        {
          key: 'reachPct',
          label: 'Chance de pegar o canto ao lado:',
          suffix: '%',
          min: 10,
          max: 80,
          step: 5,
          def: 35,
        },
      ],
    },
    points: {
      effect: 'Voto de capitão',
      detail: 'O voto de quem resgatou vale mais na próxima decisão do time.',
      params: [
        {
          key: 'weight',
          label: 'Vale',
          suffix: 'votos',
          min: 2,
          max: 10,
          step: 1,
          def: 3,
        },
      ],
    },
    raid: {
      effect: 'Pressão da torcida',
      detail: 'O time que está perdendo (ou um dos dois, se estiver empatado) ganha um chute colocado.',
      params: [],
    },
  },
  kite: {
    bits: {
      effect: 'Linha melhor',
      detail: 'Mais força no relo.',
      params: [
        {
          key: 'line',
          label: 'Vira',
          min: 1,
          max: 3,
          step: 1,
          def: 2,
          options: [
            { value: 1, label: 'Linha Neon' },
            { value: 2, label: 'Linha Diamante' },
            { value: 3, label: 'Linha Dourada' },
          ],
        },
      ],
    },
    sub: {
      effect: 'Raia Dourada',
      detail: 'Pipa maior e brilhante com Linha Dourada.',
      params: [
        {
          key: 'rabiolas',
          label: 'Mais',
          suffix: 'rabiola(s)',
          min: 0,
          max: 3,
          step: 1,
          def: 1,
        },
      ],
    },
    points: {
      effect: 'Rabiola extra',
      detail: 'Um escudo a mais contra corte.',
      params: [
        {
          key: 'maxRabiolas',
          label: 'Até',
          suffix: 'rabiolas por pipa',
          min: 1,
          max: 5,
          step: 1,
          def: 3,
        },
      ],
    },
    raid: {
      effect: 'Ventania e chuva de pipas',
      detail: 'Embaralha o céu e solta pipas para o chat aparar.',
      params: [
        {
          key: 'kites',
          label: '',
          suffix: 'pipas na chuva',
          min: 0,
          max: 15,
          step: 1,
          def: 6,
        },
        {
          key: 'gustSec',
          label: 'Ventania de',
          suffix: 's',
          min: 2,
          max: 15,
          step: 1,
          def: 6,
        },
      ],
    },
  },
  challenge: {
    bits: {
      effect: 'Voto turbinado',
      detail: 'Durante a votação, o voto de quem mandou bits vale mais.',
      params: [
        {
          key: 'votes',
          label: 'Vale',
          suffix: 'votos',
          min: 2,
          max: 20,
          step: 1,
          def: 3,
        },
      ],
    },
    sub: {
      effect: 'Pode sugerir desafio',
      detail: 'Quem deu sub pode sugerir um desafio com !sugerir. Você aprova no painel antes de entrar na lista.',
      params: [],
    },
    points: {
      effect: 'Voto turbinado',
      detail: 'Durante a votação, o voto de quem resgatou vale mais.',
      params: [
        {
          key: 'votes',
          label: 'Vale',
          suffix: 'votos',
          min: 2,
          max: 20,
          step: 1,
          def: 2,
        },
      ],
    },
    raid: {
      effect: 'Mais tempo no desafio',
      detail: 'O desafio que está valendo ganha mais minutos.',
      params: [
        {
          key: 'minutes',
          label: 'Mais',
          suffix: 'min',
          min: 1,
          max: 30,
          step: 1,
          def: 2,
        },
      ],
    },
  },
  termo: {
    bits: {
      effect: 'Dica',
      detail: 'Revela uma letra da palavra, no lugar certo.',
      params: [],
    },
    sub: {
      effect: 'Chute sem espera',
      detail: 'Quem deu sub chuta sem esperar entre um chute e outro, por um tempo.',
      params: [
        {
          key: 'minutes',
          label: 'Por',
          suffix: 'min',
          min: 1,
          max: 60,
          step: 1,
          def: 10,
        },
      ],
    },
    points: {
      effect: 'Dica',
      detail: 'Revela uma letra da palavra, no lugar certo.',
      params: [],
    },
    raid: {
      effect: 'Mais tempo e dica',
      detail: 'A rodada ganha mais tempo e uma letra é revelada.',
      params: [
        {
          key: 'seconds',
          label: 'Mais',
          suffix: 's',
          min: 15,
          max: 300,
          step: 15,
          def: 60,
        },
      ],
    },
  },
  defense: {
    bits: {
      effect: 'Meteoro',
      detail: 'Cai no meio do maior grupo de monstros.',
      params: [
        {
          key: 'power',
          label: 'Dano de',
          suffix: 'por bit',
          min: 1,
          max: 20,
          step: 1,
          def: 3,
        },
      ],
    },
    sub: {
      effect: 'Herói na base',
      detail: 'Um herói com o nome de quem deu sub defende a base, alcançando o mapa todo.',
      params: [
        {
          key: 'seconds',
          label: 'Por',
          suffix: 's',
          min: 10,
          max: 120,
          step: 5,
          def: 30,
        },
      ],
    },
    points: {
      effect: 'Torre nível acima',
      detail: 'A torre de quem resgatou sobe de nível (mais dano). Quem ainda não tem torre ganha uma.',
      params: [
        {
          key: 'maxLevel',
          label: 'Até o nível',
          min: 2,
          max: 5,
          step: 1,
          def: 3,
        },
      ],
    },
    raid: {
      effect: 'Onda de aliados',
      detail: 'Soldados saem da base e atropelam os monstros pelo caminho.',
      params: [
        {
          key: 'dmg',
          label: 'Cada aliado causa',
          suffix: 'de dano',
          min: 20,
          max: 500,
          step: 10,
          def: 80,
        },
      ],
    },
  },
};

export interface SupportRule {
  enabled: boolean;
  /** mínimo de bits / pessoas no raid (1 = qualquer valor) */
  min: number;
  p: Record<string, number>;
}
export type GameSupportConfig = Record<SupportRuleKind, SupportRule>;

export function defaultGameSupport(game: SupportGameId): GameSupportConfig {
  const out = {} as GameSupportConfig;
  for (const kind of SUPPORT_RULE_KINDS) {
    const def = GAME_SUPPORT[game][kind];
    out[kind] = {
      enabled: !!def,
      min: 1,
      p: Object.fromEntries((def?.params ?? []).map((x) => [x.key, x.def])),
    };
  }
  return out;
}

/** Mescla e valida (limites de cada campo). */
export function normalizeGameSupport(game: SupportGameId, base: Partial<GameSupportConfig> | undefined, patch?: unknown): GameSupportConfig {
  const out = defaultGameSupport(game);
  const pt = (patch ?? {}) as Partial<Record<SupportRuleKind, Partial<SupportRule>>>;
  for (const kind of SUPPORT_RULE_KINDS) {
    const def = GAME_SUPPORT[game][kind];
    const b = base?.[kind];
    const q = pt[kind];
    if (!def) {
      out[kind].enabled = false;
      continue;
    }
    const en = q?.enabled ?? b?.enabled;
    if (typeof en === 'boolean') out[kind].enabled = en;
    const lim = SUPPORT_MIN[kind];
    const mn = Number(q?.min ?? b?.min ?? 1);
    out[kind].min = lim && Number.isFinite(mn) ? Math.min(lim.max, Math.max(1, Math.round(mn))) : 1;
    for (const d of def.params) {
      const v = Number(q?.p?.[d.key] ?? b?.p?.[d.key] ?? d.def);
      const ok = Number.isFinite(v) ? Math.min(d.max, Math.max(d.min, Math.round(v / d.step) * d.step)) : d.def;
      out[kind].p[d.key] = d.options && !d.options.some((o) => o.value === ok) ? d.def : Math.round(ok * 1000) / 1000;
    }
  }
  return out;
}

/** Regra do apoio no jogo (presente usa a de sub). null = desligado ou abaixo do mínimo. */
export function supportRule(cfg: GameSupportConfig, e: { kind: SupportKind; amount: number }): SupportRule | null {
  const kind: SupportRuleKind = e.kind === 'gift' ? 'sub' : e.kind;
  const r = cfg[kind];
  if (!r?.enabled) return null;
  if ((kind === 'bits' || kind === 'raid') && e.amount < r.min) return null;
  return r;
}

export interface ClipSettings {
  enabled: boolean;
  /** Posta o link do clip no chat. */
  postInChat: boolean;
}

export interface ClipRecord {
  id: string;
  url: string;
  bossName: string;
  createdAt: number;
}

export interface LeaderboardEntry {
  name: string;
  color?: string;
  platform: Platform;
  damage: number;
  hits: number;
}

export interface BossSnapshot {
  status: BossStatus;
  skin: BossSkinId;
  name: string;
  hp: number;
  maxHp: number;
  phase: BossPhase;
  startedAt: number | null;
  endsAt: number | null;
  participants: number;
  totalHits: number;
  leaderboard: LeaderboardEntry[];
  finalBlow: string | null;
  /** Golpes desde o último snapshot (para animar números de dano). */
  recentHits: BossHit[];
  serverNow: number;
}

// ─── Configurações da sala (por canal) ──────────────────────

export const AUTO_SPAWN_INTERVALS = [15, 30, 60, 120, 180] as const;

export interface AutoSpawnSettings {
  enabled: boolean;
  /** Intervalo entre bosses, em minutos (5 a 720). */
  intervalMin: number;
  skin: BossSkinId | 'random';
  /** Avisa no chat e no overlay 1 minuto antes. */
  warn: boolean;
  /** Só invoca se houver pelo menos este número de pessoas ativas no chat (últimos 10 min). */
  minChatters: number;
}

export type ArenaPosition = 'left' | 'center' | 'right';

/** Como o minigame aparece na tela da live (muda ao vivo no OBS). */
export interface LayoutSettings {
  position: ArenaPosition;
  /** Tamanho da arena em % (100 = metade da largura da tela). */
  size: number;
  /** Barra de vida flutuando acima do boss ou no topo da tela. */
  hpBar: 'boss' | 'top';
  showRanking: boolean;
  /** Círculo discreto no chão sob os personagens. */
  showFloor: boolean;
  /**
   * overlay: fundo transparente por cima do jogo (posição e tamanho ajustáveis).
   * fullscreen: o minigame vira a tela principal, com cenário completo.
   */
  display: 'overlay' | 'fullscreen';
  /** Nomes em cima dos personagens: de todo mundo do chat ou só dos destaques. */
  names: 'all' | 'top';
  /**
   * one: uma URL só (o modo acima vale para ela).
   * two: duas URLs, uma de tela cheia e outra sobreposta, cada uma numa cena do OBS.
   */
  links: 'one' | 'two';
  /** Com dois links: em qual deles cada minigame aparece. */
  route: Record<RouteGameId, LinkRoute>;
}

export type LinkRoute = 'both' | 'overlay' | 'full';
export const ROUTE_GAMES = [
  { id: 'boss', name: 'Boss' },
  { id: 'race', name: 'Corrida' },
  { id: 'duel', name: 'Duelo' },
  { id: 'royale', name: 'Battle Royale' },
  { id: 'kite', name: 'Pipa Combate' },
  { id: 'penalty', name: 'Pênaltis' },
  { id: 'defense', name: 'Defesa da Base' },
  { id: 'termo', name: 'Termo do Chat' },
  { id: 'challenge', name: 'Desafios do Chat' },
  { id: 'giveaway', name: 'Sorteio do Chat' },
  { id: 'fishing', name: 'Pescaria' },
  { id: 'avatars', name: 'Avatares do Chat' },
  { id: 'expedition', name: 'Expedição do Chat' },
] as const;
export type RouteGameId = (typeof ROUTE_GAMES)[number]['id'];

export function normalizeRoute(r: unknown): Record<RouteGameId, LinkRoute> {
  const src = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
  const out = {} as Record<RouteGameId, LinkRoute>;
  for (const g of ROUTE_GAMES) {
    const v = src[g.id];
    out[g.id] = v === 'overlay' || v === 'full' ? v : 'both';
  }
  return out;
}

export const ARENA_SIZE = {
  min: 40,
  max: 130,
  presets: [
    { label: 'P', value: 55 },
    { label: 'M', value: 75 },
    { label: 'G', value: 100 },
  ],
};

export interface RoomSettings {
  /** Volume dos sons do overlay, 0 a 100. */
  volume: number;
  autoSpawn: AutoSpawnSettings;
  layout: LayoutSettings;
  support: SupportSettings;
  clip: ClipSettings;
  /** Bot da Clipei: falar no chat (ele sempre lê o chat para os jogos funcionarem). */
  bot: { speak: boolean };
  /** Última configuração da Corrida (o painel e o !corrida dos mods usam). */
  race: RaceConfig;
  duel: DuelConfig;
  royale: RoyaleConfig;
  kite: KiteConfig;
  penalty: PenaltyConfig;
  defense: DefenseConfig;
  termo: TermoConfig;
  challenge: ChallengeConfig;
  /** Avatares do Chat: quem fala no chat vira um personagem andando na tela. */
  avatars: AvatarsConfig;
  /** Moedas do canal e loja de itens para os avatares. */
  economy: EconomyConfig;
  /** Expedição do Chat: RPG idle numa faixa da tela, com progresso salvo entre lives. */
  expedition: ExpeditionConfig;
  /** Sorteio do Chat: padrões do formulário e histórico. */
  giveaway: GiveawayConfig;
  fishing: FishingConfig;
  /** Modo Loop: os minigames se revezam sozinhos (streamer ausente, live aberta). */
  loop: LoopConfig;
  /** O que bits, subs, pontos e raids fazem em cada minigame (o boss usa `support`). */
  gameSupport: Record<SupportGameId, GameSupportConfig>;
  /** Primeiros passos (configuração guiada). */
  onboarding: OnboardingState;
}

// ─── Avatares do Chat ──────────────────────────────────────

/** Classes de personagem (todos originais, em pixel art gerada pela Clipei). */
export const AVATAR_CLASSES = [
  {
    id: 'aventureiro',
    name: 'Aventureiro',
    emoji: '🧭',
    aliases: ['aventureira', 'heroi', 'heroina'],
  },
  {
    id: 'cavaleiro',
    name: 'Cavaleiro',
    emoji: '🛡️',
    aliases: ['cavaleira', 'guerreiro', 'guerreira'],
  },
  {
    id: 'mago',
    name: 'Mago',
    emoji: '🧙',
    aliases: ['maga', 'bruxo', 'bruxa'],
  },
  { id: 'ninja', name: 'Ninja', emoji: '🥷', aliases: [] },
  { id: 'pirata', name: 'Pirata', emoji: '🏴‍☠️', aliases: [] },
  { id: 'robo', name: 'Robô', emoji: '🤖', aliases: ['robot'] },
  { id: 'alien', name: 'Alien', emoji: '👽', aliases: ['et'] },
  { id: 'esqueleto', name: 'Esqueleto', emoji: '💀', aliases: ['caveira'] },
  { id: 'vampiro', name: 'Vampiro', emoji: '🧛', aliases: ['vampira'] },
  {
    id: 'demonio',
    name: 'Diabinho',
    emoji: '😈',
    aliases: ['diabinha', 'demonio', 'capeta'],
  },
  {
    id: 'gato',
    name: 'Gato',
    emoji: '🐱',
    aliases: ['gata', 'gatinho', 'gatinha'],
  },
  {
    id: 'coelho',
    name: 'Coelho',
    emoji: '🐰',
    aliases: ['coelha', 'coelhinho'],
  },
  { id: 'cogumelo', name: 'Cogumelo', emoji: '🍄', aliases: [] },
  { id: 'slime', name: 'Slime', emoji: '🟢', aliases: ['gosma'] },
  { id: 'fantasma', name: 'Fantasma', emoji: '👻', aliases: [] },
] as const;
export type AvatarClassId = (typeof AVATAR_CLASSES)[number]['id'];

const fold = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
/** "!avatar mago" → 'mago' (aceita acento, plural e alguns apelidos). */
export function findAvatarClass(word: string): AvatarClassId | null {
  const w = fold(word.trim()).replace(/s$/, '');
  if (!w) return null;
  for (const c of AVATAR_CLASSES) if (fold(c.id) === w || fold(c.name) === w || (c.aliases as readonly string[]).some((a) => fold(a) === w)) return c.id;
  return null;
}

/** Bots conhecidos: não viram avatar. */
export const AVATAR_DEFAULT_BLOCKED = ['nightbot', 'streamelements', 'streamlabs', 'moobot', 'fossabot', 'wizebot', 'botrixoficial', 'kicklet', 'sery_bot', 'soundalerts', 'clipeibot'];

export interface AvatarsConfig {
  enabled: boolean;
  /** Tamanho do pixel: 2 = pequeno, 3 = médio, 4 = grande. */
  size: 2 | 3 | 4;
  /** Máximo de avatares na tela ao mesmo tempo. */
  max: number;
  /** Some depois de X minutos sem falar no chat. */
  idleMin: number;
  /** Quem aparece: todo mundo que falar, só subs ou só quem digitar !entrar. */
  who: 'all' | 'subs' | 'join';
  /** Também quem está no chat sem falar (Twitch; a Kick não libera essa lista). */
  lurkers: boolean;
  names: boolean;
  bubbles: boolean;
  /** Mostrar comandos (!atk, !pescar…) no balão. */
  bubbleCommands: boolean;
  /** Coroa dourada para subs. */
  crownSubs: boolean;
  /** Distância da borda de baixo da tela (px em 1080p). */
  bottom: number;
  /** Velocidade de caminhada: 1 lento, 2 normal, 3 rápido. */
  speed: 1 | 2 | 3;
  /** Esconde enquanto um minigame estiver na tela. */
  hideDuringGames: boolean;
  /** !pular, !dançar, !trocar, !avatar <classe>. */
  commands: boolean;
  /** Classes que podem sair no sorteio. */
  classes: AvatarClassId[];
  /** Nomes que nunca viram avatar (bots, por exemplo). */
  blocked: string[];
}

export function normalizeAvatarsConfig(p: Partial<AvatarsConfig> | undefined): AvatarsConfig {
  const n = (v: unknown, min: number, max: number, def: number) => {
    const x = Math.round(Number(v));
    return Number.isFinite(x) ? Math.max(min, Math.min(max, x)) : def;
  };
  const ids = AVATAR_CLASSES.map((c) => c.id) as string[];
  const classes = Array.isArray(p?.classes) ? (p!.classes.filter((c, i, a) => ids.includes(c) && a.indexOf(c) === i) as AvatarClassId[]) : (ids as AvatarClassId[]);
  const blocked = Array.isArray(p?.blocked)
    ? p!.blocked
        .map((b) => String(b).trim().toLowerCase().replace(/^@/, '').slice(0, 40))
        .filter((b, i, a) => b && a.indexOf(b) === i)
        .slice(0, 100)
    : [...AVATAR_DEFAULT_BLOCKED];
  return {
    enabled: p?.enabled === true,
    size: ([2, 3, 4] as const).includes(p?.size as 2) ? (p!.size as 2 | 3 | 4) : 3,
    max: n(p?.max, 5, 100, 40),
    idleMin: n(p?.idleMin, 1, 120, 15),
    who: p?.who === 'subs' || p?.who === 'join' ? p.who : 'all',
    lurkers: p?.lurkers !== false,
    names: p?.names !== false,
    bubbles: p?.bubbles !== false,
    bubbleCommands: p?.bubbleCommands === true,
    crownSubs: p?.crownSubs !== false,
    bottom: n(p?.bottom, 0, 500, 0),
    speed: ([1, 2, 3] as const).includes(p?.speed as 1) ? (p!.speed as 1 | 2 | 3) : 2,
    hideDuringGames: p?.hideDuringGames === true,
    commands: p?.commands !== false,
    classes: classes.length ? classes : (ids as AvatarClassId[]),
    blocked,
  };
}

// ─── Expedição do Chat (RPG idle) ──────────────────────────

/** Classes da Expedição: cada uma ajuda o grupo de um jeito. */
export const EXPEDITION_CLASSES = [
  {
    id: 'guerreiro',
    name: 'Guerreiro',
    emoji: '🛡️',
    perk: '+40% de dano nos chefes',
    aliases: ['guerreira', 'cavaleiro', 'cavaleira', 'tank'],
  },
  {
    id: 'mago',
    name: 'Mago',
    emoji: '🔮',
    perk: '25% de chance de crítico (dano x3)',
    aliases: ['maga', 'bruxo', 'bruxa', 'feiticeiro', 'feiticeira'],
  },
  {
    id: 'arqueiro',
    name: 'Arqueiro',
    emoji: '🏹',
    perk: '+20% de dano sempre',
    aliases: ['arqueira', 'cacador', 'cacadora'],
  },
  {
    id: 'clerigo',
    name: 'Clérigo',
    emoji: '✨',
    perk: '+5% de XP para o grupo todo (até 6 clérigos)',
    aliases: ['clériga', 'clerigo', 'cleriga', 'curandeiro', 'curandeira', 'healer'],
  },
  {
    id: 'ladino',
    name: 'Ladino',
    emoji: '🗡️',
    perk: '+60% de moedas e baús',
    aliases: ['ladina', 'ladrao', 'ladra', 'ninja', 'assassino'],
  },
] as const;
export type ExpeditionClassId = (typeof EXPEDITION_CLASSES)[number]['id'];

/** "!classe maga" → 'mago'. */
export function findExpeditionClass(word: string): ExpeditionClassId | null {
  const w = fold(word.trim()).replace(/s$/, '');
  if (!w) return null;
  for (const c of EXPEDITION_CLASSES) if (fold(c.id) === w || fold(c.name) === w || (c.aliases as readonly string[]).some((a) => fold(a).replace(/s$/, '') === w)) return c.id;
  return null;
}

/** Regiões: mudam a cada 10 andares (o visual fica no overlay). */
export const EXPEDITION_BIOMES = [
  { id: 'floresta', name: 'Floresta', suffix: 'do bosque' },
  { id: 'caverna', name: 'Cavernas', suffix: 'das cavernas' },
  { id: 'deserto', name: 'Deserto', suffix: 'do deserto' },
  { id: 'gelo', name: 'Montanha gelada', suffix: 'de gelo' },
  { id: 'vulcao', name: 'Vulcão', suffix: 'de lava' },
  { id: 'castelo', name: 'Castelo sombrio', suffix: 'sombrio' },
] as const;
export type ExpeditionBiomeId = (typeof EXPEDITION_BIOMES)[number]['id'];

/** Monstros comuns (o visual é pixel art original no overlay). */
export const EXPEDITION_MONSTERS = [
  { id: 'gosma', name: 'Gosminha' },
  { id: 'morcego', name: 'Morcego' },
  { id: 'cogumelo', name: 'Cogumelo bravo' },
  { id: 'lobo', name: 'Lobo' },
  { id: 'esqueleto', name: 'Esqueleto' },
  { id: 'olho', name: 'Olho voador' },
] as const;
export type ExpeditionMonsterId = (typeof EXPEDITION_MONSTERS)[number]['id'];

export const EXPEDITION_FLOORS_PER_BIOME = 10;
export function expeditionBiome(floor: number) {
  return EXPEDITION_BIOMES[Math.floor((Math.max(1, floor) - 1) / EXPEDITION_FLOORS_PER_BIOME) % EXPEDITION_BIOMES.length];
}

export interface ExpeditionConfig {
  enabled: boolean;
  /** Faixa em cima ou embaixo da tela. */
  position: 'bottom' | 'top';
  /** Altura da faixa. */
  size: 'sm' | 'md' | 'lg';
  /** Distância da borda (px em 1080p). */
  offset: number;
  /** Heróis desenhados ao mesmo tempo (os outros contam no grupo igual). */
  maxHeroes: number;
  /** Ritmo de XP. */
  pace: 'slow' | 'normal' | 'fast';
  /** Tempo assistindo que vale XP por pessoa a cada dia (anti-farm). */
  dailyHours: number;
  /** Só avança com a live no ar. */
  onlyLive: boolean;
  /** Ao voltar, o grupo conta o que conquistou enquanto a live estava fora (mais devagar). */
  offline: boolean;
  /** Moedas da loja por monstro derrotado, para cada herói presente (chefe vale 10x). 0 = sem moedas. */
  coinsPerKill: number;
  /** Fúria (dano x2): segundos a cada 100 bits/Kicks. */
  furyPer100Bits: number;
  /** Fúria: segundos por sub ou presente. */
  furyPerSub: number;
  /** O que o bot anuncia no chat. */
  announce: 'all' | 'bosses' | 'off';
  /** Esconde a faixa enquanto um minigame estiver na tela (a expedição continua). */
  hideDuringGames: boolean;
  /** Temporada nova todo mês: andar volta ao 1 e o ranking zera (níveis ficam). */
  seasons: boolean;
}

export function normalizeExpeditionConfig(p: Partial<ExpeditionConfig> | undefined): ExpeditionConfig {
  const n = (v: unknown, min: number, max: number, def: number) => {
    const x = Math.round(Number(v));
    return Number.isFinite(x) ? Math.max(min, Math.min(max, x)) : def;
  };
  return {
    enabled: p?.enabled === true,
    position: p?.position === 'top' ? 'top' : 'bottom',
    size: p?.size === 'sm' || p?.size === 'lg' ? p.size : 'md',
    offset: n(p?.offset, 0, 600, 0),
    maxHeroes: n(p?.maxHeroes, 4, 30, 14),
    pace: p?.pace === 'slow' || p?.pace === 'fast' ? p.pace : 'normal',
    dailyHours: n(p?.dailyHours, 1, 24, 6),
    onlyLive: p?.onlyLive !== false,
    offline: p?.offline !== false,
    coinsPerKill: n(p?.coinsPerKill, 0, 1000, 1),
    furyPer100Bits: n(p?.furyPer100Bits, 0, 3600, 30),
    furyPerSub: n(p?.furyPerSub, 0, 3600, 60),
    announce: p?.announce === 'bosses' || p?.announce === 'off' ? p.announce : 'all',
    hideDuringGames: p?.hideDuringGames !== false,
    seasons: p?.seasons !== false,
  };
}

/** Herói como aparece na faixa. */
export interface ExpeditionHeroView {
  key: string;
  name: string;
  platform: Platform;
  lv: number;
  cls: ExpeditionClassId | null;
  /** falou no chat nos últimos minutos (bônus de dano) */
  active: boolean;
  sub: boolean;
  /** visual dos Avatares do Chat (classe escolhida e variante do !trocar) */
  look: AvatarClassId | null;
  variant: number;
  eq?: AvatarEquip;
}

export type ExpeditionEventKind = 'kill' | 'boss' | 'boss-win' | 'boss-fail' | 'levelup' | 'skill' | 'crit' | 'fury' | 'offline' | 'season' | 'record' | 'join';

export interface ExpeditionEvent {
  id: number;
  kind: ExpeditionEventKind;
  key?: string;
  name?: string;
  /** dano, nível, andares, segundos… */
  value?: number;
  text?: string;
}

export interface ExpeditionEnemy {
  /** muda a cada monstro novo */
  id: number;
  name: string;
  monster: ExpeditionMonsterId | null;
  /** chefe usa o visual dos bosses */
  skin: BossSkinId | null;
  hp: number;
  maxHp: number;
  /** chefe: até quando dá para vencer (ms do servidor) */
  endsAt: number | null;
}

export interface ExpeditionSnapshot {
  enabled: boolean;
  /** avançando agora (live no ar, não pausado) */
  running: boolean;
  /** pausado por um moderador/streamer */
  paused: boolean;
  floor: number;
  /** monstro atual dentro do andar (1..waves) */
  wave: number;
  waves: number;
  biome: ExpeditionBiomeId;
  best: number;
  season: string;
  kills: number;
  enemy: ExpeditionEnemy | null;
  /** depois de perder para um chefe: quando tenta de novo */
  retryAt: number | null;
  heroes: ExpeditionHeroView[];
  /** pessoas no grupo agora (inclusive as que não aparecem na faixa) */
  party: number;
  /** dano por segundo do grupo */
  dps: number;
  fury: { until: number; mult: number } | null;
  events: ExpeditionEvent[];
  top: {
    name: string;
    lv: number;
    cls: ExpeditionClassId | null;
    kills: number;
  }[];
  serverNow: number;
}

export interface ExpeditionHeroRow {
  key: string;
  name: string;
  platform: string;
  lv: number;
  xp: number;
  next: number;
  cls: ExpeditionClassId | null;
  kills: number;
  seasonXp: number;
  lastAt: number;
}

export interface ExpeditionOverview {
  state: ExpeditionSnapshot;
  heroes: ExpeditionHeroRow[];
  totalHeroes: number;
  hall: { season: string; best: number; kills: number; mvp: string | null }[];
}

// ─── Sorteio do Chat ───────────────────────────────────────

export type GiveawayWho = 'all' | 'subs';
export type GiveawayCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface GiveawayHistoryItem {
  prize: string;
  winners: string[];
  entries: number;
  tickets: number;
  at: number;
}

export interface GiveawayConfig {
  /** Palavra para entrar (sem o !). */
  command: string;
  /** Minutos com inscrição aberta (0 = até você fechar). */
  minutes: number;
  winners: number;
  who: GiveawayWho;
  /** Subs entram com X ingressos (1 = igual a todo mundo). */
  subLuck: number;
  /** Ingresso extra custa X moedas da loja (0 = não vende). */
  coinTicket: number;
  /** Máximo de ingressos por pessoa (com os extras). */
  maxTickets: number;
  /** Segundos para o ganhador responder no chat (0 = não precisa). */
  claimSec: number;
  /** Mods também podem participar. */
  modsEnter: boolean;
  /** Canto do cartão enquanto as inscrições estão abertas. */
  corner: GiveawayCorner;
  history: GiveawayHistoryItem[];
}

export function normalizeGiveawayConfig(p: Partial<GiveawayConfig> | undefined): GiveawayConfig {
  const n = (v: unknown, min: number, max: number, def: number) => {
    const x = Math.round(Number(v));
    return Number.isFinite(x) ? Math.max(min, Math.min(max, x)) : def;
  };
  const cmd = fold(String(p?.command ?? 'participar'))
    .replace(/^!/, '')
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 20);
  return {
    command: cmd || 'participar',
    minutes: n(p?.minutes, 0, 120, 5),
    winners: n(p?.winners, 1, 20, 1),
    who: p?.who === 'subs' ? 'subs' : 'all',
    subLuck: n(p?.subLuck, 1, 10, 2),
    coinTicket: n(p?.coinTicket, 0, 1_000_000, 0),
    maxTickets: n(p?.maxTickets, 1, 100, 5),
    claimSec: n(p?.claimSec, 0, 600, 60),
    modsEnter: p?.modsEnter !== false,
    corner: (['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const).includes(p?.corner as GiveawayCorner) ? (p!.corner as GiveawayCorner) : 'top-right',
    history: Array.isArray(p?.history) ? p!.history.slice(0, 20) : [],
  };
}

export type GiveawayStatus = 'idle' | 'open' | 'closed' | 'rolling' | 'winner' | 'done';

export interface GiveawayWinner {
  key: string;
  name: string;
  platform: Platform;
  tickets: number;
  /** null = ainda esperando responder */
  claimed: boolean | null;
  message?: string;
  claimEndsAt: number | null;
}

export interface GiveawaySnapshot {
  status: GiveawayStatus;
  prize: string;
  command: string;
  endsAt: number | null;
  /** pessoas inscritas */
  entries: number;
  tickets: number;
  /** últimos que entraram (nome) */
  recent: string[];
  winnersWanted: number;
  winners: GiveawayWinner[];
  /** roleta: nomes que passam (o último é o ganhador) e quando para */
  reel: string[];
  rollId: number;
  rollEndsAt: number | null;
  corner: GiveawayCorner;
  coinTicket: number;
  serverNow: number;
}

/** Um avatar na tela (o visual é gerado no overlay a partir de key + variant + cls). */
export interface AvatarInfo {
  key: string;
  name: string;
  platform: Platform;
  sub: boolean;
  mod: boolean;
  /** Muda a cada !trocar. */
  variant: number;
  /** Classe escolhida com !avatar (null = sorteada). */
  cls: AvatarClassId | null;
  lastAt: number;
  /** Está no chat mas ainda não falou (vem da lista de quem está no chat). */
  lurker?: boolean;
  /** Itens da loja que a pessoa está usando. */
  eq?: AvatarEquip;
}

// ─── Moedas e Loja ─────────────────────────────────────────

export type ShopSlot = 'hat' | 'hand' | 'cape' | 'pet' | 'fx' | 'name' | 'pesca';
export type AvatarEquip = Partial<Record<ShopSlot, string>>;
export type ShopRarity = 'comum' | 'raro' | 'epico' | 'lendario';

export const SHOP_SLOTS: {
  id: ShopSlot;
  name: string;
  emoji: string;
  words: string[];
}[] = [
  {
    id: 'hat',
    name: 'Chapéus',
    emoji: '🎩',
    words: ['chapeu', 'chapéu', 'cabeca', 'cabeça'],
  },
  {
    id: 'hand',
    name: 'Na mão',
    emoji: '⚔️',
    words: ['mao', 'mão', 'arma', 'item'],
  },
  { id: 'cape', name: 'Capas', emoji: '🦸', words: ['capa'] },
  { id: 'pet', name: 'Pets', emoji: '🐾', words: ['pet', 'bicho', 'mascote'] },
  {
    id: 'fx',
    name: 'Efeitos',
    emoji: '✨',
    words: ['efeito', 'efeitos', 'aura'],
  },
  { id: 'name', name: 'Cor do nome', emoji: '🌈', words: ['nome', 'cor'] },
  { id: 'pesca', name: 'Pescaria', emoji: '🎣', words: ['pesca', 'pescaria'] },
];
/** Partes do avatar (o que dá para vestir e tirar). */
export const AVATAR_SLOTS = SHOP_SLOTS.filter((s) => s.id !== 'pesca');

export interface ShopItem {
  id: string;
  slot: ShopSlot;
  name: string;
  price: number;
  rarity: ShopRarity;
  /** cor principal (chapéu, capa, pet, nome) */
  color?: string;
  /** Usado na hora da compra (não fica na mochila). */
  consumable?: boolean;
  /** Só aparece com esse minigame (ou recurso) ligado. */
  needs?: 'fishing' | 'curses';
  /** O que faz (itens de usar na hora). */
  desc?: string;
  /** Desenho do item (itens de usar na hora). */
  icon?: string;
}

/** Tudo original, em pixel art da Clipei. */
export const SHOP_ITEMS: ShopItem[] = [
  { id: 'bone', slot: 'hat', name: 'Boné', price: 150, rarity: 'comum' },
  { id: 'gorro', slot: 'hat', name: 'Gorro', price: 150, rarity: 'comum' },
  {
    id: 'fones',
    slot: 'hat',
    name: 'Fone gamer',
    price: 250,
    rarity: 'comum',
    color: '#2d2d38',
  },
  {
    id: 'cowboy',
    slot: 'hat',
    name: 'Chapéu de caubói',
    price: 400,
    rarity: 'raro',
    color: '#8a5a33',
  },
  {
    id: 'cartola',
    slot: 'hat',
    name: 'Cartola',
    price: 500,
    rarity: 'raro',
    color: '#1f1f2b',
  },
  {
    id: 'chapeu-pirata',
    slot: 'hat',
    name: 'Chapéu de pirata',
    price: 500,
    rarity: 'raro',
    color: '#2a1d18',
  },
  {
    id: 'gorro-natal',
    slot: 'hat',
    name: 'Gorro de Natal',
    price: 400,
    rarity: 'raro',
    color: '#d62828',
  },
  { id: 'chifres', slot: 'hat', name: 'Chifres', price: 600, rarity: 'raro' },
  {
    id: 'chapeu-mago',
    slot: 'hat',
    name: 'Chapéu de mago',
    price: 800,
    rarity: 'epico',
    color: '#5a189a',
  },
  {
    id: 'viking',
    slot: 'hat',
    name: 'Capacete viking',
    price: 900,
    rarity: 'epico',
    color: '#9aa5b8',
  },
  { id: 'tiara', slot: 'hat', name: 'Tiara', price: 1200, rarity: 'epico' },
  {
    id: 'aureola',
    slot: 'hat',
    name: 'Auréola',
    price: 2500,
    rarity: 'lendario',
  },
  {
    id: 'lanterna',
    slot: 'hand',
    name: 'Lanterna',
    price: 150,
    rarity: 'comum',
  },
  {
    id: 'microfone',
    slot: 'hand',
    name: 'Microfone',
    price: 250,
    rarity: 'comum',
  },
  {
    id: 'bandeira',
    slot: 'hand',
    name: 'Bandeirinha',
    price: 300,
    rarity: 'comum',
    color: '#2fbf71',
  },
  {
    id: 'varinha',
    slot: 'hand',
    name: 'Varinha mágica',
    price: 400,
    rarity: 'raro',
  },
  { id: 'espada', slot: 'hand', name: 'Espada', price: 500, rarity: 'raro' },
  { id: 'escudo', slot: 'hand', name: 'Escudo', price: 500, rarity: 'raro' },
  {
    id: 'martelo',
    slot: 'hand',
    name: 'Martelo de guerra',
    price: 900,
    rarity: 'epico',
  },
  {
    id: 'cajado',
    slot: 'hand',
    name: 'Cajado de cristal',
    price: 1200,
    rarity: 'epico',
  },
  {
    id: 'capa-vermelha',
    slot: 'cape',
    name: 'Capa vermelha',
    price: 300,
    rarity: 'comum',
    color: '#d62828',
  },
  {
    id: 'capa-preta',
    slot: 'cape',
    name: 'Capa preta',
    price: 300,
    rarity: 'comum',
    color: '#1f1f2b',
  },
  {
    id: 'capa-roxa',
    slot: 'cape',
    name: 'Capa roxa',
    price: 600,
    rarity: 'raro',
    color: '#7b2cbf',
  },
  {
    id: 'capa-dourada',
    slot: 'cape',
    name: 'Capa dourada',
    price: 1500,
    rarity: 'epico',
    color: '#ffc233',
  },
  {
    id: 'gato',
    slot: 'pet',
    name: 'Gatinho',
    price: 800,
    rarity: 'raro',
    color: '#f4a261',
  },
  {
    id: 'cachorro',
    slot: 'pet',
    name: 'Cachorrinho',
    price: 800,
    rarity: 'raro',
    color: '#c68642',
  },
  {
    id: 'passarinho',
    slot: 'pet',
    name: 'Passarinho',
    price: 900,
    rarity: 'raro',
    color: '#4cc9f0',
  },
  {
    id: 'mini-slime',
    slot: 'pet',
    name: 'Mini slime',
    price: 1000,
    rarity: 'epico',
    color: '#5ee06a',
  },
  {
    id: 'fantasminha',
    slot: 'pet',
    name: 'Fantasminha',
    price: 1500,
    rarity: 'epico',
    color: '#efeaff',
  },
  {
    id: 'dragaozinho',
    slot: 'pet',
    name: 'Dragãozinho',
    price: 3000,
    rarity: 'lendario',
    color: '#e63946',
  },
  { id: 'brilho', slot: 'fx', name: 'Brilhos', price: 600, rarity: 'raro' },
  { id: 'coracoes', slot: 'fx', name: 'Corações', price: 600, rarity: 'raro' },
  {
    id: 'neve',
    slot: 'fx',
    name: 'Floquinhos de neve',
    price: 700,
    rarity: 'raro',
  },
  { id: 'fogo', slot: 'fx', name: 'Pés de fogo', price: 1500, rarity: 'epico' },
  {
    id: 'arco-iris',
    slot: 'fx',
    name: 'Rastro de arco-íris',
    price: 3000,
    rarity: 'lendario',
  },
  {
    id: 'nome-ciano',
    slot: 'name',
    name: 'Nome ciano',
    price: 200,
    rarity: 'comum',
    color: '#4cc9f0',
  },
  {
    id: 'nome-verde',
    slot: 'name',
    name: 'Nome verde',
    price: 200,
    rarity: 'comum',
    color: '#7dff6a',
  },
  {
    id: 'nome-rosa',
    slot: 'name',
    name: 'Nome rosa',
    price: 200,
    rarity: 'comum',
    color: '#ff70a6',
  },
  {
    id: 'nome-laranja',
    slot: 'name',
    name: 'Nome laranja',
    price: 200,
    rarity: 'comum',
    color: '#ff9f1c',
  },
  {
    id: 'nome-roxo',
    slot: 'name',
    name: 'Nome roxo',
    price: 300,
    rarity: 'raro',
    color: '#c77dff',
  },
  {
    id: 'nome-arco-iris',
    slot: 'name',
    name: 'Nome arco-íris',
    price: 2000,
    rarity: 'lendario',
  },
  {
    id: 'linha-turbo',
    slot: 'pesca',
    name: 'Linha turbo',
    price: 60,
    rarity: 'comum',
    consumable: true,
    needs: 'fishing',
    icon: '⚡',
    desc: 'Lança a linha agora, sem esperar.',
  },
  {
    id: 'isca-rara',
    slot: 'pesca',
    name: 'Isca rara',
    price: 150,
    rarity: 'raro',
    consumable: true,
    needs: 'fishing',
    icon: '🪱',
    desc: 'Os próximos 3 lançamentos com 2,5× mais chance de peixe raro.',
  },
  {
    id: 'vara-de-ouro',
    slot: 'pesca',
    name: 'Vara de ouro',
    price: 700,
    rarity: 'epico',
    consumable: true,
    needs: 'fishing',
    icon: '🎣',
    desc: '30 minutos com o dobro de chance de peixe raro.',
  },
  {
    id: 'amuleto',
    slot: 'pesca',
    name: 'Amuleto',
    price: 300,
    rarity: 'raro',
    consumable: true,
    needs: 'curses',
    icon: '🧿',
    desc: '30 minutos protegido das maldições do lago.',
  },
  {
    id: 'cardume',
    slot: 'pesca',
    name: 'Chamar cardume',
    price: 2500,
    rarity: 'lendario',
    consumable: true,
    needs: 'fishing',
    icon: '🐟',
    desc: 'Cardume no lago para todo mundo por 2 min: sorte e pontos em dobro.',
  },
];
export const SHOP_RARITY: Record<ShopRarity, { name: string; color: string }> = {
  comum: { name: 'Comum', color: '#9aa5b8' },
  raro: { name: 'Raro', color: '#4cc9f0' },
  epico: { name: 'Épico', color: '#c77dff' },
  lendario: { name: 'Lendário', color: '#ffc233' },
};

const looseKey = (t: string) => fold(t).replace(/[^a-z0-9]/g, '');
/** "!comprar gorro de natal" → item (aceita nome, id, sem acento e sem espaço). */
export function findShopItem(text: string): ShopItem | null {
  const k = looseKey(text);
  if (!k) return null;
  return SHOP_ITEMS.find((i) => looseKey(i.id) === k || looseKey(i.name) === k) ?? SHOP_ITEMS.find((i) => looseKey(i.name).startsWith(k) && k.length >= 4) ?? null;
}
export function findShopSlot(text: string): ShopSlot | 'all' | null {
  const k = looseKey(text);
  if (['tudo', 'todos', 'all'].includes(k)) return 'all';
  return SHOP_SLOTS.find((sl) => sl.words.some((w) => looseKey(w) === k) || looseKey(sl.name) === k)?.id ?? null;
}

export interface EconomyConfig {
  enabled: boolean;
  /** Nome da moeda no chat (ex.: moedas, rubis, cristais). */
  currency: string;
  emoji: string;
  /** A cada X minutos assistindo (no chat), ganha `perWatch`. */
  watchMin: number;
  perWatch: number;
  /** Por mensagem (no máximo uma vez a cada `messageCooldownSec`). */
  perMessage: number;
  messageCooldownSec: number;
  /** Subs ganham X vezes mais pelo tempo e pelas mensagens. */
  subMultiplier: number;
  /** Bônus para quem der sub ou presentear. */
  subBonus: number;
  /** Bônus a cada 100 bits / Kicks. */
  bitsPer100: number;
  /** Só ganha com a live no ar. */
  onlyLive: boolean;
  /** !doar @fulano 50 entre espectadores. */
  gifts: boolean;
  /** Preço e disponibilidade de cada item (vazio = padrão). */
  items: Record<string, { price?: number; off?: boolean }>;
  /** Pescaria: cada peixe dá esta % dos pontos dele em moedas (0 = nada). */
  fishPct: number;
  /** Prêmios em moedas no fim dos minigames. */
  rewards: GameRewardsConfig;
  /** Palpites da torcida com moedas (Duelo, Pênaltis, Corrida). */
  bets: BetsConfig;
}

/** Minigames que pagam prêmio em moedas. */
export type RewardGameId = 'boss' | 'race' | 'duel' | 'royale' | 'kite' | 'penalty' | 'defense' | 'termo';
export const REWARD_GAMES: RewardGameId[] = ['boss', 'race', 'duel', 'royale', 'kite', 'penalty', 'defense', 'termo'];

export interface GameRewardsConfig {
  enabled: boolean;
  /** 1º, 2º e 3º lugar (Boss: top 3 de dano; Termo: top 3 de pontos; Duelo: só o vencedor). */
  first: number;
  second: number;
  third: number;
  /** Cada pessoa do time vencedor (Pênaltis e Defesa da Base). */
  team: number;
  /** Golpe final no boss (soma ao prêmio de colocação). */
  finalBlow: number;
  /** Todo mundo que jogou e não levou outro prêmio. */
  play: number;
  /** Minigames sem prêmio. */
  off: RewardGameId[];
}

export type BetGameId = 'duel' | 'penalty' | 'race';
export const BET_GAMES: BetGameId[] = ['duel', 'penalty', 'race'];

export interface BetsConfig {
  enabled: boolean;
  /** Máximo por palpite. */
  max: number;
  /** Mínimo por palpite. */
  min: number;
  /** Minigames sem palpites. */
  off: BetGameId[];
}

export const DEFAULT_GAME_REWARDS: GameRewardsConfig = { enabled: true, first: 100, second: 50, third: 25, team: 40, finalBlow: 30, play: 5, off: [] };
export const DEFAULT_BETS: BetsConfig = { enabled: true, max: 500, min: 10, off: [] };

export function normalizeGameRewards(p: Partial<GameRewardsConfig> | undefined): GameRewardsConfig {
  const d = DEFAULT_GAME_REWARDS;
  const n = (v: unknown, def: number) => {
    const x = Math.round(Number(v));
    return Number.isFinite(x) ? Math.max(0, Math.min(100_000, x)) : def;
  };
  return {
    enabled: p?.enabled !== false,
    first: n(p?.first, d.first),
    second: n(p?.second, d.second),
    third: n(p?.third, d.third),
    team: n(p?.team, d.team),
    finalBlow: n(p?.finalBlow, d.finalBlow),
    play: n(p?.play, d.play),
    off: (Array.isArray(p?.off) ? p.off : []).filter((g): g is RewardGameId => (REWARD_GAMES as string[]).includes(g)),
  };
}

export function normalizeBets(p: Partial<BetsConfig> | undefined): BetsConfig {
  const n = (v: unknown, min: number, max: number, def: number) => {
    const x = Math.round(Number(v));
    return Number.isFinite(x) ? Math.max(min, Math.min(max, x)) : def;
  };
  const min = n(p?.min, 1, 100_000, DEFAULT_BETS.min);
  return {
    enabled: p?.enabled !== false,
    min,
    max: Math.max(min, n(p?.max, 1, 1_000_000, DEFAULT_BETS.max)),
    off: (Array.isArray(p?.off) ? p.off : []).filter((g): g is BetGameId => (BET_GAMES as string[]).includes(g)),
  };
}

/** Palpites abertos ou resolvidos de um minigame (tela e painel). */
export interface BetsSnapshot {
  game: BetGameId;
  status: 'open' | 'closed' | 'settled' | 'refunded';
  options: { id: string; label: string; pool: number; people: number }[];
  pool: number;
  /** Fecha em (ms) — null quando fecha junto com o início do jogo. */
  closesAt: number | null;
  /** Opção vencedora (settled). */
  winner: string | null;
  /** Maiores ganhos (settled). */
  top: { name: string; won: number }[];
  currency: string;
  emoji: string;
  serverNow: number;
}

export function normalizeEconomyConfig(p: Partial<EconomyConfig> | undefined, base?: EconomyConfig): EconomyConfig {
  const n = (v: unknown, min: number, max: number, def: number) => {
    const x = Math.round(Number(v));
    return Number.isFinite(x) ? Math.max(min, Math.min(max, x)) : def;
  };
  const items: EconomyConfig['items'] = {};
  const src: EconomyConfig['items'] = { ...(base?.items ?? {}) };
  for (const [id, o] of Object.entries((p?.items ?? {}) as EconomyConfig['items'])) src[id] = { ...(src[id] ?? {}), ...o };
  for (const it of SHOP_ITEMS) {
    const o = src[it.id];
    if (!o) continue;
    const price = o.price === undefined ? undefined : n(o.price, 0, 1_000_000, it.price);
    const off = o.off === true;
    if (price !== undefined && price !== it.price) items[it.id] = { price };
    if (off) items[it.id] = { ...(items[it.id] ?? {}), off };
  }
  return {
    enabled: p?.enabled === true,
    currency:
      String(p?.currency ?? 'moedas')
        .trim()
        .slice(0, 20) || 'moedas',
    emoji:
      String(p?.emoji ?? '🪙')
        .trim()
        .slice(0, 8) || '🪙',
    watchMin: n(p?.watchMin, 1, 60, 5),
    perWatch: n(p?.perWatch, 0, 10_000, 10),
    perMessage: n(p?.perMessage, 0, 1_000, 1),
    messageCooldownSec: n(p?.messageCooldownSec, 5, 600, 60),
    subMultiplier: n(p?.subMultiplier, 1, 5, 2),
    subBonus: n(p?.subBonus, 0, 100_000, 200),
    bitsPer100: n(p?.bitsPer100, 0, 100_000, 50),
    onlyLive: p?.onlyLive !== false,
    gifts: p?.gifts !== false,
    items,
    fishPct: n(p?.fishPct, 0, 500, 50),
    // patch parcial (ex.: só o 1º lugar) não apaga o resto
    rewards: normalizeGameRewards({ ...(base?.rewards ?? {}), ...(p?.rewards ?? {}) }),
    bets: normalizeBets({ ...(base?.bets ?? {}), ...(p?.bets ?? {}) }),
  };
}

/** Preço e se está à venda, já com as mudanças do streamer. */
export function shopPrice(cfg: EconomyConfig, item: ShopItem) {
  const o = cfg.items[item.id];
  return { price: o?.price ?? item.price, off: o?.off === true };
}

/** Carteira de um espectador no canal. */
export interface Wallet {
  /** nome para mostrar */
  n: string;
  /** saldo */
  c: number;
  /** total ganho */
  t: number;
  /** itens comprados */
  i: string[];
  /** itens em uso */
  e: AvatarEquip;
  /** última vez visto */
  at: number;
}

export interface WalletRow {
  key: string;
  name: string;
  coins: number;
  total: number;
  items: number;
  platform: string;
}

/** Vitrine pública da loja (/loja/<canal>). */
export interface PublicShop {
  channel: { name: string; login: string };
  enabled: boolean;
  currency: string;
  emoji: string;
  watchMin: number;
  perWatch: number;
  perMessage: number;
  items: (ShopItem & { price: number })[];
  top: { name: string; coins: number }[];
  /** Pescaria ligada: itens de pescaria à venda e peixe dando moedas. */
  fishing: { on: boolean; pct: number; url: string };
  /** Expedição ligada: moedas por monstro derrotado. */
  expedition: { on: boolean; perKill: number };
}

export type AvatarAction = 'jump' | 'dance' | 'wave' | 'leave';

export interface OnboardingState {
  /** Quando o streamer confirmou que o teste apareceu no OBS. */
  obsOkAt: number | null;
  /** Quando rodou o primeiro teste com chat simulado. */
  testOkAt: number | null;
  /** Escondeu a configuração guiada. */
  dismissed: boolean;
}

export function normalizeOnboarding(o: Partial<OnboardingState> | undefined): OnboardingState {
  const t = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
  return {
    obsOkAt: t(o?.obsOkAt),
    testOkAt: t(o?.testOkAt),
    dismissed: o?.dismissed === true,
  };
}

/** Resposta de cada fonte do OBS ao "Testar no OBS". */
export interface ObsTestReply {
  /** Está mesmo dentro do OBS (fonte de navegador), não numa aba do navegador. */
  obs: boolean;
  width: number;
  height: number;
  /** A cena com a fonte está no ar (null = o OBS ainda não informou). */
  active: boolean | null;
}

export interface ObsTestResult {
  /** Fontes conectadas quando o teste foi enviado. */
  sources: number;
  replies: ObsTestReply[];
}

export const DEFAULT_SETTINGS: RoomSettings = {
  volume: 60,
  autoSpawn: {
    enabled: false,
    intervalMin: 60,
    skin: 'random',
    warn: true,
    minChatters: 3,
  },
  layout: {
    position: 'right',
    size: 75,
    hpBar: 'boss',
    showRanking: true,
    showFloor: true,
    display: 'overlay',
    names: 'all',
    links: 'one',
    route: normalizeRoute(undefined),
  },
  support: {
    bits: { enabled: true, damagePerBit: 3 },
    subs: { enabled: true, damagePerSub: 250 },
    points: { enabled: false, cost: 500, damage: 120 },
    raid: { enabled: true, damagePerViewer: 5 },
  },
  clip: { enabled: false, postInChat: true },
  bot: { speak: true },
  race: { track: 'neon', joinSec: 45, laps: 2, maxRunners: 60, fillBots: true },
  duel: { bestOf: 1, scene: 'saloon', joinSec: 60, cheer: true, cheerSec: 15 },
  royale: { joinSec: 60, maxPlayers: 100, fillBots: true, fullscreen: true },
  kite: {
    joinSec: 60,
    durationSec: 180,
    maxPlayers: 40,
    fillBots: true,
    fullscreen: true,
  },
  gameSupport: {
    race: defaultGameSupport('race'),
    duel: defaultGameSupport('duel'),
    royale: defaultGameSupport('royale'),
    kite: defaultGameSupport('kite'),
    penalty: defaultGameSupport('penalty'),
    fishing: defaultGameSupport('fishing'),
    defense: defaultGameSupport('defense'),
    termo: defaultGameSupport('termo'),
    challenge: defaultGameSupport('challenge'),
  },
  defense: {
    joinSec: 60,
    waves: 8,
    voteSec: 15,
    maxPlayers: 60,
    fillBots: true,
    difficulty: 'normal',
    fullscreen: true,
  },
  termo: { rounds: 3, roundSec: 180, cooldownSec: 5, hints: true },
  challenge: normalizeChallengeConfig(undefined),
  avatars: normalizeAvatarsConfig(undefined),
  economy: normalizeEconomyConfig(undefined),
  expedition: normalizeExpeditionConfig(undefined),
  giveaway: normalizeGiveawayConfig(undefined),
  fishing: {
    enabled: false,
    mode: 'screen',
    defaultFish: true,
    customFish: [],
    curses: { enabled: false, chance: 3, list: [] },
    cooldownSec: 60,
    corner: 'bl',
    announce: 'epico',
    hint: true,
    scene: 'transparent',
    rankPos: 'lake',
    rankTop: 3,
  },
  onboarding: { obsOkAt: null, testOkAt: null, dismissed: false },
  loop: {
    enabled: false,
    mode: 'loop',
    intervalMin: 30,
    bossSkin: 'random',
    games: ['race', 'royale', 'kite', 'penalty', 'boss'],
    order: 'sequence',
    gapSec: 60,
    minChatters: 0,
    onlyLive: true,
    maxHours: 0,
    announce: true,
    teaser: true,
  },
  penalty: {
    joinSec: 45,
    voteSec: 12,
    kicks: 5,
    teamA: { name: 'Vermelho', color: '#ff2d3a' },
    teamB: { name: 'Azul', color: '#2f7dff' },
    fillBots: true,
    fullscreen: true,
  },
};

/** Mescla configurações parciais com validação dos limites. */
export function mergeSettings(base: RoomSettings, patch: unknown): RoomSettings {
  type Deep<T> = { [K in keyof T]?: T[K] extends object ? Deep<T[K]> : T[K] };
  const p = (patch ?? {}) as Deep<RoomSettings>;
  const baseLayout = base.layout ?? DEFAULT_SETTINGS.layout;
  const bs = base.support ?? DEFAULT_SETTINGS.support;
  const ps = p.support ?? {};
  const sup = {
    bits: { ...bs.bits, ...(ps.bits ?? {}) },
    subs: { ...bs.subs, ...(ps.subs ?? {}) },
    points: { ...bs.points, ...(ps.points ?? {}) },
    raid: { ...bs.raid, ...(ps.raid ?? {}) },
  };
  const clip = { ...(base.clip ?? DEFAULT_SETTINGS.clip), ...(p.clip ?? {}) };
  const a = { ...base.autoSpawn, ...(p.autoSpawn ?? {}) };
  const l = { ...baseLayout, ...(p.layout ?? {}) };
  const num = (v: unknown, def: number, min: number, max: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  return {
    volume: num(p.volume ?? base.volume, base.volume, 0, 100),
    autoSpawn: {
      enabled: Boolean(a.enabled),
      intervalMin: num(a.intervalMin, 60, 5, 720),
      skin: a.skin === 'random' || isBossSkin(a.skin) ? a.skin : 'random',
      warn: Boolean(a.warn),
      minChatters: num(a.minChatters, 3, 0, 1000),
    },
    layout: {
      position: l.position === 'left' || l.position === 'center' ? l.position : 'right',
      size: num(l.size, 75, ARENA_SIZE.min, ARENA_SIZE.max),
      hpBar: l.hpBar === 'top' ? 'top' : 'boss',
      showRanking: l.showRanking !== false,
      showFloor: l.showFloor !== false,
      display: l.display === 'fullscreen' ? 'fullscreen' : 'overlay',
      names: l.names === 'top' ? 'top' : 'all',
      links: l.links === 'two' ? 'two' : 'one',
      route: normalizeRoute({
        ...(baseLayout.route ?? {}),
        ...((p.layout as Partial<LayoutSettings> | undefined)?.route ?? {}),
      }),
    },
    support: {
      bits: {
        enabled: Boolean(sup.bits.enabled),
        damagePerBit: num(sup.bits.damagePerBit, 3, 1, 50),
      },
      subs: {
        enabled: Boolean(sup.subs.enabled),
        damagePerSub: num(sup.subs.damagePerSub, 250, 10, 10_000),
      },
      points: {
        enabled: Boolean(sup.points.enabled),
        cost: num(sup.points.cost, 500, 1, 1_000_000),
        damage: num(sup.points.damage, 120, 1, 10_000),
      },
      raid: {
        enabled: Boolean(sup.raid.enabled),
        damagePerViewer: num(sup.raid.damagePerViewer, 5, 1, 100),
      },
    },
    clip: {
      enabled: Boolean(clip.enabled),
      postInChat: clip.postInChat !== false,
    },
    bot: { speak: (p.bot?.speak ?? base.bot?.speak ?? true) !== false },
    race: normalizeRaceConfig({
      ...(base.race ?? {}),
      ...((p.race ?? {}) as Partial<RaceConfig>),
    }),
    duel: normalizeDuelConfig({
      ...(base.duel ?? {}),
      ...((p.duel ?? {}) as Partial<DuelConfig>),
    }),
    royale: normalizeRoyaleConfig({
      ...(base.royale ?? {}),
      ...((p.royale ?? {}) as Partial<RoyaleConfig>),
    }),
    kite: normalizeKiteConfig({
      ...(base.kite ?? {}),
      ...((p.kite ?? {}) as Partial<KiteConfig>),
    }),
    penalty: normalizePenaltyConfig(base.penalty, p.penalty as Partial<PenaltyConfig> | undefined),
    fishing: (() => {
      const pf = (p.fishing ?? {}) as Partial<FishingConfig>;
      // maldições: um patch parcial (ex.: só a chance) não apaga o resto
      const curses = pf.curses ? { ...(base.fishing?.curses ?? {}), ...pf.curses } : base.fishing?.curses;
      return normalizeFishingConfig({
        ...(base.fishing ?? {}),
        ...pf,
        curses: curses as FishCursesConfig,
      });
    })(),
    challenge: normalizeChallengeConfig({
      ...(base.challenge ?? {}),
      ...((p.challenge ?? {}) as Partial<ChallengeConfig>),
    }),
    avatars: normalizeAvatarsConfig({
      ...(base.avatars ?? {}),
      ...((p.avatars ?? {}) as Partial<AvatarsConfig>),
    }),
    giveaway: normalizeGiveawayConfig({
      ...(base.giveaway ?? {}),
      ...((p.giveaway ?? {}) as Partial<GiveawayConfig>),
    }),
    economy: normalizeEconomyConfig(
      {
        ...(base.economy ?? {}),
        ...((p.economy ?? {}) as Partial<EconomyConfig>),
      },
      base.economy,
    ),
    expedition: normalizeExpeditionConfig({
      ...(base.expedition ?? {}),
      ...((p.expedition ?? {}) as Partial<ExpeditionConfig>),
    }),
    termo: normalizeTermoConfig({
      ...(base.termo ?? {}),
      ...((p.termo ?? {}) as Partial<TermoConfig>),
    }),
    defense: normalizeDefenseConfig({
      ...(base.defense ?? {}),
      ...((p.defense ?? {}) as Partial<DefenseConfig>),
    }),
    loop: normalizeLoopConfig({
      ...(base.loop ?? {}),
      ...((p.loop ?? {}) as Partial<LoopConfig>),
    }),
    onboarding: normalizeOnboarding({
      ...(base.onboarding ?? {}),
      ...((p.onboarding ?? {}) as Partial<OnboardingState>),
    }),
    gameSupport: Object.fromEntries(SUPPORT_GAME_IDS.map((g) => [g, normalizeGameSupport(g, base.gameSupport?.[g], (p.gameSupport as Record<string, unknown> | undefined)?.[g])])) as Record<
      SupportGameId,
      GameSupportConfig
    >,
  };
}

/** Situação da sala, enviada ao painel a cada poucos segundos. */
export interface RoomStatus {
  /** Pessoas diferentes que falaram no chat nos últimos 10 minutos. */
  activeChatters: number;
  /** Vida que o modo automático usaria agora. */
  autoHp: number;
  /** Quando o próximo boss automático deve aparecer (null = desligado ou em luta). */
  nextAutoAt: number | null;
  live: boolean;
  /** Fontes do OBS conectadas agora (o painel não conta). */
  overlays: number;
  /** Minigame rolando agora na tela (só um por vez). */
  game: 'boss' | 'race' | 'duel' | 'royale' | 'kite' | 'penalty' | 'defense' | 'termo' | 'challenge' | null;
  /** Chat simulado ligado (aba Testar). */
  simulating: boolean;
  /** Plano Grátis: o overlay mostra a marca "feito com Clipei". */
  watermark?: boolean;
  serverNow: number;
}

// ─── Protocolo WebSocket (servidor → overlay/painel) ────────

export type ServerMessage =
  | { type: 'hello'; channel: { name: string; demo: boolean } }
  | { type: 'bets'; state: BetsSnapshot | null }
  | { type: 'boss'; state: BossSnapshot }
  | { type: 'race'; state: RaceSnapshot }
  | { type: 'duel'; state: DuelSnapshot }
  | { type: 'royale'; state: RoyaleSnapshot }
  | { type: 'kite'; state: KiteSnapshot }
  | { type: 'penalty'; state: PenaltySnapshot }
  | { type: 'fishing'; state: FishingSnapshot }
  | { type: 'loop'; state: LoopSnapshot }
  /** A assinatura mudou (pagamento aprovado): o painel recarrega a conta. */
  | { type: 'billing' }
  | { type: 'defense'; state: DefenseSnapshot }
  | { type: 'termo'; state: TermoSnapshot }
  | { type: 'challenge'; state: ChallengeSnapshot }
  | { type: 'toast'; text: string; tone?: 'info' | 'success' | 'warning' }
  | { type: 'settings'; settings: RoomSettings }
  | { type: 'room'; status: RoomStatus }
  /** Boss automático chegando: overlay mostra contagem regressiva. at = null cancela. */
  | { type: 'incoming'; at: number | null; serverNow: number }
  | { type: 'sfx-test' }
  /** Avatares do Chat: lista inteira (ao conectar) e cada fala/comando. */
  | { type: 'avatars'; list: AvatarInfo[] }
  | { type: 'avatar'; a: AvatarInfo; text?: string; action?: AvatarAction }
  | { type: 'giveaway'; state: GiveawaySnapshot }
  | { type: 'expedition'; state: ExpeditionSnapshot }
  /** "Testar no OBS": a fonte mostra um aviso e responde com obs-pong. */
  | { type: 'obs-test'; id: string }
  /** Clip da vitória criado (painel mostra o link). */
  | { type: 'clip'; clip: ClipRecord };

// ─── API do painel ──────────────────────────────────────────

/** Situação de cada conexão do canal (card "Status da conexão" no painel). */
export type HealthTone = 'ok' | 'warn' | 'error' | 'off';
export interface HealthCheck {
  id: 'twitch' | 'kick' | 'youtube' | 'obs';
  /** nome curto ("Twitch", "OBS") */
  label: string;
  tone: HealthTone;
  /** o que está acontecendo, em poucas palavras */
  title: string;
  /** explicação e o que fazer */
  detail: string | null;
  action: { label: string; to: string } | null;
  /** desde quando está assim (ms), quando dá para saber */
  since: number | null;
}
export interface ConnectionHealth {
  /** pior situação entre as conexões */
  tone: HealthTone;
  live: boolean;
  checks: HealthCheck[];
  checkedAt: number;
}

/** De onde veio o e-mail da conta: do login na plataforma ou digitado na página Conta. */
export type ContactSource = 'twitch' | 'kick' | 'manual';

export interface ContactView {
  /** vazio = sem e-mail (nunca informado ou removido pelo streamer) */
  email: string;
  source: ContactSource | null;
}

/** Confere o formato do e-mail e devolve em minúsculas, ou null se não servir. */
export function cleanEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z]{2,}$/.test(email)) return null;
  return email;
}

export interface MeResponse {
  demo: boolean;
  settings: RoomSettings;
  status: RoomStatus;
  clips: ClipRecord[];
  history: FightRecord[];
  /** Permissões que faltam o streamer autorizar (reconectar a Twitch). */
  missingScopes: string[];
  /** Situação da recompensa de pontos de canal na Twitch. */
  pointsReward: { ok: boolean; message: string } | null;
  kick: {
    configured: boolean;
    connected: boolean;
    name: string | null;
    slug: string | null;
    live: boolean;
    /** Último evento recebido pelo webhook (confirma que o túnel/URL pública funciona). */
    lastEventAt: number | null;
    /** Problema nas inscrições de eventos ou na recompensa. */
    problem: string | null;
    missingScopes: string[];
    /** Por qual conta o bot falou na última mensagem (null = ainda não falou desde que o servidor ligou). */
    chatAs: 'clipeibot' | 'bot' | 'streamer' | null;
    /** Conta de bot da Clipei na Kick conectada pelo admin. */
    botConnected: boolean;
    botName: string | null;
  };
  youtube: {
    configured: boolean;
    connected: boolean;
    name: string | null;
    handle: string | null;
    live: boolean;
    /** chat da live conectado agora */
    chatConnected: boolean;
    lastEventAt: number | null;
    problem: string | null;
    /** bot do YouTube (conta da Clipei) conectado */
    botConnected: boolean;
    botName: string | null;
  };
  /** Plataforma usada para entrar (conta só da Kick não tem Twitch). */
  primary: Platform | null;
  /** Administrador da Clipei (vê o painel /app/admin). */
  admin: boolean;
  /** Assinatura do canal (null no modo demo). */
  billing: BillingView | null;
  founderSlotsLeft: number;
  /** Aba Parceiros: só para quem a Clipei convidou. */
  partner: { code: string; accepted: boolean } | null;
  /** Desconto de parceiro valendo no próximo pagamento. */
  referral: ReferralView | null;
  /** Pagamento online (InfinitePay) ligado; adminTest = mostra o botão de teste de R$ 1,00. */
  checkout: { enabled: boolean; adminTest: boolean };
  channel: {
    id: string;
    login: string;
    displayName: string;
    avatar?: string;
  } | null;
  /** E-mail para os avisos da assinatura (null no modo demo). */
  contact: ContactView | null;
  overlayKey: string;
  twitch: {
    configured: boolean;
    streamerConnected: boolean;
    botConnected: boolean;
    botName: string | null;
    chatListening: boolean;
    /** Motivo de não estar ouvindo o chat (erro da Twitch), se houver. */
    chatError: string | null;
  };
  simulator: SimulatorStatus;
}

export interface SimulatorStatus {
  running: boolean;
  viewers: number;
  messagesPerSecond: number;
  subRatio: number;
  /** Espectadores de teste compram itens da loja (desligado: ninguém compra nada). */
  shop: boolean;
}

// ─── Catálogo da plataforma ─────────────────────────────────

export type GameId =
  'boss' | 'race' | 'duel' | 'royale' | 'kite' | 'penalty' | 'defense' | 'termo' | 'challenge' | 'fishing' | 'avatars' | 'expedition' | 'shop' | 'giveaway' | 'quiz' | 'teams' | 'missions';

export interface GameInfo {
  id: GameId;
  name: string;
  tagline: string;
  description: string;
  status: 'active' | 'soon';
  commands: string[];
}

/** Minigames da Clipei. Os "soon" aparecem no catálogo como em breve. */
export const GAMES: GameInfo[] = [
  {
    id: 'boss',
    name: 'Boss coletivo',
    tagline: 'O chat inteiro contra um chefe',
    description: 'Cada pessoa vira um mini-herói na arena. Bits, subs e pontos viram golpes especiais.',
    status: 'active',
    commands: ['!atk', '!ult'],
  },
  {
    id: 'race',
    name: 'Corrida',
    tagline: 'O chat inteiro na pista',
    description: 'Cada pessoa vira um piloto num circuito visto de cima. Obstáculos na pista, janelas de turbo e apoios que viram foguetes e cascas de banana.',
    status: 'active',
    commands: ['!correr', '!turbo', '!palpite'],
  },
  {
    id: 'duel',
    name: 'Duelo',
    tagline: 'X1 no velho oeste',
    description: 'Os dois primeiros que digitarem !duelo se encaram na rua do saloon. No FOGO!, quem sacar primeiro atira, mas pode errar. A torcida e os apoios ajudam.',
    status: 'active',
    commands: ['!duelo', '!bang', '!1', '!2', '!palpite'],
  },
  {
    id: 'royale',
    name: 'Battle Royale',
    tagline: 'Último de pé vence',
    description: 'O chat salta de paraquedas num mapa visto de cima, pega armas e luta até sobrar um. A tempestade fecha e quem morreu vota onde cai a caixa.',
    status: 'active',
    commands: ['!entrar', '!cair', '!curar', '!caixa'],
  },
  {
    id: 'kite',
    name: 'Pipa Combate',
    tagline: 'Último no céu vence',
    description: 'Cada pessoa solta uma pipa sobre o morro. Quando as linhas cruzam, é relo: puxe, dibique ou descarregue para cortar. Pipa voada, o chat apara.',
    status: 'active',
    commands: ['!pipa', '!dibicar', '!puxar', '!descarregar', '!aparar'],
  },
  {
    id: 'penalty',
    name: 'Disputa de Pênaltis',
    tagline: 'Time contra time',
    description: 'O chat se divide em dois times. Quem bate vota o canto, quem defende vota o pulo do goleiro. Cinco cobranças cada e morte súbita.',
    status: 'active',
    commands: ['!a', '!b', '!esq', '!meio', '!dir', '!palpite'],
  },
  {
    id: 'defense',
    name: 'Defesa da Base',
    tagline: 'O chat inteiro contra as ondas',
    description: 'Monstros chegam em ondas e cada pessoa vira uma torre: arqueiro, mago ou canhão. Entre as ondas o chat vota a melhoria. Se a base cair, acabou.',
    status: 'active',
    commands: ['!arqueiro', '!mago', '!canhao', '!atk', '!muralha', '!gelo', '!fogo'],
  },
  {
    id: 'termo',
    name: 'Termo do Chat',
    tagline: 'Adivinhe a palavra de 5 letras',
    description: 'A palavra secreta no estilo Termo: o chat chuta com !t, as letras ficam verdes no lugar certo e amarelas fora do lugar. Quem acerta primeiro leva os pontos.',
    status: 'active',
    commands: ['!t palavra', '!termo'],
  },
  {
    id: 'fishing',
    name: 'Pescaria da Live',
    tagline: 'Roda a live inteira',
    description: 'Um lago discreto no canto da tela: o chat pesca quando quiser, monta a coleção de peixes e disputa o ranking da semana. Saiu lendário, o chat inteiro fica sabendo.',
    status: 'active',
    commands: ['!pescar', '!peixes', '!ranking'],
  },
  {
    id: 'avatars',
    name: 'Avatares do Chat',
    tagline: 'O chat andando pela tela',
    description: 'Quem fala no chat vira um personagem de pixel art que anda na base da tela, com o nome em cima e a fala num balão. Pula, dança e troca de visual por comando.',
    status: 'active',
    commands: ['!pular', '!dançar', '!avatar mago', '!trocar'],
  },
  {
    id: 'expedition',
    name: 'Expedição do Chat',
    tagline: 'RPG idle que roda a live inteira',
    description:
      'O chat vira uma guilda de heróis que atravessa andares numa faixa discreta da tela. Quem assiste sobe de nível sozinho, quem conversa bate mais forte e os apoios viram Fúria. O progresso fica salvo de uma live para outra.',
    status: 'active',
    commands: ['!classe mago', '!skill', '!heroi', '!expedicao'],
  },
  {
    id: 'giveaway',
    name: 'Sorteio do Chat',
    tagline: 'Sorteio justo, com roleta na tela',
    description: 'Abra um sorteio, o chat entra com !participar e a roleta escolhe o ganhador na tela, com confete. Subs podem ter mais sorte, dá para sortear vários e o ganhador confirma no chat.',
    status: 'active',
    commands: ['!participar', '!sorteio'],
  },
  {
    id: 'shop',
    name: 'Moedas e Loja',
    tagline: 'O chat junta moedas e veste o avatar',
    description:
      'Quem assiste e conversa ganha moedas do canal e compra chapéus, pets, capas e efeitos para o próprio avatar, tudo pelo chat. Você escolhe o nome da moeda, quanto rende e o preço de cada item.',
    status: 'active',
    commands: ['!moedas', '!loja', '!comprar cartola', '!usar espada'],
  },
  {
    id: 'quiz',
    name: 'Quiz gamer',
    tagline: 'Perguntas de games, o mais rápido leva',
    description: 'Perguntas por tema (FPS, MOBA, retrô). O chat responde com !a !b !c !d.',
    status: 'soon',
    commands: ['!a', '!b', '!c', '!d'],
  },
  {
    id: 'teams',
    name: 'Batalha de equipes',
    tagline: 'Vermelho contra azul',
    description: 'O chat se divide em dois times e disputa rodadas com placar ao vivo.',
    status: 'soon',
    commands: ['!time', '!atk'],
  },
  {
    id: 'challenge',
    name: 'Desafios do Chat',
    tagline: 'O chat escolhe o desafio do streamer',
    description: 'Você cadastra os seus desafios, o chat vota qual você vai cumprir e ele fica na tela com o tempo correndo. Cumpriu ou não? O chat fica sabendo.',
    status: 'active',
    commands: ['!1 !2 !3', '!sugerir', '!desafio'],
  },
  {
    id: 'missions',
    name: 'Missões da comunidade',
    tagline: 'Metas que a live cumpre junto',
    description: 'Objetivos da live e da semana com barra de progresso no overlay.',
    status: 'soon',
    commands: [],
  },
];

// ─── Planos e assinatura ─────────────────────────────────────

export type BillingCycle = 'monthly' | 'yearly';

export const TRIAL_DAYS = 7;
export const FOUNDER_SLOTS = 10;
/** Desconto dos Fundadores, válido em todas as renovações. */
export const FOUNDER_DISCOUNT = 0.2;
const DAY = 86_400_000;

export interface PlanOffer {
  id: BillingCycle;
  name: string;
  /** Preço cheio do ciclo (R$). */
  price: number;
  months: number;
  note: string;
  highlight?: boolean;
}

/** Ciclos de cobrança (valem para os dois planos pagos). */
export const PLAN_OFFERS: PlanOffer[] = [
  { id: 'monthly', name: 'Mensal', price: 39.9, months: 1, note: 'Sem fidelidade' },
  { id: 'yearly', name: 'Anual', price: 399, months: 12, note: '2 meses grátis', highlight: true },
];

// ─── Planos: Grátis, Essencial e Completo ───────────────────

export type PlanId = 'essencial' | 'completo';
/** O que a conta pode usar agora (teste e passes liberam o Completo). */
export type AccessTier = 'gratis' | PlanId;
export type PassId = 'pass24h' | 'pass7d';

/** Preço cheio de cada plano pago, por ciclo (R$). */
export const PLAN_PRICES: Record<PlanId, Record<BillingCycle, number>> = {
  essencial: { monthly: 24.9, yearly: 249 },
  completo: { monthly: 39.9, yearly: 399 },
};
/** Quem já assinava antes dos planos novos continua pagando o preço antigo do Completo. */
export const LEGACY_PRICES: Record<BillingCycle, number> = { monthly: 29.9, yearly: 299 };
/** Quantos dias vencido o preço antigo ainda vale (depois disso, preço novo). */
export const LEGACY_GRACE_DAYS = 15;

/** Minigames que o Essencial escolhe (pescaria e expedição já vêm liberadas). */
export const ESSENCIAL_PICKS = 3;
/** Depois de completar a escolha, dá para trocar de novo a cada 30 dias. */
export const PICKS_CHANGE_DAYS = 30;

export const PASSES: Record<PassId, { name: string; short: string; hours: number; price: number; note: string }> = {
  pass24h: { name: 'Passe de 24 horas', short: '24 horas', hours: 24, price: 9.9, note: 'Para uma live especial' },
  pass7d: { name: 'Passe de 7 dias', short: '7 dias', hours: 168, price: 19.9, note: 'Para uma semana de evento' },
};
export const PASS_IDS = Object.keys(PASSES) as PassId[];

export const TIER_INFO: Record<AccessTier, { name: string; tagline: string; features: string[] }> = {
  gratis: {
    name: 'Grátis',
    tagline: 'Para começar sem pagar nada',
    features: ['Pescaria da Live completa', 'Boss coletivo', 'Sorteios, moedas, loja e avatares', 'Marca “feito com Clipei” no overlay'],
  },
  essencial: {
    name: 'Essencial',
    tagline: 'Só os minigames que você usa',
    features: [`${ESSENCIAL_PICKS} minigames à sua escolha`, 'Pescaria e Expedição do Chat liberadas', 'Sorteios, moedas, loja e avatares', 'Sem marca no overlay', 'Troca os minigames a cada 30 dias'],
  },
  completo: {
    name: 'Completo',
    tagline: 'Tudo liberado, inclusive os próximos',
    features: [
      'Todos os minigames, inclusive os próximos',
      'Modo Loop: minigames se revezando sozinhos',
      'Recompensas de pontos do canal na pescaria',
      'Maldições da pescaria e clip automático da vitória',
      'Sem marca no overlay',
    ],
  },
};

/** Recursos que dependem do plano. */
export type PlanFeature = LoopGameId | 'fishing' | 'expedition' | 'giveaway' | 'loop' | 'fishRewards' | 'curses' | 'autoclip';

const FEATURE_EXTRA: Record<Exclude<PlanFeature, LoopGameId>, string> = {
  fishing: 'Pescaria',
  expedition: 'Expedição do Chat',
  giveaway: 'Sorteios',
  loop: 'Modo Loop',
  fishRewards: 'Recompensas de pontos do canal',
  curses: 'Maldições da pescaria',
  autoclip: 'Clip automático',
};
/** Nome do recurso (função: LOOP_GAME_INFO é declarado mais abaixo). */
export function featureName(f: PlanFeature): string {
  return f in FEATURE_EXTRA ? FEATURE_EXTRA[f as keyof typeof FEATURE_EXTRA] : (LOOP_GAME_INFO[f as LoopGameId]?.name ?? f);
}

/** O plano libera esse recurso? (`picks` = minigames escolhidos no Essencial) */
export function tierCan(tier: AccessTier, picks: readonly string[], f: PlanFeature): boolean {
  if (tier === 'completo') return true;
  if (f === 'fishing' || f === 'giveaway') return true;
  if (f === 'boss' && tier === 'gratis') return true;
  if (tier === 'essencial') {
    if (f === 'expedition') return true;
    if ((LOOP_GAMES as string[]).includes(f)) return picks.includes(f);
  }
  return false;
}

/** Plano mais barato que libera o recurso (para o convite de upgrade). */
export function tierFor(f: PlanFeature): AccessTier {
  if (tierCan('gratis', [], f)) return 'gratis';
  if (f === 'expedition' || (LOOP_GAMES as string[]).includes(f)) return 'essencial';
  return 'completo';
}

export const planOffer = (cycle: BillingCycle) => PLAN_OFFERS.find((o) => o.id === cycle)!;

/**
 * Preço do ciclo, com o desconto de Fundador quando for o caso (e o preço antigo de quem já assinava).
 * `partner`: primeiro pagamento de quem veio pelo link de um parceiro (soma com o de Fundador).
 */
export function offerPrice(cycle: BillingCycle, founder = false, plan: PlanId = 'completo', legacy = false, partner = false) {
  const base = legacy && plan === 'completo' ? LEGACY_PRICES[cycle] : PLAN_PRICES[plan][cycle];
  return Math.round(base * (founder ? 1 - FOUNDER_DISCOUNT : 1) * (partner ? 1 - PARTNER_DISCOUNT : 1) * 100) / 100;
}

// ─── Parceiros ───────────────────────────────────────────────

/** Desconto de quem assina pelo link de um parceiro (só no primeiro pagamento). */
export const PARTNER_DISCOUNT = 0.15;
/** Dias do Completo que o parceiro ganha por pessoa que assina pelo link dele. */
export const PARTNER_REWARD_DAYS = 7;
/** Por quantos dias a indicação vale depois do clique no link. */
export const PARTNER_LINK_DAYS = 30;

/** Código do parceiro: vai no link (/p/<código>) e pode ser digitado na página do Plano. */
export function cleanPartnerCode(raw: unknown): string | null {
  const code = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/^@/, '');
  return /^[a-z0-9_]{3,20}$/.test(code) ? code : null;
}

/** Quem indicou esta conta (vale até o primeiro pagamento de um plano). */
export interface Referral {
  partnerId: string;
  at: number;
}

/** Uma assinatura feita pelo link do parceiro. */
export interface PartnerSale {
  /** conta que assinou (só para a Clipei; o parceiro não vê) */
  channelId: string;
  at: number;
  plan: PlanId;
  cycle: BillingCycle;
  /** dias do Completo que a venda deu ao parceiro */
  days: number;
  /** onde os dias entraram: no período da assinatura ou como passe */
  into: 'period' | 'pass';
  /** pagamento na InfinitePay (null = registrado pelo admin) */
  paymentId: string | null;
  status: 'approved' | 'refunded';
}

/** O que o parceiro vê na aba dele. */
export interface PartnerView {
  code: string;
  link: string;
  name: string;
  /** aceitou as regras da parceria (null = ainda não) */
  acceptedAt: number | null;
  clicks: number;
  /** contas que chegaram pelo link (com assinatura ou não) */
  signups: number;
  sales: Pick<PartnerSale, 'at' | 'plan' | 'cycle' | 'days' | 'status'>[];
  /** dias do Completo já ganhos (sem as vendas devolvidas) */
  daysEarned: number;
}

/** Dados públicos do parceiro (página do link e arte do OBS). */
export interface PublicPartner {
  code: string;
  name: string;
  avatar: string | null;
}

/** Indicação que está valendo para a conta (desconto no primeiro pagamento). */
export interface ReferralView {
  code: string;
  name: string;
  expiresAt: number;
}

export interface AdminPartner {
  channelId: string;
  name: string;
  login: string;
  code: string;
  active: boolean;
  invitedAt: number;
  acceptedAt: number | null;
  clicks: number;
  signups: number;
  sales: (PartnerSale & { name: string })[];
  daysEarned: number;
}

export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Assinatura guardada por canal. O teste começa na primeira conexão. */
export interface Subscription {
  trialEndsAt: number;
  cycle: BillingCycle | null;
  /** Fim do período pago (null = nunca assinou). */
  periodEnd: number | null;
  /** 1..FOUNDER_SLOTS para os primeiros assinantes. O selo é para sempre. */
  founderNumber: number | null;
  /** Ativada pela equipe sem cobrança (não ocupa vaga de Fundador). */
  courtesy: boolean;
  provider: 'manual' | 'infinitepay' | null;
  /** Primeira vez que pagou. */
  since: number | null;
  /** Pagamentos online já processados (mais recentes primeiro, até 24). */
  payments?: PaymentRecord[];
  /** Plano pago (sem valor = Completo, como eram as assinaturas antigas). */
  plan?: PlanId;
  /** Minigames escolhidos no Essencial. */
  picks?: LoopGameId[];
  /** Última troca dos minigames escolhidos (trava por 30 dias). */
  picksAt?: number | null;
  /** Passe ativo até (libera o Completo). */
  passUntil?: number | null;
  /** Já assinava antes dos planos novos: paga o preço antigo do Completo. */
  priceLock?: 'v1' | null;
  /** Avisos de vencimento por e-mail já enviados para o período `periodEnd` (dias antes: 5, 2, 0). */
  reminders?: { periodEnd: number; sent: number[] };
  /** Chegou pelo link ou código de um parceiro. */
  referral?: Referral;
  /** Versão do modelo (2 = planos Grátis/Essencial/Completo). */
  v?: 2;
}

/** Um pagamento pela InfinitePay, como a Clipei registrou. */
export interface PaymentRecord {
  /** transaction_nsu da InfinitePay */
  id: string;
  cycle: BillingCycle;
  /** valor cobrado, em reais */
  amount: number;
  /** approved = liberou o período; refunded = devolvido pelo admin (período descontado). */
  status: 'approved' | 'refunded';
  /** pix | credit_card */
  method: string | null;
  installments: number;
  receiptUrl: string | null;
  at: number;
  /** pagamento de teste do admin (R$ 1,00) */
  test: boolean;
  /** plano comprado (sem valor = Completo) */
  plan?: PlanId;
  /** passe comprado (aí `cycle` não vale) */
  pass?: PassId;
}

export type SubscriptionStatus = 'trial' | 'active' | 'expired';

export interface BillingView {
  status: SubscriptionStatus;
  cycle: BillingCycle | null;
  trialEndsAt: number;
  periodEnd: number | null;
  founderNumber: number | null;
  courtesy: boolean;
  /** Dias restantes do teste ou do período pago (arredondado para cima). */
  daysLeft: number;
  /** Preço que essa conta paga no ciclo atual (null em teste/cortesia). */
  price: number | null;
  /** Último pagamento online (InfinitePay). */
  lastPayment: PaymentRecord | null;
  /** O que está liberado agora (teste e passe = Completo; vencido = Grátis). */
  tier: AccessTier;
  /** Plano pago do período (null em teste ou se nunca assinou). */
  plan: PlanId | null;
  picks: LoopGameId[];
  /** Até quando a troca dos minigames do Essencial está travada (null = pode trocar). */
  picksLockedUntil: number | null;
  passUntil: number | null;
  /** Paga o preço antigo do Completo. */
  legacy: boolean;
}

export function newTrial(now = Date.now()): Subscription {
  return {
    trialEndsAt: now + TRIAL_DAYS * DAY,
    cycle: null,
    periodEnd: null,
    founderNumber: null,
    courtesy: false,
    provider: null,
    since: null,
    v: 2,
  };
}

/** O preço antigo do Completo ainda vale? (só para quem já assinava e não deixou vencer por muito tempo) */
export function legacyPrice(sub: Subscription, now = Date.now()) {
  return sub.priceLock === 'v1' && (sub.plan ?? 'completo') === 'completo' && !!sub.periodEnd && sub.periodEnd > now - LEGACY_GRACE_DAYS * DAY;
}

/** O que a conta pode usar agora. */
export function accessTier(sub: Subscription, now = Date.now()): AccessTier {
  if (sub.passUntil && sub.passUntil > now) return 'completo';
  const st = subscriptionStatus(sub, now);
  if (st === 'trial') return 'completo';
  if (st === 'active') return sub.courtesy ? 'completo' : (sub.plan ?? 'completo');
  return 'gratis';
}

/** Até quando a troca dos minigames do Essencial está travada. */
export function picksLockedUntil(sub: Subscription, now = Date.now()) {
  if (!sub.picksAt || (sub.picks?.length ?? 0) < ESSENCIAL_PICKS) return null;
  const until = sub.picksAt + PICKS_CHANGE_DAYS * DAY;
  return until > now ? until : null;
}

export function subscriptionStatus(sub: Subscription, now = Date.now()): SubscriptionStatus {
  if (sub.periodEnd && sub.periodEnd > now) return 'active';
  if (sub.trialEndsAt > now && !sub.periodEnd) return 'trial';
  return 'expired';
}

export function billingView(sub: Subscription, now = Date.now()): BillingView {
  const status = subscriptionStatus(sub, now);
  const end = status === 'active' ? sub.periodEnd! : sub.trialEndsAt;
  return {
    status,
    cycle: sub.cycle,
    trialEndsAt: sub.trialEndsAt,
    periodEnd: sub.periodEnd,
    founderNumber: sub.founderNumber,
    courtesy: sub.courtesy,
    daysLeft: status === 'expired' ? 0 : Math.max(0, Math.ceil((end - now) / DAY)),
    price: sub.cycle && !sub.courtesy ? offerPrice(sub.cycle, sub.founderNumber != null, sub.plan ?? 'completo', legacyPrice(sub, now)) : null,
    lastPayment: sub.payments?.[0] ?? null,
    tier: accessTier(sub, now),
    plan: sub.periodEnd ? (sub.plan ?? 'completo') : null,
    picks: sub.picks ?? [],
    picksLockedUntil: picksLockedUntil(sub, now),
    passUntil: sub.passUntil && sub.passUntil > now ? sub.passUntil : null,
    legacy: legacyPrice(sub, now),
  };
}

/** Soma meses de calendário (dia 31 cai no último dia do mês seguinte). */
export function addMonths(from: number, months: number) {
  const d = new Date(from);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return d.getTime();
}

/** Uma luta encerrada (histórico no Início). */
export interface FightRecord {
  at: number;
  skin: BossSkinId;
  name: string;
  result: 'victory' | 'escaped' | 'stopped';
  durationMs: number;
  participants: number;
  totalHits: number;
  maxHp: number;
  finalBlow: string | null;
  top: string | null;
}

// ─── Painel de administração ────────────────────────────────

export interface AdminOverview {
  /** ADMIN_LOGINS não definido: qualquer conta vira admin (só em desenvolvimento). */
  openAdmin: boolean;
  platforms: { twitch: boolean; kick: boolean; youtube: boolean };
  /** Uso estimado da cota diária do YouTube (zera à meia-noite do Pacífico). */
  youtubeQuota: {
    day: string;
    units: number;
    limit: number;
    sends: number;
    sendLimit: number;
    checks: number;
    streams: number;
  };
  bot: {
    connected: boolean;
    name: string | null;
    login: string | null;
    missingScopes: string[];
  };
  channels: {
    id: string;
    displayName: string;
    login: string;
    platforms: Platform[];
    chatListening: boolean;
    overlays: number;
    fights: number;
    lastFightAt: number | null;
    /** última atividade registrada na auditoria (minigame, pescaria, live, painel…) */
    lastActiveAt: number | null;
    /** minigames nos últimos 7 dias (sem contar testes) */
    games7d: number;
    connectedAt: number;
    billing: BillingView;
    /** e-mail de contato do streamer ('' = não informado) */
    email: string;
    /** avisos de vencimento já enviados para o período atual (dias antes: 5, 2, 0) */
    remindersSent: number[];
    /** código do parceiro que indicou a conta */
    referredBy: string | null;
  }[];
  partners: AdminPartner[];
  founders: { used: number; total: number };
  /** envio de e-mails configurado no servidor */
  emailReady: boolean;
  /** visitas, logins e contas novas por dia (do mais recente para o mais antigo) */
  funnel: FunnelDay[];
}

// ─── Corrida ────────────────────────────────────────────────

export type RaceTrackId = 'neon' | 'deserto' | 'gelo' | 'castelo';

export const RACE_TRACKS: Record<RaceTrackId, { name: string; title: string }> = {
  neon: { name: 'Cidade Neon', title: 'Asfalto e luzes' },
  deserto: { name: 'Deserto', title: 'Areia, cactos e calor' },
  gelo: { name: 'Pista de Gelo', title: 'Neve e pinheiros' },
  castelo: { name: 'Castelo', title: 'Pedra, tochas e fosso' },
};
export const RACE_TRACK_IDS = Object.keys(RACE_TRACKS) as RaceTrackId[];
export const isRaceTrack = (v: unknown): v is RaceTrackId => typeof v === 'string' && v in RACE_TRACKS;

export interface RaceConfig {
  track: RaceTrackId;
  /** Tempo de inscrição (!correr), em segundos. */
  joinSec: number;
  laps: number;
  maxRunners: number;
  /** Completa com pilotos da Clipei (CPU) até 4 na pista. */
  fillBots: boolean;
}

export const DEFAULT_RACE_CONFIG: RaceConfig = {
  track: 'neon',
  joinSec: 45,
  laps: 2,
  maxRunners: 60,
  fillBots: true,
};
export const RACE_LIMITS = {
  joinSec: [15, 120],
  laps: [1, 3],
  maxRunners: [4, 150],
} as const;

export function normalizeRaceConfig(c: Partial<RaceConfig> | undefined): RaceConfig {
  const d = DEFAULT_RACE_CONFIG;
  const num = (v: unknown, def: number, [min, max]: readonly [number, number]) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  return {
    track: isRaceTrack(c?.track) ? c.track : d.track,
    joinSec: num(c?.joinSec, d.joinSec, RACE_LIMITS.joinSec),
    laps: num(c?.laps, d.laps, RACE_LIMITS.laps),
    maxRunners: num(c?.maxRunners, d.maxRunners, RACE_LIMITS.maxRunners),
    fillBots: c?.fillBots !== false,
  };
}

/** lobby = inscrições; running = largada (contagem até startedAt) e corrida. */
export type RaceStatus = 'idle' | 'lobby' | 'running' | 'finished' | 'stopped';

export interface RaceRosterEntry {
  name: string;
  color: string;
  bot?: boolean;
}

/** [índice no roster, progresso ×1e4 (voltas), posição lateral −100..100, velocidade ×1e5 (voltas/s), flags RACE_FLAG] */
export type RaceRunnerTuple = [number, number, number, number, number];

export const RACE_FLAG = {
  boost: 1,
  stumble: 2,
  shield: 4,
  finished: 8,
  rocket: 16,
} as const;

export interface RaceObstacle {
  id: number;
  kind: 'banana' | 'oil';
  /** posição em voltas (0..laps) */
  p: number;
  /** −1..1 através da pista */
  lat: number;
}

export type RaceEventKind = 'join' | 'turbo' | 'trip' | 'rocket' | 'shield' | 'banana' | 'hit' | 'blocked' | 'finish' | 'raid';

export interface RaceEvent {
  id: number;
  kind: RaceEventKind;
  /** índice no roster (−1 = ninguém em especial) */
  who: number;
  label?: string;
  place?: number;
}

export interface RacePodiumEntry {
  name: string;
  color: string;
  timeMs: number | null;
  bot?: boolean;
}

export interface RaceSnapshot {
  status: RaceStatus;
  track: RaceTrackId;
  laps: number;
  maxRunners: number;
  lobbyEndsAt: number | null;
  /** Momento da largada (antes dele: contagem 3, 2, 1). */
  startedAt: number | null;
  /** Limite de tempo da corrida. */
  endsAt: number | null;
  finishedAt: number | null;
  serverNow: number;
  rosterVersion: number;
  /** Só vem quando muda (ou na conexão): nomes e cores por índice. */
  roster?: RaceRosterEntry[];
  runners: RaceRunnerTuple[];
  obstacles: RaceObstacle[];
  turbo: { open: boolean; until: number | null; nextAt: number | null };
  events: RaceEvent[];
  /** Índices do roster na ordem atual (até 5). */
  leaders: number[];
  podium: RacePodiumEntry[];
  /** Pessoas (sem contar CPU). */
  participants: number;
}

// ─── Duelo ──────────────────────────────────────────────────

export type DuelSceneId = 'saloon' | 'deserto' | 'fantasma';

export const DUEL_SCENES: Record<DuelSceneId, { name: string; title: string }> = {
  saloon: { name: 'Rua do Saloon', title: 'Meio-dia, sol a pino' },
  deserto: { name: 'Pôr do sol', title: 'Mesas e céu laranja' },
  fantasma: { name: 'Cidade fantasma', title: 'Lua cheia e silêncio' },
};
export const DUEL_SCENE_IDS = Object.keys(DUEL_SCENES) as DuelSceneId[];

export interface DuelConfig {
  /** 1 = X1 (um tiro decide), 3 = melhor de 3. */
  bestOf: 1 | 3;
  scene: DuelSceneId;
  /** Tempo para aparecerem os dois duelistas (!duelo), em segundos. */
  joinSec: number;
  /** Torcida do chat (!1 / !2) dá um bônus pequeno de mira. */
  cheer: boolean;
  /** Tempo de torcida antes da contagem (com os dois duelistas na tela), em segundos. */
  cheerSec: number;
}

export const DEFAULT_DUEL_CONFIG: DuelConfig = {
  bestOf: 1,
  scene: 'saloon',
  joinSec: 60,
  cheer: true,
  cheerSec: 15,
};

export function normalizeDuelConfig(c: Partial<DuelConfig> | undefined): DuelConfig {
  const join = Math.round(Number(c?.joinSec));
  return {
    bestOf: Number(c?.bestOf) === 3 ? 3 : 1,
    scene: c?.scene && c.scene in DUEL_SCENES ? c.scene : 'saloon',
    joinSec: Number.isFinite(join) ? Math.min(180, Math.max(15, join)) : 60,
    cheer: c?.cheer !== false,
    cheerSec: Number.isFinite(Math.round(Number(c?.cheerSec))) ? Math.min(60, Math.max(5, Math.round(Number(c?.cheerSec)))) : 15,
  };
}

/**
 * lobby: esperando os 2 duelistas · intro: encarada · countdown: 3, 2, 1 ·
 * wait: silêncio antes do FOGO · fire: valendo! · round: fim da rodada ·
 * finished / stopped: acabou.
 */
export type DuelStatus = 'idle' | 'lobby' | 'intro' | 'countdown' | 'wait' | 'fire' | 'round' | 'finished' | 'stopped';

export interface DuelistView {
  name: string;
  color: string;
  /** +15% de mira (pontos do canal) */
  aim: boolean;
  /** aguenta 1 tiro (bits) */
  vest: boolean;
  /** primeiro tiro não erra (sub) */
  gold: boolean;
  /** atirou antes do FOGO: arma travada */
  jammed: boolean;
}

export type DuelEventKind = 'join' | 'shot' | 'miss' | 'hit' | 'vest' | 'jam' | 'item' | 'round' | 'draw' | 'win';

export interface DuelEvent {
  id: number;
  kind: DuelEventKind;
  /** 0 ou 1 = duelista; −1 = nenhum */
  who: number;
  /** item recebido ('aim' | 'vest' | 'gold') ou nome de quem apoiou */
  item?: 'aim' | 'vest' | 'gold';
  label?: string;
}

export interface DuelSnapshot {
  status: DuelStatus;
  scene: DuelSceneId;
  bestOf: 1 | 3;
  round: number;
  score: [number, number];
  players: DuelistView[];
  /** torcida: [!1, !2] */
  cheers: [number, number];
  cheerOn: boolean;
  /** fim da fase atual (lobby, intro, contagem); null no FOGO */
  phaseEndsAt: number | null;
  /** vencedor da rodada/duelo (0, 1) ou null */
  winner: number | null;
  serverNow: number;
  events: DuelEvent[];
}

// ─── Battle Royale ──────────────────────────────────────────

export type RoyaleRegionId = 'cidade' | 'floresta' | 'porto' | 'fazenda';

/** Regiões do mapa (960×540 lógicos). Mais caixas onde é mais perigoso. */
export const ROYALE_REGIONS: Record<RoyaleRegionId, { name: string; x: number; y: number; w: number; h: number; crates: number }> = {
  cidade: { name: 'Cidade', x: 120, y: 70, w: 290, h: 190, crates: 16 },
  porto: { name: 'Porto', x: 590, y: 60, w: 270, h: 170, crates: 11 },
  fazenda: { name: 'Fazenda', x: 80, y: 320, w: 300, h: 170, crates: 10 },
  floresta: { name: 'Floresta', x: 570, y: 300, w: 300, h: 190, crates: 10 },
};
export const ROYALE_REGION_IDS = Object.keys(ROYALE_REGIONS) as RoyaleRegionId[];

export const ROYALE_WEAPONS = [
  { name: 'Pistola', color: '#c9ced4' },
  { name: 'Escopeta', color: '#3ddc6b' },
  { name: 'Fuzil', color: '#4aa8ff' },
  { name: 'Sniper', color: '#b46bff' },
  { name: 'Lendária', color: '#ffc83d' },
] as const;

export interface RoyaleConfig {
  /** Embarque (!entrar / !cair), em segundos. */
  joinSec: number;
  maxPlayers: number;
  /** Completa com CPU até 10 jogadores. */
  fillBots: boolean;
  /** Tela cheia (recomendado) mesmo com o overlay no modo sobreposto. Desligado = janela no tamanho e posição do overlay. */
  fullscreen: boolean;
}

export function normalizeRoyaleConfig(c: Partial<RoyaleConfig> | undefined): RoyaleConfig {
  const num = (v: unknown, def: number, min: number, max: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  return {
    joinSec: num(c?.joinSec, 60, 15, 180),
    maxPlayers: num(c?.maxPlayers, 100, 10, 100),
    fillBots: c?.fillBots !== false,
    fullscreen: c?.fullscreen !== false,
  };
}

/** lobby = embarque · drop = paraquedas · play = luta · finished / stopped. */
export type RoyaleStatus = 'idle' | 'lobby' | 'drop' | 'play' | 'finished' | 'stopped';

export interface RoyaleRosterEntry {
  name: string;
  color: string;
  bot?: boolean;
  region: RoyaleRegionId;
}

/** [índice, x, y, vida 0-100, colete 0-100, arma (−1 sem arma, 0-4), flags ROYALE_FLAG, abates] */
export type RoyalePlayerTuple = [number, number, number, number, number, number, number, number];
export const ROYALE_FLAG = { alive: 1, healing: 2, storm: 4 } as const;

export interface RoyaleZone {
  cx: number;
  cy: number;
  r: number;
  /** próximo círculo (para onde está fechando ou vai fechar) */
  nx: number;
  ny: number;
  nr: number;
  stage: number;
  /** quando começa a fechar (ou null se já está fechando / final) */
  closesAt: number | null;
  /** fim do fechamento atual (null se parado) */
  shrinkEndsAt: number | null;
}

export interface RoyaleCrate {
  id: number;
  x: number;
  y: number;
  /** caixa de suprimentos (lendária) */
  supply?: boolean;
  /** caixa de suprimentos ainda caindo até este instante */
  landsAt?: number;
}

export type RoyaleEventKind = 'shot' | 'kill' | 'storm' | 'heal' | 'loot' | 'supply' | 'bomb' | 'item' | 'win';

export interface RoyaleEvent {
  id: number;
  kind: RoyaleEventKind;
  /** quem atirou / matou / curou */
  a: number;
  /** alvo / vítima (−1 = nenhum) */
  b: number;
  hit?: boolean;
  weapon?: number;
  x?: number;
  y?: number;
  label?: string;
}

export interface RoyaleSnapshot {
  status: RoyaleStatus;
  fullscreen: boolean;
  lobbyEndsAt: number | null;
  /** fim da queda de paraquedas */
  dropEndsAt: number | null;
  startedAt: number | null;
  serverNow: number;
  rosterVersion: number;
  roster?: RoyaleRosterEntry[];
  players: RoyalePlayerTuple[];
  cratesVersion: number;
  crates?: RoyaleCrate[];
  zone: RoyaleZone;
  /** votação da caixa: [cidade, floresta, porto, fazenda] e quando cai */
  vote: { counts: Record<RoyaleRegionId, number>; endsAt: number | null };
  alive: number;
  /** pessoas (sem CPU) */
  participants: number;
  /** contagem por região no embarque */
  regions: Record<RoyaleRegionId, number>;
  events: RoyaleEvent[];
  winner: number | null;
  /** top abates: índices do roster */
  topKills: number[];
}

// ─── Pipa Combate ────────────────────────────────────────────

/** Céu visto de lado, 960×540 lógicos. */
export const KITE_MODELS = [
  { id: 'pipa', name: 'Pipa' },
  { id: 'raia', name: 'Raia' },
  { id: 'capucheta', name: 'Capucheta' },
  { id: 'arraia', name: 'Arraia' },
  { id: 'peixinho', name: 'Peixinho' },
] as const;
export type KiteModelId = (typeof KITE_MODELS)[number]['id'];

/** Linhas inventadas (nada de cerol ou chilena). `power` pesa no relo. */
export const KITE_LINES = [
  { name: 'Linha Comum', color: '#f2efe6', power: 1 },
  { name: 'Linha Neon', color: '#39f3ff', power: 1.2 },
  { name: 'Linha Diamante', color: '#c08bff', power: 1.45 },
  { name: 'Linha Dourada', color: '#ffc83d', power: 1.7 },
] as const;

/** Largura de cada casa do morro (px lógicos). */
export const KITE_HOUSE_W = 48;

/** Altura do telhado (laje) da casa em x: mesma conta no servidor e no desenho. */
export function kiteRoofY(x: number) {
  const h = Math.floor(Math.max(0, x) / KITE_HOUSE_W);
  const hill = 470 - 50 * Math.sin((h / 20) * Math.PI);
  const n = ((h * 2654435761) >>> 0) % 37;
  return Math.round(hill - n);
}

export interface KiteConfig {
  /** Inscrições (!pipa), em segundos. */
  joinSec: number;
  /** Tempo máximo da partida; acabou o tempo, vence quem cortou mais. */
  durationSec: number;
  maxPlayers: number;
  /** Completa com pipas CPU até 6. */
  fillBots: boolean;
  /** Tela cheia (recomendado) mesmo com o overlay sobreposto. Desligado = janela. */
  fullscreen: boolean;
}

export function normalizeKiteConfig(c: Partial<KiteConfig> | undefined): KiteConfig {
  const num = (v: unknown, def: number, min: number, max: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  return {
    joinSec: num(c?.joinSec, 60, 15, 180),
    durationSec: num(c?.durationSec, 180, 60, 600),
    maxPlayers: num(c?.maxPlayers, 40, 6, 60),
    fillBots: c?.fillBots !== false,
    fullscreen: c?.fullscreen !== false,
  };
}

/** lobby = inscrições · play = céu valendo · finished / stopped. */
export type KiteStatus = 'idle' | 'lobby' | 'play' | 'finished' | 'stopped';

export interface KiteRosterEntry {
  name: string;
  color: string;
  bot?: boolean;
  model: number;
  /** mão do boneco na laje */
  ax: number;
  ay: number;
}

/** [índice, x, y, flags KITE_FLAG, rabiolas, linha (0-3), cortes] */
export type KiteTuple = [number, number, number, number, number, number, number];
export const KITE_FLAG = {
  alive: 1,
  relo: 2,
  puxar: 4,
  descarregar: 8,
  stuck: 16,
  golden: 32,
  dibicar: 64,
} as const;

export interface KiteRelo {
  a: number;
  b: number;
  x: number;
  y: number;
  endsAt: number;
}

/** Pipa voada caindo: o chat apara com !aparar. */
export interface KiteVoada {
  id: number;
  x: number;
  y: number;
  /** dona (índice do roster) ou −1 (chuva de pipas do raid) */
  owner: number;
  color: string;
  model: number;
  endsAt: number;
}

export type KiteEventKind = 'relo' | 'rabiola' | 'cut' | 'aparar' | 'lost' | 'tactic' | 'gust' | 'stuck' | 'item' | 'win';

export interface KiteEvent {
  id: number;
  kind: KiteEventKind;
  /** quem cortou / quem agiu (−1 = ninguém) */
  a: number;
  /** quem foi cortado (−1 = ninguém) */
  b: number;
  x?: number;
  y?: number;
  /** tática ('puxar' | 'dibicar' | 'descarregar'), item, ou nome de quem aparou */
  label?: string;
  color?: string;
  voada?: number;
}

export interface KiteSnapshot {
  status: KiteStatus;
  fullscreen: boolean;
  lobbyEndsAt: number | null;
  startedAt: number | null;
  endsAt: number | null;
  serverNow: number;
  rosterVersion: number;
  roster?: KiteRosterEntry[];
  kites: KiteTuple[];
  relos: KiteRelo[];
  voadas: KiteVoada[];
  /** vento: −1 (para a esquerda) a 1 (para a direita) */
  wind: number;
  gust: boolean;
  alive: number;
  participants: number;
  events: KiteEvent[];
  winner: number | null;
  /** 'last' = último no céu · 'time' = acabou o tempo (mais cortes) */
  winReason: 'last' | 'time' | null;
  /** top cortes: índices do roster */
  topCuts: number[];
  /** quem mais aparou (qualquer pessoa do chat) */
  aparadores: { name: string; color: string; n: number }[];
}

// ─── Disputa de Pênaltis ─────────────────────────────────────

export const PENALTY_COLORS = [
  { color: '#ff2d3a', label: 'Vermelho' },
  { color: '#2f7dff', label: 'Azul' },
  { color: '#1fbf5b', label: 'Verde' },
  { color: '#ffc83d', label: 'Amarelo' },
  { color: '#8b5cff', label: 'Roxo' },
  { color: '#ff7a1a', label: 'Laranja' },
  { color: '#f2f2f2', label: 'Branco' },
  { color: '#1d1d24', label: 'Preto' },
] as const;

export interface PenaltyTeamConfig {
  name: string;
  color: string;
}

export interface PenaltyConfig {
  /** Escolha de times (!a / !b), em segundos. */
  joinSec: number;
  /** Janela de votação de cada cobrança, em segundos. */
  voteSec: number;
  /** Cobranças por time antes da morte súbita (3 ou 5). */
  kicks: number;
  teamA: PenaltyTeamConfig;
  teamB: PenaltyTeamConfig;
  /** Time vazio vira time da CPU (3 jogadores). */
  fillBots: boolean;
  /** Tela cheia (recomendado) mesmo com o overlay sobreposto. Desligado = janela. */
  fullscreen: boolean;
}

export function normalizePenaltyConfig(base: Partial<PenaltyConfig> | undefined, patch?: Partial<PenaltyConfig>): PenaltyConfig {
  const c = { ...(base ?? {}), ...(patch ?? {}) } as Partial<PenaltyConfig>;
  const num = (v: unknown, def: number, min: number, max: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  const team = (b: Partial<PenaltyTeamConfig> | undefined, q: Partial<PenaltyTeamConfig> | undefined, def: PenaltyTeamConfig): PenaltyTeamConfig => {
    const name =
      String(q?.name ?? b?.name ?? def.name)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 18) || def.name;
    const color = String(q?.color ?? b?.color ?? def.color);
    return { name, color: /^#[0-9a-f]{6}$/i.test(color) ? color : def.color };
  };
  return {
    joinSec: num(c.joinSec, 45, 15, 180),
    voteSec: num(c.voteSec, 12, 6, 30),
    kicks: num(c.kicks, 5, 3, 5) >= 4 ? 5 : 3,
    teamA: team(base?.teamA, patch?.teamA, {
      name: 'Vermelho',
      color: '#ff2d3a',
    }),
    teamB: team(base?.teamB, patch?.teamB, { name: 'Azul', color: '#2f7dff' }),
    fillBots: c.fillBots !== false,
    fullscreen: c.fullscreen !== false,
  };
}

/**
 * lobby = escolha de times · vote = votação da cobrança · kick = animação do chute ·
 * result = mostra o resultado · finished / stopped.
 */
export type PenaltyStatus = 'idle' | 'lobby' | 'vote' | 'kick' | 'result' | 'finished' | 'stopped';
/** 0 = esquerda · 1 = meio · 2 = direita (lado da tela) */
export type PenaltyCorner = 0 | 1 | 2;
export type PenaltyOutcome = 'goal' | 'save' | 'post' | 'out';

export interface PenaltyTeamView {
  name: string;
  color: string;
  players: number;
  score: number;
  /** cobranças já batidas, em ordem */
  marks: PenaltyOutcome[];
  /** próximo chute colocado / próxima defesa com paredão */
  placed: boolean;
  wall: boolean;
}

export interface PenaltyPerson {
  name: string;
  color: string;
}

export interface PenaltyReveal {
  corner: PenaltyCorner;
  /** 0 = rasteiro · 1 = alto */
  height: 0 | 1;
  dive: PenaltyCorner;
  outcome: PenaltyOutcome;
  /** votos [esq, meio, dir] de quem bateu e de quem defendeu */
  kickVotes: [number, number, number];
  keepVotes: [number, number, number];
}

export type PenaltyEventKind = 'join' | 'kick' | 'item' | 'win';

export interface PenaltyEvent {
  id: number;
  kind: PenaltyEventKind;
  team: 0 | 1 | -1;
  name?: string;
  color?: string;
  outcome?: PenaltyOutcome;
  /** apoio: 'colocado' | 'paredao' | 'capitao' | 'torcida' */
  label?: string;
}

export interface PenaltySnapshot {
  status: PenaltyStatus;
  fullscreen: boolean;
  serverNow: number;
  lobbyEndsAt: number | null;
  phaseEndsAt: number | null;
  teams: [PenaltyTeamView, PenaltyTeamView];
  kicks: number;
  /** quem bate agora (0 = time A, 1 = time B) */
  kicking: 0 | 1;
  /** número da cobrança atual (1, 2, 3…) do time que bate */
  round: number;
  suddenDeath: boolean;
  kicker: PenaltyPerson | null;
  keepers: [PenaltyPerson | null, PenaltyPerson | null];
  /** quantos votaram nesta cobrança (o canto só aparece na revelação) */
  votes: { kick: number; keep: number };
  reveal: PenaltyReveal | null;
  winner: 0 | 1 | null;
  /** quem mais acertou o voto no time vencedor */
  mvp: PenaltyPerson | null;
  events: PenaltyEvent[];
}

// ─── Pescaria da Live ────────────────────────────────────────

export type FishRarity = 'lixo' | 'comum' | 'incomum' | 'raro' | 'epico' | 'lendario';

export const FISH_RARITIES: Record<FishRarity, { label: string; color: string; weight: number; points: number }> = {
  lixo: { label: 'Lixo', color: '#8a8f98', weight: 8, points: 0 },
  comum: { label: 'Comum', color: '#d9e2ec', weight: 55, points: 10 },
  incomum: { label: 'Incomum', color: '#3ddc6b', weight: 22, points: 25 },
  raro: { label: 'Raro', color: '#4aa8ff', weight: 10, points: 60 },
  epico: { label: 'Épico', color: '#b46bff', weight: 4, points: 150 },
  lendario: { label: 'Lendário', color: '#ffc83d', weight: 1, points: 500 },
};

export const FISH_RARITY_ORDER: FishRarity[] = ['lixo', 'comum', 'incomum', 'raro', 'epico', 'lendario'];

/** Peixes de água doce do Brasil (e alguns achados no fundo do lago). Peso em kg. */
export const FISH_SPECIES = [
  {
    id: 'bota',
    name: 'Bota velha',
    rarity: 'lixo',
    min: 0.4,
    max: 1.2,
    color: '#5b4a3a',
  },
  {
    id: 'lata',
    name: 'Lata enferrujada',
    rarity: 'lixo',
    min: 0.1,
    max: 0.3,
    color: '#8a8f98',
  },
  {
    id: 'pneu',
    name: 'Pneu de bicicleta',
    rarity: 'lixo',
    min: 0.8,
    max: 2,
    color: '#2a2a2e',
  },
  {
    id: 'lambari',
    name: 'Lambari',
    rarity: 'comum',
    min: 0.03,
    max: 0.15,
    color: '#c9d6e3',
  },
  {
    id: 'tilapia',
    name: 'Tilápia',
    rarity: 'comum',
    min: 0.3,
    max: 1.5,
    color: '#9fb0a6',
  },
  {
    id: 'traira',
    name: 'Traíra',
    rarity: 'comum',
    min: 0.4,
    max: 2.5,
    color: '#6f7a4f',
  },
  {
    id: 'piau',
    name: 'Piau',
    rarity: 'comum',
    min: 0.2,
    max: 1.2,
    color: '#b7a37a',
  },
  {
    id: 'pacu',
    name: 'Pacu',
    rarity: 'incomum',
    min: 1,
    max: 6,
    color: '#7f8c99',
  },
  {
    id: 'tambaqui',
    name: 'Tambaqui',
    rarity: 'incomum',
    min: 2,
    max: 15,
    color: '#4d5b52',
  },
  {
    id: 'piranha',
    name: 'Piranha',
    rarity: 'incomum',
    min: 0.3,
    max: 1.5,
    color: '#d0533f',
  },
  {
    id: 'matrinxa',
    name: 'Matrinxã',
    rarity: 'incomum',
    min: 1,
    max: 4,
    color: '#a8b6c4',
  },
  {
    id: 'tucunare',
    name: 'Tucunaré',
    rarity: 'raro',
    min: 1,
    max: 8,
    color: '#d8b23a',
  },
  {
    id: 'dourado',
    name: 'Dourado',
    rarity: 'raro',
    min: 2,
    max: 18,
    color: '#f0a92a',
  },
  {
    id: 'pintado',
    name: 'Pintado',
    rarity: 'raro',
    min: 3,
    max: 30,
    color: '#9aa4ad',
  },
  {
    id: 'pirarucu',
    name: 'Pirarucu',
    rarity: 'epico',
    min: 20,
    max: 150,
    color: '#7a2f2f',
  },
  {
    id: 'jau',
    name: 'Jaú',
    rarity: 'epico',
    min: 15,
    max: 90,
    color: '#3b3a2e',
  },
  {
    id: 'arraia',
    name: 'Arraia de fogo',
    rarity: 'epico',
    min: 3,
    max: 20,
    color: '#c2562d',
  },
  {
    id: 'dourado-rei',
    name: 'Dourado Rei',
    rarity: 'lendario',
    min: 20,
    max: 40,
    color: '#ffd23d',
  },
  {
    id: 'tucunare-arco-iris',
    name: 'Tucunaré Arco-íris',
    rarity: 'lendario',
    min: 8,
    max: 15,
    color: '#ff5cf4',
  },
  {
    id: 'pirarucu-ancestral',
    name: 'Pirarucu Ancestral',
    rarity: 'lendario',
    min: 180,
    max: 300,
    color: '#ff3b3b',
  },
] as const satisfies readonly {
  id: string;
  name: string;
  rarity: FishRarity;
  min: number;
  max: number;
  color: string;
}[];
export type FishId = (typeof FISH_SPECIES)[number]['id'];

/** Peixe do catálogo do canal: os padrão e os criados pelo streamer. */
export interface FishSpecies {
  id: string;
  name: string;
  rarity: FishRarity;
  /** peso mínimo e máximo, em kg */
  min: number;
  max: number;
  color: string;
  /** emoji do peixe (opcional; os padrão usam o desenho) */
  emoji?: string;
  /** criado pelo streamer */
  custom?: boolean;
  /** chance fixa de sair em cada pesca, em % (só nos criados pelo streamer) */
  chance?: number;
}

/** Peixe criado pelo streamer. */
export interface CustomFish {
  id: string;
  name: string;
  rarity: FishRarity;
  min: number;
  max: number;
  color: string;
  emoji: string;
  /** Chance fixa em % por pesca; null = automática, pela raridade. */
  chance: number | null;
}

export const MAX_CUSTOM_FISH = 60;
export const FISH_RARITY_EMOJI: Record<FishRarity, string> = {
  lixo: '🗑️',
  comum: '⚪',
  incomum: '🟢',
  raro: '🔵',
  epico: '🟣',
  lendario: '🌟',
};

const fishSlug = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 30) || 'peixe';

export function normalizeCustomFish(list: unknown): CustomFish[] {
  if (!Array.isArray(list)) return [];
  const out: CustomFish[] = [];
  const ids = new Set<string>(FISH_SPECIES.map((f) => f.id));
  for (const raw of list.slice(0, MAX_CUSTOM_FISH)) {
    const f = (raw ?? {}) as Partial<CustomFish>;
    const name = String(f.name ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    if (!name) continue;
    const rarity = FISH_RARITY_ORDER.includes(f.rarity as FishRarity) ? (f.rarity as FishRarity) : 'comum';
    let min = Number(f.min);
    let max = Number(f.max);
    if (!Number.isFinite(min) || min <= 0) min = 0.5;
    if (!Number.isFinite(max) || max <= 0) max = Math.max(min, 2);
    min = Math.min(9999, Math.max(0.01, Math.round(min * 100) / 100));
    max = Math.min(9999, Math.max(0.01, Math.round(max * 100) / 100));
    if (max < min) [min, max] = [max, min];
    const color = typeof f.color === 'string' && /^#[0-9a-f]{6}$/i.test(f.color) ? f.color.toLowerCase() : FISH_RARITIES[rarity].color;
    const emoji = typeof f.emoji === 'string' ? [...f.emoji.trim()].slice(0, 4).join('').slice(0, 12) : '';
    let id = typeof f.id === 'string' && /^c-[a-z0-9-]{1,48}$/.test(f.id) ? f.id : `c-${fishSlug(name)}`;
    let n = 2;
    const base = id;
    while (ids.has(id)) id = `${base}-${n++}`;
    ids.add(id);
    const c = Number(f.chance);
    const chance = f.chance === null || f.chance === undefined || !Number.isFinite(c) || c <= 0 ? null : Math.min(100, Math.max(0.01, Math.round(c * 100) / 100));
    out.push({ id, name, rarity, min, max, color, emoji, chance });
  }
  return out;
}

/** Catálogo do canal: peixes padrão (se ligados) e os criados pelo streamer. Nunca fica vazio. */
export function fishCatalog(cfg: Pick<FishingConfig, 'defaultFish' | 'customFish'>): FishSpecies[] {
  const custom: FishSpecies[] = (cfg.customFish ?? []).map(({ chance, ...f }) => ({
    ...f,
    emoji: f.emoji || undefined,
    custom: true,
    ...(chance ? { chance } : {}),
  }));
  const list: FishSpecies[] = [...(cfg.defaultFish !== false ? (FISH_SPECIES as readonly FishSpecies[]) : []), ...custom];
  return list.length ? list : [...(FISH_SPECIES as readonly FishSpecies[])];
}

const round1 = (v: number) => Math.round(v * 100) / 100;

/**
 * Chance de cada peixe sair numa pesca (sem isca nem cardume), em %.
 * Peixes com chance fixa ficam com ela (se passarem de 100% juntos, dividem os 100%);
 * o resto se divide pelos outros, conforme o peso de cada raridade.
 */
export function fishChances(catalog: FishSpecies[]): Record<string, number> {
  const fixed = catalog.filter((f) => (f.chance ?? 0) > 0);
  const free = catalog.filter((f) => !((f.chance ?? 0) > 0));
  const sumFixed = fixed.reduce((a, f) => a + f.chance!, 0);
  const scale = !free.length ? 100 / (sumFixed || 1) : sumFixed > 100 ? 100 / sumFixed : 1;
  const out: Record<string, number> = {};
  for (const f of fixed) out[f.id] = f.chance! * scale;
  const rest = Math.max(0, 100 - sumFixed * scale);
  const has = new Set(free.map((f) => f.rarity));
  const total = FISH_RARITY_ORDER.reduce((a, r) => a + (has.has(r) ? FISH_RARITIES[r].weight : 0), 0) || 1;
  for (const r of FISH_RARITY_ORDER) {
    const pool = free.filter((f) => f.rarity === r);
    for (const f of pool) out[f.id] = (rest * FISH_RARITIES[r].weight) / total / pool.length;
  }
  for (const k of Object.keys(out)) out[k] = round1(out[k]);
  return out;
}

/** Chance de cada raridade no catálogo (raridade sem peixe não sai). Em %. */
export function fishRarityOdds(catalog: FishSpecies[]): Record<FishRarity, number> {
  const ch = fishChances(catalog);
  const out = Object.fromEntries(FISH_RARITY_ORDER.map((r) => [r, 0])) as Record<FishRarity, number>;
  for (const f of catalog) out[f.rarity] += ch[f.id] ?? 0;
  for (const r of FISH_RARITY_ORDER) out[r] = Math.round(out[r] * 10) / 10;
  return out;
}

/** "0,5%" / "12%" / "0,01%". */
export function chanceText(pct: number) {
  if (pct <= 0) return '0%';
  const d = pct < 0.1 ? 2 : pct < 10 ? 1 : 0;
  return `${pct.toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: 0 })}%`;
}

export type FishingCorner = 'bl' | 'br' | 'tl' | 'tr';
/** Onde fica o ranking: junto do lago, escondido ou num ponto da tela (grade 3×3 sem o centro). */
export type FishingRankPos = 'lake' | 'off' | 'tl' | 'tc' | 'tr' | 'ml' | 'mr' | 'bl' | 'bc' | 'br';
export const FISHING_RANK_POS: FishingRankPos[] = ['lake', 'off', 'tl', 'tc', 'tr', 'ml', 'mr', 'bl', 'bc', 'br'];

/** Maldição que pode vir na linha: tira moedas (fixo e/ou %) e/ou pontos do ranking. */
export interface FishCurse {
  id: string;
  name: string;
  emoji: string;
  /** moedas fixas */
  coins: number;
  /** % do saldo de moedas */
  pct: number;
  /** pontos da semana */
  points: number;
}

export const DEFAULT_CURSES: FishCurse[] = [
  {
    id: 'caveira',
    name: 'Caveira amaldiçoada',
    emoji: '💀',
    coins: 0,
    pct: 10,
    points: 0,
  },
  {
    id: 'polvo-ladrao',
    name: 'Polvo ladrão',
    emoji: '🐙',
    coins: 50,
    pct: 0,
    points: 0,
  },
  {
    id: 'fantasma',
    name: 'Fantasma do lago',
    emoji: '👻',
    coins: 0,
    pct: 5,
    points: 20,
  },
  {
    id: 'bota-maldita',
    name: 'Bota maldita',
    emoji: '🥾',
    coins: 20,
    pct: 0,
    points: 10,
  },
];
export const MAX_CURSES = 20;

export interface FishCursesConfig {
  enabled: boolean;
  /** chance de vir uma maldição em cada pesca, em % */
  chance: number;
  list: FishCurse[];
}

export function normalizeCurses(c: Partial<FishCursesConfig> | undefined): FishCursesConfig {
  const num = (v: unknown, min: number, max: number, def: number) => {
    const x = Number(v);
    return Number.isFinite(x) ? Math.max(min, Math.min(max, Math.round(x * 100) / 100)) : def;
  };
  const src = Array.isArray(c?.list) ? c!.list : DEFAULT_CURSES;
  const list: FishCurse[] = [];
  const ids = new Set<string>();
  for (const raw of src.slice(0, MAX_CURSES)) {
    const f = (raw ?? {}) as Partial<FishCurse>;
    const name = String(f.name ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    if (!name) continue;
    let id = typeof f.id === 'string' && /^[a-z0-9-]{1,48}$/.test(f.id) ? f.id : `m-${fishSlug(name)}`;
    const base = id;
    let n = 2;
    while (ids.has(id)) id = `${base}-${n++}`;
    ids.add(id);
    list.push({
      id,
      name,
      emoji: typeof f.emoji === 'string' && f.emoji.trim() ? [...f.emoji.trim()].slice(0, 4).join('').slice(0, 12) : '💀',
      coins: Math.round(num(f.coins, 0, 1_000_000, 0)),
      pct: num(f.pct, 0, 100, 0),
      points: Math.round(num(f.points, 0, 1_000_000, 0)),
    });
  }
  return {
    enabled: c?.enabled === true,
    chance: num(c?.chance, 0.1, 50, 3),
    list,
  };
}

// os padrão ficam prontos (desligados) para quem ainda não mexeu nas maldições
DEFAULT_SETTINGS.fishing.curses = normalizeCurses(undefined);

/** "perde 10% das moedas + 50 moedas e 20 pts" */
export function curseText(c: FishCurse, currency = 'moedas') {
  const parts: string[] = [];
  if (c.pct > 0) parts.push(`${c.pct.toLocaleString('pt-BR')}% das ${currency}`);
  if (c.coins > 0) parts.push(`${c.coins.toLocaleString('pt-BR')} ${currency}`);
  if (c.points > 0) parts.push(`${c.points.toLocaleString('pt-BR')} pts da semana`);
  return parts.length ? `perde ${parts.join(' + ')}` : 'só um susto';
}

// ─── Recompensas de pontos do canal (pescaria) ───────────────

export type FishRewardType = 'gold' | 'luck' | 'bait' | 'turbo' | 'shoal' | 'points2x' | 'coins' | 'shield';

export const FISH_REWARD_TYPES: Record<
  FishRewardType,
  {
    name: string;
    emoji: string;
    uses: 'minutes' | 'amount' | 'none';
    scope: boolean;
    title: string;
    cost: number;
    minutes: number;
    amount: number;
    desc: string;
  }
> = {
  gold: {
    name: 'Ouro em dobro',
    emoji: '🪙',
    uses: 'minutes',
    scope: true,
    title: 'Ouro em dobro na pesca',
    cost: 3000,
    minutes: 15,
    amount: 0,
    desc: 'Moedas da pesca valem o dobro.',
  },
  luck: {
    name: 'Vara de ouro',
    emoji: '🎣',
    uses: 'minutes',
    scope: false,
    title: 'Vara de ouro',
    cost: 2000,
    minutes: 30,
    amount: 0,
    desc: 'Dobro de chance de peixe raro.',
  },
  bait: {
    name: 'Isca rara',
    emoji: '🪱',
    uses: 'amount',
    scope: false,
    title: 'Isca rara',
    cost: 800,
    minutes: 0,
    amount: 3,
    desc: 'Próximos lançamentos com 2,5× mais chance de peixe raro.',
  },
  turbo: {
    name: 'Linha turbo',
    emoji: '⚡',
    uses: 'none',
    scope: false,
    title: 'Pescar agora',
    cost: 300,
    minutes: 0,
    amount: 0,
    desc: 'Lança a linha na hora, sem esperar.',
  },
  shoal: {
    name: 'Cardume',
    emoji: '🐟',
    uses: 'minutes',
    scope: false,
    title: 'Chamar cardume',
    cost: 10000,
    minutes: 2,
    amount: 0,
    desc: 'Cardume para todo mundo: sorte e pontos em dobro.',
  },
  points2x: {
    name: 'Pontos em dobro',
    emoji: '🏆',
    uses: 'minutes',
    scope: false,
    title: 'Pontos em dobro na pesca',
    cost: 2500,
    minutes: 15,
    amount: 0,
    desc: 'Pontos do ranking da pesca valem o dobro.',
  },
  coins: {
    name: 'Ganhar moedas',
    emoji: '💰',
    uses: 'amount',
    scope: false,
    title: 'Trocar por moedas',
    cost: 1000,
    minutes: 0,
    amount: 100,
    desc: 'Troca pontos do canal por moedas da loja.',
  },
  shield: {
    name: 'Amuleto',
    emoji: '🧿',
    uses: 'minutes',
    scope: false,
    title: 'Amuleto contra maldições',
    cost: 1500,
    minutes: 30,
    amount: 0,
    desc: 'Protege das maldições do lago.',
  },
};
export const FISH_REWARD_TYPE_IDS = Object.keys(FISH_REWARD_TYPES) as FishRewardType[];

export interface FishReward {
  id: string;
  type: FishRewardType;
  /** nome na Twitch (até 45 letras, único no canal) */
  title: string;
  /** custo em pontos do canal */
  cost: number;
  minutes: number;
  amount: number;
  /** ouro em dobro: só para quem resgatou ou para o chat todo */
  scope: 'me' | 'all';
  enabled: boolean;
  /** espera entre resgates (para todo mundo), em segundos; 0 = sem espera */
  cooldownSec: number;
  /** id da recompensa criada na Twitch */
  twitchId: string | null;
  /** problema na última sincronização com a Twitch */
  error?: string | null;
}

export const MAX_FISH_REWARDS = 12;

/** Limpa o que vem do painel. Mantém id/twitchId/error quando já existem. */
export function normalizeFishReward(raw: Partial<FishReward> | undefined, prev?: FishReward): FishReward {
  const type: FishRewardType = FISH_REWARD_TYPE_IDS.includes(raw?.type as FishRewardType) ? (raw!.type as FishRewardType) : (prev?.type ?? 'gold');
  const def = FISH_REWARD_TYPES[type];
  const num = (v: unknown, min: number, max: number, d: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
  };
  const title =
    String(raw?.title ?? prev?.title ?? def.title)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 45) || def.title;
  return {
    id:
      prev?.id ??
      (String(raw?.id ?? '')
        .replace(/[^a-z0-9-]/gi, '')
        .slice(0, 24) ||
        `r${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`),
    type,
    title,
    cost: num(raw?.cost ?? prev?.cost, 1, 1_000_000, def.cost),
    minutes: def.uses === 'minutes' ? num(raw?.minutes ?? prev?.minutes, 1, type === 'shoal' ? 10 : 180, def.minutes) : 0,
    amount: def.uses === 'amount' ? num(raw?.amount ?? prev?.amount, 1, type === 'bait' ? 20 : 100_000, def.amount) : 0,
    scope: def.scope && (raw?.scope ?? prev?.scope) === 'all' ? 'all' : 'me',
    enabled: (raw?.enabled ?? prev?.enabled) !== false,
    cooldownSec: num(raw?.cooldownSec ?? prev?.cooldownSec, 0, 86_400, type === 'shoal' || (type === 'gold' && raw?.scope === 'all') ? 600 : 0),
    twitchId: prev?.twitchId ?? null,
    error: prev?.error ?? null,
  };
}

/** O que a recompensa faz, em uma linha. */
export function fishRewardText(r: Pick<FishReward, 'type' | 'minutes' | 'amount' | 'scope'>, currency = 'moedas') {
  switch (r.type) {
    case 'gold':
      return `Moedas da pesca em dobro por ${r.minutes} min ${r.scope === 'all' ? 'para o chat todo' : 'para quem resgatar'}.`;
    case 'luck':
      return `${r.minutes} min com o dobro de chance de peixe raro.`;
    case 'bait':
      return `Próximos ${r.amount} lançamentos com 2,5× mais chance de peixe raro.`;
    case 'turbo':
      return 'Lança a linha na hora, sem esperar.';
    case 'shoal':
      return `Cardume no lago por ${r.minutes} min para todo mundo: sorte e pontos em dobro.`;
    case 'points2x':
      return `Pontos do ranking da pesca em dobro por ${r.minutes} min.`;
    case 'coins':
      return `Ganha ${r.amount.toLocaleString('pt-BR')} ${currency} para gastar na loja.`;
    case 'shield':
      return `${r.minutes} min protegido das maldições do lago.`;
  }
}

export interface FishingConfig {
  /** A pescaria fica ligada a live inteira (pausa sozinha quando outro jogo começa). */
  enabled: boolean;
  /** screen = lago no OBS + chat; chat = só no chat, nada na tela (o bot conta cada pesca). */
  mode: 'screen' | 'chat';
  /** Usa os peixes padrão (água doce do Brasil). */
  defaultFish: boolean;
  /** Peixes criados pelo streamer. */
  customFish: CustomFish[];
  /** Maldições: às vezes vem algo que tira moedas e pontos. */
  curses: FishCursesConfig;
  /** Espera entre um lançamento e outro, por pessoa, em segundos. */
  cooldownSec: number;
  /** Canto do overlay onde fica o lago. */
  corner: FishingCorner;
  /** O bot anuncia no chat a partir desta raridade (todos = qualquer pesca, até bota velha; nunca = nenhuma). */
  announce: 'todos' | 'raro' | 'epico' | 'lendario' | 'nunca';
  /** Mostrar o lembrete "🎣 !pescar" quando ninguém está pescando. */
  hint: boolean;
  /** transparent = só a água, sem caixa nem céu (some dentro do jogo); full = cartão com céu e mata. */
  scene: 'transparent' | 'full';
  /** Onde o ranking da semana aparece. */
  rankPos: FishingRankPos;
  /** Quantas pessoas o ranking mostra. */
  rankTop: 3 | 5 | 10;
}

export function normalizeFishingConfig(c: Partial<FishingConfig> | undefined): FishingConfig {
  const n = Math.round(Number(c?.cooldownSec));
  return {
    enabled: c?.enabled === true,
    mode: c?.mode === 'chat' ? 'chat' : 'screen',
    defaultFish: c?.defaultFish !== false,
    customFish: normalizeCustomFish(c?.customFish),
    curses: normalizeCurses(c?.curses),
    cooldownSec: Number.isFinite(n) ? Math.min(600, Math.max(10, n)) : 60,
    corner: (['bl', 'br', 'tl', 'tr'] as const).includes(c?.corner as FishingCorner) ? (c!.corner as FishingCorner) : 'bl',
    announce: (['todos', 'raro', 'epico', 'lendario', 'nunca'] as const).includes(c?.announce as FishingConfig['announce']) ? c!.announce! : 'epico',
    hint: c?.hint !== false,
    scene: c?.scene === 'full' ? 'full' : 'transparent',
    rankPos: FISHING_RANK_POS.includes(c?.rankPos as FishingRankPos) ? (c!.rankPos as FishingRankPos) : 'lake',
    rankTop: c?.rankTop === 5 || c?.rankTop === 10 ? c.rankTop : 3,
  };
}

export interface FishCatch {
  id: number;
  /** plataforma:id de quem pescou */
  key: string;
  name: string;
  color: string;
  fish: string;
  fishName: string;
  fishColor: string;
  fishEmoji?: string;
  rarity: FishRarity;
  kg: number;
  points: number;
  /** primeira vez que essa pessoa pega essa espécie */
  firstTime: boolean;
  at: number;
  /** moedas da loja que a pesca rendeu */
  coins?: number;
  /** veio uma maldição em vez de peixe */
  curse?: {
    id: string;
    name: string;
    emoji: string;
    lostCoins: number;
    lostPoints: number;
  };
  /** pontos e moedas em dobro (ouro em dobro / pontos em dobro) */
  boosted?: boolean;
}

export interface FishingCaster {
  id: number;
  name: string;
  color: string;
  castAt: number;
  /** tem sorte extra (isca rara, vara de ouro, cardume) */
  lucky: boolean;
}

export interface FishingRankRow {
  name: string;
  color: string;
  points: number;
  catches: number;
}

export interface FishingSnapshot {
  enabled: boolean;
  mode: FishingConfig['mode'];
  /** outro minigame está rolando: pescaria pausada */
  paused: boolean;
  corner: FishingCorner;
  hint: boolean;
  scene: FishingConfig['scene'];
  rankPos: FishingRankPos;
  serverNow: number;
  casters: FishingCaster[];
  /** últimas pescas (mais recente primeiro) */
  catches: FishCatch[];
  shoalUntil: number | null;
  /** ouro em dobro para o chat todo até */
  goldUntil: number | null;
  week: FishingRankRow[];
}

/** Resumo para o painel: ranking da semana, de sempre e números da coleção. */
export interface FishingStats {
  week: string;
  weekTop: FishingRankRow[];
  allTime: FishingRankRow[];
  lastWeekTop: FishingRankRow[];
  players: number;
  totalCatches: number;
  /** quantas vezes cada espécie já saiu no canal */
  species: Record<string, number>;
  biggest: FishRecord | null;
  /** maior exemplar de cada espécie no canal */
  records: Record<string, FishRecord>;
  catalog: FishSpecies[];
  /** link da página pública (só no painel) */
  publicUrl?: string;
}

export interface FishRecord {
  /** quem pescou */
  name: string;
  fish: string;
  fishName?: string;
  kg: number;
}

/** Página pública da pescaria (/pesca/:login). */
export interface PublicFishing {
  channel: { name: string; login: string };
  enabled: boolean;
  mode: FishingConfig['mode'];
  cooldownSec: number;
  stats: FishingStats;
  odds: Record<FishRarity, number>;
  /** chance de cada peixe, em % */
  chances: Record<string, number>;
  curses: FishCursesConfig;
  /** moedas do canal (loja única) */
  shop: {
    on: boolean;
    currency: string;
    emoji: string;
    pct: number;
    url: string;
    items: (ShopItem & { price: number })[];
  };
}

/** Coleção de uma pessoa na página pública. */
export interface PublicFisher {
  name: string;
  color: string;
  week: number;
  weekPos: number | null;
  total: number;
  catches: number;
  best: FishRecord | null;
  species: Record<string, number>;
  /** maldições que já pegou */
  curses: number;
}

/** Pescador na gestão do painel. */
export interface FisherRow {
  key: string;
  name: string;
  color: string;
  platform: string;
  week: number;
  total: number;
  catches: number;
  curses: number;
}

export interface FisherDetail extends PublicFisher {
  key: string;
  platform: string;
  /** moedas da loja (null = loja desligada / sem carteira) */
  coins: number | null;
}

// ─── Modo Loop ───────────────────────────────────────────────

/** Minigames que podem entrar no rodízio (a pescaria roda junto, entre um e outro). */
export type LoopGameId = 'boss' | 'race' | 'duel' | 'royale' | 'kite' | 'penalty' | 'defense' | 'termo' | 'challenge';
export const LOOP_GAMES: LoopGameId[] = ['boss', 'race', 'duel', 'royale', 'kite', 'penalty', 'defense', 'termo', 'challenge'];
export const LOOP_GAME_INFO: Record<LoopGameId, { name: string; emoji: string; join: string }> = {
  boss: { name: 'Boss coletivo', emoji: '👾', join: '!atk' },
  race: { name: 'Corrida', emoji: '🏁', join: '!correr' },
  duel: { name: 'Duelo', emoji: '🤠', join: '!duelo' },
  royale: { name: 'Battle Royale', emoji: '🪂', join: '!entrar' },
  kite: { name: 'Pipa Combate', emoji: '🪁', join: '!pipa' },
  penalty: { name: 'Pênaltis', emoji: '⚽', join: '!a ou !b' },
  defense: {
    name: 'Defesa da Base',
    emoji: '🏰',
    join: '!arqueiro, !mago ou !canhao',
  },
  termo: { name: 'Termo do Chat', emoji: '🔤', join: '!t e a palavra' },
  challenge: { name: 'Desafios do Chat', emoji: '🎯', join: '!1, !2 ou !3' },
};

export interface LoopConfig {
  enabled: boolean;
  /**
   * loop = rodízio contínuo (streamer ausente): acabou um, pausa curta, abre o próximo.
   * timer = de tempos em tempos (streamer jogando): um minigame a cada X minutos.
   */
  mode: 'loop' | 'timer';
  /** Temporizador: minutos entre o fim de um minigame e o próximo. */
  intervalMin: number;
  /** Qual boss aparece quando é a vez do Boss coletivo. */
  bossSkin: BossSkinId | 'random';
  /** Jogos do rodízio, na ordem em que entram (modo sequência). */
  games: LoopGameId[];
  order: 'sequence' | 'random';
  /** Pausa entre o fim de um jogo e a abertura do próximo. */
  gapSec: number;
  /** Só abre jogo se pelo menos tantas pessoas falaram no chat nos últimos 10 min (0 = sempre). */
  minChatters: number;
  /** Só roda com a live no ar. */
  onlyLive: boolean;
  /** Desliga sozinho depois de tantas horas (0 = nunca). */
  maxHours: number;
  /** O bot avisa no chat qual é o próximo jogo. */
  announce: boolean;
  /** Mostra no OBS a contagem para o próximo jogo. */
  teaser: boolean;
}

/** Aviso antes do minigame no Temporizador (chat e OBS). */
export const LOOP_TIMER_WARN_MS = 60_000;
export const LOOP_TIMER_INTERVALS = [10, 15, 20, 30, 45, 60, 90] as const;

export function normalizeLoopConfig(c: Partial<LoopConfig> | undefined): LoopConfig {
  const num = (v: unknown, d: number, min: number, max: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
  };
  // mantém a ordem escolhida pelo streamer, sem repetir e só com jogos conhecidos
  const games: LoopGameId[] = Array.isArray(c?.games) ? [...new Set(c!.games!)].filter((g) => LOOP_GAMES.includes(g)) : ['race', 'royale', 'kite', 'penalty', 'boss'];
  return {
    enabled: c?.enabled === true,
    mode: c?.mode === 'timer' ? 'timer' : 'loop',
    intervalMin: num(c?.intervalMin, 30, 5, 720),
    bossSkin: c?.bossSkin === 'random' || isBossSkin(c?.bossSkin) ? (c!.bossSkin as BossSkinId | 'random') : 'random',
    games,
    order: c?.order === 'random' ? 'random' : 'sequence',
    gapSec: num(c?.gapSec, 60, 20, 1800),
    minChatters: num(c?.minChatters, 0, 0, 100),
    onlyLive: c?.onlyLive !== false,
    maxHours: num(c?.maxHours, 0, 0, 24),
    announce: c?.announce !== false,
    teaser: c?.teaser !== false,
  };
}

/** Por que o loop não está abrindo jogo agora. */
export type LoopBlock = 'plan' | 'offline' | 'obs' | 'chat' | 'empty';
export const LOOP_BLOCK_TEXT: Record<LoopBlock, string> = {
  plan: 'Seu plano não está ativo.',
  offline: 'Esperando a live ficar no ar.',
  obs: 'Esperando o OBS abrir o overlay.',
  chat: 'Esperando o chat movimentar.',
  empty: 'Escolha pelo menos um jogo.',
};

export interface LoopSnapshot {
  enabled: boolean;
  /** Próximo jogo e quando abre (null = nada agendado: jogo rolando ou loop esperando). */
  next: LoopGameId | null;
  at: number | null;
  /** Jogo que o loop abriu e ainda está na tela. */
  playing: LoopGameId | null;
  blocked: LoopBlock | null;
  /** Jogos abertos pelo loop desde que foi ligado. */
  rounds: number;
  /** Ligado desde (para o desligamento automático). */
  since: number | null;
  /** Quando desliga sozinho (null = não desliga). */
  endsAt: number | null;
  mode: LoopConfig['mode'];
  /** A partir de quando avisar (chat e OBS). No Temporizador é 1 min antes; no Loop, na hora em que agenda. */
  warnAt: number | null;
  teaser: boolean;
  serverNow: number;
}

// ─── Defesa da Base ─────────────────────────────────────────

/** Mapa lógico (o desenho escala). Monstros entram pela direita e andam até a base, na esquerda. */
export const DEFENSE_W = 960;
export const DEFENSE_H = 540;
export const DEFENSE_BASE = { x: 74, y: 340 } as const;
/** Caminho dos monstros: da entrada (fora da tela, à direita) até o portão da base. */
export const DEFENSE_PATH: readonly (readonly [number, number])[] = [
  [1000, 122],
  [820, 122],
  [770, 150],
  [748, 230],
  [730, 330],
  [680, 392],
  [540, 404],
  [470, 360],
  [448, 260],
  [418, 176],
  [360, 150],
  [250, 150],
  [196, 190],
  [178, 280],
  [150, 330],
  [104, 340],
];

interface PathSeg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  len: number;
  start: number;
}
let pathCache: { segs: PathSeg[]; length: number } | null = null;
function pathInfo() {
  if (pathCache) return pathCache;
  const segs: PathSeg[] = [];
  let total = 0;
  for (let i = 0; i < DEFENSE_PATH.length - 1; i++) {
    const [ax, ay] = DEFENSE_PATH[i]!;
    const [bx, by] = DEFENSE_PATH[i + 1]!;
    const len = Math.hypot(bx - ax, by - ay);
    segs.push({ ax, ay, bx, by, len, start: total });
    total += len;
  }
  pathCache = { segs, length: total };
  return pathCache;
}

/** Comprimento do caminho em px lógicos. */
export function defensePathLength() {
  return pathInfo().length;
}

/** Ponto do caminho no progresso p (0 = entrada, 1 = portão da base). */
export function defensePoint(p: number): { x: number; y: number; a: number } {
  const { segs, length } = pathInfo();
  const d = Math.max(0, Math.min(1, p)) * length;
  for (const s of segs) {
    if (d <= s.start + s.len || s === segs[segs.length - 1]) {
      const t = s.len ? Math.min(1, (d - s.start) / s.len) : 0;
      return {
        x: s.ax + (s.bx - s.ax) * t,
        y: s.ay + (s.by - s.ay) * t,
        a: Math.atan2(s.by - s.ay, s.bx - s.ax),
      };
    }
  }
  return { x: DEFENSE_BASE.x, y: DEFENSE_BASE.y, a: Math.PI };
}

function distToPath(x: number, y: number) {
  let best = Infinity;
  for (const s of pathInfo().segs) {
    const dx = s.bx - s.ax;
    const dy = s.by - s.ay;
    const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - (s.ax + dx * t), y - (s.ay + dy * t)));
  }
  return best;
}

let slotCache: { x: number; y: number }[] | null = null;
/**
 * Lugares das torres, dos dois lados do caminho. A ordem espalha as primeiras torres pelo
 * mapa inteiro (com pouca gente ainda dá para cobrir o caminho todo).
 */
export function defenseSlots(): { x: number; y: number }[] {
  if (slotCache) return slotCache;
  const raw: { x: number; y: number; p: number }[] = [];
  const L = defensePathLength();
  for (const off of [44, 82]) {
    for (let d = 30; d < L - 40; d += 30) {
      const p = d / L;
      const pt = defensePoint(p);
      for (const side of [-1, 1]) {
        const x = Math.round(pt.x + Math.cos(pt.a + Math.PI / 2) * off * side);
        const y = Math.round(pt.y + Math.sin(pt.a + Math.PI / 2) * off * side);
        if (x < 30 || x > DEFENSE_W - 30 || y < 70 || y > DEFENSE_H - 70) continue;
        if (Math.hypot(x - DEFENSE_BASE.x, y - DEFENSE_BASE.y) < 70) continue;
        if (distToPath(x, y) < 34) continue;
        if (raw.some((r) => Math.hypot(r.x - x, r.y - y) < 32)) continue;
        raw.push({ x, y, p: p + (off > 60 ? 0.0001 : 0) });
      }
    }
  }
  // primeiro os lugares colados no caminho, espalhados; depois a segunda fileira
  const near = raw.filter((r) => distToPath(r.x, r.y) < 60).sort((a, b) => a.p - b.p);
  const far = raw.filter((r) => distToPath(r.x, r.y) >= 60).sort((a, b) => a.p - b.p);
  const spread = (list: typeof raw) => {
    const out: typeof raw = [];
    const n = list.length;
    let stride = Math.max(1, Math.round(n / 2.618));
    while (n > 1 && gcd(stride, n) !== 1) stride++;
    for (let i = 0; i < n; i++) out.push(list[(i * stride) % n]!);
    return out;
  };
  slotCache = [...spread(near), ...spread(far)].map(({ x, y }) => ({ x, y }));
  return slotCache;
}
function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}

export type DefenseClass = 'arqueiro' | 'mago' | 'canhao';
export const DEFENSE_CLASS_IDS: DefenseClass[] = ['arqueiro', 'mago', 'canhao'];
export const DEFENSE_CLASSES: Record<
  DefenseClass,
  {
    name: string;
    emoji: string;
    color: string;
    range: number;
    dmg: number;
    everyMs: number;
    splash: number;
    slow: number;
    desc: string;
  }
> = {
  arqueiro: {
    name: 'Arqueiro',
    emoji: '🏹',
    color: '#3ddc6b',
    range: 175,
    dmg: 11,
    everyMs: 700,
    splash: 0,
    slow: 0,
    desc: 'Atira rápido e de longe. Bom contra lobos.',
  },
  mago: {
    name: 'Mago',
    emoji: '🔮',
    color: '#b46bff',
    range: 150,
    dmg: 10,
    everyMs: 1000,
    splash: 0,
    slow: 0.4,
    desc: 'Magia atravessa armadura e deixa lento. Bom contra ogros.',
  },
  canhao: {
    name: 'Canhão',
    emoji: '💣',
    color: '#ff8a3d',
    range: 125,
    dmg: 20,
    everyMs: 1700,
    splash: 48,
    slow: 0,
    desc: 'Explosão que pega o grupo todo. Bom contra goblins.',
  },
};

export type DefenseMonsterKind = 'goblin' | 'lobo' | 'ogro' | 'rei';
export const DEFENSE_MONSTERS: Record<
  DefenseMonsterKind,
  {
    name: string;
    hp: number;
    speed: number;
    dmg: number;
    size: number;
    armor: number;
  }
> = {
  goblin: { name: 'Goblin', hp: 42, speed: 40, dmg: 6, size: 11, armor: 0 },
  lobo: { name: 'Lobo', hp: 24, speed: 78, dmg: 4, size: 10, armor: 0 },
  ogro: { name: 'Ogro', hp: 150, speed: 25, dmg: 15, size: 16, armor: 0.45 },
  rei: { name: 'Rei Ogro', hp: 1100, speed: 17, dmg: 45, size: 26, armor: 0.3 },
};

export type DefenseUpgrade = 'muralha' | 'gelo' | 'fogo';
export const DEFENSE_UPGRADE_IDS: DefenseUpgrade[] = ['muralha', 'gelo', 'fogo'];
export const DEFENSE_UPGRADES: Record<DefenseUpgrade, { name: string; emoji: string; desc: string; color: string }> = {
  muralha: {
    name: 'Muralha',
    emoji: '🧱',
    desc: 'Conserta a base e aumenta a vida dela',
    color: '#c9a56a',
  },
  gelo: {
    name: 'Gelo',
    emoji: '❄️',
    desc: 'Monstros andam mais devagar',
    color: '#7fd6ff',
  },
  fogo: {
    name: 'Fogo',
    emoji: '🔥',
    desc: 'Torres causam mais dano e queimam',
    color: '#ff6a2d',
  },
};

export interface DefenseConfig {
  /** Inscrições (!arqueiro, !mago, !canhao), em segundos. */
  joinSec: number;
  /** Ondas para vencer. */
  waves: number;
  /** Votação de melhoria entre as ondas. */
  voteSec: number;
  maxPlayers: number;
  /** Completa com torres CPU até 6. */
  fillBots: boolean;
  difficulty: 'facil' | 'normal' | 'dificil';
  /** Tela cheia mesmo com o overlay sobreposto. Desligado = janela. */
  fullscreen: boolean;
}

export function normalizeDefenseConfig(c: Partial<DefenseConfig> | undefined): DefenseConfig {
  const num = (v: unknown, def: number, min: number, max: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  return {
    joinSec: num(c?.joinSec, 60, 15, 180),
    waves: num(c?.waves, 8, 3, 15),
    voteSec: num(c?.voteSec, 15, 8, 40),
    maxPlayers: num(c?.maxPlayers, 60, 4, 200),
    fillBots: c?.fillBots !== false,
    difficulty: c?.difficulty === 'facil' || c?.difficulty === 'dificil' ? c.difficulty : 'normal',
    fullscreen: c?.fullscreen !== false,
  };
}

export type DefenseStatus = 'idle' | 'lobby' | 'wave' | 'vote' | 'finished' | 'stopped';

export interface DefenseRosterEntry {
  id: number;
  name: string;
  color: string;
  bot: boolean;
}

/** [id da torre, lugar, classe (0 arqueiro, 1 mago, 2 canhão), nível, tiro forte (0 recarregando, 1 pronto, 2 carregado)] */
export type DefenseTowerTuple = [number, number, number, number, number];
/** [id, tipo (0 goblin, 1 lobo, 2 ogro, 3 rei), progresso, progresso/s, vida 0..1, lento (0/1), queimando (0/1)] */
export type DefenseMonsterTuple = [number, number, number, number, number, number, number];

export type DefenseFx =
  | { id: number; kind: 'shot'; t: number; m: number; power: boolean }
  | { id: number; kind: 'boom'; x: number; y: number; r: number }
  | { id: number; kind: 'kill'; x: number; y: number; m: number; by: number }
  | { id: number; kind: 'leak'; dmg: number }
  | {
      id: number;
      kind: 'meteor';
      x: number;
      y: number;
      r: number;
      name: string;
    }
  | { id: number; kind: 'hero'; name: string }
  | { id: number; kind: 'heroShot'; m: number }
  | { id: number; kind: 'allies'; name: string; n: number }
  | { id: number; kind: 'level'; t: number; level: number; name: string }
  | { id: number; kind: 'upgrade'; u: DefenseUpgrade }
  | { id: number; kind: 'join'; t: number };

export interface DefenseMvp {
  name: string;
  color: string;
  cls: DefenseClass;
  dmg: number;
  kills: number;
}

export interface DefenseSnapshot {
  status: DefenseStatus;
  lobbyEndsAt: number | null;
  /** fim da votação, ou início dos monstros da onda (contagem) */
  phaseEndsAt: number | null;
  wave: number;
  waves: number;
  baseHp: number;
  baseMax: number;
  /** Só vem quando muda (o overlay guarda a última). */
  roster: DefenseRosterEntry[] | null;
  towers: DefenseTowerTuple[];
  monsters: DefenseMonsterTuple[];
  /** aliados do raid: [id, progresso] (andam da base para a entrada) */
  allies: [number, number][];
  hero: { name: string; until: number } | null;
  votes: Record<DefenseUpgrade, number>;
  upgrades: Record<DefenseUpgrade, number>;
  /** monstros que ainda faltam sair nesta onda */
  pending: number;
  kills: number;
  humans: number;
  result: 'won' | 'lost' | null;
  mvp: DefenseMvp[];
  fx: DefenseFx[];
  fullscreen: boolean;
  serverNow: number;
}

// ─── Termo do Chat ───────────────────────────────────────────

export interface TermoConfig {
  /** Palavras por partida. */
  rounds: number;
  /** Tempo para achar cada palavra. */
  roundSec: number;
  /** Espera de cada pessoa entre um chute e outro. */
  cooldownSec: number;
  /** Revela letras sozinho na metade e nos 3/4 do tempo. */
  hints: boolean;
}

export function normalizeTermoConfig(c: Partial<TermoConfig> | undefined): TermoConfig {
  const num = (v: unknown, def: number, min: number, max: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  return {
    rounds: num(c?.rounds, 3, 1, 10),
    roundSec: num(c?.roundSec, 180, 45, 900),
    cooldownSec: num(c?.cooldownSec, 5, 0, 60),
    hints: c?.hints !== false,
  };
}

/** Cor de cada letra: g = lugar certo, y = tem na palavra em outro lugar, b = não tem. */
export type TermoMark = 'g' | 'y' | 'b';

export interface TermoGuess {
  id: number;
  word: string;
  /** 5 marcas, ex.: "gybbg" */
  marks: string;
  name: string;
  color: string;
}

export interface TermoScoreRow {
  name: string;
  color: string;
  points: number;
  wins: number;
}

export type TermoStatus = 'idle' | 'playing' | 'between' | 'finished' | 'stopped';

export type TermoFx =
  | { id: number; kind: 'invalid'; word: string; name: string }
  | { id: number; kind: 'hint'; pos: number; letter: string; by: string | null }
  | {
      id: number;
      kind: 'win';
      name: string;
      color: string;
      word: string;
      points: number;
    }
  | { id: number; kind: 'time'; seconds: number; by: string }
  | { id: number; kind: 'timeout'; word: string };

export interface TermoSnapshot {
  status: TermoStatus;
  round: number;
  rounds: number;
  /** fim da rodada */
  endsAt: number | null;
  /** próxima palavra (entre rodadas) */
  nextAt: number | null;
  /** últimos chutes (mais recentes por último) */
  guesses: TermoGuess[];
  /** melhor estado de cada letra já chutada */
  letters: Record<string, TermoMark>;
  /** letras confirmadas por posição (verde em algum chute ou dica) */
  known: (string | null)[];
  /** posições reveladas por dica */
  hinted: boolean[];
  /** a palavra (só depois que a rodada acaba) */
  solution: string | null;
  winner: { name: string; color: string; points: number } | null;
  scores: TermoScoreRow[];
  totalGuesses: number;
  players: number;
  fx: TermoFx[];
  serverNow: number;
}

// ─── Desafios do Chat ────────────────────────────────────────

export interface ChallengeItem {
  id: string;
  /** O que o streamer tem que fazer (até 120 caracteres). */
  text: string;
  /** Duração em minutos (0 = sem tempo: vale até você marcar cumprido). */
  minutes: number;
  enabled: boolean;
  /** Veio de uma sugestão do chat (nome de quem sugeriu). */
  by?: string;
}

export interface ChallengeSuggestion {
  id: string;
  text: string;
  name: string;
  at: number;
}

export interface ChallengeHistoryItem {
  text: string;
  result: 'done' | 'failed' | 'timeout' | 'skipped';
  votes: number;
  at: number;
}

export interface ChallengeConfig {
  /** Os desafios do streamer. */
  list: ChallengeItem[];
  /** Quantas opções vão para a votação. */
  options: number;
  /** Tempo de votação. */
  voteSec: number;
  /** Quem pode sugerir desafio com !sugerir (sempre passa pela sua aprovação). */
  suggestions: 'off' | 'subs' | 'all';
  /** Sugestões esperando aprovação. */
  pending: ChallengeSuggestion[];
  /** Últimos desafios. */
  history: ChallengeHistoryItem[];
}

export const CHALLENGE_LIMITS = {
  items: 60,
  text: 120,
  pending: 30,
  history: 15,
} as const;

/** Lista inicial (função: o DEFAULT_SETTINGS lá em cima usa antes desta linha). */
export function defaultChallenges(): ChallengeItem[] {
  return [
    { id: 'd1', text: 'Jogar só de pistola', minutes: 10, enabled: true },
    {
      id: 'd2',
      text: 'Falar com sotaque de outro estado',
      minutes: 5,
      enabled: true,
    },
    { id: 'd3', text: 'Sem pular por 5 minutos', minutes: 5, enabled: true },
    {
      id: 'd4',
      text: 'Ler o chat em voz de narrador de futebol',
      minutes: 3,
      enabled: true,
    },
    {
      id: 'd5',
      text: 'Jogar com a sensibilidade no máximo',
      minutes: 5,
      enabled: true,
    },
    { id: 'd6', text: 'Fazer 10 polichinelos', minutes: 0, enabled: true },
    { id: 'd7', text: 'Só pode andar agachado', minutes: 3, enabled: true },
    {
      id: 'd8',
      text: 'Cantar o próximo refrão que tocar',
      minutes: 0,
      enabled: true,
    },
    { id: 'd9', text: 'Jogar sem som', minutes: 5, enabled: true },
    {
      id: 'd10',
      text: 'Elogiar cada pessoa que falar no chat',
      minutes: 3,
      enabled: true,
    },
  ];
}

export function normalizeChallengeConfig(c: Partial<ChallengeConfig> | undefined): ChallengeConfig {
  const num = (v: unknown, def: number, min: number, max: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  const clean = (t: unknown) =>
    String(t ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, CHALLENGE_LIMITS.text);
  const list = Array.isArray(c?.list)
    ? c!.list
        .map((it, i) => ({
          id: String(it?.id ?? `c${i}`).slice(0, 24) || `c${i}`,
          text: clean(it?.text),
          minutes: num(it?.minutes, 5, 0, 120),
          enabled: it?.enabled !== false,
          ...(it?.by ? { by: String(it.by).slice(0, 30) } : {}),
        }))
        .filter((it) => it.text)
        .slice(0, CHALLENGE_LIMITS.items)
    : defaultChallenges();
  return {
    list,
    options: num(c?.options, 3, 2, 5),
    voteSec: num(c?.voteSec, 45, 15, 180),
    suggestions: c?.suggestions === 'off' || c?.suggestions === 'all' ? c.suggestions : 'subs',
    pending: Array.isArray(c?.pending)
      ? c!.pending
          .map((p) => ({
            id: String(p.id).slice(0, 24),
            text: clean(p.text),
            name: String(p.name ?? '').slice(0, 30),
            at: Number(p.at) || 0,
          }))
          .filter((p) => p.text)
          .slice(0, CHALLENGE_LIMITS.pending)
      : [],
    history: Array.isArray(c?.history) ? c!.history.slice(0, CHALLENGE_LIMITS.history) : [],
  };
}

export type ChallengeStatus = 'idle' | 'vote' | 'active' | 'done';

export interface ChallengeSnapshot {
  status: ChallengeStatus;
  /** opções da votação */
  options: { text: string; minutes: number; votes: number }[];
  voteEndsAt: number | null;
  voters: number;
  /** desafio valendo */
  current: { text: string; minutes: number; votes: number } | null;
  startedAt: number | null;
  /** fim do tempo (null = sem tempo) */
  endsAt: number | null;
  result: ChallengeHistoryItem['result'] | null;
  serverNow: number;
}

// ─── Auditoria (painel de admin) ────────────────────────────

/** O que aconteceu no canal: minigame, sessões (pescaria, OBS, live, painel) e entradas no painel. */
export type AuditKind = 'game' | 'giveaway' | 'fishing' | 'expedition' | 'obs' | 'live' | 'panel' | 'login';
/** Quem abriu o minigame. */
export type AuditSource = 'painel' | 'loop' | 'auto' | 'chat';

export interface AuditEvent {
  kind: AuditKind;
  /** início (ms) */
  at: number;
  /** fim (ms) — sessões e minigames */
  end?: number;
  game?: LoopGameId;
  source?: AuditSource;
  /** aconteceu com o chat simulado (aba Testar) ligado */
  test?: boolean;
  /** pessoas diferentes (que jogaram, pescaram ou escreveram) */
  people?: number;
  /** comandos / mensagens / pescas */
  count?: number;
  /** resumo curto: resultado, prêmio, plataforma… */
  detail?: string;
  /** veio do histórico antigo (antes da auditoria existir) */
  imported?: boolean;
}

export interface AuditSave {
  v: 1;
  events: AuditEvent[];
  /** sessões abertas (sobrevivem a um deploy rápido) */
  open: Record<string, AuditEvent & { ids?: string[] }>;
  /** última vez que a sala estava viva */
  seen: number;
  /** versão da importação do histórico antigo já feita */
  importV?: number;
}

export const AUDIT_KEEP_DAYS = 120;
export const AUDIT_MAX_EVENTS = 3000;

export const AUDIT_KIND_INFO: Record<AuditKind, { name: string; emoji: string; color: string }> = {
  game: { name: 'Minigame', emoji: '🎮', color: '#ff3b47' },
  giveaway: { name: 'Sorteio', emoji: '🎁', color: '#f5b700' },
  fishing: { name: 'Pescaria', emoji: '🎣', color: '#00b4d8' },
  expedition: { name: 'Expedição', emoji: '🗺️', color: '#7cb518' },
  obs: { name: 'OBS aberto', emoji: '🖥️', color: '#8d99ae' },
  live: { name: 'Live', emoji: '🔴', color: '#e63946' },
  panel: { name: 'Painel aberto', emoji: '🧭', color: '#9b5de5' },
  login: { name: 'Entrou no painel', emoji: '🔑', color: '#b388ff' },
};

export const AUDIT_SOURCE_LABEL: Record<AuditSource, string> = { painel: 'Painel', loop: 'Modo Loop', auto: 'Automático', chat: 'Chat / apoio' };

/** "Boss coletivo", "Pescaria"… */
export function auditTitle(e: AuditEvent): string {
  if (e.kind === 'game' && e.game) return LOOP_GAME_INFO[e.game]?.name ?? e.game;
  return AUDIT_KIND_INFO[e.kind].name;
}

export function auditEmoji(e: AuditEvent): string {
  if (e.kind === 'game' && e.game) return LOOP_GAME_INFO[e.game]?.emoji ?? '🎮';
  return AUDIT_KIND_INFO[e.kind].emoji;
}

export interface AdminAudit {
  channel: { id: string; displayName: string; login: string; connectedAt: number; platforms: Platform[] };
  /** mais recentes primeiro; inclui as sessões abertas agora (sem `end`) */
  events: AuditEvent[];
  now: number;
  keepDays: number;
}

// ─── Rankings dos minigames (página pública e OBS) ──────────

/** Minigames com ranking salvo (os mesmos que pagam prêmio). */
export type RankingGameId = RewardGameId;
/** Abas da página: todos somados, cada minigame e a pescaria (que tem ranking próprio). */
export type RankingTab = 'all' | RankingGameId | 'fishing';
export const RANKING_TABS: RankingTab[] = ['all', 'boss', 'race', 'duel', 'royale', 'kite', 'penalty', 'defense', 'termo', 'fishing'];

export interface RankingRow {
  key: string;
  name: string;
  /** pontos do ranking (pescaria: pontos da pesca) */
  score: number;
  wins: number;
  podiums: number;
  /** partidas (pescaria: peixes) */
  games: number;
  /** última vez que jogou */
  at: number;
}

export function rankingTabInfo(t: RankingTab): { name: string; emoji: string } {
  if (t === 'all') return { name: 'Geral', emoji: '🏆' };
  if (t === 'fishing') return { name: 'Pescaria', emoji: '🎣' };
  return { name: LOOP_GAME_INFO[t]?.name ?? t, emoji: LOOP_GAME_INFO[t]?.emoji ?? '🎮' };
}

export interface PublicRanking {
  channel: string;
  login: string;
  tab: RankingTab;
  period: 'week' | 'total';
  rows: RankingRow[];
  /** abas com alguém no ranking (no período pedido) */
  tabs: { id: RankingTab; players: number }[];
  /** próxima virada da semana (segunda 0h em Brasília) */
  resetsAt: number;
  updatedAt: number;
}

// ─── Modo demo e contagem de visitas ────────────────────────

/** Minigames que se revezam na demonstração do site. */
export type DemoGameId = 'boss' | 'race' | 'penalty';

/**
 * Passos contados do site até a conta criada. São só totais por dia: sem cookie,
 * sem IP e sem nada que identifique a pessoa.
 *  visita: abriu a página inicial ou um link de parceiro · demo: abriu a demonstração
 *  entrar: abriu a tela de login · levar: copiou, enviou ou abriu o link fora do aplicativo
 *  login: tocou em entrar com uma plataforma · conta: conta nova criada
 */
export const FUNNEL_STEPS = ['visita', 'demo', 'entrar', 'levar', 'login', 'conta'] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number];
/** De onde veio: navegador do Instagram/Facebook (ou link de anúncio da Meta), link enviado do celular, ou outros. */
export const FUNNEL_SOURCES = ['meta', 'link', 'outros'] as const;
export type FunnelSource = (typeof FUNNEL_SOURCES)[number];
export type FunnelCounts = Partial<Record<FunnelSource, Partial<Record<FunnelStep, number>>>>;
export interface FunnelDay {
  /** AAAA-MM-DD (Brasília) */
  day: string;
  counts: FunnelCounts;
}
export const FUNNEL_KEEP_DAYS = 90;

/** Aplicativo dono do navegador embutido (null = navegador comum). */
export function inAppBrowser(ua: string): 'Instagram' | 'Facebook' | 'TikTok' | null {
  if (/Instagram/i.test(ua)) return 'Instagram';
  if (/\bFB(AN|AV|_IAB)\b/.test(ua)) return 'Facebook';
  if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return 'TikTok';
  return null;
}

/** Origem da visita pelo navegador e pelos parâmetros do endereço. */
export function visitSource(ua: string, search = ''): FunnelSource {
  const q = new URLSearchParams(search);
  if (q.get('via') === 'celular') return 'link';
  const app = inAppBrowser(ua);
  if (app === 'Instagram' || app === 'Facebook' || q.has('fbclid') || /^(fb|ig|meta|facebook|instagram)/i.test(q.get('utm_source') ?? '')) return 'meta';
  return 'outros';
}
