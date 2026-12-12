# Design System: ASTRIX PARADOX

The single source of truth for how ASTRIX PARADOX looks and behaves. Every agent (Claude, Codex, Google Stitch, impeccable) reads this before building or changing any page. Product scope and data rules live in `PRODUCT.md`. Where the two meet, the stricter rule wins. Miguel's own instructions override both.

## Configuration

| Surface | Variance | Motion | Density |
|---|---|---|---|
| Guardian Home, Tools hub (landing) | 7 Offset | 5 Fluid | 4 Balanced |
| Tool pages: Journey, Character, Forge Loader, Build Forge, Vault, Loadout, Reports | 4 Structured | 3 Restrained | 7 Dense |
| Item cards, popups, hover cards | 3 Precise | 3 Restrained | 7 Dense |
| Entry loader (portal, glass breach) | 6 | 7 Cinematic | 2 Airy |

## 1. Visual Theme and Atmosphere

A dark command console for Destiny 2 Guardians. Deep space charcoal grounds, one crimson action colour, gold for small labels and rarity, and authentic Bungie art doing the heavy visual lifting. It should feel established, crisp and fast, closer to a premium game companion than a web template. Data is the hero: numbers are large, condensed and exact; chrome stays quiet around them.

The site is dark only (`color-scheme: dark`). There is no light theme.

## 2. Color Palette and Roles

### Interface chrome (`css/astrix-palette.css`)

| Name | Hex | Role |
|---|---|---|
| Forge Black | `#0b0b0c` | Page ground |
| Panel | `#131315` | Panels and cards |
| Raised | `#1d1d20` | Raised controls, secondary buttons |
| Primary Text | `#ededeb` | Body and headings |
| Secondary Text | `#b9b9b8` | Supporting copy |
| Ember | `#ba1f12` | The one primary action per page, active tab |
| Ember-hi | `#e6391f` | Strobe and glow on the action colour |
| Steel | `#8a8a89` | Quiet labels and icons |
| Success Teal | `#62d6ad` | Confirmed success state only |
| Border | `#2c2c30` | Hairlines and card edges |
| Strong Border | `#46464c` | Secondary button edges |

Neutral blacks only (Miguel, 16 Oct 2026). No brown, warm or sepia tints anywhere in the chrome, and no sepia filters on backgrounds. The ASTRIX PARADOX map art is black with steel linework and the red nebula.

### Item cards (`paradox-item-cards.css`)

| Name | Hex | Role |
|---|---|---|
| Card Gold | `#e0b94f` | Exotic identity, card edge accents |
| Card Red | `#b51e2a` | Card emphasis |
| Card Violet | `#9d69ff` | Card detail accent |
| Card Teal | `#62e5b7` | Positive stat state |
| Card Copy | `#d8d3dc` | Card body text |
| Card Muted | `#9c96a4` | Card secondary text |

### Loader (`astrix-portal-loader.css`)

Gold `#ffd36a`, deep gold `#c88a26`, crimson `#d3202f`, red `#790810`, deep red `#260205`, warm text `#fff7e4`.

### Rules

- Game data colours are data owned. Element, rarity (Exotic gold, Legendary purple), damage type and breaker colours come from Bungie data and are never remapped onto interface tokens, and interface tokens are never used to fake them.
- One accent per page: crimson. Gold is a label and identity tone, not a second action colour.
- On large dark display type where `#b22222` fails contrast, use the lighter crimson `#ff4d64` for emphasis text only (as on Guardian Home). Buttons keep Action Crimson.
- Text contrast: 4.5:1 for body, 3:1 for text 24px and larger, including button labels and text over art.
- Banned: purple to blue AI gradients, neon outer glows, pure `#000000` or `#ffffff` large surfaces, gradient text on headings, a second saturated accent.

## 3. Typography Rules

| Role | Token | Stack |
|---|---|---|
| Interface and body | `--forge-font-ui` | bahnschrift, Segoe UI, Arial, sans-serif |
| Headings, nav, buttons, labels | `--forge-font-display` | bahnschrift-semicondensed, Segoe UI, Arial, sans-serif |
| Big numbers, names, tight labels | `--forge-font-condensed` | bahnschrift-condensed, Arial Narrow, Arial, sans-serif |

