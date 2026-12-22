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

function slotName(slot) {
    return slot instanceof CustomItem ? slot.baseRecipe.name : slot;
}

// Combined effect of extra items, in slot order. Object X reverses its own and
// later effects until a second one. Steels only repeat effects as upgrades, so
// an inherited steel adds nothing beyond its own stats.
export function extraItemEffects(slots, recipeByName) {
    const totals = {};
    let sign = 1;
    slots.forEach(slot => {
        if (slotName(slot) === 'Object X') sign = -sign;
        Object.entries(slotUpgradeStats(slot, recipeByName) || {}).forEach(([stat, val]) => {
            totals[stat] = (totals[stat] || 0) + val * sign;
        });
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
