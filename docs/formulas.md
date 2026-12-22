# RF4S Recipe Viewer — Formula Reference

Every calculation the app performs, its exact formula, the data it reads, and the
source it is based on. Where the game's code settles a question it is cited as
"game code" ([game-code-findings.md](game-code-findings.md), read statically, not
playtested). Data references are to the compressed dump in
`data/data.json` (sheet names resolve via the global `strings` table). Community
references are listed in full in [sources.md](sources.md).

---

## 1. Equipment Stats (Recipe Detail & Loadout Totals)

### 1.1 Base stats

```
baseStats(item) = non-zero combat stat columns of the item's row in the 'Equipment List' sheet
```

- **Data:** `Equipment List` sheet, columns ATK, MATK, DEF, MDEF, STR, INT, VIT, Diz,
  Crit%, Knock%, Stun%, status/attack chances, elemental and status resistances.
- **Source:** Kirbye2006 §1 — "The recipe used to create an item determine the Base Stats."

### 1.2 Inherited (extra-item) contributions

```
inheritedStats(item) = Σ upgradeStats(slot)  for each slot where item.inherited[i] is true
                       capped at the first 3 inherited slots
Object X reverses its own and later effects; a second one undoes it.
Double Steel / 10-Fold Steel repeat effects only as upgrades, never when inherited.

slotUpgradeStats(slot) =
    slot is a crafted item  → that item's recipe.upgradeStats   (its own materials do NOT carry over)
    slot is a plain material → upgradeStats of that material
required recipe materials contribute 0  (they are not inherited)
```

- A slot is flagged inherited when the player fills it (pick mode), or — on loadout
  import — when the stored slot value differs from the recipe's default material.
