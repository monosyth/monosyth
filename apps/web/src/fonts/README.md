# Fonts

Every font the site uses is served from `public/fonts`. Nothing is fetched from Google while building, because Google
intermittently answers with addresses Next.js 16.2.0 cannot read ("next/font/google queries have exactly one entry"),
which made deploys fail at random. ESLint blocks `next/font/google` so it does not come back.

- `site.css` is loaded everywhere, `inter.css` by the homepage, `/app` and `/bag-studio`, `move.css` by `/move`, and `letter.css` (Source Serif 4, added December 8, 2026) by `/merry2026`.
- The files, character ranges and fallback metrics are the ones `next/font/google` produced on November 30, 2026.
- File names carry a hash of their contents and are cached for a year. A changed file needs a new name.
- All nine families are under the SIL Open Font License; the licenses are in `public/fonts/licenses`.

To add or update a family, get its CSS from `https://fonts.googleapis.com/css2?...` in a current browser, save each woff2
under a hashed name, copy the `@font-face` rules into the right file with `/fonts/` addresses, and list its Latin file in
`index.tsx`.
