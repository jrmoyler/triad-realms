# Triad Realms

A complete browser action-RPG. One island, three shrines, and the field kits from five forges:

| Forge | What you play here |
| --- | --- |
| [Ability-Matrix](https://github.com/jrmoyler/Ability-Matrix) | Nine field seals. Wet + bolt conducts. Burn + rime is thermal shock. |
| [charcater-forge](https://github.com/jrmoyler/charcater-forge) | Tidebound, Ash Cantor, or Grove Blade. Edge, Ward, and Stride. |
| [combat-dynamics](https://github.com/jrmoyler/combat-dynamics) | Three-cut string, i-frame dodge, two attackers at a time. |
| [Aresenal-Forge](https://github.com/jrmoyler/Aresenal-Forge) | Tideglass Spear, Ash Cantor, Grove Cleaver. |
| [biome-triad](https://github.com/jrmoyler/biome-triad) | Tideglass coast, Grove Gate village, Ashmouth caldera. |

Browser-native, not engine ports: a value-noise heightfield, a GLSL ocean and magma lake, a swimming school, post-and-beam village, capsule contact, and crowd steering with attack tokens. The full catalogs stay in those repositories.

## Play

Name a warden, pick a lineage, and **Start**. Cleanse Tideglass, Grove Gate, and Ashmouth. Six kills each. The sixth is the warden. All three held and the triad seals.

| Input | Action |
| --- | --- |
| Drag | Look |
| WASD / stick | Move, camera-relative. A is left. |
| Click / Cut / J | Three-cut string |
| Space / Dodge | I-frame dodge |
| 1–9 | Field seals |
| R / Arm | Cycle weapon |
| V | Cycle stance |
| Esc | Pause |

Progress is kept in this browser.

```bash
npm install
npm run dev
```

## Deploy

Vercel, Vite preset. `npm run build` writes `dist/`.
