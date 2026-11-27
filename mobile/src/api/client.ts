import type { ApiErrorBody, ApiErrorCode } from './types';

const serverUrl = (process.env.EXPO_PUBLIC_API_URL ?? '').trim().replace(/\/+$/, '');
const API_URL = serverUrl && !serverUrl.endsWith('/api') ? `${serverUrl}/api` : serverUrl;
const TIMEOUT_MS = 15_000;
const RENDER_READ_TIMEOUT_MS = 75_000;
const RENDER_WAKE_RETRY_MS = 2_500;
const usesRender = /^https:\/\/[^/]+\.onrender\.com\//i.test(API_URL);

/**
 * Le serveur a répondu, avec une erreur métier (stock insuffisant, commande introuvable...).
 * On SAIT ce qui s'est passé : c'est une réponse définitive.
 */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ApiErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * Pas de réponse exploitable : réseau coupé, délai dépassé, serveur injoignable ou en panne.
 * On NE SAIT PAS si la requête a été traitée. Pour un paiement, il faut réessayer
 * avec le même identifiant de paiement.
 */
export class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NetworkError';
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  headers?: Record<string, string>;
  /** Permet d'abandonner la requête (ex. : connexion perdue). */
  signal?: AbortSignal;
  timeoutMs?: number;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (!API_URL) {
    throw new NetworkError("L'adresse du serveur n'est pas configurée (EXPO_PUBLIC_API_URL).");
  }

  const method = options.method ?? 'GET';
  const waitForRender = usesRender && method === 'GET';
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? (waitForRender ? RENDER_READ_TIMEOUT_MS : TIMEOUT_MS),
  );
  const onExternalAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onExternalAbort);
  const url = `${API_URL}${path}`;
  const request: RequestInit = {
    method,
    headers: {
      Accept: 'application/json',
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
    ...(method === 'GET' && { cache: 'no-store' }),
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: controller.signal,
  };

  let response: Response;
  let payload: unknown;
  try {
    response = await fetch(url, request);
    // Pendant son réveil, Render peut renvoyer une page de chargement en HTTP 503.
    while (
      waitForRender &&
      response.status === 503 &&
      !response.headers.get('Content-Type')?.includes('application/json')
    ) {
      await new Promise<void>((resolve) => setTimeout(resolve, RENDER_WAKE_RETRY_MS));
      response = await fetch(url, request);
    }
    payload = await response.json().catch(() => null);
  } catch {
    if (options.signal?.aborted) {
      throw new NetworkError('La connexion internet a été coupée pendant la requête.');
    }
    throw new NetworkError(
      controller.signal.aborted
        ? 'Le serveur met trop de temps à répondre.'
        : 'Le serveur de la boutique est injoignable. Vérifiez votre connexion, puis réessayez.',
    );
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }

  if (response.ok && payload !== null) return payload as T;

  // Erreur 5xx ou réponse illisible : l'issue est incertaine, on la traite comme un problème réseau.
  if (response.status >= 500 || !isApiErrorBody(payload)) {
    throw new NetworkError('Le serveur rencontre un problème. Réessayez dans un instant.');
  }
  const { code, message, details } = payload.error;
  throw new ApiError(response.status, code, message, details);
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  return (
    typeof value === 'object' &&
    value !== null &&
    'error' in value &&
    typeof (value as ApiErrorBody).error?.code === 'string'
  );
}

/** Message à afficher pour n'importe quelle erreur. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof NetworkError) return error.message;
  return 'Une erreur inattendue est survenue.';
}
