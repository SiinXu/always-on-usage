# DESIGN_NOTES — case-page “similar cases” + subscribe (2026-12-02)

Date: 2026-12-02 (America/New_York). Scope: the bottom of each `/cases/*.html` page only. Work is on branch `feat/similar-cases-1202`. Do not deploy to `usage.incidental.site` or merge without Siin. Preview only.

This pass builds on the already-merged 11-08/11-09 work (PR #2 “Add a next related case…”, later visual pass PR #6). `#next-rel` stays as it is. The new work is a bottom block: similar cases (same bot + same topic, real items only) and the site’s existing `data-ie-sub` subscribe entry, which already sits after `<article>` via `page()`.

## Images read (before any CSS)

At least six real files from `/workspace/ui-hub/previews`. Gold + unflagged is taken from the fuller catalog in `/workspace/ui-hub-pages/data.json` (`gold: true`, no `flag`). The current `/workspace/ui-hub/data.json` snapshot does not carry the `gold` field, so the pages catalog is the source of truth for that badge.

1. `/workspace/ui-hub/previews/lib-component-gallery.webp` — **gold, unflagged**. The Component Gallery. **Primary.**
2. `/workspace/ui-hub/previews/ui-shadcn-com.webp` — gold, unflagged. shadcn/ui typographic hero (dark).
3. `/workspace/ui-hub/previews/transitions-dev.webp` — gold, unflagged. Transitions.dev wordmark + rounded tile.
4. `/workspace/ui-hub/previews/cs/cs2-reactbits-dev--layout--components-masonry--v0.webp` — gold, unflagged. React Bits Masonry.
5. `/workspace/ui-hub/previews/skiper-ui-com.webp` — gold, unflagged. Skiper UI. **Not used as primary:** the seal uses a saturated blue orb.
6. `/workspace/ui-hub/previews/lib-lenis-darkroom-engineering.webp` — gold, unflagged. Lenis. **Rejected:** pink (`#FF9FA8`) display type on black, too loud / neon-adjacent.
7. `/workspace/ui-hub/previews/site/ued-practical-typography.webp` — gold, unflagged. Butterick Practical Typography (section list).
8. `/workspace/ui-hub/previews/site/ued-utopia-fyi.webp` — gold, unflagged. Utopia. **Not used as primary:** mid panel is navy `#032137`.

## References (1 primary + 2 supporting)

### Primary — The Component Gallery (gold, unflagged)

- Library / entry: The Component Gallery (`lib-component-gallery`). Why in catalog: 「大衬线标题 + 纸感，信息型站点也能有品味」.
- Path: `/workspace/ui-hub/previews/lib-component-gallery.webp`
- Hex (measured): ground `#F7F6F2`; mid-grid paper `#EDEBE7`; type near-black on cream; hairline rules in a slightly darker paper grey. **We do not paste the cream skin onto Always-on Usage.** Structure only: a small uppercase kicker, a clear H2, a one-line lead, then a row of outlined cards and a “view all” discipline (our cards already link through). Colour maps to existing usage tokens: `--bg`, `--surface`, `--ink`, `--muted`, `--line`. No new brand palette, and no extra blue / purple / indigo / neon.
- Radius: source cards are soft, about 8–12px. Usage already has `--r-card` on `.case-card`; keep it.
- Shadow: almost none in the source (separation is hairline + paper). Usage already uses `box-shadow: var(--hi)` and a 1px `--line` border. Keep that; no glow.
- Font: source mixes a display serif for the count headline with a quiet sans for nav and the “COMPONENTS” kicker. Usage is Geist + Geist Mono only. **No third family.** Kicker, title and lead stay Geist.
- Motion: the shot is static. Hover stays the existing `.case-card` 3px lift (`translate: 0 -3px`, ~350ms `--spring`) and hairline shift. `prefers-reduced-motion` already disables those site-wide.

### Supporting 1 — React Bits Masonry (gold, unflagged)

- Library: React Bits. Entry: `cs2-reactbits-dev--layout--components-masonry--v0`.
- Path: `/workspace/ui-hub/previews/cs/cs2-reactbits-dev--layout--components-masonry--v0.webp`
- Hex: ground `#120E16`; tile frames flush to a tight dark gutter; photography is greyscale. We take **packing and rounding**, not the photo skin (case cards are typographic, not image tiles).
- Radius: tile corners ~12–16px. Already covered by `--r-card`.
- Shadow: none; gap is the gutter. Do not add a bloom.
- Font: none in the grid. Stay on Geist.
- Motion: packed grid, no pointer theatre in the shot. We do not add a spotlight wash (the existing `.case-card::before` accent wash is already on the site; we do not intensify it, and we do not introduce a new colored glow).

### Supporting 2 — Transitions.dev (gold, unflagged)

- Library / entry: `transitions-dev`.
- Path: `/workspace/ui-hub/previews/transitions-dev.webp`
- Hex: page `#FDFDFD`; icon tile is a white rounded square (~24–28px radius) with a grey mark; title near-black; lead grey. A faint cool wash sits behind the tile — we do not copy that wash (it leans lilac).
- Radius: icon tile large (20px+). Subscribe already uses the existing `.sub-band` / `.ie-sub` radius; leave it.
- Shadow: very soft, almost flat. `.sub-band .ie-sub` already has `box-shadow: var(--hi)`.
- Font: grotesque sans title, lighter lead. Map to Geist.
- Motion: static in the shot. No new animation on subscribe.

## What we will build

- Bottom of each case page, after the article body: `#similar-cases`. Kicker + H2 + one-line lead + the existing `.cases.rel` / `relCard` grid (whole card is already a single `<a>`; add `cursor: pointer` on the card). Cards use real titles, types, authors, and slugs.
- Related items are picked only when they share **the same product (bot)** and **at least one topic (`scen`)**, exist in this build or are already live (`canLink`), and are not the current page. Up to six, ordered by number of shared topics, then recency. If none qualify, the block is omitted (no placeholders).
- Subscribe: the existing `data-ie-sub` newsletter (`page()` already emits `<aside class="sub-band">` immediately after `<article>`). No new signup backend, no invented form. If that script is missing, the site already exposes `/feed` patterns on other properties; we do not add a fake mailing list.
- `#next-rel` (PR #2 / #6) is unchanged.
- Light and dark use the existing `data-theme` tokens. 10 locales go through `T()` + `i18n/dict.mjs` with real translations. Non-CJK pages must have zero Han (except the language-switcher autonyms 简体中文 / 繁體中文).

## Harmonising with the case page

- Fonts: Geist / Geist Mono only.
- Colours: `--bg`, `--surface`, `--ink`, `--muted`, `--line`. The new kicker is `--muted`, not `--accent` (the site accent is already blue; this block does not add more blue, purple, indigo or neon).
- Radius, border and hover stay `.case-card` / `.cases.rel`.
- Section spacing: a top hairline (`1px solid var(--line)`) and comfortable margin, like the Gallery’s “COMPONENTS” rule, so the block belongs to the article rather than looking pasted on.

## Banned (and how we avoid them)

- Blue / purple / indigo / neon as a new palette — kicker is muted ink; no new glow, no lilac wash from the Transitions.dev tile, no Skiper blue seal, no Lenis pink, no Utopia navy panel.
- Rainbow gradients, glass bloom, browser mockups, side drawers.
- A third font family.
- Fake or incomplete related items.

## Critique of the current bottom

Case pages already have “相关模板与案例” at the bottom, scored by shared scenario *or* title keywords, with product only as a tie-break. That can mix bots. The 11-08 “next related case” block is useful but sits near the top and shows a single card. The new bottom block is the same card component, tightened to same bot + same topic, with subscribe directly underneath.
