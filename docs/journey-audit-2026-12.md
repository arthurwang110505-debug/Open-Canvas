# Journey audit — where the flow feels awkward (2026-12)

**Status: the fixes below landed 2026-12-12** (share redesign, save-status pill, seam
polish) — this document remains the record of why.

Source: a walk of the six journey paths against the code, following the report that the
share flow is the worst offender but the whole journey feels stitched together. Each seam
lists the fix that Phase 1–3 of the share-first journey pass implements; this document is
the acceptance list for that pass.

## Journey 1 — Landing → dashboard

- Landing CTAs ("Open the app", "Start designing") drop the reader straight into `/app`
  with no bridge: a first-time visitor lands in an empty dashboard whose only copy is
  “Start with a custom canvas or explore an editable template.” Nothing says where work
  lives (this device), that an account exists, or what an account is for.
- **Fix (Phase 3):** the empty state gains one honest orientation line — designs are saved
  on this device; signing in adds cloud sync and share links. No modal, no tour.

## Journey 2 — Create → edit

- Solid: presets open the editor directly. No seam found beyond editor onboarding, which
  is out of scope for this pass.

## Journey 3 — Save / sync / version mental model

- The TopBar shows **two side-by-side status chips**: `SaveStatus` (“All changes saved”,
  “Unsaved changes”, “Saving…”, “Save failed”) next to `CloudSaveStatus` (“Sign in to
  sync”, “Saved to cloud …”, “Offline — saves stay on this device”, “Sync paused”). Three
  rhythms exist (local autosave, cloud auto-sync, version auto-snapshots) and two of them
  are visible as separate vocabularies the user must decode.
- **Fix (Phase 2):** one status pill with a combined headline (“Saved · Synced”,
  “Saving…”, “Saved locally · sync paused”, …) and the honest details moved into a
  tooltip/popover. Copy strings themselves stay; only their grouping changes.

## Journey 4 — Share (the reported worst offender)

- **Two link concepts, two vocabularies.** “Create view link” (browser-only, localStorage)
  is the headline action, yet it fails the primary purpose of sharing — the recipient
  cannot open it. The published link (works anywhere, live-mirrored) is a second block.
- **Decision density.** After the publish section landed, the dialog stacks four to five
  modules: description, local-link block, publish block, “Sending it to someone else?”
  card, Present buttons. The “send someone a file” advice lives in the *share* dialog
  while the Export flow owns files — responsibilities cross.
- **Share exists only inside the editor.** `ProjectCard` offers open/rename/duplicate/
  delete; a user who wants to share a finished design must open the editor first.
- **Published state is invisible** outside the dialog: neither the TopBar Share button nor
  the dashboard card shows that a link is live.
- **Fixes (Phase 1):**
  1. One concept — “Share = a link you can send”. Signed in: the single primary action
     creates the live link (publish + mirror); Unpublish is the single secondary action.
     Signed out: “Sign in to create a share link that works anywhere” as primary, with
     “Temporary link for this browser” collapsed and explicitly temporary.
  2. Single-column decision flow; file-sending advice returns to Export (one honest line
     in the dialog footer at most); Present buttons leave the dialog (TopBar owns Present).
  3. Share entry on dashboard card menus (loads the document, opens the same dialog).
  4. A “link is live” indicator on the TopBar Share button and in the card menu.

## Journey 5 — The recipient (share viewer)

- Not-found copy speaks the old vocabulary (“view link”) and does not distinguish a
  browser-only link from an unpublished one beyond one sentence.
- **Fix (Phase 1):** copy aligned to the new vocabulary; the two causes stay honestly
  named (“a browser-only link from another device, or its owner unpublished it”).

## Journey 6 — Return → manage

- Dashboard management is fine. The History button in the editor is `xl`-and-wider only
  (it exists in the File menu below that) — discoverability nit.
- **Fix (Phase 3):** keep the icon visible at more widths; ensure Export/Share/Present
  wording cross-references consistently (Export = files that travel, Share = a link,
  Present = this screen).

## Out of scope for this pass

- The technical share substrate (`public/{shareId}`, live mirror, rules) — already right.
- AI, chart/sticker work packages (WP1–WP6 of `implementation-plan-2026-12.md` resume
  after this pass).
