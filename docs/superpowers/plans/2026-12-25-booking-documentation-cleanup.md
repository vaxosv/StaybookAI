# Booking Documentation Cleanup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the repository describe only the Staybook booking product and remove the nonfunctional GitHub Pages deployment path.

**Architecture:** Replace the finance-oriented business guidance with one booking-focused plan, delete superseded finance documents, and remove the static-only deployment workflow and its instructions. Keep application code, AI behavior, subscriptions, migrations, and unrelated user files unchanged.

**Tech Stack:** Markdown, GitHub Actions YAML, Git, npm verification commands

**Spec:** `docs/superpowers/specs/2026-12-25-booking-cleanup-and-operations-design.md`

## Global Constraints

- Delete only `AI_INTEGRATION_PLAN.md`, `BILLING_IMPLEMENTATION_PLAN.md`, and `.github/workflows/static.yml`; replace `BUSINESS_PLAN.md` and remove only the GitHub Pages section from `frontend/README.md`.
- Preserve `BOOKING_PROJECT_PLAN.md`, `SHARED_OPENROUTER_IMPLEMENTATION_PLAN.md`, all application code, migrations, and unrelated tracked or untracked user work.
- Do not implement any deferred security, data-lifecycle, monitoring, admin, subscription, or assistant-context work.
- Do not deploy, unpublish a remote GitHub Pages site, create AWS resources, or push commits.
- Stage and commit only the exact files owned by each task.

## Review Focus

- A remaining link to a deleted finance plan would produce broken documentation; Task 1 checks all active Markdown and configuration references.
- Carrying bookkeeper pricing, SQLite, or finance-assistant assumptions into the new plan would preserve the original confusion; Task 1 checks the replacement for those terms and requires booking-specific content.
- Claiming that workflow deletion unpublishes an existing Pages site would be incorrect; Task 2 verifies only repository deployment removal and leaves remote state explicitly untouched.
- A broad Git add could include unrelated untracked user work; every commit step lists exact paths and Task 3 reviews the final status.
- Documentation edits can hide accidental application changes; Task 3 checks the diff and runs the existing builds, lint, and backend tests.

---

### Task 1: Replace finance guidance with the booking business plan

**Files:**
- Delete: `AI_INTEGRATION_PLAN.md`
- Delete: `BILLING_IMPLEMENTATION_PLAN.md`
- Replace: `BUSINESS_PLAN.md`
- Update: `docs/superpowers/plans/2026-12-25-booking-cleanup-and-operations-todo.md`
- Track: `docs/superpowers/specs/2026-12-25-booking-cleanup-and-operations-design.md`
- Track: `docs/superpowers/plans/2026-12-25-booking-documentation-cleanup.md`

**Interfaces:**
- Consumes: the approved product direction and non-goals in the design document.
- Produces: one booking-focused `BUSINESS_PLAN.md` with no active links to the deleted finance documents.

- [x] **Step 1: Confirm the old state fails the target check**

Run:

```bash
test ! -e AI_INTEGRATION_PLAN.md && test ! -e BILLING_IMPLEMENTATION_PLAN.md
```

Expected: FAIL because both superseded documents still exist.

Execution note: Waived because the target documentation edits were already present before execution, so the expected failing state was unavailable. This checkbox records the waiver, not an observed failure; subsequent content, reference, and scope checks supplied the verification.

- [x] **Step 2: Replace the documents**

Delete the two finance implementation plans. Rewrite `BUSINESS_PLAN.md` as a December 2026 booking-product plan with these exact sections: product focus, customer hypothesis, current workflow, customer-discovery pilot, measurements, operating constraints, monetization gate, later product experiment, and explicit non-goals. Present the independent-owner segment and any iCal interest as hypotheses to validate, not established demand. Link to `BOOKING_PROJECT_PLAN.md`, `README.md`, and `backend/ARCHITECTURE.md`; do not carry over bookkeeper pricing, finance prompts, SQLite, or payment-provider research.

- [x] **Step 3: Verify removal, content, and references**

Run:

```bash
test ! -e AI_INTEGRATION_PLAN.md && test ! -e BILLING_IMPLEMENTATION_PLAN.md
! grep -nE 'bookkeeper|SQLite|GPT-5\.4|Paddle|TBC E-Commerce|\$49' BUSINESS_PLAN.md
! grep -RInE '\]\([^)]*(AI_INTEGRATION_PLAN|BILLING_IMPLEMENTATION_PLAN)\.md' --include='*.md' --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=dist .
```

