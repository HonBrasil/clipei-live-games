/**
 * Guarda o estado dos jogos em andamento num JSON e devolve depois.
 *
 * Os jogos são classes com dados simples (números, textos, listas, Map e Set).
 * Aqui eles viram JSON sem perder Map/Set/undefined/Infinity; as funções
 * (sorteio, relógio, callbacks) ficam de fora e continuam as da instância nova.
 */

type Enc = unknown;

const isPlain = (v: object) => {
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};

/** Converte um valor para algo que o JSON guarda sem perder informação. */
export function encodeValue(v: unknown, path = ''): Enc {
  if (v === undefined) return { $u: 1 };
  if (typeof v === 'number') return Number.isFinite(v) ? v : { $n: String(v) };
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'function') return undefined;
  if (v instanceof Map) return { $map: [...v].map(([k, x], i) => [encodeValue(k, `${path}<${i}>`), encodeValue(x, `${path}[${i}]`)]) };
  if (v instanceof Set) return { $set: [...v].map((x, i) => encodeValue(x, `${path}[${i}]`)) };
  if (Array.isArray(v)) return v.map((x, i) => encodeValue(x, `${path}[${i}]`));
  if (typeof v === 'object') {
    if (!isPlain(v)) throw new Error(`live-state: objeto de classe em ${path || 'raiz'} (${v.constructor?.name})`);
    return encodeObject(v as Record<string, unknown>, path);
  }
  throw new Error(`live-state: tipo não suportado em ${path} (${typeof v})`);
}

function encodeObject(o: Record<string, unknown>, path: string) {
  const out: Record<string, Enc> = {};
  for (const k of Object.keys(o)) {
    if (typeof o[k] === 'function') continue;
    // chaves que começam com $ ganham um prefixo para não confundir com os marcadores
    out[k.startsWith('$') ? `$${k}` : k] = encodeValue(o[k], path ? `${path}.${k}` : k);
  }
  return out;
}

/**
 * Lê de volta. `shift` soma um intervalo aos horários (ms desde 1970) para
 * os cronômetros continuarem de onde pararam depois do tempo de troca do servidor.
 */
export function decodeValue(v: Enc, shift = 0): unknown {
  if (typeof v === 'number') return shift && v > 1.5e12 && v < 4e12 ? v + shift : v;
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((x) => decodeValue(x, shift));
  const o = v as Record<string, Enc>;
  if ('$u' in o) return undefined;
  if ('$n' in o) return Number(o.$n);
  if ('$map' in o) return new Map((o.$map as [Enc, Enc][]).map(([k, x]) => [decodeValue(k, shift), decodeValue(x, shift)]));
  if ('$set' in o) return new Set((o.$set as Enc[]).map((x) => decodeValue(x, shift)));
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(o)) out[k.startsWith('$$') ? k.slice(1) : k] = decodeValue(o[k], shift);
  return out;
}

/** Estado de uma instância de classe (só os dados, sem as funções). */
export function dumpState(obj: object): Record<string, Enc> {
  return encodeObject(obj as Record<string, unknown>, obj.constructor?.name ?? '');
}

/** Devolve o estado para uma instância nova da mesma classe. */
export function loadState<T extends object>(target: T, data: Record<string, Enc>, shift = 0): T {
  const t = target as Record<string, unknown>;
  for (const k of Object.keys(data)) {
    const key = k.startsWith('$$') ? k.slice(1) : k;
    if (typeof t[key] === 'function') continue;
    t[key] = decodeValue(data[k], shift);
  }
  return target;
}
