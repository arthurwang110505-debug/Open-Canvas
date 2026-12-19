# Implementation plan — capabilities + release (2026-12, AI deferred)

Scope: everything on the open list **except AI** (in-browser background removal and the
Milestone 4 provider work are explicitly parked). Ordered so that small, verifiable
capability work lands first and the release milestone wraps the product once its final
surfaces exist.

Standing rules for every work package below:

- One work package = its own commit(s); gates before every commit: `pnpm test`,
  `pnpm exec tsc -b`, `pnpm exec eslint apps/web packages --ext .ts,.tsx --max-warnings 0`
  (from WP6 onward also `pnpm test:e2e`).
- Honest claims only; never frame gaps as template/asset-count comparisons — talk
  capabilities, workflows and formats.
- Everything stays on the free Firebase Spark plan (no Firebase Storage, no billing).
- Local-first is the default; cloud features are additive and signalled honestly
  (sign-in-required copy for signed-out users, "not configured" never prompts sign-in).
- Product UI copy is English; operator docs may be translated (zh-TW mirrors exist).

---

## WP1 — Chart family completion: bubble, pyramid, pictogram

The chart family is seven kinds (`ChartKind` in `apps/web/src/editor/elements/charts.ts`:
bar, pie, line, donut, area, scatter, radar). Charts are stored as **editable primitive
groups**, so this needs **no schema change**: a chart is geometry + a data-editor
round-trip, exactly like scatter/radar did.

Work:

- `apps/web/src/editor/elements/charts.ts`: extend `ChartKind`, `CHART_ITEMS`
  (searchable entries), `CHART_GROUP_NAMES`, and one geometry builder per kind:
  - *bubble*: scatter geometry with a size dimension per point (circle radius from datum);
  - *pyramid*: stacked trapezoid slices, one per datum, with leader labels;
  - *pictogram*: repeated icon rows/columns (a single-path glyph scaled by value,
    remainder shown as a partial glyph — round up visually, exact value in the label).
- `apps/web/src/editor/elements/chartData.ts`: default datasets per kind and the
  data-editor field set (bubble needs a size column; pictogram a units-per-icon setting).
- Elements panel search tags (as the existing kinds do).

Acceptance: geometry unit tests per kind (pattern: `elements/sprint8.test.ts`), data-editor
round-trip test (edit values → group updates → undo restores), and one export-parity test
per kind (SVG and PDF draw the same primitives — same assertion style as existing charts).

## WP2 — Stickers: original vector set

Add a **Stickers** category to the Elements panel. Stickers are authored in-house as flat
vector pieces (same provenance story as the existing illustrations — no third-party
licences to track).

Work:

- `apps/web/src/editor/elements/stickers.ts`: sticker catalogue with one geometry spec per
  piece shared by panel preview, canvas render and export (the illustrations pattern; a
  sticker is inserted as an editable group).
- Elements panel: new category entry + search matching (`matchChart`-style tags).
- Both themes must read correctly (stickers carry their own colours, theme-invariant —
  same rule as illustrations).

Acceptance: the illustrations test trio per set (panel preview shares geometry, canvas
render matches, export round-trip), plus a regression that stickers survive
save → reload → export.

## WP3 — Account brand kit sync ("team brand kit", honest scope)

The local brand kit (`apps/web/src/brand/brandKit.ts`, `brandStore.ts`,
`panels/BrandPanel.tsx`) becomes **account-synced**: one brand kit per user, mirrored
across devices. (True multi-user teams are not modelled anywhere in the product; this is
delivered and labelled as a per-account kit that follows you between devices — not
"shared team workspaces".)

Work:

- `users/{uid}/brand/kit` document: palette entries, brand fonts (as uploaded font
  references already supported by custom fonts), logo assets (chunked blobs like version
  archives), plus an `updatedAt` stamp.
- Merge policy mirrors `cloud/orgSync.ts`: last-write-wins per kit with local-first edits;
  change detection in canonical form so the steady state writes nothing.
