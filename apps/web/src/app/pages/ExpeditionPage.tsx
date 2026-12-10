import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EXPEDITION_BIOMES, EXPEDITION_CLASSES, type ExpeditionBiomeId, type ExpeditionConfig, type ExpeditionMonsterId, type ExpeditionOverview } from '@clipei/shared';
import { api } from '../api.ts';
import { Card, Check, Options, OverlayPreview, Switch } from '../components/ui.tsx';
import { AvatarSprite } from '../components/AvatarSprite.tsx';
import { monsterSprite } from '../../expedition/monsters.ts';
import { useApp } from '../state.tsx';
import { PlanLock } from '../plan.tsx';

const TABS = [
  { id: 'tela', label: 'Na tela' },
  { id: 'regras', label: 'Regras' },
  { id: 'herois', label: 'Heróis' },
  { id: 'comandos', label: 'Comandos' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const CLASS_LOOK = { guerreiro: 'cavaleiro', mago: 'mago', arqueiro: 'aventureiro', clerigo: 'fantasma', ladino: 'ninja' } as const;
const nf = new Intl.NumberFormat('pt-BR');
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const seasonName = (s: string) => {
  const [y, m] = s.split('-').map(Number);
  return m ? `${MONTHS[m - 1]} de ${y}` : s;
};
const ago = (at: number) => {
  const m = Math.round((Date.now() - at) / 60_000);
  return m < 2 ? 'agora' : m < 60 ? `há ${m} min` : m < 48 * 60 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} dias`;
};

/** Monstro da Expedição desenhado no painel. */
function Monster({ id, biome, scale = 4 }: { id: ExpeditionMonsterId; biome: ExpeditionBiomeId; scale?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const sp = monsterSprite(id, biome);
    cv.width = sp.width * scale;
    cv.height = sp.height * scale;
    const ctx = cv.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sp, 0, 0, cv.width, cv.height);
  }, [id, biome, scale]);
  return <canvas ref={ref} className="exp-monster" aria-hidden="true" />;
}

function useOverview() {
  const [data, setData] = useState<ExpeditionOverview | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await api<ExpeditionOverview>('/api/expedition'));
    } catch {
      /* servidor reiniciando: tenta de novo no próximo ciclo */
    }
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(() => document.visibilityState === 'visible' && void load(), 4000);
    return () => clearInterval(t);
  }, [load]);
  return { data, load };
}

export function ExpeditionPage() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.some((t) => t.id === params.get('aba')) ? params.get('aba') : 'tela') as Tab;
  const { me, saveSettings, toast } = useApp();
  const cfg = me!.settings.expedition;
  const { data, load } = useOverview();
  const st = data?.state;
  const biome = EXPEDITION_BIOMES.find((b) => b.id === st?.biome) ?? EXPEDITION_BIOMES[0];

  return (
    <>
      <section className="hero">
        <div>
          <p className="crumbs">
            <Link to="/app/jogos">Minigames</Link> / Expedição do Chat
          </p>
          <h1>
            Expedição do <span>Chat</span>
          </h1>
          <p>
            Um RPG idle numa faixa discreta da tela que roda a live inteira. Quem assiste sobe de nível sozinho, quem conversa bate mais forte, apoios viram Fúria e o progresso fica salvo de uma live para outra.
          </p>
        </div>
        <div className="av-hero exp-hero">
          <div className="exp-hero-scene" aria-hidden="true">
            {(['guerreiro', 'mago', 'arqueiro'] as const).map((c, i) => (
              <AvatarSprite key={c} seedKey={`exp:${c}`} cls={CLASS_LOOK[c]} scale={3} frame={i === 1 ? 'walk1' : 'idle'} />
            ))}
            <span className="exp-vs">⚔</span>
            <Monster id="lobo" biome={st?.biome ?? 'floresta'} scale={4} />
          </div>
          <label className="av-toggle">
            <Switch
              checked={cfg.enabled}
              onChange={async (v) => {
                await saveSettings({ expedition: { enabled: v } });
                toast(v ? 'Expedição ligada! A guilda do chat já está a caminho ⚔️' : 'Expedição desligada (o progresso fica guardado).', v ? 'ok' : undefined);
                void load();
              }}
              label="Expedição do Chat"
            />
            <b>{cfg.enabled ? 'Ligada' : 'Desligada'}</b>
          </label>
        </div>
      </section>
      <PlanLock feature="expedition" />

      {cfg.enabled && st && (
        <div className="kpis exp-kpis">
          <div className="kpi">
            <span>Andar agora</span>
            <b>{st.floor}</b>
            <small className="muted">{biome.name}</small>
          </div>
          <div className="kpi">
            <span>Recorde da temporada</span>
            <b>{st.best}</b>
            <small className="muted">{seasonName(st.season)}</small>
          </div>
          <div className="kpi">
            <span>Heróis no grupo</span>
            <b>{st.party}</b>
            <small className="muted">{nf.format(data!.totalHeroes)} já jogaram</small>
          </div>
          <div className="kpi">
            <span>Situação</span>
            <b>{st.paused ? 'Pausada' : st.running ? 'Avançando' : 'Acampada'}</b>
            <button
              className="btn sm"
              onClick={async () => {
                await api('/api/expedition/pause', { paused: !st.paused });
                void load();
              }}
            >
              {st.paused ? '▶ Continuar' : '⏸ Pausar'}
            </button>
          </div>
        </div>
      )}
      {cfg.enabled && st && !st.running && !st.paused && cfg.onlyLive && (
        <p className="muted exp-note">⛺ A guilda está acampada porque a live está offline. Ela volta a avançar sozinha quando você entrar ao vivo (ou desligue "Só com a live no ar" em Regras).</p>
      )}

      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={`tab ${tab === t.id ? 'on' : ''}`} onClick={() => setParams({ aba: t.id })}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'tela' ? <ScreenTab /> : tab === 'regras' ? <RulesTab /> : tab === 'herois' ? <HeroesTab data={data} reload={load} /> : <CommandsTab />}
    </>
  );
}

function ScreenTab() {
  const { me, saveSettings, toast } = useApp();
  const cfg = me!.settings.expedition;
  const set = (p: Partial<ExpeditionConfig>) => saveSettings({ expedition: p });
  const [sim, setSim] = useState(me!.simulator.running);
  async function toggleSim() {
    const on = !sim;
    try {
      if (on && !cfg.enabled) await set({ enabled: true });
      await api('/api/simulator', on ? { running: true, viewers: 30, messagesPerSecond: 3 } : { running: false });
      setSim(on);
      if (on) toast('Chat simulado ligado: uma expedição de teste aparece na prévia (não mexe no seu progresso).', 'ok');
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
          <p className="muted foot-note">Com o chat simulado roda uma expedição de teste: andares e heróis de mentira não entram no seu progresso. Pare antes de entrar ao vivo.</p>
        </Card>
      </div>
      <div className="col">
        <Card title="Lugar e tamanho">
          <div className="field">
            <span className="field-label">Faixa</span>
            <Options
              tight
              name="exppos"
              value={cfg.position}
              onChange={(v) => set({ position: v })}
              options={[
                { value: 'bottom', label: 'Embaixo' },
                { value: 'top', label: 'Em cima' },
              ]}
            />
          </div>
          <div className="field">
            <span className="field-label">Tamanho</span>
            <Options
              tight
              name="expsize"
              value={cfg.size}
              onChange={(v) => set({ size: v })}
              options={[
                { value: 'sm', label: 'Fininha' },
                { value: 'md', label: 'Média' },
                { value: 'lg', label: 'Grande' },
              ]}
            />
          </div>
          <div className="field">
            <span className="field-label">
              <label htmlFor="expoff">Distância da borda</label>
              <output>{cfg.offset ? `${cfg.offset}px` : 'Colada na borda'}</output>
            </span>
            <input id="expoff" type="range" min={0} max={400} step={10} value={cfg.offset} onChange={(e) => set({ offset: Number(e.target.value) })} />
            <small className="muted">Afaste se tiver uma barra de informações ou a webcam nessa borda.</small>
          </div>
          <div className="field">
            <span className="field-label">
              <label htmlFor="expmax">Heróis desenhados</label>
              <output>até {cfg.maxHeroes}</output>
            </span>
            <input id="expmax" type="range" min={4} max={30} step={1} value={cfg.maxHeroes} onChange={(e) => set({ maxHeroes: Number(e.target.value) })} />
            <small className="muted">Quem não aparece continua no grupo e ganhando XP igual. Quem conversou por último e os níveis mais altos aparecem primeiro.</small>
          </div>
          <div className="av-checks">
            <Check checked={cfg.hideDuringGames} onChange={(v) => set({ hideDuringGames: v })}>
              Esconder a faixa enquanto um minigame estiver na tela (a expedição continua)
            </Check>
          </div>
          {me!.settings.avatars.enabled && cfg.position === 'bottom' && <p className="muted foot-note">👾 Os Avatares do Chat sobem sozinhos e andam em cima da faixa.</p>}
        </Card>
      </div>
    </div>
  );
}

function RulesTab() {
  const { me, saveSettings } = useApp();
  const cfg = me!.settings.expedition;
  const eco = me!.settings.economy;
  const set = (p: Partial<ExpeditionConfig>) => saveSettings({ expedition: p });
  return (
    <div className="grid">
      <div className="col">
        <Card title="Ritmo" subtitle="Quanto mais rápido, mais níveis por live">
          <Options
            name="exppace"
            value={cfg.pace}
            onChange={(v) => set({ pace: v })}
            options={[
              { value: 'slow', label: 'Devagar', hint: 'Para quem faz live todo dia, por muitas horas' },
              { value: 'normal', label: 'Normal', hint: 'Equilibrado (recomendado)' },
              { value: 'fast', label: 'Rápido', hint: 'Bom para lives curtas ou poucas por semana' },
            ]}
          />
          <div className="field">
            <span className="field-label">
              <label htmlFor="expday">Tempo assistindo que vale XP por dia</label>
              <output>{cfg.dailyHours} h</output>
            </span>
            <input id="expday" type="range" min={1} max={24} step={1} value={cfg.dailyHours} onChange={(e) => set({ dailyHours: Number(e.target.value) })} />
            <small className="muted">Anti-farm: quem deixa a aba aberta o dia inteiro não dispara no ranking. Conversar e usar !skill continuam valendo.</small>
          </div>
          <div className="av-checks">
            <Check checked={cfg.onlyLive} onChange={(v) => set({ onlyLive: v })}>
              Só avançar com a live no ar
            </Check>
            <Check checked={cfg.offline} onChange={(v) => set({ offline: v })}>
              Ao voltar, contar o que a guilda fez enquanto vocês estavam fora (mais devagar, até 8 h)
            </Check>
            <Check checked={cfg.seasons} onChange={(v) => set({ seasons: v })}>
              Temporada nova todo mês: andar volta ao 1 e o ranking zera (os níveis ficam)
            </Check>
          </div>
        </Card>
      </div>
      <div className="col">
        <Card title="Apoios viram Fúria" subtitle="Dano x2 para a guilda inteira">
          <div className="field">
            <span className="field-label">
              <label htmlFor="expbits">A cada 100 bits / Kicks</label>
              <output>{cfg.furyPer100Bits ? `${cfg.furyPer100Bits} s de Fúria` : 'Nada'}</output>
            </span>
            <input id="expbits" type="range" min={0} max={300} step={5} value={cfg.furyPer100Bits} onChange={(e) => set({ furyPer100Bits: Number(e.target.value) })} />
          </div>
          <div className="field">
            <span className="field-label">
              <label htmlFor="expsub">Por sub, presente ou raid</label>
              <output>{cfg.furyPerSub ? `${cfg.furyPerSub} s de Fúria` : 'Nada'}</output>
            </span>
            <input id="expsub" type="range" min={0} max={600} step={10} value={cfg.furyPerSub} onChange={(e) => set({ furyPerSub: Number(e.target.value) })} />
          </div>
        </Card>
        <Card title="Recompensas">
          <div className="field">
            <span className="field-label">
              <label htmlFor="expcoins">
                {eco.emoji} {eco.currency} por monstro, para cada herói presente
              </label>
              <output>{cfg.coinsPerKill || 'Nenhuma'}</output>
            </span>
            <input id="expcoins" type="range" min={0} max={20} step={1} value={cfg.coinsPerKill} onChange={(e) => set({ coinsPerKill: Number(e.target.value) })} disabled={!eco.enabled} />
            <small className="muted">
              {eco.enabled ? 'Chefe vale 10x e Ladino ganha 60% a mais. As moedas compram itens que aparecem no herói.' : <>Ligue as <Link to="/app/loja">Moedas e Loja</Link> para a expedição dar moedas.</>}
            </small>
          </div>
          <div className="field">
            <span className="field-label">O bot avisa no chat</span>
            <Options
              tight
              name="expann"
              value={cfg.announce}
              onChange={(v) => set({ announce: v })}
              options={[
                { value: 'all', label: 'Tudo' },
                { value: 'bosses', label: 'Só chefes' },
                { value: 'off', label: 'Nada' },
              ]}
            />
            <small className="muted">"Tudo" inclui recordes e níveis redondos (5, 10, 15…). As respostas a !heroi e !classe saem sempre.</small>
          </div>
        </Card>
      </div>
    </div>
  );
}

function HeroesTab({ data, reload }: { data: ExpeditionOverview | null; reload: () => Promise<void> }) {
  const { toast } = useApp();
  const [q, setQ] = useState('');
  if (!data) return <p className="muted">Carregando…</p>;
  const rows = data.heroes.filter((h) => !q || h.name.toLowerCase().includes(q.toLowerCase()));
  async function reset(scope: 'season' | 'all') {
    const msg =
      scope === 'season'
        ? 'Começar uma temporada nova agora? O andar volta ao 1 e o ranking da temporada zera. Os níveis dos heróis continuam.'
        : 'Apagar TODA a expedição? Heróis, níveis, classes e histórico somem e não dá para desfazer.';
    if (!window.confirm(msg)) return;
    await api('/api/expedition/reset', { scope });
    toast(scope === 'season' ? 'Temporada nova começou!' : 'Expedição zerada.', 'ok');
    void reload();
  }
  return (
    <>
      <Card title="Heróis" subtitle={`${nf.format(data.totalHeroes)} no total · os 100 de nível mais alto`} right={<input className="input sm" placeholder="Buscar nome" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar herói" />}>
        {rows.length === 0 ? (
          <p className="muted">Ninguém ainda. Quem falar no chat (ou estiver nele, na Twitch) entra na guilda sozinho.</p>
        ) : (
          <div className="table-wrap">
            <table className="table exp-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Herói</th>
                  <th>Nível</th>
                  <th>Classe</th>
                  <th>Monstros (temporada)</th>
                  <th>Visto</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((h, i) => {
                  const c = EXPEDITION_CLASSES.find((x) => x.id === h.cls);
                  return (
                    <tr key={h.key}>
                      <td className="muted">{i + 1}</td>
                      <td>
                        <b>{h.name}</b> <small className="muted">{h.platform}</small>
                      </td>
                      <td>
                        <div className="exp-lv">
                          <b>{h.lv}</b>
                          <span className="exp-xp" title={`${nf.format(h.xp)} / ${nf.format(h.next)} XP`}>
                            <i style={{ width: `${Math.min(100, (h.xp / h.next) * 100)}%` }} />
                          </span>
                        </div>
                      </td>
                      <td>{c ? `${c.emoji} ${c.name}` : <span className="muted">—</span>}</td>
                      <td>{nf.format(h.kills)}</td>
                      <td className="muted">{ago(h.lastAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="grid exp-below">
        <Card title="Hall da fama" subtitle="Temporadas que já terminaram">
          {data.hall.length === 0 ? (
            <p className="muted">A primeira temporada ainda está rolando. No fim do mês, o recorde e o MVP ficam guardados aqui.</p>
          ) : (
            <ul className="exp-hall">
              {data.hall.map((h) => (
                <li key={h.season}>
                  <b>{seasonName(h.season)}</b>
                  <span>
                    Andar {h.best} · {nf.format(h.kills)} monstros{h.mvp ? ` · MVP ${h.mvp}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Recomeçar">
          <div className="actions">
            <button className="btn" onClick={() => void reset('season')}>
              🏁 Nova temporada agora
            </button>
            <button className="btn danger" onClick={() => void reset('all')}>
              Apagar tudo
            </button>
          </div>
          <p className="muted foot-note">Com a temporada mensal ligada, ela vira sozinha no dia 1º e o recorde vai para o hall da fama.</p>
        </Card>
      </div>
    </>
  );
}

