# Roadmap

Milestones are delivered as small, reviewable pull requests. A milestone is complete only when
its acceptance tests pass in CI.

## Milestone 1 — Foundation (done)

- [x] pnpm monorepo, strict TypeScript, type-aware ESLint, Prettier, Vitest projects, CI
- [x] Document model with validation, serialization and an explicit migration registry
- [x] Command layer with pure reducer, undo/redo, merge keys, selection
- [x] Fabric.js 7 adapter with pure geometry mapping and loop-safe reconciliation
- [x] Editor shell: top bar, insert sidebar, canvas workspace, properties panel, shortcuts
- [x] First working objects: rectangles, ellipses and text (move, resize, rotate, edit, delete)
- [x] Alignment guides and snapping _(delivered in Milestone 2)_

## Milestone 2 — Core editor

- [x] Image elements, uploads and asset references (document assets map, `image` element with
      cover/fill, `@opencanvas/storage` import pipeline, Uploads panel, drag-and-drop)
- [x] Alignment guides and snapping (Fabric `AligningGuidelines`, toggle in the top bar)
- [x] Alignment and distribution tools (`alignElements` / `distributeElements` in `editor-core`;
      align to the page for one element, to the selection box for several)
- [x] Layers panel (top-most first; click / Ctrl-click / Shift-click selection, drag-and-drop
      ordering, bracket shortcuts, per-element lock, visibility and inline rename)
- [ ] Group / ungroup (needs nested element ids, relative coordinates and group transforms in
      the document model — deliberately a separate slice)
- [x] IndexedDB-backed image blobs (asset bytes live next to their project and survive reloads)
- [x] Image polish: `cover`/`fill` fit, replace image (`contain` and manual crop are unframed-image gaps; frames cover the mask case)
- [ ] Text polish: font registry, loading states, rich defaults

## Milestone 3 — Projects and export (in progress)

- [x] IndexedDB persistence (Dexie) with debounced autosave and explicit save status
- [x] Project dashboard: create (canvas presets), open, rename, duplicate, delete
- [x] Native `.opencanvas` import/export with validation and migrations (ZIP container: manifest,
      canonical `document.json`, asset bytes; id collisions import as a copy)
- [x] PNG, SVG and PDF export from the document model (`packages/export`; raster PDF, vector SVG)
- [x] Template registry seeded with ≥ 12 original templates and documented licenses

## Canva-parity pass (tracked in [canva-parity-improvement-plan.md](canva-parity-improvement-plan.md))

The current six-week UI/UX execution plan is in [ui-ux-canva-improvement-plan.md](ui-ux-canva-improvement-plan.md): template quality, discovery, editor clarity, accessibility, local brand styles, and confident export.

Delivered in Phase A/B and Phase C editing workflows:

- [x] Element library: 372-icon vector catalogue, shapes, and reorderable tabs
- [x] 220-design template gallery generated from layout blueprints
- [x] Linear/radial gradient fills for shapes and page backgrounds
- [x] Text presets, display casing and bullet/numbered lists
- [x] Bundled CC0 photo library, 40 photos (see [photos.md](photos.md))
- [x] Illustrations: 18 flat-vector pieces in Elements → Illustrations, inserted as editable
      groups whose panel preview, canvas render and export share one geometry spec
- [x] Photo frames: rect/oval masks with cover/fill and the same crop on the canvas and in exports
- [x] Adjust-photo mode: drag (or arrow-nudge) the photo inside a frame, one undo step per gesture
- [x] Replace an image from the panel (bundled photo or upload) and by dropping a photo on it
- [x] On-canvas crop: eight handles, aspect presets, Enter/Escape/click-away, one undo step
- [x] Clipboard workflows: nested copy/cut/paste, repeated paste, Alt/Option-drag duplication,
      compatible style copy/paste, and shortcut discovery
- [x] Rulers and non-printing page guides: margin/bleed, drag/keyboard editing, custom and
      equal-gap snapping, excluded from exports
- [x] Labeled history panel: scrub or click any retained state without immediately losing redo

Next in Phase C: the remaining quick gestures (C4) and the remaining items in the plan — the
local brand kit (C7) and Magic Resize (C8) shipped in later UI/UX sprints (see
[ui-ux-canva-improvement-plan.md](ui-ux-canva-improvement-plan.md)).

## Schema v13 capability pass (2026-12-12, done)

Closing the local 🟡 gaps from [canva-gap-analysis-2026-12.md](canva-gap-analysis-2026-12.md)
(schema v13, one additive migration; 1016 tests across 99 files, typecheck and lint clean):

- [x] Element hyperlinks (`link`) — validated field, clickable in Present/Share (SVG `<a>`),
      PDF URI link annotations
- [x] Image filter presets + Auto-enhance; grayscale/sepia/hue-rotate sliders
- [x] Gradient text fill (`gradientFill`) and text effect presets (Lift/Glow/Hard shadow)
- [x] Presenter view: speaker notes, talk timer, autoplay with per-page duration, per-page
      transitions (fade/slide/none)
- [x] QR code generator (editable dark-module rectangle groups)
- [x] Scatter and radar charts with data-editor round-trips
- [x] Selectable-text PDF (font embedding via woff2→TTF; effect text stays rasterised)
- [x] Print-ready PDF: bleed + crop marks (RGB — CMYK is not attempted, honestly labelled)
- [x] PPTX export: flattened slides at exact proportions + speaker notes
- [x] Video export honours per-page durations/transitions (canvas blend) + uploaded soundtrack
- [x] Trash/restore with 30-day auto-purge
- [x] Custom font upload (ttf/otf/woff/woff2, FontFace + export embedding)

Deliberately skipped in this pass (documented in the gap analysis, not deferred silently):
curved text, word cloud, CSV bulk-create, per-page canvas sizes, temperature/tint/vignette
filters.

## Milestone 4 — AI assistant

- [ ] Provider abstraction (hosted service + user-supplied keys stored locally)
- [ ] Structured design generation validated against the schema, with preview and confirmation
- [ ] Undoable AI edits through the command layer; clear disclosure of data sent to providers

## Milestone 5 — Cloud (optional)

- [x] Cloud layer over the user's own Firebase project (Auth email/password + Google, Firestore
      project records, Storage asset blobs) — chosen over a bespoke `apps/api` so the backend is
      genuinely optional and free for self-hosters; the `ProjectStore` contract keeps the cloud
      interchangeable with local storage
- [x] Offline-aware sync with versioning, optimistic concurrency and conflict preservation
      (deletions propagate only when the other side is unchanged; conflicting versions are kept
      as conflicted copies, never destroyed)
- [ ] Cross-device organization metadata (starred, folders, trash), real share links, comments

## Milestone 6 — Release

- [ ] Playwright end-to-end suite, accessibility and performance checks
- [ ] Docker / Docker Compose deployment and security review
- [ ] Contribution guide and complete documentation
