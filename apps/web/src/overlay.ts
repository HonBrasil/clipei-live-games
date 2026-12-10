import './styles/overlay.css';
import { mountOverlay } from './overlay-view.ts';
import { connectRoom } from './ws.ts';
import { showObsTest, obsInfo } from './obs-test.ts';
import { BetsWidget } from './bets-widget.ts';
const bets = new BetsWidget();
import type { RoomSettings, RouteGameId, ServerMessage } from '@clipei/shared';

// ─── Parâmetros da URL ───────────────────────────────────────
// ?key=xxxx      chave do canal
// &preview=1     prévia do painel: mostra "aguardando" e fica muda
// &tela=cheia   com "dois links": esta fonte é a de tela cheia
// &tela=sobreposta                     … ou a sobreposta (por cima do jogo)
// Posição, tamanho e visual vêm das configurações (mudam ao vivo).
const params = new URLSearchParams(location.search);

const view = mountOverlay(document.getElementById('stage')!, {
  preview: params.get('preview') === '1',
  // na prévia do painel o som fica mudo para não tocar junto com o OBS
  muted: params.get('preview') === '1',
});

const preview = params.get('preview') === '1';
const tela = params.get('tela');
const linkParam: 'full' | 'overlay' | null = tela === 'cheia' ? 'full' : tela === 'sobreposta' ? 'overlay' : null;

/** Com "dois links" ligado, esta fonte força o modo dela e só mostra os jogos da vez. */
let linkMode: 'full' | 'overlay' | null = null;
let routeSig = '';
let settingsSeen = false;
let route: RoomSettings['layout']['route'] | null = null;

/** Plano Grátis: marca discreta da Clipei no canto do overlay. */
let watermark: HTMLElement | null = null;
function setWatermark(on: boolean) {
  if (!on) {
    watermark?.remove();
    watermark = null;
    return;
  }
  if (watermark) return;
  watermark = document.createElement('div');
  watermark.className = 'clipei-mark';
  watermark.innerHTML = '<b>🎮 Clipei Live</b><span>minigames do chat</span>';
  document.body.append(watermark);
}

const GAME_OF: Partial<Record<ServerMessage['type'], RouteGameId>> = {
  boss: 'boss',
  incoming: 'boss',
  race: 'race',
  duel: 'duel',
  royale: 'royale',
  kite: 'kite',
  penalty: 'penalty',
  defense: 'defense',
  termo: 'termo',
  challenge: 'challenge',
  giveaway: 'giveaway',
  fishing: 'fishing',
  avatars: 'avatars',
  expedition: 'expedition',
};

function allowed(type: ServerMessage['type']) {
  if (!linkMode || !route) return true;
  const game = type === 'avatar' ? 'avatars' : GAME_OF[type];
  if (!game) return true;
  const r = route[game];
  return r === 'both' || r === linkMode;
}

/** No link de tela cheia tudo ocupa a tela; no sobreposto, nada força tela cheia. */
function withFull<T extends { fullscreen: boolean }>(state: T): T {
  return linkMode ? { ...state, fullscreen: linkMode === 'full' } : state;
}

function onSettings(settings: RoomSettings) {
  const mode = settings.layout.links === 'two' ? linkParam : null;
  const sig = JSON.stringify(settings.layout.route);
  // mudou o modo desta fonte ou para onde vai cada jogo: recarrega para começar limpo
  if (settingsSeen && (mode !== linkMode || (mode && sig !== routeSig))) {
    location.reload();
    return;
  }
  settingsSeen = true;
  linkMode = mode;
  routeSig = sig;
  route = settings.layout.route;
  view.setSettings(mode ? { ...settings, layout: { ...settings.layout, display: mode === 'full' ? 'fullscreen' : 'overlay' } } : settings);
}

const room = connectRoom(
  params.get('key') ?? 'demo',
  (msg) => {
    if (msg.type === 'room') setWatermark(!!msg.status.watermark);
    if (msg.type === 'bets') bets.render(msg.state);
    if (!allowed(msg.type)) return;
    if (msg.type === 'boss') view.render(msg.state);
    if (msg.type === 'race') view.renderRace(msg.state);
    if (msg.type === 'duel') view.renderDuel(msg.state);
    if (msg.type === 'royale') view.renderRoyale(withFull(msg.state));
    if (msg.type === 'kite') view.renderKite(withFull(msg.state));
    if (msg.type === 'penalty') view.renderPenalty(withFull(msg.state));
    if (msg.type === 'fishing') view.renderFishing(msg.state);
    if (msg.type === 'loop') view.renderLoop(msg.state);
    if (msg.type === 'defense') view.renderDefense(withFull(msg.state));
    if (msg.type === 'termo') view.renderTermo(msg.state);
    if (msg.type === 'challenge') view.renderChallenge(msg.state);
    if (msg.type === 'avatars') view.renderAvatars(msg.list);
    if (msg.type === 'giveaway') view.renderGiveaway(msg.state);
    if (msg.type === 'expedition') view.renderExpedition(msg.state);
    if (msg.type === 'avatar') view.avatar(msg.a, msg.text, msg.action);
    if (msg.type === 'settings') onSettings(msg.settings);
    if (msg.type === 'incoming') view.incoming(msg.at, msg.serverNow);
    if (msg.type === 'sfx-test') view.testSound();
    if (msg.type === 'obs-test') {
      showObsTest();
      if (!preview) view.testSound();
      room.send({ type: 'obs-pong', id: msg.id, ...obsInfo() });
    }
  },
  (online) => view.setOnline(online),
  preview ? 'preview' : 'overlay',
);
