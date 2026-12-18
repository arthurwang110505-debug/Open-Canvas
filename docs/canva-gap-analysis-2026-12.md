# OpenCanvas vs. Canva — capability gap analysis (December 2026)

**Date:** 2026-12-12 · **Baseline:** branch `arena/c2f6ae18-open-canvas` (from `9cdd447`),
schema v13, 1016 Vitest tests · **Supersedes for "what's still missing":** the October
[canva-gap-analysis.md](canva-gap-analysis.md), whose sections 1–2 predate Sprints 5–10.

**Status note (end of day 2026-12-12):** every 🟡 item that could be closed locally in this
pass has been closed — sections 2.4–2.8 and 2.11 below are updated in place, and §3 records
what shipped, what was deliberately skipped, and what is honestly still missing.

**Scope:** what OpenCanvas still *cannot do* compared to canva.com. Template and asset
**quantity** is deliberately excluded — this document compares capabilities, media kinds,
workflows, output formats and platforms. External claims about Canva reflect its 2026
feature set (Magic Studio, Visual Suite, collaboration, Print).

**Method:** every "OpenCanvas today" cell was verified in source on this branch (schema,
commands, panels, exporters), not copied from the README or older docs.

---

## 1. What already exists (so the gap list stays honest)

Verified in code on this branch: 8 element types (rect, ellipse, text, image, icon, frame,
path, group) with 30 shapes / 372 icons / 18 illustrations / a photo library; 7 chart types
(bar, pie, line, donut, area, **scatter, radar**) with a data editor; **QR codes** as editable
element groups; styled tables with cell editing; 7 photo grids; frames with on-canvas crop and
adjust-in-frame; gradients **plus gradient text fills**; text presets, pairings, casing, lists,
outline + shadow + **Lift/Glow/Hard-shadow effect chips**; image sliders
(brightness/contrast/saturation/blur) **plus grayscale/sepia/hue-rotate, one-click preset
looks and Auto-enhance**; **clickable element links (http/https/mailto) in Present mode, SVG
and PDF**; freehand draw; layers with lock/hide/rename/reorder, groups, align/distribute,
snapping, rulers and guides; nested clipboard with style copy/paste; history timeline + named
versions; multi-page with **presenter view (speaker notes, talk timer, autoplay) and per-page
transitions and durations**; 5 entrance animations plus recorded **Video (WebM/MP4, per-page
durations/transitions, optional soundtrack)** and **GIF** export; PNG (scale, transparent),
JPG, SVG, **selectable-text PDF, print-ready PDF (bleed + crop marks, RGB)** and **PowerPoint
(PPTX)** export with PNG/SVG clipboard copy; local brand kit (colors, fonts, one-click
restyle, logo); **custom font upload (ttf/otf/woff/woff2, embedded in exports)**; Magic
Resize (presets + adapt modes + resized copy); dashboard with folders, starring, search,
**Trash with restore and 30-day retention**, thumbnails and `.opencanvas` import/export;
IndexedDB autosave with migrations v1→v13; 49 embedded OFL fonts; 24 canvas presets; dark
mode; honest share links (same-browser only).

**Editor fundamentals are close to Canva parity.** Almost everything below is a *surface,
media, output or platform* gap, not a missing drag-and-drop.

---

## 2. Capability gaps

### 2.1 AI — Magic Studio (biggest headline gap) 🔴

| Canva | OpenCanvas | Closeable locally? |
| --- | --- | --- |
| Magic Write (copywriting in the canvas) | nothing | needs LLM provider (Milestone 4) |
| Magic Design / Magic Media (text→image/video) | nothing | needs GPU provider |
| Background Remover, Magic Grab, Magic Eraser, Magic Edit, Magic Expand, Magic Morph | nothing | background removal is the one candidate that can run **in-browser** (WebGPU/ONNX segmentation) — already an exploration item in the parity plan |
| Magic Switch (translate, resize at scale), Magic Animate suggestions, Dream Lab | only Magic Resize (local) | translate needs provider |

Milestone 4 (provider abstraction + user-supplied keys + undoable schema-validated AI edits)
has not started. Until it does, every "Magic …" button on Canva is an unmet expectation.

### 2.2 Cloud, accounts & collaboration 🔴

