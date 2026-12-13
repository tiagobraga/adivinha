import { Capacitor } from "@capacitor/core";

export type MatomoQueue = Array<unknown[]> | { push: (args: unknown[]) => unknown };

declare global {
  interface Window {
    _paq?: MatomoQueue;
  }
}

export const DEFAULT_MATOMO_URL = "https://matomo.curio.ia.br/";
export const DEFAULT_MATOMO_SITE_ID = "6";
export const CANONICAL_APP_ORIGIN = "https://adivinha.curio.ia.br";
export const MATOMO_SCRIPT_ATTR = "data-matomo-tracker";

export interface MatomoConfig {
  trackerUrl: string;
  siteId: string;
  enabled: boolean;
}

let initialized = false;
let lastTrackedUrl: string | null = null;

function normalizeTrackerUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";
  return trimmed.endsWith("/") ? trimmed : `${trimmed}/`;
}

function normalizePathname(pathname: string): string {
  const withoutQuery = pathname.split(/[?#]/)[0] || "/";
  const withLeadingSlash = withoutQuery.startsWith("/") ? withoutQuery : `/${withoutQuery}`;
  if (withLeadingSlash.length > 1 && withLeadingSlash.endsWith("/")) {
    return withLeadingSlash.slice(0, -1);
  }
  return withLeadingSlash;
}

export function resetMatomoStateForTests(): void {
  initialized = false;
  lastTrackedUrl = null;
}

export function getMatomoConfig(): MatomoConfig {
  const rawUrl = import.meta.env.VITE_MATOMO_URL || DEFAULT_MATOMO_URL;
  const trackerUrl = normalizeTrackerUrl(rawUrl);
  const siteId = String(import.meta.env.VITE_MATOMO_SITE_ID || DEFAULT_MATOMO_SITE_ID).trim();

  if (import.meta.env.VITE_MATOMO_ENABLED === "false" || !trackerUrl || !siteId) {
    return { trackerUrl, siteId, enabled: false };
  }

  if (import.meta.env.MODE === "test") {
    return { trackerUrl, siteId, enabled: false };
  }

  if (
    !Capacitor.isNativePlatform() &&
    typeof window !== "undefined" &&
    ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname)
  ) {
    return {
      trackerUrl,
      siteId,
      enabled: import.meta.env.VITE_MATOMO_TRACK_LOCALHOST === "true",
    };
  }

  return { trackerUrl, siteId, enabled: true };
}

function resolveConfig(configOverride?: Partial<MatomoConfig>): MatomoConfig {
  const base = getMatomoConfig();
  if (!configOverride) return base;

  const trackerUrl =
    configOverride.trackerUrl !== undefined
      ? normalizeTrackerUrl(configOverride.trackerUrl)
      : base.trackerUrl;
  const siteId =
    configOverride.siteId !== undefined
      ? String(configOverride.siteId).trim()
      : base.siteId;
  const enabledFlag = configOverride.enabled ?? base.enabled;

  return {
    trackerUrl,
    siteId,
    enabled: Boolean(enabledFlag && trackerUrl && siteId),
  };
}

export function getRoutePageTitle(pathname: string): string {
  const cleanPath = normalizePathname(pathname);

  switch (cleanPath) {
    case "/":
      return "Adivinha? — Início";
    case "/entrar":
      return "Adivinha? — Entrar";
    case "/painel":
      return "Adivinha? — Painel";
    case "/criar":
      return "Adivinha? — Criar evento";
    case "/perfil":
      return "Adivinha? — Perfil";
    case "/sobre":
      return "Adivinha? — Sobre";
    case "/privacidade":
      return "Adivinha? — Política de Privacidade";
    case "/termos":
      return "Adivinha? — Termos de Uso";
    default:
      break;
  }

  if (/^\/organizar\/[^/]+$/.test(cleanPath)) {
    return "Adivinha? — Organizar evento";
  }
  if (/^\/e\/[^/]+\/participar$/.test(cleanPath)) {
    return "Adivinha? — Participar do evento";
  }
  if (/^\/e\/[^/]+\/entrar$/.test(cleanPath)) {
    return "Adivinha? — Acessar evento";
  }
  if (/^\/e\/[^/]+\/p$/.test(cleanPath)) {
    return "Adivinha? — Meu sorteio";
  }
  if (/^\/e\/[^/]+$/.test(cleanPath)) {
    return "Adivinha? — Evento";
  }

  return "Adivinha? — Amigo Oculto";
}

export function buildTrackedUrl(pathname: string): string {
  const cleanPath = normalizePathname(pathname);
  const origin =
    Capacitor.isNativePlatform() || typeof window === "undefined"
      ? CANONICAL_APP_ORIGIN
      : window.location.origin;
  return `${origin}${cleanPath}`;
}

/** Initialize the Matomo tracker script and command queue once per session. */
export function initMatomo(configOverride?: Partial<MatomoConfig>): boolean {
  const config = resolveConfig(configOverride);
  if (!config.enabled || typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  if (initialized) {
    return true;
  }

  const queue = (window._paq = window._paq || []);
  queue.push(["setTrackerUrl", `${config.trackerUrl}matomo.php`]);
  queue.push(["setSiteId", config.siteId]);
  queue.push(["enableLinkTracking"]);

  if (!document.querySelector(`script[${MATOMO_SCRIPT_ATTR}="true"]`)) {
    const script = document.createElement("script");
    script.async = true;
    script.src = `${config.trackerUrl}matomo.js`;
    script.setAttribute(MATOMO_SCRIPT_ATTR, "true");

    const firstScript = document.getElementsByTagName("script")[0];
    if (firstScript?.parentNode) {
      firstScript.parentNode.insertBefore(script, firstScript);
    } else if (document.head) {
      document.head.appendChild(script);
    }
  }

  initialized = true;
  return true;
}

/** Track a single page view for a client-side route, deduplicating StrictMode double mounts. */
export function trackMatomoPageView(
  pathname: string,
  configOverride?: Partial<MatomoConfig>,
): void {
  if (!initMatomo(configOverride) || typeof window === "undefined") {
    return;
  }

  const url = buildTrackedUrl(pathname);
  if (lastTrackedUrl === url) {
    return;
  }

  const queue = (window._paq = window._paq || []);
  if (lastTrackedUrl !== null) {
    queue.push(["setReferrerUrl", lastTrackedUrl]);
  }
  lastTrackedUrl = url;

  queue.push(["setCustomUrl", url]);
  queue.push(["setDocumentTitle", getRoutePageTitle(pathname)]);
  queue.push(["trackPageView"]);
  queue.push(["enableLinkTracking"]);
}