- **Data:** `Upgrade Values` sheet = each item's upgrade effect.
- **Sources:** Kirbye2006 §3 ("Extra items… impart their Upgrade Effect… as if they were
  used to upgrade"), §5; NeoZephyre §III ("Up to three items can be added");
  ANelson (All Topics, Crafting section — Broadsword example: 3 extra Iron → DEF+3).
- **Implementation:** `js/models/custom-item.js` (`inherited` flags, `inheritedStats`).

### 1.3 Total rarity bonus

```
total rarity = Σ rarity of all items used (recipe materials and extras)
               halved (rounded down) below skill 50
rarity       = 'Rarity' column of the 'Item Values' sheet

thresholds:   25  50  75  100  125  150   175   200
ATK items:    10  40  80  150  300  500  1000  2000
M.ATK items:   5  15  35  100  159  400   950  1800
DEF items:     3  10  20   50   90  150   400   800
M.DEF items:   3  10  20   50   90  150   400   780
```

- Each item gets at most one bonus, to the stat flagged for it in the game's item
  table. That flag is not in `data.json`; it is stored in `js/models/game-tables.js`.
- There is no total-difficulty bonus.
- **Source:** game code. **Implementation:** `totalRarityUsed`, `truBonus` in
  `js/models/craft-calculator.js`.

### 1.4 Total Level Used (TLU) tier bonus

```
TLU = Σ level(item used)
      halved below skill 50, and halved again below skill 30

thresholds:             30     60     90      120      150
weapons and staves:  ATK 10/M 5  25/10  70/40  200/180  700/650
other gear:          DEF  6/M 5  15/12  36/28  180/170  350/350
```

- Item levels are entered in the Crafting Planner and saved with the item (default 1).
- **Sources:** game code; the tiers match Kirbye2006 §6 and NeoZephyre §II.
- **Implementation:** `totalLevelUsed`, `tluBonus` in `js/models/craft-calculator.js`.

### 1.5 Upgrades

```
level      +1 per upgrade, up to 10
value      = upgrades already done + (material level − 1) + material difficulty (over 100 → 99)
RP cost    = 2 × value, plus (value − skill) × difficulty × 4 if value > skill; 10…99999
TLU gain   = (material level − 1), halved below skill 30 and again below 50, then + 1
TRU gain   = material rarity, halved below skill 50
stats      = n-th repeat of a material gives 1/2ⁿ
             Double / 10-Fold Steel repeat the previous material ×2 / ×8 (2nd upgrade on, once each)
             Object X reverses its own and later effects until a second one or a steel
```

- **Source:** game code. **Implementation:** `js/models/upgrade.js`.

### 1.6 Character and gear together

```
STR/INT/VIT = character + gear
ATK   = STR + gear ATK          M.ATK = INT + gear M.ATK
DEF   = floor(VIT / 2) + gear DEF   (M.DEF likewise)

shield ATK, M.ATK, DEF, M.DEF, STR, INT, VIT:
    × 1/2   with a long sword, spear, hammer, axe or staff
    × 0     with dual blades or fists, or × 1/2 if the shield has a dragon scale
```

- **Source:** game code. **Implementation:** `characterTotals`, `shieldStats` in
  `js/models/equipment.js`.

---

## 2. Cooking & Medicine (Recipe Detail)

### 2.1 Dish base effects

```
useStats(item) = non-zero value columns of the item's row in the 'Item Use Values' sheet
                 (HP, RP, HP %, RP %, HP Max, RP Max, STR/INT/VIT, percentage buffs, resistances, perm bonuses)
```

- **Data:** `Item Use Values` sheet.

```
level     = floor(average of (ingredient level − 1)) + 1     dishes, over all ingredients
          = ceil((Σ (level − 1) + extras) / recipe materials) + 1
            medicine, cheese, yogurt, mayonnaise; inedible extras are left out
spoiled   = a dish with any inedible ingredient has Failed Dish's base effects
stat      = floor(base × (4096 + step × (level − 1)) / 4096)
step      = 512 (12.5%) for most items; exceptions in js/models/game-tables.js
```

- Ingredient levels are entered on the detail screen (1–10, default 1).
- **Source:** game code. **Implementation:** `dishLevel`, `scaleUseStats`.

### 2.2 Ingredient cooking effects

```
cookTotal(recipe) = Σ cookStats(ingredient)   for all recipe materials
cookStats(item) = the '... cook' columns of the item's row in the 'Upgrade Values' sheet
                  (HP cook, RP cook, STR cook, INT cook, VIT cook, …)
```

- Every item has a hidden cooking effect that always applies when used as an ingredient;
  the dish's total effect = base + Σ ingredient effects.
- **Data:** `Upgrade Values` cook columns (e.g. Cabbage `HP cook: 140, INT cook: 2`,
  Cucumber `HP cook: 55, VIT cook: 2`).
- **Source:** Kirbye2006, Part Two §3.

### 2.3 Extra and inedible ingredients

- Food and medicine take extra ingredients like equipment does.
- "Inedible" is a flag in the game's item table (equipment and most materials), stored in
  `js/models/game-tables.js`.

---

## 3. Character Planner (`#/planner`)

### 3.1 Base stats at character level

```
levelStats[level] = row of the 'Level Up' sheet
                    { xp, hp, rp, str, int, vit }
```

- Level 1 = 25 HP / 56 RP / 5 STR / 5 INT / 4 VIT; 200 levels in the sheet.
- **Data:** `Level Up` sheet. **Source:** clepe §"How does one raise STR, VIT and INT?"

### 3.2 Skill stat yields

```
contribution(stat) per skill = floor(yield × level) × multiplier

yield  = the skill's per-level value from the 'Skill Stats' sheet (38 skills,
         identified by row index; the craftSubClass column is unreliable),
         snapped to the nearest 1/4096 as the game stores it
multiplier (HP)          = ceil(level / 50)
multiplier (STR/INT/VIT) = ceil(level / 300)
multiplier (RP)          = 1, with the level capped at 100

Final stat = levelStats[level].stat + Σ contributions over all skills
```

- Rounding happens before the multiplier (game code). Axe/Hammer 601 gives 905 STR.
- **Data:** `Skill Stats` sheet. **Sources:** clepe (table, multipliers, cap); game code.
- **Implementation:** `computeCharacterStats` in `js/components/planner.js`.

### 3.3 Derived combat stats

```
ATK  = STR            (1 STR = +1 ATK)
M.ATK = INT           (1 INT = +1 M.ATK)
DEF  = floor(VIT / 2) (1 VIT = +0.5 DEF)
M.DEF = floor(VIT / 2)(1 VIT = +0.5 M.DEF)
```

- Equipment ATK/DEF/MATK/MDEF add on top of these.
- **Source:** clepe §"Stats: What are they?".

### 3.4 Craft RP cost (recipe detail)

```
k    = 2, +1 if the recipe is not learned, +1 if the item has never been made
cost = 2 × L                                    L = recipe level
     + (L − skill) × k × L                      if skill < L
     + 400 × L − 29000                          if L ≥ 80 and not learned
     + for each extra item: difficulty, plus (difficulty − skill) × k × L if above skill
       (medicine instead: the extra item's level)
clamped to 10…99999
```

- The craft fails if the cost is above max RP. Above current but within max RP, the
  difference comes out of HP.
- The two buffs that lower the cost (1/16 and 1/8) are not modelled.
- **Source:** game code. **Implementation:** `craftRpCost` in `js/models/craft-calculator.js`.

### 3.5 Success and XP

- There is no random success roll. XP formulas are known
  ([game-code-findings.md](game-code-findings.md) §5) but not yet shown in the app.

---

## 4. Data sheets used

| Sheet                    | Used for                                        |
|--------------------------|-------------------------------------------------|
| `Equipment List`         | base combat stats (baseStats)                   |
| `Upgrade Values`         | upgrade effects, cooking effects, difficulty    |
| `Item Use Values`        | dish/medicine base effects, edibility           |
| `Item Values`            | item registry, item IDs, rarity                 |
| `Craft/Forge/Cook & Chem Recipes` | recipes, materials, levels, subtypes   |
| `Level Up`               | character base stats + per-level gains          |
| `Skill Stats`            | per-skill stat yields (38 skills)               |
| `Skill Level Up`         | XP-to-next-level thresholds (planner future use)|

## 5. Known approximations

- In-game, a recipe with 4+ materials promotes some of them to inherited slots at random
  (weighted by item ID); the app counts only items the player adds.
- The Upgrade Planner does not model when an upgrade fails, or elements changed by upgrades.