| Canva | OpenCanvas | Note |
| --- | --- | --- |
| Real-time multiplayer editing, cursors | single-user, local | structural; opt-in backend (Milestone 5) |
| Comments, replies, task assignment, approvals | nothing | |
| Team workspaces, shared brand kits, folders shared across members | local folders/starred only | |
| Cloud sync across devices, autosave to cloud, version history in cloud | sync engine with versioning, optimistic concurrency and conflict preservation over a user-supplied Firebase project (opt-in; named versions still local) | organization metadata (starred/folders/trash) stays per-device for now |
| Share links that work for anyone, publish to web | share link exists but is **same-browser only** (honestly labelled) | a *real* link needs a server |
| Social scheduler / publish to Facebook, Instagram, etc. | nothing | needs APIs + accounts |
| Canva-to-Canva sharing, team templates | `.opencanvas` file exchange | file-based equivalent exists |

This is the one gap that is **architectural**, not a feature sprint. It is also the gap that
most changes the *feel* of the product (invite a friend → nothing works).

### 2.3 Media kinds (not quantities) 🔴

| Canva | OpenCanvas |
| --- | --- |
| Video elements + stock video library | no `video` element type at all |
| Audio / music tracks, beat sync | no audio at all |
| Animated stickers / GIPHY GIF stickers | static only |
| 3D elements, interactive embeds (YouTube, maps, Spotify) | nothing |
| Emoji picker in the editor | only OS-level emoji input |

We have photos, icons, illustrations. Everything that *moves or sounds* is absent.

### 2.4 Text & typography depth 🟡 → mostly closed

| Canva | OpenCanvas |
| --- | --- |
| Curved / arched text, text on a path | **skipped deliberately** (see §3) — still no curve or path text |
| Gradient text fill | ✅ linear/radial gradient fill for text (per-character color still missing) |
| Effect styles: lift, splice, echo, neon, hollow, glitch… | Lift / Glow / Hard-shadow preset chips + outline & shadow (splice/echo/hollow/glitch **skipped** — they were not in the agreed scope; see §3) |
| Upload custom fonts | ✅ ttf/otf/woff/woff2 upload, `FontFace` registration, embedded in SVG/PNG/PDF exports (vector-PDF embedding uses TTF and decompressed woff2; woff/otf fall back to PDF built-in faces) |
| Underline, spacing, lists, casing, font pairings | ✅ present |

### 2.5 Photo editing depth 🟡 → partially closed

| Canva | OpenCanvas |
| --- | --- |
| One-click filter presets + auto-enhance | ✅ Original/Vivid/Dramatic/Fade/Retro/B&W/Sepia presets + ✨ Auto-enhance, over 7 sliders (brightness/contrast/saturation/blur/grayscale/sepia/hue-rotate) |
| Temperature/tint, vignette, duotone, color pop | **temperature/tint/vignette skipped deliberately** (see §3); duotone/color pop still nothing |
| AI edits (erase, grab, expand, edit) | nothing (see 2.1) |
| Crop, flip, cover/fill, replace, in-frame adjust | ✅ present |

### 2.6 Charts, data & smart elements 🟡 → partially closed

| Canva | OpenCanvas |
| --- | --- |
| Scatter, radar charts | ✅ scatter + radar (editable primitive groups with data round-trips); bubble/pyramid/pictogram still missing |
| Live data from Canva Sheets, bulk-create from CSV | manual data editor only — **CSV bulk-create skipped deliberately** (see §3) |
| QR code generator | ✅ `qrcode-generator`, merged dark-module rectangles in an editable group, inserted from the Elements panel |
| Word cloud, maps, dynamic embeds | **word cloud skipped deliberately** (see §3); maps/embeds still nothing |

### 2.7 Interactivity & presentations 🟡 → mostly closed

| Canva | OpenCanvas |
| --- | --- |
| Clickable element hyperlinks | ✅ schema `link` (http/https/mailto) with a validated properties field, clickable in Present mode/Share (SVG `<a>`), PDF URI annotations |
| Presenter view: notes, timer, laser pointer, audience view | ✅ speaker notes (N), talk timer (T), autoplay (A); laser pointer and audience/remote view still missing |
| Polls, quizzes, live audience interaction, captions | nothing (needs a backend for live parts) |
| Autoplay / loop playback | ✅ autoplay with per-page duration, stops at the last page (no loop yet) |

### 2.8 Professional output 🟡 → mostly closed

