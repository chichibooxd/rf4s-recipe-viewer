// Crafting and cooking formulas: level and rarity bonuses, RP cost, dish
// level, elemental stones and core resistances. The numbers were read from the
// game's code (docs/game-code-findings.md).
import { BONUS_STATS, LEVEL_STEPS, isEdible } from './game-tables.js';

// A crafted item gets one hidden bonus for its Total Level Used (TLU) and one
// for its Total Rarity Used (TRU): the largest tier each total reaches.
const TLU_TIERS = [30, 60, 90, 120, 150];
const TLU_BONUS = {
    ATK: [10, 25, 70, 200, 700],
    MATK: [5, 10, 40, 180, 650],
    DEF: [6, 15, 36, 180, 350],
    MDEF: [5, 12, 28, 170, 350]
};
const TRU_TIERS = [25, 50, 75, 100, 125, 150, 175, 200];
const TRU_BONUS = {
    ATK: [10, 40, 80, 150, 300, 500, 1000, 2000],
    MATK: [5, 15, 35, 100, 159, 400, 950, 1800],
    DEF: [3, 10, 20, 50, 90, 150, 400, 800],
    MDEF: [3, 10, 20, 50, 90, 150, 400, 780]
};

// The totals stored on the item, which lower crafting skill reduces
export function totalLevelUsed(levels, skillLevel) {
    let total = levels.reduce((sum, level) => sum + level, 0);
    if (skillLevel < 50) total = Math.floor(total / 2);
    if (skillLevel < 30) total = Math.floor(total / 2);
    return total;
}

export function totalRarityUsed(rarities, skillLevel) {
    const total = rarities.reduce((sum, rarity) => sum + rarity, 0);
    return skillLevel < 50 ? Math.floor(total / 2) : total;
}

function tierBonus(total, tiers, table, stats) {
    const reached = tiers.filter(tier => total >= tier).length;
    if (!reached) return {};
    return Object.fromEntries(stats.map(stat => [stat, table[stat][reached - 1]]));
}

// The level bonus raises both attack stats on weapons and staves, and both
// defense stats on other gear
export function tluBonus(total, itemId) {
    const stat = BONUS_STATS.get(itemId);
    if (!stat) return {};
    const pair = stat === 'ATK' || stat === 'MATK' ? ['ATK', 'MATK'] : ['DEF', 'MDEF'];
    return tierBonus(total, TLU_TIERS, TLU_BONUS, pair);
}

export function truBonus(total, itemId) {
    const stat = BONUS_STATS.get(itemId);
    return stat ? tierBonus(total, TRU_TIERS, TRU_BONUS, [stat]) : {};
}

// RP cost of one craft. extras are the items added beyond the recipe's own
// materials: they cost their difficulty, or their level when making medicine.
export function craftRpCost({ recipeLevel, skillLevel, learned = true, madeBefore = true, medicine = false, extras = [] }) {
    const skill = Math.max(1, skillLevel);
    const factor = 2 + (learned ? 0 : 1) + (madeBefore ? 0 : 1);
    let cost = 2 * recipeLevel;
    if (skill < recipeLevel) cost += (recipeLevel - skill) * factor * recipeLevel;
    if (recipeLevel >= 80 && !learned) cost += 400 * recipeLevel - 29000;
    extras.forEach(({ difficulty, level = 1 }) => {
        if (medicine) {
            cost += level;
            return;
        }
        cost += difficulty;
        if (difficulty > skill) cost += (difficulty - skill) * factor * recipeLevel;
    });
    return Math.min(99999, Math.max(10, cost));
}

// Results the game levels like medicine rather than like a dish
const MEDICINE_LIKE = ['Cheese', 'Yogurt', 'Mayonnaise'];

export function isMedicineLike(recipe) {
    return recipe.skill === 'Chemistry' || MEDICINE_LIKE.includes(recipe.name);
}

// Level (1-10) of a cooked or mixed item. Each ingredient is
// { level, extra, itemId }. A dish averages everything that went in; medicine
// divides by the recipe's own materials, so each edible extra raises it.
export function dishLevel(ingredients, recipe) {
    if (ingredients.length === 0) return 1;
    let average;
    if (isMedicineLike(recipe)) {
        const counted = ingredients.filter(({ extra, itemId }) => !extra || isEdible(itemId));
        const total = counted.reduce((sum, { level, extra }) => sum + level - 1 + (extra ? 1 : 0), 0);
        average = Math.ceil(total / Math.max(1, recipe.materials.length));
    } else {
        average = Math.floor(ingredients.reduce((sum, { level }) => sum + level - 1, 0) / ingredients.length);
    }
    return Math.min(10, average + 1);
}

// Any inedible ingredient makes a dish use Failed Dish's effects instead
export function isSpoiled(ingredients, recipe) {
    return !isMedicineLike(recipe) && ingredients.some(({ itemId }) => !isEdible(itemId));
}

export function scaleUseStats(useStats, level, itemId) {
    const multiplier = 4096 + (LEVEL_STEPS.get(itemId) ?? 512) * (level - 1);
    return Object.fromEntries(Object.entries(useStats || {}).map(([stat, value]) =>
        [stat, Number.isFinite(value) ? Math.floor(value * multiplier / 4096) : value]));
}

// Items used as elemental stones (change the weapon's element) and the
// cores that grant non-elemental resistance when all four are present.
export const ELEMENTAL_STONES = ['Fire Stone', 'Water Stone', 'Earth Stone', 'Wind Stone'];
export const ELEMENTS = ['Fire', 'Water', 'Earth', 'Wind', 'Light', 'Dark', 'Love'];
export const CORE_ITEMS = ['Green Core', 'Blue Core', 'Red Core', 'Yellow Core'];

// Count how many distinct core types are among the given materials.
export function detectCores(materials) {
    const present = new Set((materials || []).filter(m => CORE_ITEMS.includes(m)));
    return {
        count: present.size,
        allFour: present.size === 4
    };
}
