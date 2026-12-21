# The Wayfinder test builds

- `tree-links.json`: GGG's example tree link from their developer docs (pathofexile.com/developer/docs/reference) and Miguel's empty Monk tree.
- `acolyte-of-chayula-poe-ninja.build`: the valid build. A real level 100 Acolyte of Chayula exported from poe.ninja as a `.build` file. The character name and author were removed.

The other four are that same real build with one thing changed, so each one fails a single check for a known reason:

| File | Change | Expected result |
| --- | --- | --- |
| `over-budget.build` | 21 more connected passives on the main tree | Points fit the budget: fail (124 of 123) |
| `not-connected.build` | Mace Stun Buildup (`mace5`) added, far from the tree | Every node connects: fail |
| `wrong-ascendancy.build` | `ascendancy` set to `Sorceress3` | Class and ascendancy match: fail |
| `unknown-id.build` | `lightning_damage999_` added, an id not in tree 1.0.0 | Every passive exists: pending |
