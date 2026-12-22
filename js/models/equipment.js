// The stats of one piece of equipment, from its materials and what the player
// entered about crafting it. Shared by the detail screen, planner and loadout.
import { CustomItem, sumStats, inheritedStats } from './custom-item.js';
import { totalLevelUsed, totalRarityUsed, tluBonus, truBonus } from './craft-calculator.js';

export function equipmentStats(item, { recipeByName, recipeById, skillLevel }) {
    const recipe = item.baseRecipe;
    const { craft } = item;
    const skill = Math.max(1, craft.skill ?? skillLevel);
    const filled = item.slots.map((slot, index) => index).filter(index => item.slots[index] != null);
    const used = filled.map(index => {
        const slot = item.slots[index];
        return slot instanceof CustomItem ? slot.baseRecipe : recipeByName.get(slot);
    });

    const inherited = inheritedStats(item, recipeByName);
    const tlu = totalLevelUsed(filled.map(index => item.level(index)), skill);
    const tru = totalRarityUsed(used.map(material => material?.rarity || 0), skill);
    const levelBonus = tluBonus(tlu, recipe.itemId);
    const rarityBonus = truBonus(tru, recipe.itemId);

    const override = craft.override ? recipeById.get(craft.override) || null : null;
    const baseStats = override ? override.baseStats : recipe.baseStats;
    const stone = craft.element && craft.element !== 'None' ? craft.element : null;

    return {
        skill,
        baseStats,
        override,
        element: stone || override?.element || recipe.element || null,
        stone,
        inherited: inherited.stats,
        extraCount: inherited.count,
        tlu,
        tru,
        levelBonus,
        rarityBonus,
        total: sumStats(baseStats, inherited.stats, levelBonus, rarityBonus)
    };
}

export function bonusText(bonus) {
    return Object.entries(bonus).map(([stat, value]) => `+${value} ${stat}`).join(', ');
}
