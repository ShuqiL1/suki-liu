# Portfolio V2 deployment and rollback

The production artifact combines both approved parts of the portfolio:

- `/suki-liu/` — the Vite/WebGL studio homepage.
- `/suki-liu/legacy/` — the existing case-study application and its assets.

The studio is built with `VITE_BASE=/suki-liu/` and
`VITE_LEGACY_BASE=./legacy/`. This keeps project links, the resume PDF and the
case-study Back flow on the same origin and within the repository Pages path.

## Local production preview

```bash
cd studio
npm ci
npm run build:pages
npm run preview:pages
```

Open `http://localhost:4173/suki-liu/`. The assembled artifact is
`studio/pages-dist/` and is intentionally ignored by Git.

## Deployment (only after explicit approval)

The repository currently publishes the root of `main` with GitHub Pages' legacy
branch deployment. Leave that setting unchanged during review.

After approval:

1. Ensure the reviewed `portfolio-v2` commit is on GitHub.
2. Put `.github/workflows/portfolio-v2-pages.yml` on the default branch without
   replacing the existing site files, so GitHub exposes its manual trigger.
3. In **Settings → Pages → Build and deployment**, change **Source** from
   **Deploy from a branch** to **GitHub Actions**.
4. Run **Portfolio V2 — GitHub Pages** and select the reviewed `portfolio-v2`
   ref. Confirm the artifact and deployment jobs succeed before checking the
   public URL.

The workflow has no push or schedule trigger. A branch push alone cannot change
the live website.

## Rollback

In **Settings → Pages**, restore **Deploy from a branch**, selecting `main` and
`/(root)`. GitHub will republish the preserved original site at the same URL.
No force-push, history rewrite or repository replacement is required.
