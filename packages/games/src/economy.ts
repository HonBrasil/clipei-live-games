import {
  AVATAR_SLOTS,
  SHOP_ITEMS,
  findShopItem,
  findShopSlot,
  parseCommand,
  shopPrice,
  type AvatarEquip,
  type ChatEvent,
  type EconomyConfig,
  type ShopItem,
  type Wallet,
  type WalletRow,
} from "@clipei/shared";

export type WalletSave = Record<string, Wallet>;

/** Quem usa os itens de usar na hora (a sala): devolve a resposta ou um erro (sem cobrar). */
export interface EconomyHooks {
  consume?: (
    key: string,
    name: string,
    item: ShopItem,
  ) => { ok: true; text: string } | { ok: false; text: string };
  /** Minigames ligados (os itens deles só aparecem assim). */
  fishing?: boolean;
  curses?: boolean;
}

export interface EconomyResult {
  /** Resposta do bot no chat. */
  reply?: string;
  /** Mudou o visual do avatar dessa chave (comprou, usou ou tirou item). */
  equipChanged?: string;
}

const MAX_WALLETS = 20_000;
const INFO_COOLDOWN_MS = 10_000;
const num = (n: number) => n.toLocaleString("pt-BR");

/**
 * Moedas do canal: cada espectador ganha assistindo, falando e apoiando,
 * e gasta na loja de itens para o avatar. Tudo por comando no chat.
 */
export class Economy {
  private data: WalletSave | null = null;
  /** Quem está por perto (para o ganho por tempo assistindo). */
  private seen = new Map<string, { name: string; sub: boolean; at: number }>();
  private lastMsgEarn = new Map<string, number>();
  private lastInfo = new Map<string, number>();
  dirty = false;

  constructor(private load: () => WalletSave | null) {}

  wallets(): WalletSave {
    return (this.data ??= this.load() ?? {});
  }

  get(key: string): Wallet | null {
    return this.wallets()[key] ?? null;
  }

  private wallet(key: string, name: string, now: number): Wallet {
    const all = this.wallets();
    let w = all[key];
    if (!w) {
      w = all[key] = { n: name, c: 0, t: 0, i: [], e: {}, at: now };
      const keys = Object.keys(all);
      if (keys.length > MAX_WALLETS) {
        // tira quem tem menos moedas e está sumido há mais tempo
        const drop = keys
          .filter((k) => k !== key)
          .sort((a, b) => all[a].t - all[b].t || all[a].at - all[b].at)
          .slice(0, keys.length - MAX_WALLETS);
        for (const k of drop) delete all[k];
      }
    }
    if (name) w.n = name;
    w.at = now;
    return w;
  }

  earn(key: string, name: string, amount: number, now: number) {
    if (amount <= 0) return 0;
    const w = this.wallet(key, name, now);
    w.c += amount;
    w.t += amount;
    this.dirty = true;
    return amount;
  }

  equipped(key: string): AvatarEquip | undefined {
    const e = this.get(key)?.e;
    return e && Object.keys(e).length ? e : undefined;
  }

  /** Marca presença (quem está no chat, mesmo sem falar). */
  present(key: string, name: string, sub: boolean, now: number) {
    const cur = this.seen.get(key);
    this.seen.set(key, {
      name: name || cur?.name || "",
      sub: sub || cur?.sub || false,
      at: now,
    });
  }

  /** Paga o tempo assistindo para quem esteve presente nos últimos `watchMin`. */
  payWatchers(cfg: EconomyConfig, now: number): number {
    const window = cfg.watchMin * 60_000;
    let paid = 0;
    for (const [k, v] of this.seen) {
      if (now - v.at > window) {
        this.seen.delete(k);
        continue;
      }
      if (
        this.earn(
          k,
          v.name,
          cfg.perWatch * (v.sub ? cfg.subMultiplier : 1),
          now,
        )
      )
        paid++;
    }
    return paid;
  }