function CommandsTab() {
  return (
    <div className="grid">
      <Card title="Para o chat">
        <div className="cmds">
          <div className="cmd">
            <kbd>!classe mago</kbd>
            <p>Escolhe a classe do herói (dá para trocar quando quiser). Só "!classe" mostra a lista.</p>
          </div>
          <div className="cmd">
            <kbd>!skill</kbd>
            <p>Golpe especial: 25x o dano do herói, uma vez a cada 90 segundos. Também vale !habilidade e !golpe.</p>
          </div>
          <div className="cmd">
            <kbd>!heroi</kbd>
            <p>Mostra nível, XP e monstros derrotados na temporada.</p>
          </div>
          <div className="cmd">
            <kbd>!expedicao</kbd>
            <p>Andar atual, recorde e quantos heróis estão no grupo.</p>
          </div>
          <div className="cmd">
            <kbd>!expedicao pausar</kbd>
            <p>Só mods e o streamer. "!expedicao continuar" segue viagem.</p>
          </div>
        </div>
        <p className="muted foot-note">Ninguém precisa digitar nada para jogar: estar no chat já conta. Conversar dá XP extra e +50% de dano por 5 minutos.</p>
      </Card>
      <Card title="Classes">
        <div className="exp-classes">
          {EXPEDITION_CLASSES.map((c) => (
            <div key={c.id} className="exp-class">
              <AvatarSprite seedKey={`expc:${c.id}`} cls={CLASS_LOOK[c.id]} scale={2} />
              <span>
                <b>
                  {c.emoji} {c.name}
                </b>
                <small>{c.perk}</small>
                <kbd>!classe {c.id}</kbd>
              </span>
            </div>
          ))}
        </div>
        <p className="muted foot-note">O visual do herói é o mesmo dos Avatares do Chat (com os itens da loja). Quem escolheu um personagem com !avatar aparece com ele.</p>
      </Card>
    </div>
  );
}
