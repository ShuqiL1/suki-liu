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

## Publishing Portfolio V2

Keep source changes on `portfolio-v2`. Build and review `studio/pages-dist/`,
then commit its contents to the root of the separate `gh-pages` branch,
including `.nojekyll`. Select **Deploy from a branch → gh-pages → /(root)**
in GitHub's Pages settings. The existing public site address serves this branch.
Future deployments update `gh-pages` after review. Pushing source changes to
`portfolio-v2` alone does not publish them.

The manual Actions workflow is an alternative if the repository later switches
Pages to **GitHub Actions** and makes the workflow available on its default branch.

## Rollback

In **Settings → Pages**, restore **Deploy from a branch**, selecting `main` and
`/(root)`. GitHub will republish the preserved original site at the same URL.
No force-push, history rewrite or repository replacement is required.
