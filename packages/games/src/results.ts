/** Quem foi bem numa partida (só pessoas: robôs e CPU ficam de fora). Usado nos prêmios em moedas e nos palpites. */
export interface GameResults {
  /** 1º, 2º e 3º colocados de verdade (a colocação conta os robôs que chegaram antes). */
  ranked: { key: string; name: string; place: number }[];
  /** Time vencedor (Pênaltis e Defesa da Base). */
  team: { key: string; name: string }[];
  /** Todo mundo que jogou. */
  players: { key: string; name: string }[];
  /** Quem deu o golpe final no boss. */
  finalBlow?: { key: string; name: string } | null;
}

export const isBotKey = (key: string) => key.startsWith('cpu:') || key.startsWith('bot:');
