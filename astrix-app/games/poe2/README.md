# The Wayfinder (Path of Exile 2)

The Wayfinder is the ASTRIX PARADOX build advisor for Path of Exile 2. A player brings a build in through an official passive tree link or a `.build` file. The Wayfinder checks it against GGG's official tree data and hands back an advised `.build` file the player loads themselves.

```
astrix-app/games/poe2/
  index.mjs                  game module (platform contract)
  engine/tree-index.mjs      lookups over the tree data: nodes, links, class starts, ascendancies
  engine/tree-link.mjs       GGG's official tree link, version 7: read and write
  engine/build-file.mjs      GGG's Build Planner file (Build object, version 1): read
  engine/build-shape.mjs     the one build shape both ways in turn into
  engine/checks.mjs          the four checks: ids, class and ascendancy, point budget, connections
  schema/                    build shape, tree data and point budget schemas
  data/tree-1.0.0.json       GGG's tree export at tag 1.0.0, trimmed for phones
  data/point-budget.json     123 passive, 25 per weapon set, 8 ascendancy, from GGG's tree viewer
  footer.json                the footer line every PoE2 page carries, word for word
  docs/SCOPE.md              project scope
```

Fixtures live in `astrix-app/tools/fixtures/poe2/`.

The page is `/hub/wayfinder/` (`hub/wayfinder/index.html`), with its code in `astrix-app/pages/wayfinder/`: `wayfinder.mjs` (ways in, checks, results), `wayfinder-tree.mjs` (the tree drawn on a canvas from each node's x, y and links, no GGG art) and `wayfinder-explain.mjs` (the plain words explanation from the tree data). The tree data loads after the page has painted.

## Rules

- Official GGG sources only: the tree export at a pinned tag (github.com/grindinggear/poe2-skilltree-export) and GGG's developer docs. Never Path of Building data, never game files, never scraping GGG sites.
- `data/tree-<tag>.json` is built by `node astrix-app/tools/build-poe2-tree.mjs`. It reads `data.json` only, never the `assets/` art, and keeps every stat line as GGG wrote it. Its `provenance` and `source` blocks record the repository, tag, commit and date fetched. Moving to a new tag is a deliberate change: update the pinned tag and commit in the script.
- No network calls in this folder. Pages load the data and pass it in.
- The `.build` download (PR 3) will only write ids it checked, and only for builds that pass every check. It never writes to the player's game folders.
- No GGG art, no GGG names in meta tags, no calculated damage numbers.
- Never shorten The Wayfinder to "Pathfinder", which is a PoE2 Ranger ascendancy.

## Checks

```
node astrix-app/tools/test-poe2-tree-data.mjs
node astrix-app/tools/test-poe2-readers.mjs
node astrix-app/tools/test-poe2-checks.mjs
node astrix-app/tools/test-poe2-page.mjs
node astrix-app/tools/validate-game-folders.mjs
node astrix-app/tools/test-game-folders.mjs
```
