export class CustomItem {
    constructor(baseRecipe) {
        this.baseRecipe = baseRecipe;
        // Initialize 6 slots with base materials, rest are null
        this.slots = [null, null, null, null, null, null];
        // A slot is "inherited" when the player explicitly filled it.
        // In-game, only extra/inherited items (max 3) impart their upgrade
        // effects — the recipe's required materials contribute no stats.
        this.inherited = [false, false, false, false, false, false];
        for (let i = 0; i < (baseRecipe.materials || []).length; i++) {
            if (i < 6) this.slots[i] = baseRecipe.materials[i];
        }
    }

    // Set a slot (can be a string or another CustomItem)
    setSlot(index, item) {
        if (index >= 0 && index < 6) {
            this.slots[index] = item;
            this.inherited[index] = true;
        }
    }

    // Put the recipe's default material back into a slot
    clearSlot(index) {
        this.slots[index] = this.baseRecipe.materials[index] ?? null;
        this.inherited[index] = false;
    }

    // Choose which item fills a group material such as 'Minerals'
    // (still a required material, so it is not inherited)
    chooseMaterial(index, name) {
        this.slots[index] = name;
        this.inherited[index] = false;
    }

    // Convert to a plain object for JSON serialization
    toJSON() {
        return {
            id: this.baseRecipe.id,
            slots: this.slots.map(slot => {
                if (slot instanceof CustomItem) return slot.toJSON();
                return slot; // string or null
            }),
            inherited: [...this.inherited]
        };
    }

    // Reconstruct from JSON using the global game data
    static fromJSON(json, gameData) {
        if (!json || !json.id) return null;
        const recipe = gameData.recipes.find(r => r.id === json.id);
        if (!recipe) return null;

        const customItem = new CustomItem(recipe);
        if (json.slots && Array.isArray(json.slots)) {
            for (let i = 0; i < 6; i++) {
                const slotData = json.slots[i];
                if (slotData && typeof slotData === 'object') {
                    customItem.slots[i] = CustomItem.fromJSON(slotData, gameData);
                    customItem.inherited[i] = true;
                } else {
                    customItem.slots[i] = slotData;
                    // Derived: a slot that differs from the recipe default
                    // was inherited by the player.
                    const required = recipe.materials[i] ?? null;
                    customItem.inherited[i] = Array.isArray(json.inherited)
                        ? !!json.inherited[i]
                        : slotData !== required && !gameData.groups?.[required]?.includes(slotData);
                }
            }
        }
        return customItem;
    }
}

// Stats a slot contributes when used as a crafting material.
// A plain material contributes its own upgrade stats; an inherited
// crafted item contributes its upgrade stats (its own materials do not
// carry over once the item is crafted).
export function slotUpgradeStats(slot, recipeByName) {
    if (slot instanceof CustomItem) {
        return slot.baseRecipe.upgradeStats || null;
    }
    if (typeof slot === 'string') {
        const recipe = recipeByName ? recipeByName.get(slot) : null;
        return (recipe && recipe.upgradeStats) || null;
    }
    return null;
}

// Steels repeat the previous extra item's effect this many more times
const STEEL_REPEATS = { 'Double Steel': 2, '10-Fold Steel': 8 };

function slotName(slot) {
    return slot instanceof CustomItem ? slot.baseRecipe.name : slot;
}

// Combined effect of extra items, applied in slot order:
// - Double Steel / 10-Fold Steel add 2x / 8x the previous item's effect (once each)
// - Object X reverses the effects of the items after it, until a steel is used
// Community-reported rules; not verified against the game itself.
export function extraItemEffects(slots, recipeByName) {
    const totals = {};
    const add = (stats, times) => Object.entries(stats || {}).forEach(([stat, val]) => {
        totals[stat] = (totals[stat] || 0) + val * times;
    });
    const usedSteels = new Set();
    let previous = null;
    let sign = 1;
    slots.forEach(slot => {
        const name = slotName(slot);
        if (name === 'Object X') {
            sign = -1;
        } else if (STEEL_REPEATS[name]) {
            if (!usedSteels.has(name)) add(previous, STEEL_REPEATS[name]);
            usedSteels.add(name);
            sign = 1;
        } else {
            const stats = slotUpgradeStats(slot, recipeByName);
            previous = stats && Object.fromEntries(Object.entries(stats).map(([stat, val]) => [stat, val * sign]));
            add(previous, 1);
        }
    });
    return totals;
}

// Sum of upgrade stats from the player-inherited slots only.
// In-game, at most 3 extra items impart their effects during crafting;
// the recipe's required materials contribute no stats.
export function inheritedStats(item, recipeByName, maxExtra = 3) {
    const extras = item.slots
        .filter((slot, i) => item.inherited[i] && slot != null)
        .slice(0, maxExtra);
    return { stats: extraItemEffects(extras, recipeByName), count: extras.length };
}

// Total Difficulty Used (TDU): sum of the difficulty of every material
// used to make the item (recipe materials + inherited items).
export function materialDifficulty(item, recipeByName) {
    let total = 0;
    for (let i = 0; i < 6; i++) {
        const slot = item.slots[i];
        if (slot == null) continue;
        const recipe = slot instanceof CustomItem ? slot.baseRecipe : (recipeByName ? recipeByName.get(slot) : null);
        if (recipe && recipe.difficulty) total += recipe.difficulty;
    }
    return total;
}

export const BONUS_SKILL_LEVEL = 50;

// Total Difficulty Used tier bonus (applies at skill level >= 50).
// Weapons gain ATK, other equipment gains DEF.
export function tduBonus(difficulty, isWeapon) {
    const weaponTiers = [10, 30, 80, 150, 300, 500, 1000, 2000];
    const craftTiers = [3, 10, 20, 50, 90, 150, 400, 800];
    const tiers = isWeapon ? weaponTiers : craftTiers;
    return tiers.reduce((bonus, tier) => (difficulty >= tier ? tier : bonus), 0);
}

// Sum numeric stat maps into a single stat map.
export function sumStats(...sources) {
    const totals = {};
    sources.forEach(source => {
        if (!source) return;
        Object.entries(source).forEach(([stat, val]) => {
            totals[stat] = (totals[stat] || 0) + val;
        });
    });
    return totals;
}
