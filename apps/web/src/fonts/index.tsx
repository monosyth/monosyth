import { preload } from "react-dom";

/**
 * The site's fonts, served from here instead of fetched from Google while building.
 * Wrap a page in the class, and render the preloads once inside it.
 */
const files = {
  "site": [
    "space-grotesk-a0d054c4af.woff2",
    "ibm-plex-mono-52de700912.woff2",
    "ibm-plex-mono-f17f51948d.woff2",
    "playfair-display-c68530044e.woff2",
    "playfair-display-5d91eb5d52.woff2",
    "bebas-neue-441b026df2.woff2"
  ],
  "inter": [
    "inter-tight-3d7ded53a3.woff2",
    "inter-c940764593.woff2"
  ],
  "move": [
    "archivo-black-4eca2abdbb.woff2",
    "ibm-plex-sans-056e4e2459.woff2"
  ],
  "letter": [
    "source-serif-4-2a24bad466.woff2"
  ]
} as const;

export const siteFonts = "fonts-site";
export const interFonts = "fonts-inter";
export const moveFonts = "fonts-move";

/** The Latin files every reader needs first. The rest load only if a page uses their characters. */
export function FontPreloads({ set }: { set: keyof typeof files }) {
  for (const file of files[set]) preload(`/fonts/${file}`, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  return null;
}