Expected: all commands PASS. Historical checklist mentions are allowed; only active Markdown links fail. Read `BUSINESS_PLAN.md` and confirm every required section is present and claims about demand are labeled as hypotheses.

- [x] **Step 4: Update the tracker and commit the documentation change**

Mark the documentation cleanup items complete in the TODO, leaving its verification section unchecked until Task 3. Stage only the files listed in this task and commit:

```bash
git add BUSINESS_PLAN.md AI_INTEGRATION_PLAN.md BILLING_IMPLEMENTATION_PLAN.md docs/superpowers/specs/2026-12-25-booking-cleanup-and-operations-design.md docs/superpowers/plans/2026-12-25-booking-cleanup-and-operations-todo.md docs/superpowers/plans/2026-12-25-booking-documentation-cleanup.md
git commit -m "docs: align plans with booking product"
```

### Task 2: Remove the GitHub Pages deployment path

**Files:**
- Delete: `.github/workflows/static.yml`
- Modify: `frontend/README.md:16-20`
- Update: `docs/superpowers/plans/2026-12-25-booking-cleanup-and-operations-todo.md`

**Interfaces:**
- Consumes: the existing Amplify-only hosting decision.
- Produces: no repository workflow or setup instructions that publish the frontend to GitHub Pages.

- [x] **Step 1: Confirm the old state fails the target check**

Run:

```bash
test ! -e .github/workflows/static.yml
```

Expected: FAIL because the Pages workflow still exists.

- [x] **Step 2: Remove the workflow and setup instructions**

Delete `.github/workflows/static.yml` and remove only the `## GitHub Pages` section from `frontend/README.md`. Do not change the Vite configuration, application API paths, or Amplify configuration.

- [x] **Step 3: Verify the repository no longer offers Pages deployment**

Run:

```bash
test ! -e .github/workflows/static.yml
! grep -RInE 'GitHub Pages|static\.yml|deploy-pages|upload-pages-artifact' --include='*.md' --include='*.yml' --include='*.yaml' --exclude-dir=.git --exclude-dir=.superpowers --exclude-dir=node_modules --exclude-dir=dist --exclude='2026-12-25-booking-cleanup-and-operations-design.md' --exclude='2026-12-25-booking-cleanup-and-operations-todo.md' --exclude='2026-12-25-booking-documentation-cleanup.md' .
```

Expected: both commands PASS. The exclusion of the current design/tracker/plan prevents historical task wording from being mistaken for active setup guidance.

- [x] **Step 4: Update the tracker and commit the hosting cleanup**

Mark the local GitHub Pages removal items complete, but leave remote unpublication unchecked. Stage only the three files listed in this task and commit:

```bash
git add .github/workflows/static.yml frontend/README.md docs/superpowers/plans/2026-12-25-booking-cleanup-and-operations-todo.md
git commit -m "ci: remove GitHub Pages deployment"
```

### Task 3: Verify the cleanup and finalize the tracker

**Files:**
- Modify: `docs/superpowers/plans/2026-12-25-booking-cleanup-and-operations-todo.md`
- Modify: `docs/superpowers/plans/2026-12-25-booking-documentation-cleanup.md`

**Interfaces:**
- Consumes: completed documentation and hosting cleanup from Tasks 1 and 2.
- Produces: verified cleanup with an accurate checklist and no unrelated modifications.

- [x] **Step 1: Run static and application verification**

Run:

```bash
git diff --check HEAD~2..HEAD
npm --prefix backend run build
npm --prefix frontend run build
npm --prefix backend test
npm --prefix frontend run lint
```

Expected: diff check exits cleanly; both builds and lint pass; all backend tests pass.

- [x] **Step 2: Review scope and tracker**

Run `git status --short` and `git diff HEAD~2..HEAD --stat`. Confirm only the approved files changed, unrelated untracked files remain untouched, and no remote Pages unpublication is claimed. Mark the scope approval and cleanup verification items complete in the TODO; leave every deferred and remote item in its original state.

- [x] **Step 3: Commit the completed tracking state**

Stage only the TODO and this implementation plan, with this plan's completed steps checked:

```bash
git add docs/superpowers/plans/2026-12-25-booking-cleanup-and-operations-todo.md docs/superpowers/plans/2026-12-25-booking-documentation-cleanup.md
git commit -m "docs: record booking cleanup verification"
```

Expected: three local cleanup commits exist, no commit is pushed, and remaining untracked user files are unchanged.
