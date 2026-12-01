import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AVATAR_CLASSES, AVATAR_DEFAULT_BLOCKED, type AvatarClassId, type AvatarsConfig } from '@clipei/shared';
import { api } from '../api.ts';
import { Card, Check, Options, OverlayPreview, Switch } from '../components/ui.tsx';
import { AvatarSprite } from '../components/AvatarSprite.tsx';
import { useApp } from '../state.tsx';

const TABS = [
  { id: 'tela', label: 'Na tela' },
  { id: 'personagens', label: 'Personagens' },
  { id: 'quem', label: 'Quem aparece' },
  { id: 'comandos', label: 'Comandos' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const NAMES = ['Lua', 'Bia', 'Theo', 'Kai', 'Nina', 'Rafa', 'Duda', 'Gui', 'Malu', 'Enzo', 'Lara', 'Davi', 'Iris', 'Caio', 'Yasmin', 'Leo', 'Alice', 'Joca', 'Mel', 'Tom', 'Zoe', 'Ravi', 'Lia', 'Noah'];

export function AvatarsPage() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.some((t) => t.id === params.get('aba')) ? params.get('aba') : 'tela') as Tab;
  const { me, saveSettings, toast } = useApp();
  const cfg = me!.settings.avatars;
  const set = (p: Partial<AvatarsConfig>) => saveSettings({ avatars: p });
  return (
    <>
      <section className="hero">
        <div>
          <p className="crumbs">
            <Link to="/app/jogos">Minigames</Link> / Avatares do Chat
          </p>
          <h1>
            Avatares do <span>Chat</span>
          </h1>
          <p>Quem fala no chat vira um personagem de pixel art andando na base da tela, com o nome em cima e a fala num balão. Fica ligado a live inteira e convive com os minigames.</p>
        </div>
        <div className="av-hero">
          <div className="av-hero-row">
            {['a', 'b', 'c', 'd', 'e'].map((k, i) => (
              <AvatarSprite key={k} seedKey={`hero:${k}`} classes={cfg.classes} scale={3} frame={i % 2 ? 'walk1' : 'idle'} flip={i % 2 === 1} />
            ))}
          </div>
          <label className="av-toggle">
            <Switch
              checked={cfg.enabled}
              onChange={async (v) => {
                await set({ enabled: v });
                toast(v ? 'Avatares ligados! Quem falar no chat aparece na tela 👾' : 'Avatares desligados.', v ? 'ok' : undefined);
              }}
              label="Avatares do Chat"
            />
            <b>{cfg.enabled ? 'Ligado' : 'Desligado'}</b>
          </label>
        </div>
      </section>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={`tab ${tab === t.id ? 'on' : ''}`} onClick={() => setParams({ aba: t.id })}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'tela' ? <ScreenTab /> : tab === 'personagens' ? <ClassesTab /> : tab === 'quem' ? <WhoTab /> : <CommandsTab />}
    </>
  );
}

