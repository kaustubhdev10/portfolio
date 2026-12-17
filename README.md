# portfolio

Personal portfolio of Kaustubh Dev. A scroll-driven 3D site. Scrolling flies a camera through a procedurally generated lidar-style point cloud, past each job and through a stack of project panels, and ends on an overview of the whole route.

No build step. Everything is self-hosted: `index.html`, `style.css`, `main.js`, three.js in `vendor/`, and fonts in `fonts/`.

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Deploy on GitHub Pages

This repo is served at **https://kaustubhdev10.github.io/portfolio/**.

In the repo: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, branch `main`, folder `/ (root)`. Every push to `main` redeploys.

## Updating

- Swap in a new résumé by replacing `Kaustubh-Dev-Resume.pdf` (keep the file name).
- Each project is an `<article class="proj">` in `index.html`; `data-motif` picks its drawing (forecast, wind, grid, flow, bars).
- Respects `prefers-reduced-motion` and falls back to a flat background if WebGL is unavailable.

## Credits

three.js (MIT, `vendor/THREE-LICENSE.txt`). Hanken Grotesk (SIL Open Font License, `fonts/`).
