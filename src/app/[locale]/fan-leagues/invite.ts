import type { Locale } from "../../../i18n/routing.ts";

// A link can request a competition or a completed week, never supply a score or a winner.
export type CardIntent = { rally: "auto" | "week" | "cup"; v: number } | { winner: number };

export function cardIntent({ rally, winner, v }: Record<string, string | string[] | undefined>): CardIntent | undefined {
  if (typeof winner === "string" && /^\d{1,6}$/.test(winner)) return { winner: Number(winner) };
  if (rally === "auto" || rally === "week" || rally === "cup") {
    return { rally, v: typeof v === "string" && /^\d{1,10}$/.test(v) ? Number(v) : 0 };
  }
}

function query(intent?: CardIntent, story = false) {
  const params = new URLSearchParams();
  if (intent && "winner" in intent) params.set("winner", String(intent.winner));
  else if (intent) {
    params.set("rally", intent.rally);
    // Give chat apps a fresh preview after a score changes.
    if (intent.v) params.set("v", String(intent.v));
  }
  if (story) params.set("format", "story");
  return params.size ? "?" + params : "";
}

export function invitePath(locale: string, id: number, intent?: CardIntent) {
  return `/${locale}/fan-leagues/club/${id}` + query(intent);
}

export function cardPath(locale: string, id: number, story = false, intent?: CardIntent) {
  const options = new URLSearchParams(query(intent, story));
  options.set("art", "poster-1");
  return invitePath(locale, id) + "/opengraph-image?" + options;
}

const en = {
  rally: "Needs you.", call: "Give your point", scan: "Scan to give +1",
  card: "Share your card", post: "Post", story: "Story",
  share: "Share invite", image: "Share image", save: "Download", copy: "Copy link", copied: "Link copied",
  format: "Card format", fail: "Couldn’t load the card. You can still share your link.", alt: "Help {club} win Fan Leagues",
};
export const invites: Record<Locale, typeof en> = {
  en,
  pt: {
    rally: "Conta com você.", call: "Dê seu ponto", scan: "Escaneie e dê +1",
    card: "Compartilhe seu card", post: "Post", story: "Story",
    share: "Compartilhar convite", image: "Compartilhar imagem", save: "Baixar", copy: "Copiar link", copied: "Link copiado",
    format: "Formato do card", fail: "Não foi possível carregar o card. Você ainda pode compartilhar o link.", alt: "Ajude {club} a vencer as Fan Leagues",
  },
  es: {
    rally: "Te necesita.", call: "Da tu punto", scan: "Escanea y da +1",
    card: "Comparte tu tarjeta", post: "Post", story: "Historia",
    share: "Compartir invitación", image: "Compartir imagen", save: "Descargar", copy: "Copiar enlace", copied: "Enlace copiado",
    format: "Formato de tarjeta", fail: "No se pudo cargar la tarjeta. Puedes compartir el enlace.", alt: "Ayuda a {club} a ganar las Fan Leagues",
  },
};