function ScreenTab() {
  const { me, saveSettings, toast } = useApp();
  const cfg = me!.settings.avatars;
  const set = (p: Partial<AvatarsConfig>) => saveSettings({ avatars: p });
  const [sim, setSim] = useState(false);
  async function toggleSim() {
    const on = !sim;
    try {
      if (on && !cfg.enabled) await set({ enabled: true });
      await api('/api/simulator', on ? { running: true, viewers: 25, messagesPerSecond: 3 } : { running: false });
      setSim(on);
      if (on) toast('Chat simulado ligado: os avatares vão aparecer na prévia e no OBS.', 'ok');
    } catch (err) {
      toast((err as Error).message, 'err');
    }
  }
  return (
    <div className="grid">
      <div className="col">
        <Card title="Prévia" subtitle="O mesmo que aparece no OBS">
          <OverlayPreview overlayKey={me!.overlayKey} />
          <div className="actions">
            <button className={`btn ${sim ? '' : 'primary'}`} onClick={() => void toggleSim()}>
              {sim ? '⏹ Parar o chat simulado' : '💬 Ver com chat simulado'}
            </button>
          </div>
          <p className="muted foot-note">O chat simulado não aparece no seu chat de verdade. Pare antes de entrar ao vivo.</p>
        </Card>
      </div>
      <div className="col">
        <Card title="Tamanho e lugar">
          <div className="field">
            <span className="field-label">Tamanho dos personagens</span>
            <Options
              tight
              name="avsize"
              value={cfg.size}
              onChange={(v) => set({ size: v })}
              options={[
                { value: 2, label: 'Pequeno' },
                { value: 3, label: 'Médio' },
                { value: 4, label: 'Grande' },
              ]}
            />
          </div>
          <div className="field">
            <span className="field-label">
              <label htmlFor="avbottom">Altura do chão</label>
              <output>{cfg.bottom ? `${cfg.bottom}px acima da borda` : 'Na borda de baixo'}</output>
            </span>
            <input id="avbottom" type="range" min={0} max={300} step={10} value={cfg.bottom} onChange={(e) => set({ bottom: Number(e.target.value) })} />
            <small className="muted">Suba se tiver uma barra de informações embaixo da tela.</small>
          </div>
          <div className="field">
            <span className="field-label">Velocidade de caminhada</span>
            <Options
              tight
              name="avspeed"
              value={cfg.speed}
              onChange={(v) => set({ speed: v })}
              options={[
                { value: 1, label: 'Calma' },
                { value: 2, label: 'Normal' },
                { value: 3, label: 'Agitada' },
              ]}
            />
          </div>
        </Card>
        <Card title="Lotação">
          <div className="field">
            <span className="field-label">
              <label htmlFor="avmax">Máximo na tela</label>
              <output>{cfg.max} avatares</output>
            </span>
            <input id="avmax" type="range" min={5} max={100} step={5} value={cfg.max} onChange={(e) => set({ max: Number(e.target.value) })} />
          </div>
          <div className="field">
            <span className="field-label">Some depois de ficar quieto por</span>
            <Options tight name="avidle" value={cfg.idleMin} onChange={(v) => set({ idleMin: v })} options={[5, 10, 15, 30, 60].map((v) => ({ value: v, label: `${v} min` }))} />
          </div>
        </Card>
        <Card title="Detalhes">
          <div className="av-checks">
            <Check checked={cfg.names} onChange={(v) => set({ names: v })}>
              Nome em cima da cabeça
            </Check>
            <Check checked={cfg.bubbles} onChange={(v) => set({ bubbles: v })}>
              Balão com o que a pessoa escreveu
            </Check>
            <Check checked={cfg.bubbleCommands} onChange={(v) => set({ bubbleCommands: v })}>
              Mostrar comandos (!atk, !pescar…) no balão
            </Check>
            <Check checked={cfg.crownSubs} onChange={(v) => set({ crownSubs: v })}>
              Coroa dourada e nome dourado para subs
            </Check>
            <Check checked={cfg.hideDuringGames} onChange={(v) => set({ hideDuringGames: v })}>
              Esconder enquanto um minigame estiver na tela
            </Check>
          </div>
        </Card>
      </div>
    </div>
  );
}

