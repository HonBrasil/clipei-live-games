import { useEffect, useRef } from 'react';
import type { AvatarClassId } from '@clipei/shared';
import { avatarSeed, makeLook, renderSprite, SPRITE_H, SPRITE_W, type FrameId } from '../../avatars/sprite.ts';

/** Um personagem dos Avatares do Chat desenhado no painel (pixel perfeito). */
export function AvatarSprite({
  seedKey,
  variant = 0,
  cls = null,
  classes,
  crown = false,
  scale = 3,
  frame = 'idle',
  flip = false,
}: {
  seedKey: string;
  variant?: number;
  cls?: AvatarClassId | null;
  classes?: readonly AvatarClassId[];
  crown?: boolean;
  scale?: number;
  frame?: FrameId;
  flip?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const classKey = classes?.join(',') ?? '';
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const sp = renderSprite(makeLook(avatarSeed(seedKey, variant), { cls, classes, crown }));
    const ctx = cv.getContext('2d')!;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.imageSmoothingEnabled = false;
    ctx.save();
    if (flip) {
      ctx.translate(cv.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(sp.frames[frame], 0, 0, cv.width, cv.height);
    ctx.restore();
  }, [seedKey, variant, cls, classKey, crown, frame, flip]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} className="av-sprite" width={SPRITE_W * scale} height={SPRITE_H * scale} aria-hidden="true" />;
}
