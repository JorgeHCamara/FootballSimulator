"use client";

import { Photo, heroMedia, photoRoot } from "./Photo.tsx";

// SSR emits these hints on a home document request. A prefetched Flight
// response carries only the client reference and cannot issue image hints.
export function HomeArtwork() {
  return (
    <>
      <link rel="preload" as="image" type="image/avif" fetchPriority="high"
        media={heroMedia} href={photoRoot + "/volley-phone.v1.avif"} />
      <link rel="preload" as="image" type="image/avif" fetchPriority="high"
        media={"not all and " + heroMedia} href={photoRoot + "/volley.v1.avif"} />
      <Photo name="volley" className="kickoff-art" width={2098} height={749} fetchPriority="high" />
    </>
  );
}