function ClassesTab() {
  const { me, saveSettings, toast } = useApp();
  const cfg = me!.settings.avatars;
  const [shuffle, setShuffle] = useState(0);
  const toggle = (id: AvatarClassId) => {
    const on = cfg.classes.includes(id);
    if (on && cfg.classes.length === 1) return toast('Deixe pelo menos uma classe ligada.', 'err');
    void saveSettings({ avatars: { classes: on ? cfg.classes.filter((c) => c !== id) : [...cfg.classes, id] } });
  };
  return (
    <div className="grid">
      <Card
        title="Como vai ficar"
        subtitle="Cada pessoa ganha um personagem sorteado, sempre o mesmo"
        right={
          <button className="btn sm" onClick={() => setShuffle((s) => s + 1)}>
            🎲 Sortear outros
          </button>
        }
      >
        <div className="av-gallery">
          {NAMES.map((n, i) => (
            <figure key={n}>
              <AvatarSprite seedKey={`demo:${n}:${shuffle}`} classes={cfg.classes} crown={cfg.crownSubs && i % 7 === 2} scale={3} />
              <figcaption className={cfg.crownSubs && i % 7 === 2 ? 'is-sub' : ''}>{n}</figcaption>
            </figure>
          ))}
        </div>
        <p className="muted foot-note">Todos os personagens são originais, desenhados pela Clipei em pixel art. Nada de personagens de jogos ou animes famosos, para não ter problema de direitos autorais.</p>
      </Card>
      <Card title="Classes no sorteio" subtitle={`${cfg.classes.length} de ${AVATAR_CLASSES.length} ligadas · quem escolhe com !avatar pega qualquer uma ligada`}>
        <div className="av-classes">
          {AVATAR_CLASSES.map((c) => {
            const on = cfg.classes.includes(c.id);
            return (
              <button key={c.id} className={`av-class ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => toggle(c.id)}>
                <AvatarSprite seedKey={`class:${c.id}`} cls={c.id} scale={2} />
                <span>
                  <b>{c.name}</b>
                  <small>!avatar {c.id}</small>
                </span>
              </button>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

function WhoTab() {
  const { me, saveSettings } = useApp();
  const cfg = me!.settings.avatars;
  const set = (p: Partial<AvatarsConfig>) => saveSettings({ avatars: p });
  const [name, setName] = useState('');
  const add = () => {
    const n = name.trim().toLowerCase().replace(/^@/, '');
    if (!n || cfg.blocked.includes(n)) return setName('');
    void set({ blocked: [...cfg.blocked, n] });
    setName('');
  };
  return (
    <div className="grid">
      <Card title="Quem vira avatar">
        <Options
          name="avwho"
          value={cfg.who}
          onChange={(v) => set({ who: v })}
          options={[
            { value: 'all', label: 'Todo mundo que falar', hint: 'O jeito mais animado' },
            { value: 'subs', label: 'Só subs (e mods)', hint: 'Um mimo para quem apoia' },
            { value: 'join', label: 'Só quem digitar !entrar', hint: 'Bom para chat muito cheio' },
          ]}
        />
        <div className="av-lurk">
          <Check checked={cfg.lurkers} onChange={(v) => set({ lurkers: v })}>
            Mostrar também quem está no chat <b>sem falar</b>
          </Check>
          <p className="muted foot-note">
            Na Twitch, quem está conectado no chat aparece mesmo sem escrever nada (a lista atualiza a cada minuto). Quem fala tem prioridade quando a tela lota, e quem sai do chat sai da tela. Vale só para "Todo mundo que falar". Na Kick e no YouTube aparece só quem fala: essas plataformas não liberam a lista de quem está no chat.
          </p>
          {cfg.lurkers && me!.channel && me!.missingScopes.includes('moderator:read:chatters') && (
            <div className="banner warn">
              <div className="grow">
                <b>Falta uma permissão da Twitch</b>
                <span>Para ver quem está no chat, reconecte a Twitch e aceite a permissão nova.</span>
              </div>
              <a className="btn twitch sm" href="/api/auth/twitch/login">
                Reconectar
              </a>
            </div>
          )}
        </div>
      </Card>
      <Card title="Nunca aparecem" subtitle="Bots e quem você quiser esconder">
        <form
          className="copy-row"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input className="input" value={name} placeholder="nome no chat" onChange={(e) => setName(e.target.value)} />
          <button className="btn">Adicionar</button>
        </form>
        <div className="av-blocked">
          {cfg.blocked.map((b) => (
            <span key={b} className="pill">
              {b}
              <button aria-label={`Tirar ${b}`} onClick={() => void set({ blocked: cfg.blocked.filter((x) => x !== b) })}>
                ✕
              </button>
            </span>
          ))}
        </div>
        <p className="muted foot-note">
          O bot da Clipei nunca aparece.{' '}
          <button className="link-btn" onClick={() => void set({ blocked: [...new Set([...cfg.blocked, ...AVATAR_DEFAULT_BLOCKED])] })}>
            Recolocar os bots conhecidos
          </button>
        </p>
      </Card>
    </div>
  );
}

function CommandsTab() {
  const { me, saveSettings } = useApp();
  const cfg = me!.settings.avatars;
  return (
    <div className="grid">
      <Card title="Para o chat" right={<Switch checked={cfg.commands} onChange={(v) => saveSettings({ avatars: { commands: v } })} label="Comandos dos avatares" />}>
        <div className="cmds">
          <div className="cmd">
            <kbd>!pular</kbd>
            <p>O personagem dá um pulo.</p>
          </div>
          <div className="cmd">
            <kbd>!dançar</kbd>
            <p>Dancinha de 3 segundos.</p>
          </div>
          <div className="cmd">
            <kbd>!acenar</kbd>
            <p>Um pulinho para dar oi.</p>
          </div>
          <div className="cmd">
            <kbd>!trocar</kbd>
            <p>Sorteia outro visual (fica salvo).</p>
          </div>
          <div className="cmd">
            <kbd>!avatar mago</kbd>
            <p>Escolhe a classe: {AVATAR_CLASSES.map((c) => c.id).join(', ')}. "!avatar aleatorio" volta ao sorteio.</p>
          </div>
          <div className="cmd">
            <kbd>!sair</kbd>
            <p>Sai da tela até falar de novo.</p>
          </div>
          {cfg.who === 'join' && (
            <div className="cmd">
              <kbd>!entrar</kbd>
              <p>Entra na tela (no modo "só quem digitar !entrar").</p>
            </div>
          )}
        </div>
        {!cfg.commands && <p className="chat-error">Os comandos estão desligados: os avatares só andam e falam.</p>}
      </Card>
    </div>
  );
}
