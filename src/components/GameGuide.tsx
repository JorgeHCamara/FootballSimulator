import { Icon } from "./Icon.tsx";
import styles from "./GameGuide.module.css";

type Step = { title: string; text: string };

export function GameGuide({ mode, title, steps }: { mode: "career" | "world"; title: string; steps: Step[] }) {
  return (
    <details className={`${styles.guide} ${mode === "world" ? "world-hero-extra" : ""}`} data-testid={`${mode}-hero-how`}>
      <summary>
        <Icon name="info" size={15} />
        {title}
        <Icon name="chevron-down" size={14} />
      </summary>
      <h2 className="sr-only" id={`${mode}-how`}>{title}</h2>
      <ol aria-labelledby={`${mode}-how`}>
        {steps.map((step, i) => (
          <li key={step.title} data-testid={`${mode}-hero-step`}>
            <h3><span aria-hidden="true">{i + 1}</span>{step.title}</h3>
            <p>{step.text}</p>
          </li>
        ))}
      </ol>
    </details>
  );
}
