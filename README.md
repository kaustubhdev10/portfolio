# kaustubhdev10.github.io

Personal portfolio of Kaustubh Dev. A scroll-driven 3D site: you fly a camera through a procedurally generated lidar-style point cloud (coloured by depth with the Turbo colormap), past each job, through a stack of project panels, and finish on an overview of the whole route.

No build step. Everything is self-hosted: `index.html`, `style.css`, `main.js`, three.js in `vendor/`, and fonts in `fonts/`.

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Deploy on GitHub Pages

1. Create a public repo named **`kaustubhdev10.github.io`** on GitHub (empty, no README).
2. From this folder:
   ```bash
   git init
   git add .
   git commit -m "Portfolio site"
   git branch -M main
   git remote add origin https://github.com/kaustubhdev10/kaustubhdev10.github.io.git
   git push -u origin main
   ```
3. In the repo: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, branch `main`, folder `/ (root)`. Save.
4. The site goes live at **https://kaustubhdev10.github.io** within a minute or two.

## Updating

- Swap in a new résumé by replacing `Kaustubh-Dev-Resume.pdf` (keep the file name).
- Each project is an `<article class="proj">` in `index.html`. Its colour comes from `--bg`/`--ink`, and `data-motif` picks the drawing (forecast, wind, grid, flow, bars).
- Respects `prefers-reduced-motion` and falls back to a flat background if WebGL is unavailable.

## Credits

three.js (MIT, `vendor/THREE-LICENSE.txt`). Big Shoulders Display and Hanken Grotesk (SIL Open Font License, `fonts/`).
