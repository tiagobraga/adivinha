import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { clearDeferredEmailVerificationBanner } from "../utils/emailVerificationReminder";
import type {
  AdminDrawsResponse,
  AuthResponse,
  EventAlert,
  EventOut,
  MatchOut,
  OutboxEntry,
  ParticipantAccessOut,
  ParticipantAdmin,
  ParticipantMeOut,
  PartyState,
  PublicEventOut,
  SecretMailOut,
  SecretQuestion,
  UserOut,
  WishlistItem,
} from "./types";

const BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, "") || "";

const KEY_USER_ACCESS = "advinha_user_access";
const KEY_USER_REFRESH = "advinha_user_refresh";
const KEY_REMEMBER_USER = "advinha_remember_user";
const KEY_PARTICIPANT_PREFIX = "advinha_part_tok_";

const memoryStore = new Map<string, string>();
let refreshInFlight: Promise<boolean> | null = null;

const NO_AUTO_REFRESH_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/refresh",
  "/api/auth/logout",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
]);

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

async function storageGet(key: string): Promise<string | null> {
  if (Capacitor.isNativePlatform()) {
    const inMem = memoryStore.get(key);
    if (inMem !== undefined) return inMem;
    const res = await Preferences.get({ key });
    return res.value;
  }
  try {
    return window.sessionStorage.getItem(key) ?? window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

async function storageSet(key: string, val: string | null, persistent = true): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    if (val === null) {
      memoryStore.delete(key);
      await Preferences.remove({ key });
      return;
    }
    if (persistent) {
      memoryStore.delete(key);
      await Preferences.set({ key, value: val });
    } else {
      await Preferences.remove({ key });
      memoryStore.set(key, val);
    }
    return;
  }
  try {
    if (val === null) {
      window.sessionStorage.removeItem(key);
      window.localStorage.removeItem(key);
      return;
    }
    if (persistent) {
      window.sessionStorage.removeItem(key);
      window.localStorage.setItem(key, val);
    } else {
      window.localStorage.removeItem(key);
      window.sessionStorage.setItem(key, val);
    }
  } catch {
    // ignore storage errors
  }
}

async function getRememberUserPref(): Promise<boolean> {
  const pref = await storageGet(KEY_REMEMBER_USER);
  return pref !== "0";
}

export async function saveUserTokens(access: string, refresh: string, rememberMe = true): Promise<void> {
  await storageSet(KEY_REMEMBER_USER, rememberMe ? "1" : "0", rememberMe);
  await storageSet(KEY_USER_ACCESS, access, rememberMe);
  await storageSet(KEY_USER_REFRESH, refresh, rememberMe);
}

export async function clearUserTokens(): Promise<void> {
  await storageSet(KEY_USER_ACCESS, null);
  await storageSet(KEY_USER_REFRESH, null);
  await storageSet(KEY_REMEMBER_USER, null);
}

export async function saveParticipantToken(eventCode: string, token: string, rememberMe = true): Promise<void> {
  await storageSet(`${KEY_PARTICIPANT_PREFIX}${eventCode.toUpperCase()}`, token, rememberMe);
}

export async function getParticipantToken(eventCode: string): Promise<string | null> {
  return storageGet(`${KEY_PARTICIPANT_PREFIX}${eventCode.toUpperCase()}`);
}

export async function clearParticipantToken(eventCode: string): Promise<void> {
  await storageSet(`${KEY_PARTICIPANT_PREFIX}${eventCode.toUpperCase()}`, null);
}

