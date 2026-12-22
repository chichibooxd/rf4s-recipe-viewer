// Helpers shared by the recipe detail screen and the crafting planner
import { CustomItem } from '../models/custom-item.js';
import { getPlannerMaxRp, getSkillLevel } from './planner.js';

export function slotRecipe(slot, recipeByName) {
    return slot instanceof CustomItem ? slot.baseRecipe : recipeByName.get(slot);
}

// Skill level used in formulas; an unset planner skill counts as level 1
export function craftingSkill(recipe) {
    return Math.max(1, getSkillLevel(recipe.skill));
}

// Items added beyond the recipe's own materials, which cost extra RP
export function extraItems(item, isAdded, recipeByName) {
    return item.slots
        .map((slot, i) => (slot != null && i >= item.baseRecipe.materials.length && isAdded(i) ? slotRecipe(slot, recipeByName) : null))
        .filter(Boolean);
}

// skill is the level saved with the item, when it has one
export function rpCostText(recipe, cost, skill = craftingSkill(recipe)) {
    const maxRp = getPlannerMaxRp();
    const limit = cost > maxRp ? `more than your max RP of ${maxRp}, so the craft would fail` : `planner max RP ${maxRp}`;
    return `Crafting costs ${cost} RP (${recipe.skill} ${skill}; ${limit})`;
}
