import { useTranslations } from "next-intl";
import { COUNTRY_FLAG, WORLD_COUNTRIES, type World, type WorldCountry } from "../lib/myWorld.ts";
import { Flag } from "./Flag.tsx";
import { Icon } from "./Icon.tsx";
import { Picker } from "./WorldSeason.tsx";

/** The country picker: the world's countries (the one picked's flag, then the names). */
export function CountryPicker({ world, value, onChange, testId, left }: { world: World; value: WorldCountry; onChange: (country: WorldCountry) => void; testId: string; /** Each country's games left this season, after its name. */ left?: Partial<Record<WorldCountry, number>> }) {
  const t = useTranslations("World");
  const countries = WORLD_COUNTRIES.filter((c) => (world.countries ?? ["ENG"]).includes(c));
  return (
    <Picker
      icon={<>
        <Flag code={COUNTRY_FLAG[value]} width={18} className="shrink-0" />
        {left && <span aria-hidden="true" className="world-compact-country">{t(`countries.${value}`)}<Icon name="chevron-down" size={14} /></span>}
      </>}
      label={t("country")}
      value={value}
      options={countries.map((c) => ({ value: c, label: left?.[c] === undefined ? t(`countries.${c}`) : `${t(`countries.${c}`)} (${t("left.countShort", { count: left[c] })})` }))}
      onChange={(c) => onChange(c as WorldCountry)}
      testId={testId}
    />
  );
}
