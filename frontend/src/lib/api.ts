/**
 * Small fetch wrapper for the NestJS API.
 *
 * - The access token lives only in memory (a module variable), never in
 *   localStorage, so an XSS bug cannot read it from storage.
 * - The refresh token is an HttpOnly cookie that the browser sends to
 *   /auth/* by itself (credentials: "include").
 * - On a 401 the wrapper refreshes ONCE and retries the request.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";

let accessToken: string | null = null;
let refreshing: Promise<string | null> | null = null;
let onSessionExpired: (() => void) | null = null;

/*
 * Pages start loading data as soon as they render, but right after a page
 * load the access token is still being restored from the refresh cookie.
 * Requests wait for this promise so they are not sent without a token.
 */
let markAuthReady: () => void = () => {};
const authReady = new Promise<void>((resolve) => (markAuthReady = resolve));

/** Called by the AuthContext once the first silent refresh has finished. */
export function setAuthReady() {
  markAuthReady();
}

export function setAccessToken(token: string | null) {
  accessToken = token;
}

/** The AuthContext registers what to do when the session cannot be renewed. */
export function setSessionExpiredHandler(handler: () => void) {
  onSessionExpired = handler;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Gets a new access token with the refresh cookie (one call at a time). */
export function refreshAccessToken(): Promise<string | null> {
  if (!refreshing) {
    refreshing = fetch(`${API_URL}/auth/refresh`, { method: "POST", credentials: "include" })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = await res.json();
        accessToken = data.access_token;
        return accessToken;
      })
      .catch(() => null)
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

export type Query = Record<string, string | number | boolean | string[] | undefined | null>;

interface Options {
  method?: string;
  query?: Query;
  /** JSON body */
  body?: unknown;
  /** multipart body (do NOT set Content-Type: the browser adds the boundary) */
  form?: FormData;
}

export function buildQuery(query?: Query) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      if (value.length) params.set(key, value.join(","));
    } else params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

async function send(path: string, options: Options) {
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  return fetch(`${API_URL}${path}${buildQuery(options.query)}`, {
    method: options.method ?? "GET",
    headers,
    credentials: "include",
    body: options.form ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
  });
}

/** Turns Nest's error body into one readable message. */
async function errorMessage(res: Response) {
  try {
    const data = await res.json();
    const message = Array.isArray(data.message) ? data.message.join(", ") : data.message;
    return message || res.statusText;
  } catch {
    return res.statusText;
  }
}

/** Raw response (used for files). Refreshes once on 401. */
export async function apiRaw(path: string, options: Options = {}) {
  if (!path.startsWith("/auth/")) await authReady;
  let res = await send(path, options);
  if (res.status === 401 && !path.startsWith("/auth/")) {
    const token = await refreshAccessToken();
    if (token) res = await send(path, options);
    else onSessionExpired?.();
  }
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  return res;
}

export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const res = await apiRaw(path, options);
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Public photos can be used directly in <img src>. */
export const roomPhotoUrl = (fileName: string) => `${API_URL}/files/rooms/${encodeURIComponent(fileName)}`;
export const equipmentPhotoUrl = (fileName: string) =>
  `${API_URL}/files/equipment/${encodeURIComponent(fileName)}`;
