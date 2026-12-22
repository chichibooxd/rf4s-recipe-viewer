# RF4S game code findings

Read from the PC release of `RF4S.exe` (decompiled in Ghidra) and the tables in
`Bundle/bundleMain.mbundle`. These come from static analysis; none has been checked
by playing. Where this disagrees with [formulas.md](formulas.md), this is what the
code does.

In this document `floor` rounds down, and "skill" is the level of the skill doing the
craft (Cooking, Forging, Chemistry or Crafting).

## 1. Differences from the app

The first five rows were fixed in v20 of the app.

| Topic | App before v20 | Game code |
|---|---|---|
| "Total Difficulty Used" bonus | Sums difficulty, tiers from 10 | No difficulty bonus exists. The bonus is **total rarity**, tiers from 25 (§3) |
| Skill below 50 | Bonus not applied | Bonus totals are reduced, not removed (§3) |
| Craft RP cost | Flat + % of max RP | Depends on recipe level, skill and extra items (§2) |
| Skill stat yields | `floor(yield × level × mult)` | `floor(yield × level) × mult` (§7) |
| Dish base stats | Unscaled | +12.5% per dish level for most dishes (§6) |
| Total level bonus | Listed as not implemented in formulas.md | Tiers match the app's planner (§3) |

## 2. RP cost of crafting (`14003cd90`)

```
L = recipe level
cost = 2L
if skill < L:            cost += (L − skill) × k × L
if L ≥ 80 and recipe not learned:
                         cost += 400L − 29000

k = 2, +1 if the recipe is not learned, +1 if the result item has never been made

for each extra item (slots that fill a recipe requirement are free):
  equipment and dishes:  d = the item's difficulty
                         cost += d
                         if d > skill: cost += (d − skill) × k × L
  medicine:              cost += item level + 1

cost = clamp(cost, 10, 99999)
two buffs take off 1/16 and 1/8
```

**Success (`140074aa0`):** there is no random roll. The craft fails if no recipe
matches, or the cost is above **max** RP. A cost above current RP but within max RP
succeeds and takes the rest from HP.

The `Skill Action Exp` rows for Forge/Craft/Mix/Cook are not used by the crafting
screen. Other actions that do use that table (`1400b2970`) charge
`max(flat, floor(maxRP × pct / 256))`, reduced by `20/4096` per skill level (to level
100) for most skills. They do not add the two parts.

## 3. Crafted equipment (`14003d330`, `140043860`)

A new item is level 1. Two totals are stored on it:

```
TLU = sum of the levels of all items used (recipe materials and extras)
TRU = sum of the rarity of all items used

skill < 50:  TRU is halved; TLU is halved
skill < 30:  TLU is halved again
```

Each total that reaches a tier adds one hidden bonus. The TLU bonus gives both stats of
its row; the TRU bonus gives a single stat.

| TLU | 30 | 60 | 90 | 120 | 150 |
|---|---|---|---|---|---|
| Weapons ATK / MATK | 10/5 | 25/10 | 70/40 | 200/180 | 700/650 |
| Gear DEF / MDEF | 6/5 | 15/12 | 36/28 | 180/170 | 350/350 |

| TRU | 25 | 50 | 75 | 100 | 125 | 150 | 175 | 200 |
|---|---|---|---|---|---|---|---|---|
| ATK items | 10 | 40 | 80 | 150 | 300 | 500 | 1000 | 2000 |
| MATK items | 5 | 15 | 35 | 100 | 159 | 400 | 950 | 1800 |
| DEF items | 3 | 10 | 20 | 50 | 90 | 150 | 400 | 800 |
| MDEF items | 3 | 10 | 20 | 50 | 90 | 150 | 400 | 780 |

Which TRU row applies depends on a flag in `rf3ItemList`: most weapons ATK; rods,
staves and watering cans MATK; most shields, hats, boots and clothes DEF; rings and
some others MDEF (if an item has two flags, only the last of ATK, DEF, MATK, MDEF
counts). Rarity is 0–15 per item (Iron 1, Bronze 4, Gold 9, Orichalcum 13).

