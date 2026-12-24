import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import dotenv from 'dotenv';

export const ROOT_DIR = resolve(import.meta.dirname, '../../..');
dotenv.config({ path: resolve(ROOT_DIR, '.env') });

const env = process.env;

export const config = {
  port: Number(env.PORT ?? 3000),
  isProd: env.NODE_ENV === 'production',
  webUrl: (env.WEB_URL ?? 'http://localhost:5173').replace(/\/$/, ''),
  /** Endereço público do WebSocket (ex.: wss://api.seudominio.com/ws) quando o site fica em outro host. */
  publicWsUrl: env.PUBLIC_WS_URL ?? '',
  sessionSecret: env.SESSION_SECRET || 'dev-secret-troque-no-env-0123456789abcdef',
  dataDir: env.DATA_DIR ? resolve(env.DATA_DIR) : resolve(ROOT_DIR, 'data'),
  webDist: resolve(ROOT_DIR, 'apps/web/dist'),
  /** Supabase (produção). Sem isso, os dados ficam em data/store.json. */
  supabase: {
    url: env.SUPABASE_URL ?? '',
    secret: env.SUPABASE_SECRET_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  },
  /** Limite de requisições por conta/IP (ratelimit.ts). RATE_LIMIT=off desliga. */
  rateLimit: env.RATE_LIMIT !== 'off',
  /**
   * Criptografia dos tokens das plataformas no banco (ver secrets.ts).
   * TOKEN_KEY: texto aleatório com 32+ caracteres. TOKEN_KEY_OLD: a chave anterior, só durante uma troca.
   * TOKEN_PLAINTEXT=true (com a TOKEN_KEY ainda definida) regrava tudo em texto puro, para desfazer.
   */
  tokens: {
    key: (env.TOKEN_KEY ?? '').trim(),
    oldKey: (env.TOKEN_KEY_OLD ?? '').trim(),
    plaintext: env.TOKEN_PLAINTEXT === 'true',
  },
  twitch: {
    clientId: env.TWITCH_CLIENT_ID ?? '',
    clientSecret: env.TWITCH_CLIENT_SECRET ?? '',
    redirectUri: env.TWITCH_REDIRECT_URI ?? 'http://localhost:3000/api/auth/twitch/callback',
    /** Logins da Twitch dos administradores da Clipei (painel /app/admin e conta do bot). */
    botAdmins: (env.ADMIN_LOGINS ?? env.BOT_ADMIN_LOGINS ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    /**
     * Ids da Twitch dos administradores (recomendado). Com esta lista, o login deixa de contar:
     * o id não muda quando a conta troca de nome nem pode ser registrado por outra pessoa.
     */
    adminIds: (env.ADMIN_IDS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^\d+$/.test(s)),
  },
  google: {
    clientId: env.GOOGLE_CLIENT_ID ?? '',
    clientSecret: env.GOOGLE_CLIENT_SECRET ?? '',
    redirectUri: env.GOOGLE_REDIRECT_URI ?? 'http://localhost:3000/api/auth/youtube/callback',
    /** YouTube só liga com YOUTUBE_ENABLED=true (aguardando a verificação do app no Google). */
    enabled: env.YOUTUBE_ENABLED === 'true',
  },
  kick: {
    clientId: env.KICK_CLIENT_ID ?? '',
    clientSecret: env.KICK_CLIENT_SECRET ?? '',
    redirectUri: env.KICK_REDIRECT_URI ?? 'http://localhost:3000/api/auth/kick/callback',
  },
  /** InfinitePay (Checkout Integrado). Sem o handle, o botão de assinar avisa "em breve". */
  infinitepay: {
    handle: (env.INFINITEPAY_HANDLE ?? '').trim().replace(/^\$/, ''),
    apiKey: (env.INFINITEPAY_API_KEY ?? '').trim(),
    webhookUrl: (env.INFINITEPAY_WEBHOOK_URL ?? '').trim(),
  },
  /**
   * Envio de e-mails (avisos de vencimento) pela Resend. Sem a chave, nada é enviado.
   * EMAIL_FROM precisa ser de um domínio verificado na Resend, ex.: Clipei Live <avisos@seudominio.com.br>
   */
  email: {
    apiKey: (env.RESEND_API_KEY ?? '').trim(),
    from: (env.EMAIL_FROM ?? '').trim(),
    replyTo: (env.EMAIL_REPLY_TO ?? '').trim(),
  },
  https:
    env.HTTPS_KEY && env.HTTPS_CERT
      ? {
          key: readIfExists(resolve(ROOT_DIR, env.HTTPS_KEY)),
          cert: readIfExists(resolve(ROOT_DIR, env.HTTPS_CERT)),
        }
      : null,
};

export const twitchConfigured = () => Boolean(config.twitch.clientId && config.twitch.clientSecret);

function readIfExists(path: string) {
  if (!existsSync(path)) throw new Error(`Arquivo de certificado não encontrado: ${path}`);
  return readFileSync(path);
}

// Em produção, nunca assinar cookies com o segredo de exemplo. Sem um SESSION_SECRET
// forte, usa um aleatório só deste processo (os logins caem a cada reinício) e avisa.
if (config.isProd && (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32 || /troque/i.test(env.SESSION_SECRET))) {
  config.sessionSecret = randomBytes(48).toString('base64url');
  console.warn('[config] SESSION_SECRET ausente ou fraco: usando um segredo temporário. Defina um texto aleatório com 32+ caracteres.');
}
if (config.isProd && !(config.supabase.url && config.supabase.secret)) {
  console.warn('[config] Supabase não configurado: os dados ficam num arquivo que SOME a cada deploy. Defina SUPABASE_URL e SUPABASE_SECRET_KEY.');
}
if (config.tokens.key && config.tokens.key.length < 32) {
  throw new Error('[config] TOKEN_KEY precisa ter 32 caracteres ou mais (use um texto aleatório).');
}
if (config.isProd && config.supabase.url && !config.tokens.key) {
  console.warn('[config] TOKEN_KEY ausente: os tokens da Twitch, Kick e YouTube ficam em texto puro no banco.');
}
