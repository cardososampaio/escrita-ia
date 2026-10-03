/**
 * Contrato do "Sign in with ChatGPT" para apps open source que rodam localmente
 * (developers.openai.com/siwc/token-sharing-open-source, consultado em 2026-10-03).
 * Todo detalhe do protocolo vive em src/providers/chatgpt/.
 */
export const ISSUER = 'https://auth.openai.com';
export const DISCOVERY_URL = `${ISSUER}/.well-known/openid-configuration`;
export const RESOURCE = 'https://api.openai.com/v1';
export const API_BASE = 'https://api.openai.com/v1';
export const REGISTRATION_CLIENT_ID = 'dynamic_agent_client';
export const APP_NAME = 'Escrita Acadêmica';
export const CALLBACK_PATH = '/callback';
export const PLAN_SCOPE = 'chatgpt.tokens.use.direct';
export const SCOPES = ['openid', 'profile', 'email', 'offline_access', 'resource.invoke', PLAN_SCOPE];
export const MANAGE_USAGE_URL = 'https://chatgpt.com/settings/usage';
export const PENDING_TTL_MS = 10 * 60_000;
export const REFRESH_MARGIN_MS = 120_000;
/** Origens que o usuário autoriza em tempo de execução ao conectar. */
export const RUNTIME_ORIGINS = ['https://auth.openai.com/*', 'https://api.openai.com/*', 'http://127.0.0.1/*'];