**Inherited slots.** Only extra items qualify. If more than three qualify, three are
drawn at random, weighted by **item ID number**. With fewer than three, a recipe with
4, 5 or 6 materials gives 1, 2 or 3 of its own materials a slot, drawn the same way.

## 4. Upgrading (`14003d1d0`, `14003e650`)

Levels here are stored values, one less than the level shown.

```
v       = equipment level + material level + material difficulty
RP cost = 2v, plus (v − skill) × difficulty × 4 if v > skill
```

- Level goes up by 1, to at most 10.
- TLU gains the material's level (halved below skill 50, halved again below 30) plus 1.
- TRU gains the material's rarity (halved below skill 50).
- **Repeats diminish:** the n-th repeat of a material among the nine upgrade slots
  gives its stats divided by 2ⁿ. Inherited slots are not affected.
- **Double Steel / 10-Fold Steel** as an upgrade (second upgrade onwards) applies the
  previous material again at ×2 / ×8, once each.
- **Object X** negates the stats of later materials until one of the steels is used
  (or a second Object X).

## 5. XP (`14003e790`, `14003e960`)

```
craft:    XP = 5 × (items used + 6) + floor(L/2)
          if L > skill: XP += L × (L − skill)
          if L < skill: XP −= 2 × (skill − L)     (a result of 0 or less becomes 1)
          failed craft: XP = clamp(floor(XP/2), 1, 15)

upgrade:  d = material difficulty
          XP = stored equipment level + 30 + floor(d/2)
          if d > skill: XP += floor(d/2) × (d − skill)
```

A successful craft also gives 5 Fire skill XP, an upgrade 3.

## 6. Dishes and medicine (`140041cc0`)

```
stat = base × (1 + rate × (level − 1)) + ingredient effects (dishes)
rate = 12.5% for most items, 6.25% or 10% or 0 for a few (rf3UseItemParam)
```

The multiplier covers every base stat. Ingredient effects are not scaled.

```
dish level     = floor(sum of (ingredient level − 1) / ingredients used) + 1
An ingredient flagged inedible (rf3ItemStrengthening +0x98, bit 0x4000) gives a dish
the base effects of Failed Dish, and as an extra it does not count toward medicine level.
medicine level = ceil((sum of (level − 1) + extra items) / recipe materials) + 1, max 10
```

## 7. Character stats (`1400b1600`, `1400b0980`)

For each skill, with yields from `rf3ParamSkill` (stored in 1/4096 units):

```
HP          += floor(level × yield) × ceil(level / 50)
RP          += min(floor(level × yield), floor(100 × yield))
STR/INT/VIT += floor(level × yield) × ceil(level / 300)

ATK = STR, MATK = INT, DEF = MDEF = floor(VIT / 2), then equipment is added
```

Axe/Hammer 601 therefore gives 905 STR in total (the app says 906; an earlier version
of formulas.md said 1206).

Equipment STR, INT and VIT are added before ATK, M.ATK and DEF are derived
(`1400b19a0`). The same function scales a shield's ATK to VIT by the weapon held: half for
long swords, spears, hammers, axes and staves; nothing for dual blades and fists unless a
scale material is on it, then half. It also doubles items `0x22f`–`0x24c` under a flag
that has not been examined.

## 8. Where the data is

`param/*.bin` in the bundle: `NLCL` header, data from `0x18` (a count, then records
from `0x1c`). Item ID is the record index and also indexes the English names in
`rf3TxtItem_split2_1.eng`.

| File | Record | Contents used here |
|---|---|---|
| `rf3ItemList` | 40 B | byte 4 type, byte 5 low nibble category, high nibble rarity |
| `rf3ItemStrengthening` | 296 B | difficulty first, then upgrade and cooking effects; hidden bonuses at IDs `0x454`–`0x47d` |
| `rf3Recipe*` | 20 B | result, 6 materials, level, recipe number |
| `rf3UseItemParam` | 180 B | dish/medicine base stats, level rate last |
| `rf3ParamSkill` | 40 B | per-skill yields |
| `rf3ParamSkillData` | 32 B | action RP cost and XP |

## 9. Not examined

- The recipe matching function (`14003c710`); "slots that fill a requirement" is
  inferred from how its result is used.
- Upgrade failure conditions.
- What grants the two RP cost buffs.
