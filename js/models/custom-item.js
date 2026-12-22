export class CustomItem {
    constructor(baseRecipe) {
        this.baseRecipe = baseRecipe;
        // Initialize 6 slots with base materials, rest are null
        this.slots = [null, null, null, null, null, null];
        // A slot is "inherited" when the player explicitly filled it.
        // In-game, only extra/inherited items (max 3) impart their upgrade
        // effects — the recipe's required materials contribute no stats.
        this.inherited = [false, false, false, false, false, false];
        // What the player entered about how it was crafted; only changed
        // fields are stored: levels and extras (by slot), skill, element,
        // override (recipe id), lightOre, learned, madeBefore
        this.craft = {};
        for (let i = 0; i < (baseRecipe.materials || []).length; i++) {
            if (i < 6) this.slots[i] = baseRecipe.materials[i];
        }
    }

    // Set a slot (can be a string or another CustomItem)
    setSlot(index, item) {
        if (index >= 0 && index < 6) {
            this.slots[index] = item;
            this.inherited[index] = true;
            this.forgetSlot(index);
        }
    }

    // Level (1-10) of the item used in a slot
    level(index) {
        return this.craft.levels?.[index] ?? 1;
    }

    // Whether a slot's effects are inherited: the player's tick in the Crafting
    // Planner, or else whether they filled the slot
    isExtra(index) {
        return this.craft.extras?.[index] ?? this.inherited[index];
    }

    setLevel(index, level) {
        (this.craft.levels ||= {})[index] = clamp(level, 1, 10);
    }

    setExtra(index, isExtra) {
        (this.craft.extras ||= {})[index] = !!isExtra;
    }

    forgetSlot(index) {
        delete this.craft.levels?.[index];
        delete this.craft.extras?.[index];
    }

    // Put the recipe's default material back into a slot
    clearSlot(index) {
        this.slots[index] = this.baseRecipe.materials[index] ?? null;
        this.inherited[index] = false;
        this.forgetSlot(index);
    }

    // Choose which item fills a group material such as 'Minerals'
    // (still a required material, so it is not inherited)
    chooseMaterial(index, name) {
        this.slots[index] = name;
        this.inherited[index] = false;
    }

    // Convert to a plain object for JSON serialization
    toJSON() {
        const craft = JSON.parse(JSON.stringify(this.craft));
        return {
            ...(Object.keys(craft).length > 0 ? { craft } : {}),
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
        customItem.craft = readCraft(json.craft);
        return customItem;
    }
}

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, Math.round(value) || min));
}

// Saved and shared data can hold anything, so keep only well-formed fields
function readCraft(data) {
    const craft = {};
    if (!data || typeof data !== 'object') return craft;
    const bySlot = (source, read) => Object.fromEntries(Object.entries(source || {})
        .filter(([index]) => /^[0-5]$/.test(index))
        .map(([index, value]) => [index, read(value)]));
    if (data.levels) craft.levels = bySlot(data.levels, value => clamp(value, 1, 10));
    if (data.extras) craft.extras = bySlot(data.extras, value => !!value);
    if (data.skill !== undefined) craft.skill = clamp(data.skill, 1, 999);
    ['element', 'override'].forEach(key => {
        if (typeof data[key] === 'string') craft[key] = data[key];
    });
    ['lightOre', 'learned', 'madeBefore'].forEach(key => {
        if (typeof data[key] === 'boolean') craft[key] = data[key];
    });
    return craft;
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
        .filter((slot, i) => slot != null && item.isExtra(i))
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
