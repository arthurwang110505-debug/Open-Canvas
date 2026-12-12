# OpenCanvas vs. Canva — capability gap analysis (December 2026)

**Date:** 2026-12-12 · **Baseline:** branch `arena/c2f6ae18-open-canvas` (from `9cdd447`), schema v12,
~840 Vitest tests · **Supersedes for "what's still missing":** the October
[canva-gap-analysis.md](canva-gap-analysis.md), whose sections 1–2 predate Sprints 5–10.

**Scope:** what OpenCanvas still *cannot do* compared to canva.com. Template and asset
**quantity** is deliberately excluded — this document compares capabilities, media kinds,
workflows, output formats and platforms. External claims about Canva reflect its 2026
feature set (Magic Studio, Visual Suite, collaboration, Print).

**Method:** every "OpenCanvas today" cell was verified in source on this branch (schema,
commands, panels, exporters), not copied from the README or older docs.

---

## 1. What already exists (so the gap list stays honest)

Verified in code on this branch: 8 element types (rect, ellipse, text, image, icon, frame,
path, group) with 30 shapes / 372 icons / 18 illustrations / a photo library; 5 chart types
with a data editor; styled tables with cell editing; 7 photo grids; frames with on-canvas
crop and adjust-in-frame; gradients; text presets, pairings, casing, lists, outline + shadow;
image sliders (brightness/contrast/saturation/blur), flip and replace; freehand draw; layers
with lock/hide/rename/reorder, groups, align/distribute, snapping, rulers and guides; nested
clipboard with style copy/paste; history timeline + named versions; multi-page with present
mode and page transitions; 5 entrance animations plus recorded **Video (WebM/MP4)** and
**GIF** export; PNG (scale, transparent), JPG, SVG and raster PDF export with PNG/SVG
clipboard copy; local brand kit (colors, fonts, one-click restyle, logo); Magic Resize
(presets + adapt modes + resized copy); dashboard with folders, starring, search, thumbnails
and `.opencanvas` import/export; IndexedDB autosave with migrations v1→v12; 49 embedded OFL
fonts; 24 canvas presets; dark mode; honest share links (same-browser only).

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
| Cloud sync across devices, autosave to cloud, version history in cloud | IndexedDB, named versions local (20/design cap) | |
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

### 2.4 Text & typography depth 🟡

| Canva | OpenCanvas |
| --- | --- |
| Curved / arched text, text on a path | no curve or path text |
| Gradient text fill (and per-character color) | text is solid color; gradients only for shapes/backgrounds |
| Effect styles: lift, splice, echo, neon, hollow, glitch… | outline + shadow only |
| Upload custom fonts (Pro) | bundled 49 only; no user font upload (File API / FontFace would make this purely local) |
| Underline, spacing, lists, casing, font pairings | ✅ present |

### 2.5 Photo editing depth 🟡

| Canva | OpenCanvas |
| --- | --- |
| One-click filter presets + auto-enhance | 4 manual sliders (brightness/contrast/saturation/blur) |
| Temperature/tint, vignette, duotone, color pop | nothing |
| AI edits (erase, grab, expand, edit) | nothing (see 2.1) |
| Crop, flip, cover/fill, replace, in-frame adjust | ✅ present |

### 2.6 Charts, data & smart elements 🟡

| Canva | OpenCanvas |
| --- | --- |
| Scatter, radar, bubble, pyramid, pictogram charts | bar / pie / line / donut / area only |
| Live data from Canva Sheets, bulk-create from CSV ("Magic Studio at Scale") | manual data editor only |
| QR code generator (Elements → QR Code) | **nothing** — trivial to add locally and very "Canva" |
| Word cloud, maps, dynamic embeds | nothing |

### 2.7 Interactivity & presentations 🟡

| Canva | OpenCanvas |
| --- | --- |
| Clickable element hyperlinks (present + PDF) | no link field in the schema |
| Presenter view: notes, timer, laser pointer, audience view | present mode is page-flip + transition only |
| Polls, quizzes, live audience interaction, captions | nothing |
| Autoplay / loop playback | manual paging only |