async function tryRefreshUserSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const refreshTok = await storageGet(KEY_USER_REFRESH);
    try {
      const resp = await fetch(`${BASE_URL}/api/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(refreshTok ? { refresh_token: refreshTok } : {}),
      });
      if (!resp.ok) {
        if (refreshTok) {
          await clearUserTokens();
        }
        return false;
      }
      const data = (await resp.json()) as AuthResponse;
      const remember = await getRememberUserPref();
      await saveUserTokens(data.access_token, data.refresh_token, remember);
      return true;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

export function buildAbsoluteUrl(path: string): string {
  if (BASE_URL) return `${BASE_URL}${path}`;
  return path;
}

async function request<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    eventCodeForParticipant?: string;
    useParticipantAuth?: boolean;
    isRetry?: boolean;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const userTok = await storageGet(KEY_USER_ACCESS);
  if (userTok) {
    headers["Authorization"] = `Bearer ${userTok}`;
  }
  let sentParticipantToken = false;
  if (options.useParticipantAuth && options.eventCodeForParticipant) {
    const pTok = await getParticipantToken(options.eventCodeForParticipant);
    if (pTok) {
      headers["X-Participant-Token"] = pTok;
      sentParticipantToken = true;
    }
  }

  const resp = await fetch(`${BASE_URL}${path}`, {
    method: options.method || "GET",
    headers,
    credentials: "include",
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (
    resp.status === 401 &&
    !options.isRetry &&
    (!options.useParticipantAuth || !sentParticipantToken) &&
    !NO_AUTO_REFRESH_PATHS.has(path)
  ) {
    const refreshed = await tryRefreshUserSession();
    if (refreshed) {
      return request<T>(path, { ...options, isRetry: true });
    }
  }

  if (!resp.ok) {
    let detail = `Erro HTTP ${resp.status}`;
    try {
      const data = await resp.json();
      if (typeof data?.detail === "string") {
        detail = data.detail;
      } else if (Array.isArray(data?.detail) && data.detail[0]?.msg) {
        detail = data.detail[0].msg;
      }
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(resp.status, detail);
  }

  if (resp.status === 204) {
    return undefined as T;
  }
  return resp.json() as Promise<T>;
}

export const api = {
  // Auth
  register: async (body: { name: string; email: string; phone?: string; password: string; remember_me?: boolean }) => {
    const rememberMe = body.remember_me ?? true;
    const res = await request<AuthResponse>("/api/auth/register", {
      method: "POST",
      body: { ...body, remember_me: rememberMe },
    });
    await saveUserTokens(res.access_token, res.refresh_token, rememberMe);
    return res;
  },
  login: async (body: { email: string; password: string; remember_me?: boolean }) => {
    const rememberMe = body.remember_me ?? true;
    const res = await request<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: { ...body, remember_me: rememberMe },
    });
    clearDeferredEmailVerificationBanner();
    await saveUserTokens(res.access_token, res.refresh_token, rememberMe);
    return res;
  },
  logout: async () => {
    try {
      await request<{ detail: string }>("/api/auth/logout", { method: "POST" });
    } finally {
      await clearUserTokens();
    }
  },
  me: () => request<UserOut>("/api/auth/me"),
  verifyEmail: (code: string) => request<UserOut>("/api/auth/verify-email", { method: "POST", body: { code } }),
  resendVerification: () => request<{ detail: string }>("/api/auth/resend-verification", { method: "POST" }),
  forgotPassword: (email: string) =>
    request<{ detail: string }>("/api/auth/forgot-password", { method: "POST", body: { email } }),
  resetPassword: (body: { email: string; code: string; new_password: string }) =>
    request<{ detail: string }>("/api/auth/reset-password", { method: "POST", body }),
  updateProfile: (body: { name?: string; phone?: string }) =>
    request<UserOut>("/api/auth/me", { method: "PATCH", body }),
  deleteAccount: async (password: string) => {
    const res = await request<{ detail: string }>("/api/auth/me", { method: "DELETE", body: { password } });
    await clearUserTokens();
    return res;
  },

  // Events
  listEvents: () => request<EventOut[]>("/api/events"),
  createEvent: (body: Record<string, unknown>) =>
    request<EventOut>("/api/events", { method: "POST", body }),
  getEvent: (eventId: string) => request<EventOut>(`/api/events/${eventId}`),
  updateEvent: (eventId: string, body: Record<string, unknown>) =>
    request<EventOut>(`/api/events/${eventId}`, { method: "PATCH", body }),
  toggleArchive: (eventId: string) =>
    request<EventOut>(`/api/events/${eventId}/archive`, { method: "POST" }),
  deleteEvent: (eventId: string) =>
    request<{ detail: string }>(`/api/events/${eventId}`, { method: "DELETE" }),
  addParticipant: (eventId: string, body: Record<string, unknown>) =>
    request<ParticipantAdmin>(`/api/events/${eventId}/participants`, { method: "POST", body }),
  updateParticipant: (eventId: string, pid: string, body: Record<string, unknown>) =>
    request<ParticipantAdmin>(`/api/events/${eventId}/participants/${pid}`, { method: "PATCH", body }),
  removeParticipant: (eventId: string, pid: string) =>
    request<{ detail: string }>(`/api/events/${eventId}/participants/${pid}`, { method: "DELETE" }),
  setParticipantOrganizer: (eventId: string, pid: string, isOrganizer: boolean) =>
    request<ParticipantAdmin>(`/api/events/${eventId}/participants/${pid}/organizer`, {
      method: "PUT",
      body: { is_organizer: isOrganizer },
    }),
  manageParticipantPin: (eventId: string, pid: string, body: { mode: "SET" | "GENERATE"; pin?: string; notify_participant: boolean }) =>
    request<{ detail: string; generated_pin: string | null }>(`/api/events/${eventId}/participants/${pid}/pin`, { method: "POST", body }),
  sendParticipantOtp: (eventId: string, pid: string) =>
    request<{ detail: string }>(`/api/events/${eventId}/participants/${pid}/send-otp`, { method: "POST" }),
  resendParticipantNotification: (eventId: string, pid: string) =>
    request<{ detail: string }>(`/api/events/${eventId}/participants/${pid}/resend`, { method: "POST" }),
  lockAndOpenDraw: (eventId: string) =>
    request<EventOut>(`/api/events/${eventId}/lock-and-open-draw`, { method: "POST" }),
  forceDrawAll: (eventId: string) =>
    request<EventOut>(`/api/events/${eventId}/force-draw-all`, { method: "POST" }),
  remindPending: (eventId: string) =>
    request<{ reminded_count: number }>(`/api/events/${eventId}/remind-pending`, { method: "POST" }),
  getAdminDraws: (eventId: string, reveal = false) =>
    request<AdminDrawsResponse>(`/api/events/${eventId}/admin/draws?reveal=${reveal}`),
  getSingleAdminDraw: (eventId: string, pid: string) =>
    request<{ giver_name: string; receiver_name: string | null; drawn_by_mode: string | null }>(
      `/api/events/${eventId}/admin/draws/${pid}`,
    ),
  getNotificationsLog: (eventId: string) =>
    request<OutboxEntry[]>(`/api/events/${eventId}/admin/notifications`),
  createAlert: (eventId: string, body: { title: string; message: string; scheduled_for: string; channels: string[] }) =>
    request<EventAlert>(`/api/events/${eventId}/alerts`, { method: "POST", body }),
  deleteAlert: (eventId: string, alertId: string) =>
    request<{ detail: string }>(`/api/events/${eventId}/alerts/${alertId}`, { method: "DELETE" }),
  getPartyState: (eventId: string) => request<PartyState>(`/api/events/${eventId}/party`),
  startParty: (eventId: string) => request<PartyState>(`/api/events/${eventId}/party/start`, { method: "POST" }),
  markParty: (eventId: string, participantId: string) =>
    request<PartyState>(`/api/events/${eventId}/party/mark`, { method: "POST", body: { participant_id: participantId } }),
  resetParty: (eventId: string) => request<PartyState>(`/api/events/${eventId}/party/reset`, { method: "POST" }),

  // Public
  getPublicEvent: (eventCode: string) =>
    request<PublicEventOut>(`/api/public/events/${encodeURIComponent(eventCode)}`),
  publicRegister: (eventCode: string, body: Record<string, unknown>) =>
    request<{ detail: string; event_code: string; access_code: string; display_name: string }>(
      `/api/public/events/${encodeURIComponent(eventCode)}/register`,
      { method: "POST", body },
    ),

  // Participant Portal
  participantAccess: async (eventCode: string, accessCode: string, rememberMe = true) => {
    const res = await request<ParticipantAccessOut>("/api/participants/access", {
      method: "POST",
      body: { event_code: eventCode, access_code: accessCode, remember_me: rememberMe },
    });
    if (res.step === "AUTHENTICATED" && res.participant_token) {
      await saveParticipantToken(res.event_code || eventCode, res.participant_token, rememberMe);
    }
    return res;
  },
  setupPin: async (eventCode: string, stepToken: string, pin: string, linkToAccount = false, rememberMe = true) => {
    const res = await request<{ participant_token: string; event_code: string }>("/api/participants/pin/setup", {
      method: "POST",
      body: { step_token: stepToken, pin, link_to_account: linkToAccount, remember_me: rememberMe },
    });
    await saveParticipantToken(res.event_code, res.participant_token, rememberMe);
    return res;
  },
  verifyPin: async (eventCode: string, stepToken: string, pin: string, rememberMe = true) => {
    const res = await request<{ participant_token: string; event_code: string }>("/api/participants/pin/verify", {
      method: "POST",
      body: { step_token: stepToken, pin, remember_me: rememberMe },
    });
    await saveParticipantToken(res.event_code, res.participant_token, rememberMe);
    return res;
  },
  recoverPinRequest: (eventCode: string, accessCode: string) =>
    request<{ detail: string }>("/api/participants/pin/recover-request", {
      method: "POST",
      body: { event_code: eventCode, access_code: accessCode },
    }),
  recoverPinConfirm: async (eventCode: string, accessCode: string, otp: string, newPin: string, rememberMe = true) => {
    const res = await request<{ participant_token: string; event_code: string }>("/api/participants/pin/recover-confirm", {
      method: "POST",
      body: { event_code: eventCode, access_code: accessCode, otp, new_pin: newPin, remember_me: rememberMe },
    });
    await saveParticipantToken(res.event_code, res.participant_token, rememberMe);
    return res;
  },
  participantLogout: async (eventCode: string) => {
    try {
      await request<{ detail: string }>("/api/participants/logout", { method: "POST" });
    } finally {
      await clearParticipantToken(eventCode);
    }
  },
  forgotCode: (eventCode: string, contact: string) =>
    request<{ detail: string }>("/api/participants/forgot-code", {
      method: "POST",
      body: { event_code: eventCode, contact },
    }),
  claimParticipant: (eventCode: string, accessCode: string) =>
    request<{ detail: string; event_code: string }>("/api/participants/claim", {
      method: "POST",
      body: { event_code: eventCode, access_code: accessCode },
    }),
  getParticipantMe: (eventCode: string) =>
    request<ParticipantMeOut>(`/api/participants/me?event_code=${encodeURIComponent(eventCode)}`, {
      eventCodeForParticipant: eventCode,
      useParticipantAuth: true,
    }),
  updateWishlist: (
    eventCode: string,
    body: {
      gift_hints: string;
      wishlist_items: WishlistItem[];
      clothing_size: string | null;
      shoe_size: string | null;
      avoid_gifts: string;
    },
  ) =>
    request<ParticipantMeOut>(`/api/participants/me/wishlist?event_code=${encodeURIComponent(eventCode)}`, {
      method: "PATCH",
      body,
      eventCodeForParticipant: eventCode,
      useParticipantAuth: true,
    }),
  drawMyMatch: (eventCode: string) =>
    request<MatchOut>(`/api/participants/me/draw?event_code=${encodeURIComponent(eventCode)}`, {
      method: "POST",
      eventCodeForParticipant: eventCode,
      useParticipantAuth: true,
    }),
  getMyMatch: (eventCode: string) =>
    request<MatchOut>(`/api/participants/me/match?event_code=${encodeURIComponent(eventCode)}`, {
      eventCodeForParticipant: eventCode,
      useParticipantAuth: true,
    }),
  getSecretMail: (eventCode: string) =>
    request<SecretMailOut>(`/api/participants/me/secret-mail?event_code=${encodeURIComponent(eventCode)}`, {
      eventCodeForParticipant: eventCode,
      useParticipantAuth: true,
    }),
  askSecretQuestion: (eventCode: string, questionText: string) =>
    request<SecretQuestion>(`/api/participants/me/secret-mail/ask?event_code=${encodeURIComponent(eventCode)}`, {
      method: "POST",
      body: { question_text: questionText },
      eventCodeForParticipant: eventCode,
      useParticipantAuth: true,
    }),
  answerSecretQuestion: (eventCode: string, questionId: string, answerText: string) =>
    request<SecretQuestion>(
      `/api/participants/me/secret-mail/${questionId}/answer?event_code=${encodeURIComponent(eventCode)}`,
      {
        method: "POST",
        body: { answer_text: answerText },
        eventCodeForParticipant: eventCode,
        useParticipantAuth: true,
      },
    ),
};
