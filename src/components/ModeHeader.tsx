import type { ReactNode } from "react";
import "./mode-header.css";

type ModeHeaderProps = {
  mode: "quiz" | "polls";
  image: string;
  eyebrow: ReactNode;
  title: ReactNode;
  description?: ReactNode;
};

/** A shared masthead for the playable modes, using their original cover art. */
export function ModeHeader({ mode, image, eyebrow, title, description }: ModeHeaderProps) {
  return (
    <header className={`mode-head mode-head--${mode}`}>
      <div className="mode-art" aria-hidden="true" style={{ backgroundImage: `var(--photo-${image})` }} />
      <div className="mode-copy">
        <div className="mode-kicker">{eyebrow}</div>
        <h1>{title}</h1>
        {description && <div className="mode-description">{description}</div>}
      </div>
    </header>
  );
}
