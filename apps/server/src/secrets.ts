import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * Criptografia dos tokens das plataformas (Twitch, Kick, YouTube) no banco.
 *
 * Só o que vai para o Supabase é cifrado: na memória do servidor os tokens continuam
 * como sempre. Quem conseguir ler a tabela (vazamento da chave do banco, backup exposto)
 * não consegue usar os tokens sem a TOKEN_KEY, que fica só nas variáveis do servidor.
 *
 * AES-256-GCM, um IV por gravação. O texto cifrado fica preso à linha e ao campo de
 * origem (AAD), então não dá para copiar o token de uma conta para outra.
 */

const PREFIX = 'v1';
/** Campos de cada linha que guardam tokens. */
const TOKEN_PATHS = [['tokens'], ['kick', 'tokens'], ['youtube', 'tokens']] as const;

/** Linhas do banco que podem ter tokens. */
export const hasTokens = (rowKey: string) => rowKey.startsWith('channel:') || rowKey === 'bot' || rowKey === 'ytbot' || rowKey === 'kickbot';

export function deriveKey(secret: string): Buffer {
  return createHash('sha256').update(`clipei-tokens:${secret}`).digest();
}

interface Sealed {
  enc: string;
}
const isSealed = (v: unknown): v is Sealed => typeof v === 'object' && v !== null && typeof (v as Sealed).enc === 'string';

export function seal(value: unknown, key: Buffer, aad: string): Sealed {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aad));
  const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final(), cipher.getAuthTag()]);
  return { enc: `${PREFIX}.${iv.toString('base64url')}.${body.toString('base64url')}` };
}

/** Abre com a primeira chave que servir (a atual e, durante uma troca, a antiga). */
export function open(sealed: Sealed, keys: Buffer[], aad: string): unknown {
  const [version, ivPart, bodyPart] = sealed.enc.split('.');
  if (version !== PREFIX || !ivPart || !bodyPart) throw new Error('formato de token cifrado desconhecido');
  const iv = Buffer.from(ivPart, 'base64url');
  const body = Buffer.from(bodyPart, 'base64url');
  const tag = body.subarray(body.length - 16);
  const text = body.subarray(0, body.length - 16);
  for (const key of keys) {
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAAD(Buffer.from(aad));
      decipher.setAuthTag(tag);
      return JSON.parse(Buffer.concat([decipher.update(text), decipher.final()]).toString('utf8'));
    } catch {
      // tenta a próxima chave
    }
  }
  throw new Error('não foi possível abrir o token com a TOKEN_KEY configurada');
}

type Row = Record<string, unknown>;

function holder(row: Row, path: readonly string[]): Row | null {
  let at: unknown = row;
  for (const part of path.slice(0, -1)) {
    if (typeof at !== 'object' || at === null) return null;
    at = (at as Row)[part];
  }
  return typeof at === 'object' && at !== null ? (at as Row) : null;
}

/** Cópia da linha com os tokens cifrados, pronta para gravar. Não altera a original. */
export function sealRow(rowKey: string, row: unknown, key: Buffer): unknown {
  if (typeof row !== 'object' || row === null) return row;
  const copy = structuredClone(row) as Row;
  for (const path of TOKEN_PATHS) {
    const at = holder(copy, path);
    const field = path[path.length - 1]!;
    const value = at?.[field];
    if (!at || value == null || isSealed(value)) continue;
    at[field] = seal(value, key, `${rowKey}/${path.join('.')}`);
  }
  return copy;
}

/**
 * Abre os tokens de uma linha lida do banco (altera a própria linha).
 * `plain`/`sealed` dizem o que havia gravado, para o servidor saber se precisa regravar.
 */
export function openRow(rowKey: string, row: unknown, keys: Buffer[]): { plain: number; sealed: number } {
  const found = { plain: 0, sealed: 0 };
  if (typeof row !== 'object' || row === null) return found;
  for (const path of TOKEN_PATHS) {
    const at = holder(row as Row, path);
    const field = path[path.length - 1]!;
    const value = at?.[field];
    if (!at || value == null) continue;
    if (!isSealed(value)) {
      found.plain++;
      continue;
    }
    if (!keys.length) throw new Error(`${rowKey}: os tokens estão criptografados no banco, mas a TOKEN_KEY não foi definida`);
    try {
      at[field] = open(value, keys, `${rowKey}/${path.join('.')}`);
    } catch (err) {
      throw new Error(`${rowKey}: ${(err as Error).message}`);
    }
    found.sealed++;
  }
  return found;
}
