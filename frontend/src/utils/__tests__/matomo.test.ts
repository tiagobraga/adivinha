import { Capacitor } from "@capacitor/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildTrackedUrl,
  CANONICAL_APP_ORIGIN,
  DEFAULT_MATOMO_SITE_ID,
  getRoutePageTitle,
  MATOMO_SCRIPT_ATTR,
  resetMatomoStateForTests,
  trackMatomoPageView,
} from "../matomo";

function cleanupMatomoDom(): void {
  delete window._paq;
  document
    .querySelectorAll(`script[${MATOMO_SCRIPT_ATTR}="true"]`)
    .forEach((node) => node.remove());
  resetMatomoStateForTests();
}

describe("matomo tracking utilities", () => {
  beforeEach(() => {
    cleanupMatomoDom();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cleanupMatomoDom();
  });

  it("não injeta script nem cria window._paq em modo de teste sem override", () => {
    trackMatomoPageView("/");

    expect(window._paq).toBeUndefined();
    expect(document.querySelector(`script[${MATOMO_SCRIPT_ATTR}="true"]`)).toBeNull();
  });

  it("injeta o script uma única vez, deduplica StrictMode e envia trackPageView nas rotas SPA", () => {
    const config = {
      enabled: true,
      trackerUrl: "https://matomo.curio.ia.br/",
      siteId: DEFAULT_MATOMO_SITE_ID,
    };

    trackMatomoPageView("/", config);

    const scripts = document.querySelectorAll(`script[${MATOMO_SCRIPT_ATTR}="true"]`);
    expect(scripts).toHaveLength(1);
    const script = scripts[0] as HTMLScriptElement;
    expect(script.async).toBe(true);
    expect(script.src).toBe("https://matomo.curio.ia.br/matomo.js");

    const origin = window.location.origin;
    const queue = window._paq as unknown[][];
    expect(queue).toEqual([
      ["setTrackerUrl", "https://matomo.curio.ia.br/matomo.php"],
      ["setSiteId", DEFAULT_MATOMO_SITE_ID],
      ["enableLinkTracking"],
      ["setCustomUrl", `${origin}/`],
      ["setDocumentTitle", "Adivinha? — Início"],
      ["trackPageView"],
      ["enableLinkTracking"],
    ]);

    // Simula double-mount do React.StrictMode na mesma rota
    const lengthAfterFirst = queue.length;
    trackMatomoPageView("/", config);
    expect(queue).toHaveLength(lengthAfterFirst);

    // Navegação SPA para rota de participação
    trackMatomoPageView("/e/JNYH/participar", config);
    expect(document.querySelectorAll(`script[${MATOMO_SCRIPT_ATTR}="true"]`)).toHaveLength(1);
    expect(queue.slice(lengthAfterFirst)).toEqual([
      ["setReferrerUrl", `${origin}/`],
      ["setCustomUrl", `${origin}/e/JNYH/participar`],
      ["setDocumentTitle", "Adivinha? — Participar do evento"],
      ["trackPageView"],
      ["enableLinkTracking"],
    ]);

    // Volta para "/" deve voltar a rastrear usando a rota anterior como referrer
    const lengthAfterSecond = queue.length;
    trackMatomoPageView("/", config);
    expect(queue.slice(lengthAfterSecond)).toEqual([
      ["setReferrerUrl", `${origin}/e/JNYH/participar`],
      ["setCustomUrl", `${origin}/`],
      ["setDocumentTitle", "Adivinha? — Início"],
      ["trackPageView"],
      ["enableLinkTracking"],
    ]);
  });

  it("mapeia os títulos das rotas principais corretamente", () => {
    expect(getRoutePageTitle("/")).toBe("Adivinha? — Início");
    expect(getRoutePageTitle("/entrar")).toBe("Adivinha? — Entrar");
    expect(getRoutePageTitle("/painel")).toBe("Adivinha? — Painel");
    expect(getRoutePageTitle("/criar")).toBe("Adivinha? — Criar evento");
    expect(getRoutePageTitle("/perfil")).toBe("Adivinha? — Perfil");
    expect(getRoutePageTitle("/sobre")).toBe("Adivinha? — Sobre");
    expect(getRoutePageTitle("/privacidade")).toBe("Adivinha? — Política de Privacidade");
    expect(getRoutePageTitle("/termos")).toBe("Adivinha? — Termos de Uso");
    expect(getRoutePageTitle("/organizar/42")).toBe("Adivinha? — Organizar evento");
    expect(getRoutePageTitle("/e/ABCD")).toBe("Adivinha? — Evento");
    expect(getRoutePageTitle("/e/ABCD/participar")).toBe("Adivinha? — Participar do evento");
    expect(getRoutePageTitle("/e/ABCD/entrar")).toBe("Adivinha? — Acessar evento");
    expect(getRoutePageTitle("/e/ABCD/p")).toBe("Adivinha? — Meu sorteio");
  });

  it("remove query strings da URL rastreada e usa origem canônica no Capacitor nativo", () => {
    expect(buildTrackedUrl("/entrar?next=/painel&recuperar=1")).toBe(
      `${window.location.origin}/entrar`,
    );

    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    expect(buildTrackedUrl("/e/ABCD/p?token=secret#hash")).toBe(
      `${CANONICAL_APP_ORIGIN}/e/ABCD/p`,
    );
  });
});
