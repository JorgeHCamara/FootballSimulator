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
    { key: "odds", href: "/odds", icon: "trending-up", label: t("oddsTab") },
    ...(MY_WORLD_LISTED ? [{ key: "myWorld" as const, href: "/my-world", icon: "globe" as const, label: t("myWorld") }] : []),
    { key: "quiz", href: "/quiz", icon: "circle-help", label: t("quiz") },
  ];
  return (
    <nav aria-label={t("mainNav")} className="tabbar-safe fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white md:hidden dark:border-zinc-800 dark:bg-zinc-950" data-testid="tab-bar">
      <ul className="flex">
        {tabs.map((tab) => {
          const current = here === tab.key;
          return (
            <li key={tab.key} className="min-w-0 flex-1">
              <IntentLink
                href={tab.href}
                aria-current={current ? "page" : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-0.5 px-0.5 text-[10.5px] font-semibold leading-tight focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-pitch-600 ${
                  current ? "text-pitch-600 dark:text-pitch-500" : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white"
                }`}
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
