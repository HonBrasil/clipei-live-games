import { describe, expect, it } from 'vitest';
import { androidIntent, continueUrl } from './visits.ts';

describe('continuar em outro navegador', () => {
  it('leva o código do parceiro válido e ignora o resto', () => {
    expect(continueUrl('https://x.com', null)).toBe('https://x.com/entrar?via=celular');
    expect(continueUrl('https://x.com', 'gab_1')).toBe('https://x.com/p/gab_1?via=celular');
    expect(continueUrl('https://x.com', '../../evil')).toBe('https://x.com/entrar?via=celular');
  });
  it('monta o endereço que abre o navegador do Android', () => {
    expect(androidIntent('https://x.com/entrar?via=celular')).toBe(
      'intent://x.com/entrar?via=celular#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;S.browser_fallback_url=https%3A%2F%2Fx.com%2Fentrar%3Fvia%3Dcelular;end',
    );
  });
});
