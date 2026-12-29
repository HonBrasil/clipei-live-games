import { BOSS_SKINS, type DemoGameId } from '@clipei/shared';
import type { Room } from './rooms.ts';

/**
 * Demonstração do site: quem abre o modo demo já encontra um minigame rolando com o chat simulado.
 * A sala demo é uma só para todos os visitantes, então a chamada só abre uma partida se não houver nenhuma.
 * Sem ninguém olhando, nada roda: o chat simulado desliga sozinho quando a partida acaba.
 */
const ROTATION: readonly DemoGameId[] = ['boss', 'race', 'penalty'];
/** Espectadores falsos: dá para ler os nomes na tela do celular. */
const CHAT = { viewers: 40, messagesPerSecond: 8, shop: false };
/** Trocar de minigame só depois disso: um visitante não atropela o que o outro acabou de abrir. */
export const SWITCH_AFTER_MS = 8000;

export class DemoShow {
  private turn = -1;
  private startedAt = 0;

  constructor(private room: Room) {}

  /** Garante uma partida rolando. `next` troca para a próxima da lista. */
  play(next = false, now = Date.now()): { game: string | null } {
    const room = this.room;
    const active = room.activeGame();
    if (active && !(next && now - this.startedAt >= SWITCH_AFTER_MS && this.stop(active))) {
      if (!room.simulator.status.running) room.simulator.configure({ ...CHAT, running: true });
      return { game: active };
    }
    this.turn = (this.turn + 1) % ROTATION.length;
    this.startedAt = now;
    room.simulator.configure({ ...CHAT, running: true });
    this.start(ROTATION[this.turn]!);
    return { game: room.activeGame() };
  }

  private start(game: DemoGameId) {
    // cenário completo: na tela pequena do celular, a janela sobreposta quase não aparece
    this.room.updateSettings({ layout: { display: 'fullscreen', links: 'one' } });
    if (game === 'race') this.room.startRace({ joinSec: 15, laps: 2 });
    else if (game === 'penalty') this.room.startPenalty({ joinSec: 15 });
    // vida para o boss cair em cerca de 1 minuto com esse chat
    else this.room.startBoss({ skin: 'glitchador', name: BOSS_SKINS.glitchador.name, maxHp: 4000, durationSec: 90, cooldownMs: 2000 }, 'fixed');
  }

  /** Encerra o que está na tela. false = não é um minigame da demonstração (alguém abriu pelo painel): deixa rolar. */
  private stop(game: string) {
    if (game === 'boss') this.room.stopBoss();
    else if (game === 'race') this.room.stopRace();
    else if (game === 'penalty') this.room.stopPenalty();
    else return false;
    return true;
  }
}