  /** Lida com a mensagem: ganho por falar e comandos da loja. */
  handle(
    e: ChatEvent,
    cfg: EconomyConfig,
    now: number,
    earning: boolean,
    shopUrl: string,
    hooks: EconomyHooks = {},
  ): EconomyResult {
    const u = e.user;
    const key = `${e.platform}:${u.id}`;
    const name = u.displayName || u.login;
    this.present(key, name, u.isSub, now);
    if (
      earning &&
      now - (this.lastMsgEarn.get(key) ?? -Infinity) >=
        cfg.messageCooldownSec * 1000
    ) {
      this.lastMsgEarn.set(key, now);
      this.earn(
        key,
        name,
        cfg.perMessage * (u.isSub ? cfg.subMultiplier : 1),
        now,
      );
    }
    const cmd = parseCommand(e.text);
    if (!cmd) return {};
    const cur = `${cfg.emoji} ${cfg.currency}`;
    const info = (text: string): EconomyResult => {
      if (now - (this.lastInfo.get(key) ?? -Infinity) < INFO_COOLDOWN_MS)
        return {};
      this.lastInfo.set(key, now);
      return { reply: text };
    };
    const arg = cmd.args.join(" ").trim();

    switch (cmd.name) {
      case "moedas":
      case "saldo":
      case "carteira":
      case "coins": {
        const w = this.get(key);
        return info(
          `${cfg.emoji} ${name}: ${num(w?.c ?? 0)} ${cfg.currency}${w?.i.length ? ` · ${w.i.length} ${w.i.length === 1 ? "item" : "itens"}` : ""}. Gaste com !loja.`,
        );
      }
      case "loja":
      case "shop":
        return info(
          `🛒 Loja do canal: ${shopUrl} · Compre com !comprar <item> (ex.: !comprar cartola). Seu saldo: !moedas`,
        );
      case "itens":
      case "inventario":
      case "mochila": {
        const w = this.get(key);
        if (!w?.i.length)
          return info(`🎒 ${name}, você ainda não tem itens. Veja a !loja.`);
        const names = w.i
          .filter((id) => !SHOP_ITEMS.find((i) => i.id === id)?.consumable)
          .map((id) => SHOP_ITEMS.find((i) => i.id === id)?.name ?? id);
        return info(`🎒 ${name}: ${names.join(", ")}. Use com !usar <item>.`);
      }
      case "comprar":
      case "buy": {
        if (!arg)
          return info(
            `🛒 ${name}, diga o item: !comprar cartola. Lista: ${shopUrl}`,
          );
        const item = findShopItem(arg);
        if (!item)
          return info(
            `🛒 ${name}, não achei "${arg}" na loja. Veja os nomes em ${shopUrl}`,
          );
        const { price, off } = shopPrice(cfg, item);
        if (off || (item.needs && !hooks[item.needs]))
          return info(`🛒 ${item.name} não está à venda neste canal agora.`);
        if (item.consumable) {
          // item de usar na hora (pescaria): só cobra se der para usar
          const w = this.wallet(key, name, now);
          if (w.c < price)
            return info(
              `🛒 ${name}, ${item.name} custa ${num(price)} ${cur} e você tem ${num(w.c)}. Faltam ${num(price - w.c)}!`,
            );
          const r = hooks.consume?.(key, name, item) ?? {
            ok: false as const,
            text: `🛒 ${item.name} não está disponível agora.`,
          };
          if (!r.ok) return info(r.text);
          w.c -= price;
          this.dirty = true;
          return {
            reply: `${r.text} (${num(price)} ${cur}, restam ${num(w.c)})`,
          };
        }
        const w = this.wallet(key, name, now);
        if (w.i.includes(item.id)) {
          w.e[item.slot] = item.id;
          this.dirty = true;
          return {
            reply: `🎒 ${name}, você já tem ${item.name}: está usando agora!`,
            equipChanged: key,
          };
        }
        if (w.c < price)
          return info(
            `🛒 ${name}, ${item.name} custa ${num(price)} ${cur} e você tem ${num(w.c)}. Faltam ${num(price - w.c)}!`,
          );
        w.c -= price;
        w.i.push(item.id);
        w.e[item.slot] = item.id;
        this.dirty = true;
        return {
          reply: `🛍️ ${name} comprou ${item.name}! Já está usando. Restam ${num(w.c)} ${cur}.`,
          equipChanged: key,
        };
      }
      case "usar":
      case "equipar": {
        const item = arg ? findShopItem(arg) : null;
        const w = this.get(key);
        if (item?.consumable)
          return info(
            `🎣 ${name}, ${item.name} é usado na hora: !comprar ${item.id}`,
          );
        if (!item || !w?.i.includes(item.id))
          return info(
            `🎒 ${name}, você não tem esse item. Veja os seus com !itens.`,
          );
        w.e[item.slot] = item.id;
        this.dirty = true;
        return { equipChanged: key };
      }
      case "tirar":
      case "remover": {
        const w = this.get(key);
        if (!w) return {};
        const found = findShopSlot(arg) ?? findShopItem(arg)?.slot ?? null;
        const slot = found === "pesca" ? null : found;
        if (!slot)
          return info(
            `🎒 ${name}, diga o que tirar: ${AVATAR_SLOTS.map((s) => s.words[0]).join(", ")} ou tudo.`,
          );
        if (slot === "all") w.e = {};
        else delete w.e[slot];
        this.dirty = true;
        return { equipChanged: key };
      }
      case "doar": {
        if (!cfg.gifts) return {};
        const [who, amt] = cmd.args;
        const value = Math.floor(Number(amt));
        const target = who ? this.findByName(who.replace(/^@/, "")) : null;
        if (!target || !Number.isFinite(value) || value < 1)
          return info(`🎁 Use assim: !doar @fulano 50`);
        if (target === key) return {};
        const w = this.get(key);
        if (!w || w.c < value)
          return info(
            `🎁 ${name}, você não tem ${num(value)} ${cfg.currency}.`,
          );
        w.c -= value;
        const t = this.wallets()[target];
        t.c += value;
        this.dirty = true;
        return { reply: `🎁 ${name} deu ${num(value)} ${cur} para ${t.n}!` };
      }
      case "darmoedas":
      case "tirarmoedas": {
        if (!u.isMod && !u.isBroadcaster) return {};
        const [who, amt] = cmd.args;
        let value = Math.floor(Number(amt));
        const target = who ? this.findByName(who.replace(/^@/, "")) : null;
        if (!target || !Number.isFinite(value) || value === 0)
          return {
            reply: `${cfg.emoji} Use: !${cmd.name} @fulano 100 (a pessoa precisa ter falado no chat antes).`,
          };
        if (cmd.name === "tirarmoedas") value = -Math.abs(value);
        const t = this.wallets()[target];
        t.c = Math.max(0, t.c + value);
        if (value > 0) t.t += value;
        this.dirty = true;
        return {
          reply: `${cfg.emoji} ${t.n} ${value > 0 ? "ganhou" : "perdeu"} ${num(Math.abs(value))} ${cfg.currency} (saldo: ${num(t.c)}).`,
        };
      }
      case "topmoedas":
      case "ricos": {
        const top = this.top(5);
        if (!top.length) return {};
        return info(
          `🏆 Mais ${cfg.currency}: ${top.map((r, i) => `${i + 1}. ${r.name} (${num(r.coins)})`).join(" · ")}`,
        );
      }
    }
    return {};
  }

