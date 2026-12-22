// The stats of one piece of equipment, from its materials and what the player
// entered about crafting it. Shared by the detail screen, planner and loadout.
import { CustomItem, sumStats, inheritedStats, materialEntry } from './custom-item.js';
import { combineEffects, upgradeRpCost, upgradeTotals } from './upgrade.js';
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
    let tlu = totalLevelUsed(filled.map(index => item.level(index)), skill);
    let tru = totalRarityUsed(used.map(material => material?.rarity || 0), skill);
    const upgrades = item.upgrades.map(({ name, level }, index) => {
        const material = recipeByName.get(name);
        const gain = upgradeTotals({ materialLevel: level, rarity: material?.rarity || 0, skillLevel: skill });
        tlu += gain.tlu;
        tru += gain.tru;
        return {
            name,
            level,
            levelAfter: index + 2,
            cost: upgradeRpCost({
                upgradesDone: index, materialLevel: level,
                difficulty: material?.difficulty || 0, skillLevel: skill
            })
        };
    });
    const effects = combineEffects(inherited.materials,
        item.upgrades.map(({ name }) => materialEntry(name, recipeByName)));
    const upgradeEffects = Object.fromEntries(Object.entries(effects)
        .map(([stat, value]) => [stat, value - (inherited.stats[stat] || 0)])
        .filter(([, value]) => value !== 0));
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
        upgrades,
        upgradeEffects,
        total: sumStats(baseStats, effects, levelBonus, rarityBonus)
    };
}

// The stats a weapon scales on the shield held with it
const HELD_STATS = ['ATK', 'MATK', 'DEF', 'MDEF', 'STR', 'INT', 'VIT'];
const TWO_HANDED = ['Long Sword', 'Spear', 'Hammer', 'Axe', 'Staff'];
const NEEDS_BOTH_HANDS = ['Dual Blade', 'Fist'];
const isScale = name => !!name && name.endsWith(' Scale');

// What a shield gives alongside the equipped weapon: half with a two-handed
// weapon or staff, nothing with dual blades or fists unless it was made or
// upgraded with a dragon scale, and then half
export function shieldStats(stats, weapon, shield) {
    const subtype = weapon?.baseRecipe.subtype;
    let share = 1;
    if (TWO_HANDED.includes(subtype)) share = 0.5;
    if (NEEDS_BOTH_HANDS.includes(subtype)) {
        const scaled = shield.upgrades.some(upgrade => isScale(upgrade.name)) ||
            shield.slots.some((slot, i) => typeof slot === 'string' && shield.isExtra(i) && isScale(slot));
        share = scaled ? 0.5 : 0;
    }
    return Object.fromEntries(Object.entries(stats).map(([stat, value]) =>
        [stat, HELD_STATS.includes(stat) ? Math.floor(value * share) : value]));
}

// Character and gear together. Gear STR, INT and VIT raise the combat stats too.
export function characterTotals(character, gear) {
    const add = stat => (character[stat.toLowerCase()] || 0) + (gear[stat] || 0);
    const str = add('STR');
    const int = add('INT');
    const vit = add('VIT');
    return {
        HP: character.hp,
        RP: character.rp,
        STR: str,
        INT: int,
        VIT: vit,
        ATK: str + (gear.ATK || 0),
        MATK: int + (gear.MATK || 0),
        DEF: Math.floor(vit / 2) + (gear.DEF || 0),
        MDEF: Math.floor(vit / 2) + (gear.MDEF || 0)
    };
}

export function bonusText(bonus) {
    return Object.entries(bonus).map(([stat, value]) => `+${value} ${stat}`).join(', ');
}
