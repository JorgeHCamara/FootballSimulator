"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { Link, usePathname } from "../i18n/navigation.ts";
import { routing } from "../i18n/routing.ts";
import { Icon } from "./Icon.tsx";
import { usePollHash } from "./usePollHash.ts";

const names = { en: "English", pt: "Português", es: "Español" };

export function LanguageSwitcher() {
  const t = useTranslations("Nav");
  const locale = useLocale();
  const pathname = usePathname();
  const pollHash = usePollHash();
  const href = (pathname === "/polls" || pathname === "/head-to-head") && pollHash ? pathname + "#" + pollHash : pathname;
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    // WebKit blurs the summary with no relatedTarget before a link's click.
    // Dismiss only when a pointer or focus actually moves outside the menu.
    function dismiss(event: PointerEvent | FocusEvent) {
      if (menu.current && !menu.current.contains(event.target as Node)) menu.current.open = false;
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, []);
  return (
    <nav aria-label={t("language")} className="locale-menu">
      <details ref={menu} onKeyDown={event => {
        if (event.key === "Escape") {
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary")?.focus();
        }
      }}>
        <summary><Icon name="globe" size={17} />{locale.toUpperCase()}<Icon name="chevron-down" size={14} /></summary>
        <div>
          {routing.locales.map(l => (
            <Link key={l} href={href} locale={l} hrefLang={l} lang={l}
              onClick={() => { if (menu.current) menu.current.open = false; }}
              aria-current={l === locale ? "true" : undefined}>
              {names[l]}{l === locale && <Icon name="check" size={15} />}
            </Link>
          ))}
        </div>
      </details>
    </nav>
  );
}
