import type { ApiErrorBody, ApiErrorCode } from './types';

const serverUrl = (process.env.EXPO_PUBLIC_API_URL ?? '').trim().replace(/\/+$/, '');
const API_URL = serverUrl && !serverUrl.endsWith('/api') ? `${serverUrl}/api` : serverUrl;
const TIMEOUT_MS = 15_000;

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
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (!API_URL) {
    throw new NetworkError("L'adresse du serveur n'est pas configurée (EXPO_PUBLIC_API_URL).");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new NetworkError(
      controller.signal.aborted
        ? 'Le serveur met trop de temps à répondre.'
        : 'Le serveur de la boutique est injoignable. Vérifiez votre connexion, puis réessayez.',
    );
  } finally {
    clearTimeout(timer);
  }

  const payload: unknown = await response.json().catch(() => null);

  if (response.ok) return payload as T;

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
