import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { inAppBrowser, visitSource } from '@clipei/shared';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'clipei-funnel-'));
let funnel: typeof import('./funnel.ts');
beforeAll(async () => {
  funnel = await import('./funnel.ts');
});

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const INSTA = 'Mozilla/5.0 (Linux; Android 16; wv) AppleWebKit/537.36 Version/4.0 Chrome/159.0 Mobile Safari/537.36 Instagram 460.0.0.45.74 Android';
const FACE = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/159.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/591.1.0.61.56;IABMV/1;]';
const FACE_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/24B156 Safari/604.1 [FBAN/FBIOS;FBAV/591.0.0.56.71]';

describe('origem da visita', () => {
  it('reconhece o navegador do Instagram e do Facebook', () => {
    expect([INSTA, FACE, FACE_IOS, CHROME].map(inAppBrowser)).toEqual(['Instagram', 'Facebook', 'Facebook', null]);
  });
  it('usa o endereço quando o navegador é comum', () => {
    expect(visitSource(CHROME)).toBe('outros');
    expect(visitSource(CHROME, '?fbclid=abc')).toBe('meta');
    expect(visitSource(CHROME, '?utm_source=ig')).toBe('meta');
    expect(visitSource(CHROME, '?via=celular')).toBe('link');
    expect(visitSource(INSTA)).toBe('meta');
  });
});

describe('contagem', () => {
  // 1h da manhã em UTC ainda é o dia anterior em Brasília
  const now = Date.UTC(2026, 11, 30, 1);
  it('soma por dia de Brasília e por origem, sem robôs', () => {
    funnel.count('visita', 'meta', INSTA, now);
    funnel.count('visita', 'meta', FACE, now);
    funnel.count('conta', 'link', CHROME, now);
    expect(funnel.count('visita', 'meta', 'meta-externalads/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)', now)).toBe(false);
    expect(funnel.count('visita', 'outros', '', now)).toBe(false);
    expect(funnel.list()).toEqual([{ day: '2026-12-29', counts: { meta: { visita: 2 }, link: { conta: 1 } } }]);
  });
  it('apaga dias com mais de 90 dias', () => {
    funnel.count('visita', 'outros', CHROME, now + 91 * 86_400_000);
    expect(funnel.list().map((d) => d.day)).toEqual(['2027-03-30']);
  });
  it('origem inventada cai na do navegador', () => {
    expect(funnel.sourceOf('__proto__', CHROME)).toBe('outros');
    expect(funnel.sourceOf('link', CHROME)).toBe('link');
  });
});
