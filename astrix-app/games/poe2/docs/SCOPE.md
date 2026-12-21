# The Wayfinder (Path of Exile 2): scope

**20 December 2026** · Owner: Miguel

The rules that bind this game live in the repo's CLAUDE.md (Platform foundation, Path of Exile 2 lines). This file records what is built and what comes next.

## Core identity

Advice that loads straight into the game. The Wayfinder explains what to run and why from official data, and hands the player a Build Planner `.build` file that carries the route and the reasons into PoE2.

## Flow

1. The player brings a build in: an official passive tree link (GGG's version 7 format) or a `.build` file. Character sign in waits for a GGG OAuth client, which GGG is not issuing yet, so nothing may suggest it works.
2. The Wayfinder checks it: every id, class and ascendancy match, the point budget (123 passive, 25 per weapon set, 8 ascendancy) and every node connected to the class start.
3. It explains the build and hands back an advised `.build` download with a clear, unique file name. The player loads it themselves. A build that fails a check is explained plainly and never exported.

## Build plan (Miguel's first build brief, 20 Dec 2026)

Separate PRs, each merged by Miguel before the next starts.

1. Data and checks: the pinned tree export, readers for the tree link and the `.build` file, and the four checks, with tests on sample builds. No page.
2. The page: `/hub/wayfinder/` with the import box, an ASTRIX drawn tree, check results and the plain words explanation, on desktop and phone.
3. Export: the `.build` download, the "how to load it" steps, and a round trip test.
4. Go live, only when Miguel says so: the Hub card and the home page Tools panel link to `/hub/wayfinder/`.

The tool covers the passive tree only for now. GGG publishes no official item, unique or skill gem data, so there is none here. The Wayfinder's own palette and title font are picked with Miguel before the page is built.

## Open points

- GGG's docs do not map the tree link's ascendancy number to a name. The Wayfinder reads the ascendancy from the ascendancy nodes a tree takes.
- Nodes that turn passive points into weapon set points do not say how the points split between sets, so a build that takes one shows its weapon set totals as pending.
- A tree with a passive that allows unconnected nodes (for example the Oracle notable) shows its connections as pending, because the tree data has no radius for it.
