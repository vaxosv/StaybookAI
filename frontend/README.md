# Staybook React frontend

Install with `npm ci`, start with `npm start`, and build with `npm run build`. The development server listens on localhost:4200 and proxies `/api` to the NestJS server on port 3000. Run `npm run lint` and `npm test` for checks. Browser tests require Chromium and the isolated local demo configuration documented in the root README.

## Code map

- `src/app/` defines routes and connects the signed-in session to the workspace. Add workspace paths in `paths.ts`; Vite also uses this list for static entry pages.
- `src/features/account/` owns sign-in, session restoration, the welcome page, and account dialogs. `use-account.ts` is the account state entry point.
- `src/features/workspace/components/` contains the screens, grouped by their visible section: calendar, bookings, apartments, expenses, reports, assistant, and workspace navigation. Each screen's CSS module sits beside it. The bookings folder separates the list, detail view, booking form, and payment form.
- `src/features/workspace/hooks/use-workspace.ts` composes session-scoped workspace state. Its focused hooks separate data loading and mutations (`use-workspace-data.ts`), booking and payment forms (`use-booking-editor.ts`), chat and proposals (`use-assistant.ts`), and calendar/report/view state (`use-workspace-views.ts`). The workspace is kept for the signed-in session while navigating between sections.
- `src/features/workspace/services/`, `types/`, and `utils/` contain the workspace API client, domain types, and date/overview helpers. `src/shared/` holds the account API client and utilities shared outside that feature. `src/styles/base.css` contains global styles; prefer a component's CSS module for screen-specific styles.
- `tests/` contains Playwright browser tests. API-mocked tests exercise the UI without a database; `integration.spec.ts` needs the local backend and isolated demo configuration.

For a separate test instance, set `STAYBOOK_API_TARGET` for the Vite proxy and `STAYBOOK_TEST_ORIGIN` for Playwright. Configure the backend's `APP_ORIGIN` to match the latter. Provider authorization tests use simulated responses; live authorization requires separate acceptance testing.

## GitHub Pages

Push this repository to GitHub and select **Settings → Pages → Build and deployment → Source → GitHub Actions**. The workflow in `.github/workflows/static.yml` builds the frontend and deploys it when `main` is pushed, or when run manually. Its relative asset paths support both a GitHub Pages project URL and a custom domain. GitHub Pages availability depends on the repository's visibility and GitHub plan.

GitHub Pages hosts static files only. The frontend currently requests `/api` on the same origin, but GitHub Pages cannot proxy those requests to a separate backend. Until backend hosting and a compatible routing or cross-origin authentication setup are implemented, sign-in, bookings and AI features will not work on the published site. The Vite development proxy applies only to the local development server.
