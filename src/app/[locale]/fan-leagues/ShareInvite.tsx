import { useEffect, useState } from "react";
import { Icon } from "../../../components/Icon.tsx";
import type { Locale } from "../../../i18n/routing.ts";
import type { Club } from "../../../lib/fanLeagues.ts";
import type { FanCopy } from "./copy.ts";
import { cardPath, invitePath, invites, type CardIntent } from "./invite.ts";
import { trackFanEvent, type ShareChannel } from "./fanAnalytics.ts";
import type { FanCard } from "./rally.ts";
import { weeklyCopy } from "./weeklyCopy.ts";

type Props = { club: Club; locale: Locale; t: FanCopy; card: FanCard; intent: CardIntent };

export function InviteButton({ t, club, open }: { t: FanCopy; club: Club; open: (club: Club) => void }) {
  return <button type="button" className="fl-secondary fl-invite" aria-haspopup="dialog" onClick={() => open(club)}>
    <Icon name="share-2" size={16} />{t.invite.replace("{club}", club.shortName)}
  </button>;
}

export function ShareInvite({ club, locale, t, card, intent }: Props) {
  const labels = invites[locale];
  const winner = card.kind === "winner";
  const heading = winner ? weeklyCopy[locale].celebrate : labels.card;
  const [story, setStory] = useState(false);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const [file, setFile] = useState<File>();
  const [caption, setCaption] = useState<Pick<FanCard, "headline" | "message">>(card);
  const [issue, setIssue] = useState(false);
  const [canSendFile, setCanSendFile] = useState(false);
  const path = cardPath(locale, club.id, story, intent);
  const url = new URL(invitePath(locale, club.id, intent), location.origin).href;
  const text = caption.message;
  const title = club.shortName + " · " + caption.headline;
  const filename = `FootSimu-${club.tla}-${card.kind}-${story ? "story" : "post"}.jpg`;
  const native = !!navigator.share;

  // Prepare the actual JPEG before the next tap. Waiting for a fetch in
  // the click handler can lose the user activation needed for file sharing.
  useEffect(() => {
    const controller = new AbortController();
    async function prepare() {
      try {
        const response = await fetch(path, { signal: controller.signal });
        if (!response.ok || !response.headers.get("content-type")?.startsWith("image/jpeg")) throw Error();
        const data = await response.blob();
        if (controller.signal.aborted) return;
        const current = response.headers.get("X-Fan-Card");
        if (current) setCaption(JSON.parse(decodeURIComponent(current)));
        const image = new File([data], filename, { type: "image/jpeg" });
        setFile(image);
        setCanSendFile(!!navigator.share && !!navigator.canShare?.({ files: [image] }));
      } catch {
        if (!controller.signal.aborted) setIssue(true);
      }
    }
    void prepare();
    return () => controller.abort();
  }, [path, filename]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const [preview, setPreview] = useState<string>();
  useEffect(() => {
    if (!file) return;
    const src = URL.createObjectURL(file);
    setPreview(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);

  function format(next: boolean) {
    if (story === next) return;
    setFile(undefined);
    setPreview(undefined);
    setIssue(false);
    setCanSendFile(false);
    setStory(next);
  }

  function report(channel: ShareChannel) {
    const image = channel === "image" || channel === "download";
    trackFanEvent({
      name: "Fan Leagues Share",
      data: {
        channel, locale, clubId: club.id, rally: "rally" in intent ? intent.rally : "winner",
        format: image ? (story ? "story" : "post") : "link",
      },
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      report("copy");
    } catch { setManual(true); }
  }

  async function share(image = false) {
    try {
      await navigator.share(image && file ? { files: [file] } : { title, text, url });
      report(image ? "image" : "native");
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      if (image) setCanSendFile(false);
      else setManual(true);
    }
  }

  return <div className="fl-invitation">
    <h2 className="section-title">{heading}</h2>
    <div role="group" className="fl-size" aria-label={labels.format}>
      <button type="button" aria-pressed={!story} onClick={() => format(false)}><Icon name="image" size={16} />{labels.post}</button>
      <button type="button" aria-pressed={story} onClick={() => format(true)}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        <rect x="3.5" y="1" width="9" height="14" rx="2" /><path d="M6.5 12.5h3" />
      </svg>{labels.story}</button>
    </div>
    <div className="fl-preview" data-story={story} aria-busy={!preview && !issue}>
      {issue ? <p role="alert">{labels.fail}</p> : preview ?
        <img key={preview} src={preview} alt={title} /> : <span aria-label={labels.card} role="progressbar" />}
    </div>
    <p className="fl-caption">{text}</p>
    <div className="fl-share-actions">
      {native && <button type="button" className="fl-primary" onClick={() => share()}><Icon name="share-2" size={16} />{winner ? heading : labels.share}</button>}
      <button type="button" className={native ? "fl-secondary" : "fl-primary"} onClick={copy} aria-live="polite">
        <Icon name={copied ? "check" : "link"} size={16} />{copied ? labels.copied : labels.copy}
      </button>
      <a className="fl-secondary" onClick={() => report("whatsapp")} href={`https://wa.me/?text=${encodeURIComponent(text + "\n" + url)}`} target="_blank" rel="noopener noreferrer">
        <Icon name="message-circle" size={17} />WhatsApp
      </a>
      <a className="fl-secondary" aria-label="X" onClick={() => report("x")} href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-label="X"><path d="M18.9 2h3.4l-7.4 8.5L23.6 22h-6.8l-5.4-7-6.1 7H1.9l7.9-9L1.5 2h7l4.9 6.5L18.9 2Zm-1.2 18H20L7.3 3.9H5L17.7 20Z" /></svg>
      </a>
    </div>
    {manual && <input aria-label={t.link} value={url} className="fl-field" readOnly onFocus={e => e.target.select()} />}
    {!issue && <div className="fl-export">
      {canSendFile && <button type="button" onClick={() => share(true)}><Icon name="send" size={16} />{labels.image}</button>}
      <a href={preview} download={filename} onClick={() => { if (preview) report("download"); }} aria-disabled={!preview}><Icon name="download" size={16} />{labels.save}</a>
    </div>}
  </div>;
}
