import { describe, expect, it } from "vitest";
import {
  normalizeCurses,
  normalizeFishingConfig,
  curseText,
  type ChatEvent,
} from "@clipei/shared";
import { FishingGame, fishingCatchAnnouncement } from "./fishing.ts";

const T0 = Date.UTC(2026, 10, 25, 18, 0, 0);
const chat = (id: string, text: string): ChatEvent => ({
  id: `m-${Math.random()}`,
  platform: "twitch",
  channelId: "c",
  text,
  ts: 0,
  user: {
    id,
    login: id,
    displayName: id,
    isSub: false,
    isMod: false,
    isVip: false,
    isBroadcaster: false,
  },
});

function cursedGame(chance = 50) {
  const g = new FishingGame(null, () => {}, Math.random, T0);
  g.config = normalizeFishingConfig({
    enabled: true,
    curses: {
      enabled: true,
      chance,
      list: [
        {
          id: "caveira",
          name: "Caveira",
          emoji: "💀",
          coins: 10,
          pct: 10,
          points: 30,
        },
      ],
    },
  });
  return g;
}

describe("Maldições", () => {
  it("padrão: 4 maldições, desligadas, 3% de chance", () => {
    const c = normalizeCurses(undefined);
    expect(c.enabled).toBe(false);
    expect(c.chance).toBe(3);
    expect(c.list.map((x) => x.id)).toEqual([
      "caveira",
      "polvo-ladrao",
      "fantasma",
      "bota-maldita",
    ]);
    expect(curseText(c.list[2])).toBe("perde 5% das moedas + 20 pts da semana");
  });

  it("com a chance alta, maldições saem e tiram pontos da semana (sem ficar negativo)", () => {
    const g = cursedGame(50);
    let curses = 0;
    for (let i = 0; i < 200; i++) {
      g.handle(chat(`p${i}`, "!pescar"), T0);
      for (const c of g.update(T0 + 20_000))
        if (c.curse) {
          curses++;
          expect(c.points).toBe(0);
          expect(c.curse.lostPoints).toBe(0); // ninguém tinha ponto ainda
          expect(fishingCatchAnnouncement(c, "🪙")).toMatch(
            /MALDIÇÃO! p\d+ fisgou Caveira/,
          );
        }
    }
    expect(curses).toBeGreaterThan(60);
    expect(curses).toBeLessThan(140);
    expect(g.fishers("", 500).some((f) => f.curses > 0)).toBe(true);
  });

  it("amuleto protege; desligado não sai maldição", () => {
    const g = cursedGame(50);
    g.applyItem("twitch:ana", "ana", "shield", T0, 30);
    // 25 lançamentos dentro dos 30 min do amuleto
    for (let i = 0; i < 25; i++) {
      g.handle(chat("ana", "!pescar"), T0 + i * 61_000);
      for (const c of g.update(T0 + i * 61_000 + 20_000))
        expect(c.curse).toBeUndefined();
    }
    const off = new FishingGame(null, () => {}, Math.random, T0);
    off.config = normalizeFishingConfig({ enabled: true });
    for (let i = 0; i < 100; i++) {
      off.handle(chat(`q${i}`, "!pescar"), T0);
      for (const c of off.update(T0 + 20_000)) expect(c.curse).toBeUndefined();
    }
  });

  it("pontos em dobro dobram os pontos da pesca", () => {
    const g = new FishingGame(
      null,
      () => {},
      () => 0.5,
      T0,
    );
    g.config = normalizeFishingConfig({ enabled: true });
    g.handle(chat("a", "!pescar"), T0);
    const [normal] = g.update(T0 + 20_000);
    g.applyItem("twitch:b", "b", "points", T0, 15);
    g.handle(chat("b", "!pescar"), T0);
    const [boosted] = g.update(T0 + 20_000);
    expect(boosted.boosted).toBe(true);
    expect(Math.abs(boosted.points - normal.points * 2)).toBeLessThanOrEqual(1);
  });

  it("ouro em dobro: para uma pessoa ou para todo mundo", () => {
    const g = new FishingGame(null, () => {}, Math.random, T0);
    g.config = normalizeFishingConfig({ enabled: true });
    g.applyItem("twitch:a", "a", "gold", T0, 10);
    expect(g.coinMultiplier("twitch:a", T0 + 1000)).toBe(2);
    expect(g.coinMultiplier("twitch:b", T0 + 1000)).toBe(1);
    g.goldAll(T0, 5);
    expect(g.coinMultiplier("twitch:b", T0 + 1000)).toBe(2);
    expect(g.coinMultiplier("twitch:b", T0 + 6 * 60_000)).toBe(1);
  });
});

describe("Streamer mexe na pesca de alguém", () => {
  it("tira pontos, tira peixe da coleção e apaga a pessoa", () => {
    const g = new FishingGame(null, () => {}, Math.random, T0);
    g.config = normalizeFishingConfig({ enabled: true });
    g.handle(chat("ana", "!pescar"), T0);
    const [c] = g.update(T0 + 20_000);
    const key = "twitch:ana";
    g.adjustFisher(key, { points: 1000 });
    expect(g.fisherByKey(key)!.week).toBe(c.points + 1000);
    g.adjustFisher(key, { points: -5000 });
    expect(g.fisherByKey(key)!.week).toBe(0);
    g.adjustFisher(key, { species: { id: c.fish, delta: -1 } });
    expect(g.fisherByKey(key)!.species[c.fish]).toBeUndefined();
    expect(g.fisherByKey(key)!.catches).toBe(0);
    expect(g.stats().species[c.fish]).toBe(0);
    g.adjustFisher(key, { reset: "all" });
    expect(g.fisherByKey(key)).toBeNull();
  });
});
