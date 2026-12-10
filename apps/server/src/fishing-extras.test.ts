import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  normalizeFishReward,
  type ChatEvent,
  type ServerMessage,
  type SupportEvent,
} from "@clipei/shared";
import { Room } from "./rooms.ts";

const chat = (id: string, text: string): ChatEvent => ({
  id: Math.random().toString(36),
  platform: "twitch",
  channelId: "c1",
  text,
  ts: Date.now(),
  user: {
    id,
    login: id,
    displayName: id,
    isSub: false,
    isVip: false,
    isMod: false,
    isBroadcaster: false,
  },
});
const redeem = (id: string, rewardId = "tw1"): SupportEvent => ({
  kind: "points",
  platform: "twitch",
  amount: 1,
  user: { id, name: id },
  redemptionId: `r-${Math.random()}`,
  rewardId,
});

function setup() {
  const room = new Room("k", "c1", "Canal", false);
  const sent: string[] = [];
  room.attach({
    readyState: 1,
    send: (raw: string) => {
      const m = JSON.parse(raw) as ServerMessage;
      if (m.type === "toast") sent.push(m.text);
    },
    on: () => {},
  } as never);
  const resolved: boolean[] = [];
  room.hooks = { ...room.hooks, redemption: (_e, ok) => resolved.push(ok) };
  room.updateSettings({
    fishing: { enabled: true, mode: "chat", announce: "nunca" },
    economy: { enabled: true, onlyLive: false, fishPct: 100 },
  });
  return { room, sent, resolved };
}
const run = (room: Room, ms: number) => {
  for (let t = 0; t < ms; t += 100) {
    vi.advanceTimersByTime(100);
    room.tick();
  }
};

describe("Maldições, ouro em dobro e pontos do canal", () => {
  beforeEach(() => vi.useFakeTimers({ now: Date.UTC(2026, 11, 9, 22) }));
  afterEach(() => vi.useRealTimers());

  it("maldição tira moedas da carteira e sempre avisa no chat", () => {
    const { room, sent } = setup();
    room.updateSettings({
      fishing: {
        curses: {
          enabled: true,
          chance: 50,
          list: [
            {
              id: "polvo",
              name: "Polvo ladrão",
              emoji: "🐙",
              coins: 50,
              pct: 10,
              points: 0,
            },
          ],
        },
      },
    });
    room.economy.earn("twitch:ana", "ana", 1000, Date.now());
    let cursed = 0;
    for (let i = 0; i < 30 && !cursed; i++) {
      room.handleChat(chat("ana", "!pescar"));
      run(room, 65_000);
      cursed = sent.filter((t) => t.includes("MALDIÇÃO")).length;
    }
    expect(cursed).toBeGreaterThan(0);
    const msg = sent.find((t) => t.includes("MALDIÇÃO"))!;
    expect(msg).toMatch(/Polvo ladrão/);
    expect(msg).toMatch(/-\d+/);
  });

  it("amuleto da loja só vende com maldições ligadas", () => {
    const { room, sent } = setup();
    room.economy.earn("twitch:ana", "ana", 1000, Date.now());
    room.handleChat(chat("ana", "!comprar amuleto"));
    const a = room.economy.get("twitch:ana")!.c;
    expect(a).toBeGreaterThanOrEqual(1000); // não comprou (só ganhou a moeda da mensagem)
    room.updateSettings({ fishing: { curses: { enabled: true } } });
    room.handleChat(chat("ana", "!comprar amuleto"));
    expect(room.economy.get("twitch:ana")!.c).toBeLessThanOrEqual(a - 300 + 1);
    expect(sent.some((t) => t.includes("Amuleto"))).toBe(true);
  });

  it("resgate de pontos: ouro em dobro para todos dobra as moedas da pesca", () => {
    const { room, resolved, sent } = setup();
    const r = {
      ...normalizeFishReward({ type: "gold", scope: "all", minutes: 10 }),
      twitchId: "tw1",
    };
    expect(room.handleFishReward(redeem("beto"), r)).toBe(true);
    expect(resolved).toEqual([true]);
    expect(sent.some((t) => t.includes("OURO EM DOBRO"))).toBe(true);
    room.handleChat(chat("ana", "!pescar"));
    run(room, 15_000);
    const d = room.fisherDetail("twitch:ana")!;
    expect(d.coins).toBeGreaterThan(0);
    // 100% dos pontos viram moedas, em dobro (+ moeda de falar no chat)
    expect(d.coins).toBeGreaterThanOrEqual(d.week * 2);
    expect(d.coins).toBeLessThanOrEqual(d.week * 2 + 2);
  });

  it("resgate devolve os pontos com a pescaria desligada ou linha na água", () => {
    const { room, resolved } = setup();
    const turbo = {
      ...normalizeFishReward({ type: "turbo" }),
      twitchId: "tw2",
    };
    room.handleChat(chat("ana", "!pescar"));
    expect(room.handleFishReward(redeem("ana", "tw2"), turbo)).toBe(false);
    room.updateSettings({ fishing: { enabled: false } });
    expect(room.handleFishReward(redeem("beto", "tw2"), turbo)).toBe(false);
    expect(resolved).toEqual([false, false]);
  });

  it("streamer tira moedas, pontos e peixe de quem pescou", () => {
    const { room } = setup();
    room.handleChat(chat("ana", "!pescar"));
    run(room, 15_000);
    const before = room.fisherDetail("twitch:ana")!;
    const fish = Object.keys(before.species)[0];
    const after = room.adjustFisher("twitch:ana", {
      coins: -100000,
      points: -100000,
      species: { id: fish, delta: -1 },
    })!;
    expect(after.coins).toBe(0);
    expect(after.week).toBe(0);
    expect(after.species[fish]).toBeUndefined();
    expect(room.fishers("an").map((f) => f.key)).toContain("twitch:ana");
  });
});
