import type { ReactNode } from "react";
import "./simulator-masthead.css";

interface Props {
  variant: "league" | "cup";
  heading: ReactNode;
  status?: ReactNode;
}

/** The server provides the localized competition heading. The client updates the score summary and progress during play. */
export function SimulatorMasthead({ variant, heading, status }: Props) {
  return (
    <div className="sim-mast" data-format={variant}>
      <div className="sim-mast-art" aria-hidden="true" />
      <header className="sim-mast-title">
        {heading}
      </header>
      {status && <div className="sim-mast-status">{status}</div>}
    </div>
  );
}