### 2.8 Professional output 🟡

| Canva | OpenCanvas |
| --- | --- |
| Vector-text PDF | **raster PDF** (known, honestly labelled; text not selectable) |
| Print-ready PDF: bleed, crop marks, CMYK | none; bleed shows in rulers but exports are RGB trim-only |
| PPTX / DOCX editable export | only PNG/JPG/SVG/PDF/GIF/Video |
| MP4 video | WebM, falls back to MP4 per browser support |
| Transparent PNG, JPG, SVG, GIF, copy to clipboard | ✅ present |

### 2.9 Video creation surface 🟠 (explicit non-goal, listed for completeness)

Canva Video is one of its top products: timeline, trim, splits, audio tracks, beat sync,
stock footage. OpenCanvas can only **record its own entrance animations** (Sprint 10) — an
export capability, not a video editor. Kept as a non-goal in the parity plan; it remains a
whole product line of gap.

### 2.10 Platform & ecosystem 🔴

| Canva | OpenCanvas |
| --- | --- |
| iOS / Android / Mac / Windows apps | responsive web only (mobile is a sheet-based approximation) |
| Offline mode with cloud catch-up | offline is free (local-first) but there is nothing to catch up to |
| Localization (UI languages, RTL) | English-only UI |
| App marketplace (300+ integrations), Connect API | nothing |
| Enterprise: SSO, SCIM, audit logs, content governance | nothing |
| Canva Print (physical fulfillment) | nothing |

### 2.11 Document & project lifecycle 🟡

| Canva | OpenCanvas |
| --- | --- |
| Trash / restore deleted designs (30 days) | delete is permanent — no undo, no trash |
| Cloud backup of projects | single browser profile; clearing site data loses work (`.opencanvas` files are the only backup) |
| Mixed page sizes in one design | one document size for all pages |
| Doc / Whiteboard / Sheet / Website formats | one fixed canvas format (suite is a non-goal) |

---

## 3. What to close next (respecting the decision rule)

The repo's rule: *"prioritize what can be done locally, verified in export, one undo away;
defer anything that needs cloud, accounts or GPU."* Under that rule the gap list collapses
into a clear order:

**Tier 1 — pure local, high "Canva feel" per unit of work**

1. **QR code generator** (Elements panel; render as `path`, export-free of dependencies).
2. **Element hyperlinks** (schema `link` field → clickable in present mode and PDF; one additive migration).
3. **Filter presets + auto-enhance** (one-click looks over the existing 4 sliders).
4. **Custom font upload** (FontFace + embed in exports; already have the font-embedding pipeline).
5. **Trash / restore** for projects (soft delete in the storage layer).
6. **Vector-text PDF** (real text operators instead of a raster page — the oldest known export gap).
7. **Print-ready PDF**: bleed + crop marks + PDF/X-style output for the existing print presets.
8. **Presenter view**: speaker notes, timer, next-slide preview.
9. **Gradient text fill** and **curved text** (finishing the text-effects family: outline/shadow already shipped).

**Tier 2 — local, but bigger chunks**

10. **PPTX export** (every presentation design is one library call away from an editable deck).
11. **In-browser background removal** (WebGPU/ONNX segmentation — the only AI feature with a local path).
12. **Scatter/radar charts** + **CSV → many designs** bulk create (the local cousin of "at scale").
13. **Per-page canvas sizes**.
14. **Stickers/emoji strip** (openly licensed animated stickers; still no GIPHY cloud call).

**Tier 3 — needs the opt-in backend (Milestone 5)**

15. Real share links, cloud backup/sync, comments, team brand kits. Until this lands, the
    honest same-browser share (already correctly labelled) is the ceiling.

**Tier 4 — needs AI providers (Milestone 4)**

16. Magic-Studio equivalents through the provider abstraction: write, generate image, edit,
    translate — each as an undoable, schema-validated command with clear data disclosure.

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
