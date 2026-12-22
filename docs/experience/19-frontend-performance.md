# Veritas NFT Experience 2.0 — Frontend Performance

## Verified Build Output (`dist/assets/`)
- JS bundle (`index-7ODyeNPf.js`): `1.2M` (uncompressed Vite output — candidate for future route-level code splitting via `React.lazy`)
- CSS bundle (`index-ClzmsTy7.css`): `70K`
- Bundled raster images (6 JPGs via ES imports): `383K` – `628K` each (lazy-loaded on below-the-fold cards; hero image marked `eager`)
- Custom empty-state SVGs (3 files in `public/`): `601 B` – `1.2 KB` each

## Choices Made
- Zero new npm dependencies added.
- Non-hero images use native `loading="lazy"`.
- Transitions animate compositor-safe properties (`opacity`, `transform`, `width`).
- Future optimization opportunity: convert large JPG assets to WebP/AVIF and split Admin/Intelligence routes with `React.lazy` to reduce initial JS transfer size.
