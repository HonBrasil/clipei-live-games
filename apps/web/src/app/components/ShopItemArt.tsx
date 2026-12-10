import '@fontsource/silkscreen/400.css';
import { useEffect, useRef } from 'react';
import type { ShopItem } from '@clipei/shared';
import { avatarSeed, makeLook, renderPet, renderSprite, PET_H, PET_W, SPRITE_H, SPRITE_W } from '../../avatars/sprite.ts';

const RAINBOW = ['#ff4d4d', '#ff9f1c', '#ffd23f', '#5ee06a', '#4cc9f0', '#9b5de5'];

/** Mostra o item da loja num personagem de exemplo (ou o pet sozinho). */
export function ShopItemArt({ item, scale = 3, seedKey = 'loja:modelo' }: { item: ShopItem; scale?: number; seedKey?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const W = (SPRITE_W + 14) * scale;
  const H = (SPRITE_H + (item.slot === 'name' ? 10 : 4)) * scale;
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d')!;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.imageSmoothingEnabled = false;
    const s = scale;
    const sw = SPRITE_W * s;
    const sh = SPRITE_H * s;
    const ox = Math.round((cv.width - sw) / 2);
    const oy = cv.height - sh - 2 * s;
    if (item.slot === 'pesca') {
      // item de pescaria: o ícone grande com brilho na cor da raridade
      const cx = cv.width / 2;
      const cy = cv.height / 2 + s;
      const glow = { comum: '#9aa5b8', raro: '#4cc9f0', epico: '#c77dff', lendario: '#ffc233' }[item.rarity];
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, cv.width * 0.45);
      g.addColorStop(0, `${glow}88`);
      g.addColorStop(1, `${glow}00`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.font = `${Math.round(cv.height * 0.5)}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.icon ?? '🎣', cx, cy);
      return;
    }
    if (item.slot === 'pet') {
      const pet = renderPet(item.id);
      if (pet) {
        const k = s * 2;
        const pw = (PET_W + 2) * k;
        const ph = (PET_H + 2) * k;
        ctx.drawImage(pet.frame, Math.round((cv.width - pw) / 2), cv.height - ph - (pet.fly ? 10 * s : 2 * s), pw, ph);
      }
      return;
    }
    const eq = item.slot === 'hat' || item.slot === 'hand' || item.slot === 'cape' ? { [item.slot]: item.id } : {};
    const look = makeLook(avatarSeed(seedKey, 0), { cls: 'aventureiro', eq });
    // modelo "limpo": só aparece o item que está à venda
    if (item.slot !== 'cape') look.cape = false;
    if (item.slot !== 'hand') look.item = 'nada';
    if (item.slot !== 'hat') look.hat = null;
    const sp = renderSprite(look);
    // capa aparece melhor de lado: personagem virado para a direita já mostra
    ctx.drawImage(sp.frames.idle, ox, oy, sw, sh);
    const px = (x: number, y: number, w: number, h: number, c: string) => {
      ctx.fillStyle = c;
      ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    };
    if (item.id === 'brilho')
      [
        [ox - 2 * s, oy + 4 * s],
        [ox + sw, oy + 2 * s],
        [ox + sw + 2 * s, oy + 14 * s],
        [ox - 4 * s, oy + 16 * s],
      ].forEach(([x, y], i) => {
        const c = i % 2 ? '#fff3b0' : '#ffd23f';
        px(x - s, y, s * 3, s, c);
        px(x, y - s, s, s * 3, c);
      });
    if (item.id === 'coracoes')
      [
        [ox - 2 * s, oy + 2 * s],
        [ox + sw + 2 * s, oy + 8 * s],
      ].forEach(([x, y]) => {
        const c = '#ff4d6d';
        px(x - 2 * s, y, 2 * s, s, c);
        px(x + s, y, 2 * s, s, c);
        px(x - 2 * s, y + s, 5 * s, s, c);
        px(x - s, y + 2 * s, 3 * s, s, c);
        px(x, y + 3 * s, s, s, c);
      });
    if (item.id === 'neve') for (let i = 0; i < 9; i++) px(ox - 6 * s + ((i * 37) % (sw + 12 * s)), oy - 2 * s + ((i * 53) % (sh * 0.8)), s, s, '#ffffff');
    if (item.id === 'fogo') for (let i = 0; i < 8; i++) px(ox + sw * 0.25 + ((i * 29) % (sw * 0.5)), oy + sh - 2 * s - ((i * 7) % (5 * s)), s + 1, s + 1, RAINBOW[i % 3]);
    if (item.slot === 'name') {
      ctx.font = `${8 + s * 2}px "Silkscreen", monospace`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#000';
      const ty = oy - 4;
      ctx.strokeText('SEU NOME', cv.width / 2, ty);
      if (item.color) ctx.fillStyle = item.color;
      else {
        const g = ctx.createLinearGradient(cv.width / 2 - 40, 0, cv.width / 2 + 40, 0);
        RAINBOW.forEach((c, i) => g.addColorStop(i / (RAINBOW.length - 1), c));
        ctx.fillStyle = g;
      }
      ctx.fillText('SEU NOME', cv.width / 2, ty);
    }
    if (item.id === 'arco-iris') RAINBOW.forEach((c, i) => px(ox - 12 * s, oy + sh * 0.45 + i * s * 1.2, 12 * s, Math.ceil(s * 1.2), c));
  }, [item.id, item.slot, scale, seedKey]);
  return <canvas ref={ref} className="av-sprite" width={W} height={H} aria-hidden="true" />;
}
