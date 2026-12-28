"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";
import { WORLD_KEY } from "../lib/myWorldStorage.ts";

/** The attribute on the My World screen while this browser has a world being played: the hero then goes (globals.css, `.world-hero`). */
export const PLAYING_ATTR = "data-world-playing";

/** Sets or clears the attribute (MyWorld, as a world is created or reset). */
export function markWorldPlaying(playing: boolean) {
  document.querySelector(".world-screen")?.toggleAttribute(PLAYING_ATTR, playing);
}

const subscribe = () => () => {};

/**
 * Marks the page as soon as a saved world is known, so My World's hero,
 * pointless to a visitor already playing, never shows: on a first load the
 * inline script runs before the hero is drawn; on a move from another page
 * (where React doesn't run inline scripts) the layout effect does, also
 * before the page is painted. The marker is removed with its page.
 */
export function WorldPlayingFlag() {
  useLayoutEffect(() => {
    try {
      markWorldPlaying(window.localStorage.getItem(WORLD_KEY) !== null);
    } catch {
      // No storage (private browsing): no saved world, the hero stays.
    }
  }, []);
  // The browser executes the script only when parsing the original HTML.
  // Client-side transitions use the layout effect without mounting a script tag.
  const initialHTML = useSyncExternalStore(subscribe, () => false, () => true);
  if (!initialHTML) return null;
  const script = `try{if(localStorage.getItem(${JSON.stringify(WORLD_KEY)})!==null)document.currentScript.parentElement.setAttribute(${JSON.stringify(PLAYING_ATTR)},"")}catch(e){}`;
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}
