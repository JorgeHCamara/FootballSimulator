import type { ComponentProps } from "react";
import type { Battle } from "../config/battles.ts";

export const photoRoot = "/photos";
export const heroMedia = "(max-width: 740px)";

export function battlePhoto(battle: Battle, size?: "small") {
  const path = battle.kind === "players" ? battle.artwork.slice(1).replace(/\.webp$/, "") : `battles/terraces/${battle.id}`;
  return size ? path + "-small" : path;
}

type Props = Omit<ComponentProps<"img">, "src" | "srcSet" | "name"> & { name: string };

export function Photo({ name, fetchPriority, ...props }: Props) {
  const path = `${photoRoot}/${name}`;
  const media = name === "volley" ? heroMedia : "(max-width: 767px)";
  const critical = fetchPriority === "high";
  return (
    <picture style={{ display: "contents" }}>
      <source media={media} type="image/avif" srcSet={path + "-phone.v1.avif"} />
      <source media={media} type="image/webp" srcSet={path + "-phone.v1.webp"} />
      <source type="image/avif" srcSet={path + ".v1.avif"} />
      <img alt="" src={path + ".v1.webp"} fetchPriority={fetchPriority}
        loading={critical ? "eager" : "lazy"} decoding={critical ? "auto" : "async"}
        style={name === "volley" ? undefined : { backgroundColor: "#101720" }} {...props} />
    </picture>
  );
}
