import type { Locale } from "../../../i18n/routing.ts";

export function invitePath(locale: string, id: number) {
  return `/${locale}/fan-leagues/club/${id}`;
}

export function cardPath(locale: string, id: number, story = false) {
  return invitePath(locale, id) + "/opengraph-image" + (story ? "?format=story" : "");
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