- Big numbers and item names: condensed, uppercase, heavy weight. Emphasis uses weight and colour, not a different family.
- Every column of digits uses `font-variant-numeric: tabular-nums`.
- Body text line length about 65 characters. Headings use `text-wrap: balance`.
- Labels never truncate mid-word: wrap, shorten deliberately, or widen the track.
- No new font hosts. Serif faces are not used.
- The Aetherium Guide titles use FairyTaleJF from the site’s Adobe Fonts kit (Miguel, 19 Oct 2026). Titles only, never body text.

## 4. Component Stylings

- **Buttons (tool pages, `astrix-app/shared/astrix-tool-shell.css`, approved 28 Sep 2026):** machined with one notched corner. Primary (Apply, Arm, Connect Bungie): Ember Red `#ba1f12` bevel with a lit top edge and a single sheen sweep on hover. Everything else: dark bevel with a steel hairline. Choices (activity, objective, element, tabs): selected gets a crimson left edge and a faint deep-red wash, never a heavy fill. Improve stays secondary (only selected items and the one confirm action are red). Focus ring steel. Disabled at 50 percent opacity. Minimum touch target 44px. Labels fit one line at desktop, one to three words, one label per intent.
- **Tool ribbon (approved 28 Sep 2026):** row 1 is the AX logo beside the ASTRIX wordmark (red X), the tool name, and the Guardian cards on the right (notched, crimson edge on the active Guardian). Row 2 is plain-text tabs, never boxed buttons: the current tool is white with a crimson underline that strobes gently. The ribbon stays full and solid at the top while the page scrolls behind it (Miguel, 30 Sep 2026: no slim bar, no hiding).
- **Strobe stroke (Miguel, 30 Sep 2026):** 1.5px on the left and bottom edges, fading out at the bottom-right corner, with a pulse. Standard for every tab and button on all tools and public pages. Tool pages: `astrix-tool-shell.css`. Public pages: the `ax-stroke` body class in `css/astrix-brand.css`. Colours come from the `--ax-stroke-*` tokens.
- **Equipped gear:** a slow crimson breathing frame with a light travelling round it; equipped weapons pulse out of step. Bungie's icon inside is never recoloured.
- **Item cards:** dark panel, gold hairline edge, 14px radius, authentic Bungie icon at the shared icon-size tokens (`--apx-icon-*`), perk matrix in a grid. Card heights follow content; rows of cards align edges and baselines.
- **Super selection:** the approved diamond geometry. Never replaced with a square icon.
- **Hover and inspect cards:** type level hover card on selector tiles; full instance inspect only where an instance is known. Always reachable by tap and keyboard, not hover alone.
- **Loader (Miguel, 12 Dec 2026):** one shared portal controller (`astrix-portal-loader.js`) and one screen for every Forge load. The Destiny 2 key art (Bungie) fills the upper part under a crimson to black shade, with the AX logo beside the ASTRIX PARADOX wordmark, the real stage label, a loading bar (44% of the screen on desktop, 80% on phone) with its percentage, and the Bungie credit on the bottom edge. The bar eases towards the next real stage but never reaches it; real progress always wins. A sheen runs over the fill. Reduced motion: no sheen, no easing. It shows on a fresh entry (`is-entry`, from The Hub or the Destiny 2 landing page) and on moves between tool pages (`is-transfer`), where the key art covers the destination from the first frame and the gate fades in only if the wait passes 150 ms. A failed load shows the recovery panel on the same art. No page may add a second loader. The breach X (`astrix-breach-loader.mjs`) is retired.
- **Readiness strip (Home):** the same meter as the loader (stage label, percentage, 6px crimson bar with the sheen), docked at the bottom edge while Journey warms.
- **States:** every data surface ships loading (shape matched), empty, error with retry, signed out (connect prompt, no stats) and partial (missing sections marked unavailable, the rest renders).

## 5. Landing Pages (Guardian Home, Tools)

- The hero fits the first viewport: headline max 2 lines at desktop, supporting line max 20 words, primary action visible without scrolling, at most four text elements.
- The days played headline is the Guardian Home signature. Stats come from one small request and every card hides when its stat is missing.
- Playful copy is fixed templates chosen by thresholds from real numbers. Never generated per player, never insulting, never claiming more than the number shows.

## 6. Layout Principles

