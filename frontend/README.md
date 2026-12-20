# Staybook React frontend

Install with `npm ci`, start with `npm start`, and build with `npm run build`. The development server listens on localhost:4200 and proxies `/api` to the NestJS server on port 3000. Run `npm run lint` and `npm test` for checks. Browser tests require Chromium and the isolated local demo configuration documented in the root README.

For a separate test instance, set `STAYBOOK_API_TARGET` for the Vite proxy and `STAYBOOK_TEST_ORIGIN` for Playwright. Configure the backend's `APP_ORIGIN` to match the latter. Provider authorization tests use simulated responses; live authorization requires separate acceptance testing.