- BrandPanel: when signed in, an honest status line ("Synced to your account — available
  on every device you sign in to"); when signed out the kit stays local exactly as today.

Acceptance: sync-logic unit tests (LWW, steady-state no-op, offline-local-then-merge),
BrandPanel tests for both states, and a Firestore round-trip test over the existing
`FirestoreDocs` fake.

## WP4 — Comments on published view links

The one remaining Milestone 5 checkbox. Scope: viewers of a **published** view link can
leave comments; the owner moderates them. Browser-only links get no comments (nothing to
attach them to) — the ShareDialog copy says so.

Work:

- Data: `public/{shareId}/comments/{commentId}` → `{ authorUid, authorName, text, createdAt }`.
  Text is length-bounded and plain text only (rendered as text, never HTML).
- Firestore rules (both setup guides, EN + zh-TW):
  - `read`: any (comments are part of the shared page a link holder already sees);
  - `create`: signed in, `request.auth.uid == request.resource.data.authorUid`;
  - `delete`: share owner (via `get(/public/$(shareId)).data.ownerUid`) or comment author.
  The rules cost one `get()` on delete only — deletes are rare, still Spark-friendly.
  Honest abuse note in docs: an open link is unlisted, not private; comments are open to
  anyone who signs up on the deployment.
- `ShareViewer`: comment thread under the design + composer (signed-in; signed-out sees
  "Sign in to join the conversation").
- `ShareDialog` (owner): pending-comment count + moderation list (delete).
- New module `apps/web/src/share/comments.ts` (pure logic + store interface) with the
  Firebase adapter in `firebaseCloud.ts`, following the publish.ts pattern.

Acceptance: comments store unit tests (create bounds, list newest-first, delete rights in
the adapter), ShareViewer/ShareDialog UI tests, and rules documented in both guides.

## WP5 — UI/UX plan leftovers (Phase C remnants)

Discovery pass over `docs/ui-ux-canva-improvement-plan.md`: enumerate the remaining
"quick gestures" (C4) and any small leftover items that the sprints did not reach,
then implement them as one batch of small, test-covered gestures (shortcut polish,
drag/resize niceties — whatever the audit finds). Anything discovered that is not small
goes back into the docs as an explicit open item instead of silently stretching this WP.

Acceptance: each gesture ships with a unit or component test; the plan document is
ticked off item-by-item in the same commit.

## WP6 — Milestone 6: release

The suite exists as a thin scaffold (`playwright.config.ts`, `tests/e2e/core-flow.spec.ts`,
`tests/e2e/ui-quality.spec.ts`, `pnpm test:e2e`); this milestone expands it into the
release gate and packages the product for self-hosting.

### 6a — End-to-end suite

- Journeys, one spec per area (extend `tests/e2e/`):
  dashboard CRUD (create/rename/duplicate/trash), editor edit + reload persistence,
  export smoke (PNG/PDF/PPTX download events), version history (save → edit → restore),
  share flows (browser-only link round-trip; publish → view → mirror → unpublish against
  the Firebase **emulator** or test doubles — never the production project), org metadata
  (star/folder/trash across a simulated second device via the emulator).
- Deterministic fixtures: fixed dates, seeded designs, `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`
  kept for sandboxed runs.

### 6b — Accessibility and performance

- axe-core scans on the main surfaces (landing, dashboard, editor, share viewer, account)
  wired into the e2e run; zero serious/critical violations is the gate.
- Keyboard journeys: dashboard → editor → export without a pointer.
- Performance: bundle budget script (main chunk limits; Firebase must stay lazy — assert
  the landing/share chunks do not import it), plus a large-document smoke test in e2e.

### 6c — Deployment and security

- `Dockerfile` (multi-stage: pnpm build → nginx serving `apps/web/dist`) +
  `docker-compose.yml` with documented `VITE_FIREBASE_*` passthrough; healthcheck; the
  Vercel deployment remains the hosted path.
- nginx security headers: CSP (with the SVG/`blob:`/`data:` needs of the editor),
  `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`.
- Security review checklist executed and recorded in docs: `pnpm audit` clean at
  production severity, Firestore rules re-read (users + public matches), secrets policy
  (env vars only, never committed), dependency licence pass for the sticker/photo assets.

### 6d — Contribution guide and documentation

- `CONTRIBUTING.md`: monorepo map, dev setup, gate commands, PR/commit conventions,
  how to run e2e locally and against the emulator.
- README: product overview (honest claims only), quick start, self-hosting section.
- `docs/architecture.md`: packages layering, sync engine, Firestore layout
  (projects/assets/versions/public/org/brand), bundle strategy.
- Doc refresh: fix the now-stale gap-analysis lines (real share links and org metadata
  are shipped; keep comments open until WP4), tick Milestone 5/6 boxes in
  `docs/roadmap.md` as each piece lands.

---

## Order, dependencies, and PR shape

```
WP1 charts → WP2 stickers → WP3 brand sync → WP4 comments → WP5 UI/UX leftovers → WP6 release
```

- WP1/WP2 are independent of cloud state; WP3 reuses the orgSync merge pattern; WP4
  extends the public-share surface (depends on nothing outside WP4 but rules/docs churn
  overlaps WP6d — keep the rules edits in WP4 and WP6d documentation-only).
- WP6a e2e covers the final surfaces, so it runs last over everything above.
- Delivery: commits land on the current branch in WP order; one PR per WP or a single
  stacked PR — decided when the first WP is approved.

## Explicitly out of scope

- **AI** (parked by decision): in-browser background removal, Milestone 4 provider
  abstraction / generated designs / AI-edit disclosure.
- The five decided-against items (curved text, word cloud, CSV bulk-create, per-page
  canvas sizes, temperature/tint/vignette filters) — revisit only with a new argument.
- Long-standing non-goals: timeline video editing, Docs/Sheets/Whiteboards/Websites,
  print fulfilment, app marketplace, real-time multiplayer (unless explicitly opt-in).
