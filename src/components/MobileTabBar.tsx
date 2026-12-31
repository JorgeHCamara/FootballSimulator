"use client";

import { useTranslations } from "next-intl";
import { usePathname } from "../i18n/navigation.ts";
import { COMPETITIONS_ANCHOR, tabOf, type Tab } from "../lib/homeAnchors.ts";
import { MY_WORLD_LISTED } from "../lib/site.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";

/**
 * Phones: the main sections at the bottom of the screen, every page (hidden
 * from md up, where the header has them). Fixed over the page, clear of the
 * home indicator (safe area); the footer leaves room for it (.tabbar-clearance).
 * A future AdSense anchor ad would sit at the bottom too: the bar would then
 * need an offset.
 */
export function MobileTabBar() {
  const t = useTranslations("Nav");
  const pathname = usePathname();
  const here = tabOf(pathname);
  const tabs: { key: Tab; href: string; icon: IconName; label: string }[] = [
    { key: "home", href: "/", icon: "house", label: t("home") },
    { key: "leagues", href: `/#${COMPETITIONS_ANCHOR}`, icon: "table-2", label: t("leagues") },
    ...(MY_WORLD_LISTED ? [{ key: "myWorld" as const, href: "/my-world", icon: "globe" as const, label: t("myWorld") }] : []),
    { key: "career", href: "/career", icon: "gamepad-2", label: t("career") },
    { key: "fanLeagues", href: "/fan-leagues", icon: "flag", label: t("fanLeagues") },
  ];
  return (
    <nav aria-label={t("mainNav")} className="tabbar-safe fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white md:hidden dark:border-zinc-800 dark:bg-zinc-950" data-testid="tab-bar">
      <ul className="flex">
        {tabs.map((tab) => {
          const current = here === tab.key;
          return (
            <li key={tab.key} className="min-w-max flex-1 px-0.5">
              <IntentLink
                href={tab.href}
                aria-current={current ? "page" : undefined}
                className="tab-link"
                data-testid={`tab-${tab.key}`}
              >
                <Icon name={tab.icon} size={22} />
                <span className="max-w-full truncate">{tab.label}</span>
              </IntentLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