| Canva | OpenCanvas |
| --- | --- |
| Vector-text PDF | ✅ selectable PDF text (same wrapping/baseline math as the SVG renderer, fonts embedded via woff2→TTF); text with gradient/shadow/outline/rotation stays rasterised on purpose — and the PDF can be exported with vector text off |
| Print-ready PDF: bleed, crop marks, CMYK | ✅ bleed (12px ≈ 3 mm) + crop marks at the trim corners; **colour stays RGB** (no CMYK separation — labelled as RGB in the export dialog) |
| PPTX / DOCX export | ✅ PPTX (one slide per page at exact proportions, speaker notes in the notes pane; slides are flattened artwork, not live PowerPoint shapes); DOCX still missing |
| MP4 video | WebM, falls back to MP4 per browser support |
| Transparent PNG, JPG, SVG, GIF, copy to clipboard | ✅ present |

### 2.9 Video creation surface 🟠 (explicit non-goal, listed for completeness)

Canva Video is one of its top products: timeline, trim, splits, beat sync, stock footage.
OpenCanvas can **record its own pages to video** — entrance animations, per-page durations,
per-page fade/slide transitions, and an uploaded soundtrack mixed into the file — but that is
still an export capability, not a video editor (no trim/split/stock footage). Kept as a
non-goal in the parity plan; it remains a whole product line of gap.

### 2.10 Platform & ecosystem 🔴

| Canva | OpenCanvas |
| --- | --- |
| iOS / Android / Mac / Windows apps | responsive web only (mobile is a sheet-based approximation) |
| Offline mode with cloud catch-up | offline is the default (local-first); catch-up exists as opt-in sync against a user-supplied Firebase project |
| Localization (UI languages, RTL) | English-only UI |
| App marketplace (300+ integrations), Connect API | nothing |
| Enterprise: SSO, SCIM, audit logs, content governance | nothing |
| Canva Print (physical fulfillment) | nothing |

### 2.11 Document & project lifecycle 🟡 → partially closed

| Canva | OpenCanvas |
| --- | --- |
| Trash / restore deleted designs (30 days) | ✅ soft delete, Trash view with Restore / Delete forever, automatic 30-day purge on dashboard load |
| Cloud backup of projects | single browser profile; clearing site data loses work (`.opencanvas` files are the only backup) |
| Mixed page sizes in one design | one document size for all pages — **skipped deliberately** (see §3) |
| Doc / Whiteboard / Sheet / Website formats | one fixed canvas format (suite is a non-goal) |

---

## 3. What shipped in the 2026-12-12 pass, what was skipped, what is next

The repo's rule: *"prioritize what can be done locally, verified in export, one undo away;
defer anything that needs cloud, accounts or GPU."* Under that rule, this pass closed every
remaining Tier 1 item and two Tier 2 items:

**Shipped (all local, all covered by tests — 1016 across 99 files)**

| Item | Where it landed |
| --- | --- |
| Element hyperlinks | schema v13 `link`, validated field in Properties, SVG `<a>`, PDF URI annotations |
| Filter presets + auto-enhance | 7 presets + ✨ Auto-enhance over brightness/contrast/saturation/blur/grayscale/sepia/hue-rotate |
| Text effect presets | Lift / Glow / Hard-shadow chips over the shadow model |
| Gradient text fill | `gradientFill` on text, picker with presets, renders in SVG/Fabric/PDF |
| Presenter view | speaker notes, talk timer, autoplay honouring per-page duration, per-page transitions (fade/slide/none) |
| QR code generator | Elements panel, editable dark-module rectangle group |
| Scatter + radar charts | editable primitive groups with data-editor round-trips |
| Vector-text PDF | selectable text with font embedding (woff2→TTF), effects stay rasterised, toggleable |
| Print-ready PDF | bleed + crop marks, honestly labelled RGB (no CMYK separation) |
| PPTX export | flattened slides at exact proportions + speaker notes (pptxgenjs) |
| Video per-page durations/transitions + soundtrack | timeline honours `page.duration`, blends `page.transition` (fade/slide) through a canvas compositor, mixes uploaded audio via AudioContext → MediaStreamDestination |
| Trash / restore | soft delete in organization metadata, Trash view, 30-day auto-purge |
| Custom font upload | ttf/otf/woff/woff2, FontFace + export embedding |

**Explicitly skipped in this pass (decided against, not "still to do")**

- **Curved / arched text** — geometry per glyph is a large, isolated renderer change; the rest
  of the text family shipped instead.