  findByName(name: string): string | null {
    const n = name.toLowerCase();
    let best: string | null = null;
    let at = -1;
    for (const [k, w] of Object.entries(this.wallets()))
      if (w.n.toLowerCase() === n && w.at > at) {
        best = k;
        at = w.at;
      }
    return best;
  }

  top(n: number, query = ""): WalletRow[] {
    const q = query.trim().toLowerCase();
    return Object.entries(this.wallets())
      .filter(([, w]) => !q || w.n.toLowerCase().includes(q))
      .sort(([, a], [, b]) => b.c - a.c || b.t - a.t)
      .slice(0, n)
      .map(([key, w]) => ({
        key,
        name: w.n,
        coins: w.c,
        total: w.t,
        items: w.i.length,
        platform: key.split(":")[0],
      }));
  }

  /** Cobra moedas (ingresso extra do sorteio, por exemplo). */
  spend(key: string, amount: number) {
    const w = this.get(key);
    if (!w || w.c < amount) return false;
    w.c -= amount;
    this.dirty = true;
    return true;
  }

  /** Painel: dar (ou tirar, com valor negativo) moedas. */
  adjust(key: string, value: number) {
    const w = this.get(key);
    if (!w) return null;
    w.c = Math.max(0, w.c + Math.round(value));
    if (value > 0) w.t += Math.round(value);
    this.dirty = true;
    return w;
  }

  reset() {
    this.data = {};
    this.seen.clear();
    this.dirty = true;
  }

  /** Itens à venda com o preço do canal (os de pescaria só com a pescaria ligada). */
  static catalog(
    cfg: EconomyConfig,
    on: { fishing?: boolean; curses?: boolean } = {},
  ): (ShopItem & { price: number })[] {
    return SHOP_ITEMS.flatMap((i) => {
      const { price, off } = shopPrice(cfg, i);
      if (i.needs && !on[i.needs]) return [];
      return off ? [] : [{ ...i, price }];
    });
  }
}
