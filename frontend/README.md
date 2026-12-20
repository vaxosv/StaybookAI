# Staybook React frontend

Install with `npm ci`, start with `npm start`, and build with `npm run build`. The development server listens on localhost:4200 and proxies `/api` to the NestJS server on port 3000. Run `npm run lint` and `npm test` for checks. Browser tests require Chromium and the isolated local demo configuration documented in the root README.

For a separate test instance, set `STAYBOOK_API_TARGET` for the Vite proxy and `STAYBOOK_TEST_ORIGIN` for Playwright. Configure the backend's `APP_ORIGIN` to match the latter. Provider authorization tests use simulated responses; live authorization requires separate acceptance testing.

## GitHub Pages

Push this repository to GitHub and select **Settings → Pages → Build and deployment → Source → GitHub Actions**. The workflow in `.github/workflows/deploy-pages.yml` builds the frontend and deploys it when `main` is pushed, or when run manually. Its relative asset paths support both a GitHub Pages project URL and a custom domain. GitHub Pages availability depends on the repository's visibility and GitHub plan.

GitHub Pages hosts static files only. The frontend currently requests `/api` on the same origin, but GitHub Pages cannot proxy those requests to a separate backend. Until backend hosting and a compatible routing or cross-origin authentication setup are implemented, sign-in, bookings and AI features will not work on the published site. The Vite development proxy applies only to the local development server.