- Vanilla HTML and CSS. Sibling groups use CSS grid or flex with `gap`, never per-element margin stacks or percentage flex maths.
- Side gutter at least 16px at every width. Content max width about 1320px on landing pages.
- `guardian-adaptive-layout.css` is the only authority for the top-level workspace grid.
- Cards only where elevation means hierarchy; otherwise spacing and hairlines. One corner-radius system per surface.
- Long lists (more than 5) become grouped columns, tabs, scroll-snap rows or a top list with view all.

## 7. Responsive Rules

- Designed and tested at 390px (phone), 820px (iPad) and 1600px (desktop). No horizontal page scroll at any width.
- **Tool shell (Miguel, 1 Oct 2026), every tool page including Guardian Home.** Lives in `astrix-tool-shell.css` and `astrix-destination-ribbon.js`.
  - Breakpoint: phone and tablet layout up to 1199px; the desktop ribbon and three Guardian cards are unchanged above that.
  - Header bar at every width: ASTRIX wordmark on the left (links to `/`); on the right a refresh icon (circular arrow, 40px hit area, label "Refresh Guardian data", spins while a refresh runs and is disabled while busy), the Bungie emblem, and on phone and tablet a menu icon (three lines, notched button with the strobe stroke). There are no text Refresh buttons; the icon runs the page's own refresh.
  - Menu: the icon opens a drawer sliding in from the left (DIM style), full height, Panel background, plain-text tabs for all eight tools, the current one with the strobing crimson underline. It closes on outside tap, Escape and link tap; focus is trapped while open and returns to the menu icon. No tab block on phone or tablet.
  - Guardian card on phone and tablet: only the active Guardian shows, defaulting to the last one selected (remembered per Bungie account). Tapping it lists the other two below it; picking one selects it, collapses the list and fires `forge:character-selected`. Same emblem art, 15px corners and circling strobe on the active card. Desktop keeps all three cards.
- Every multi-column layout declares its single-column fallback under 768px.
- Mobile icon rows scroll horizontally inside their own container, never the page.
- Touch targets at least 44px on phones.

## 8. Motion and Interaction

- Every animation must communicate hierarchy, sequence, feedback or a state change. Otherwise remove it.
- Animate `transform` and `opacity` only. No scroll event listeners; use IntersectionObserver or CSS scroll-driven animation.
- `prefers-reduced-motion` collapses loops, parallax and count-ups to their final static values.
- Content is complete at rest. Nothing waits at opacity 0 for an observer.
- One signature moment per page at most.

## 9. Performance Budget

- Every tool page usable within 3 seconds warm and 4 seconds cold, on desktop and on a 4G phone.
- No third-party script on the critical path. Heavy assets (three.js, hover and inspect cards, background workers) load after the first render.
- A file is imported under exactly one URL, so the browser never loads it twice.
- The backend never builds other pages inside a page request, and never buffers a whole streamed page in Worker memory.

## 10. Data and Imagery Honesty

- Every number, name and icon comes from Bungie data or the manifest. Missing data hides its element or shows an honest unavailable state. Never zero-fill, estimate or show sample data to a real player. Mocks are labelled SAMPLE DATA.
- Authentic Bungie icons in every item, perk, mod and ability socket. The ASTRIX layer is a ring or state only, never a recolour.
- Bungie attribution footer on every page. No implied affiliation.
- No outbound links on tool pages. One exception, approved by Miguel on 10 Oct 2026: official game publisher pages only (for The Aetherium, NCSOFT's AION 2 site on aion2.plaync.com), as small quiet text links that open in a new tab with `rel="noopener noreferrer"`. Guides, shops and other sites stay off the pages.

## 11. Copy

- Plain player language: Exotic, Super, Vault, loadout, Guardian.
- Zero em dashes and en dashes anywhere visible. Use a period, comma, colon or plain hyphen. Ranges use a hyphen.
- No alpha, beta, version or build labels on pages.
- No filler verbs (elevate, seamless, unleash, next-gen). Errors say what went wrong and how to retry.

## 12. Anti-Patterns (Banned)

- A second loader, spinner overlay or intro panel on any page.
- Section-number eyebrows (01 / 4), scroll cues, decorative status dots, version footers.
- Div-built fake screenshots or fake dashboards.
- Pills or tags laid over Bungie art.
- Middle-dot chains as the default separator.
- Three identical feature cards in a row as a default layout.
- Recoloured or redrawn Bungie icons, invented stats, placeholder names like Acme or Jane Doe on real pages.