- **Word cloud** — niche versus its layout complexity; nothing else depends on it.
- **CSV bulk-create** — a workflow product (field mapping UI, batch jobs) rather than a feature
  sprint; the manual data editor covers the design-time need.
- **Per-page canvas sizes** — touches every renderer, thumbnail and export path; the single
  document size stays a model invariant.
- **Temperature/tint/vignette filters** — the CSS-filter path cannot express them faithfully
  in both SVG and Fabric; the seven shipped filters are the ones that render identically in
  both.

**Honest limitations inside the shipped items**

- Print-ready PDF is **RGB**; CMYK separation is not attempted.
- PPTX slides are **flattened artwork** (with real speaker notes), not editable PowerPoint
  shapes — same fidelity class as Canva's own flattened exports.
- Vector-PDF text embeds TTF (uploads) and decompressed woff2 (bundled); uploaded woff/otf
  fall back to PDF built-in faces for the text layer.
- Presenter view has no laser pointer or audience-facing view.
- Video transitions are fade/slide (hard cut for `none`); a document without a compositor
  (e.g. headless render) falls back to cuts at the same timings.

**Still open, in the decision-rule order**

1. **In-browser background removal** (Tier 2; the only AI feature with a local path — WebGPU/ONNX).
2. **Stickers/emoji strip** (Tier 2; open licences only).
3. **Bubble/pyramid/pictogram charts** (small; the chart family is now 7 kinds).
4. **Tier 3 — opt-in backend (Milestone 5):** ~~cloud backup/sync~~ **landed 2026-12-12** as an
   opt-in sync engine over the user's own Firebase project (Auth + Firestore with chunked
   blobs — no Firebase Storage, so the free Spark plan suffices; the SDK is lazy-loaded so the
   local-first bundle is unchanged). Also landed 2026-12-12 (PR #21): version archive,
   publishable view links with live mirror, and cross-device organization metadata. Still open
   within Tier 3: comments and team brand kits.
5. **Tier 4 — AI providers (Milestone 4):** Magic-Studio equivalents through the provider
   abstraction, each as an undoable, schema-validated command with clear data disclosure.

**Keep as explicit non-goals** (unchanged): timeline video editing, Docs/Sheets/Whiteboards/
Websites suite, print fulfillment, app marketplace, real-time multiplayer (unless opt-in).

---

## 4. The gaps that are also advantages

- **No account, no upload, offline** — Canva cannot do this at any price.
- **Open, versioned JSON documents** vs. platform lock-in.
- **Honest capability labels** (raster PDF is called raster; share says "this browser").
- **Zero cost, zero AI credits, zero cloud latency.**

The strategy is not to become Canva, but to close Tier 1–2 so that a Canva user never hits a
*small* wall (QR code, hyperlink, vector PDF, trash), and to keep the *big* walls (AI,
multiplayer, native apps) visibly labelled as deliberate, documented gaps.


## 5. Account, cloud sync & sign-in (added in the 2026-12-12 pass)

| Aspect | Canva | OpenCanvas | Verdict |
| --- | --- | --- | --- |
| Autosave | Continuous cloud autosave within seconds, always on, with a visible save-status indicator | Local autosave was already continuous; cloud sync was manual | closed this pass: debounced push after every save, periodic passes, focus/network-recovery passes, visible honest status |
| Signed-out messaging | Guest editing with prompts to sign in to keep work | Designs work without an account; the UI now states plainly that cloud sync needs sign-in | closed this pass |
| Offline | Autosave needs a connection | Local-first: offline editing works and cloud sync resumes automatically | **advantage** |
| Conflict safety | Manual "Make a copy" recovery on sync errors | Automatic last-write-wins with preserved *conflicted copies* | advantage |
| Sign-in options | Google, Apple, Facebook, Microsoft, email and more | Google + email/password | open (Apple sign-in when an iOS surface exists) |
| Version history | Visual history panel with restore | None (conflict copies only) | open — largest remaining gap in this area |
| Multi-device liveness | Near-instant | Scheduled/event-driven sync this pass; live listeners are a future enhancement | open |
| Account surface | Brand kit, team permissions, shared-edit links, reusable cloud asset library | Account page (info, stats, sync, sign-out); read-only share links; assets live per project | open |

Sign-in returns people to where they were, a sign-in through the sync dialog closes it and
starts the first sync automatically, and signed-out surfaces distinguish "cloud not
configured" (honest, no account prompt) from "sign in to enable cloud sync".
