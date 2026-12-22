// Upgrade Planner section: up to 9 upgrade materials, the RP cost of each step
// and the resulting stats
import { equipmentStats, bonusText } from '../models/equipment.js';
import { MAX_UPGRADES } from '../models/upgrade.js';
import { formatStat } from '../utils/stat-info.js';
import { EQUIPMENT_CATEGORIES } from '../models/item-data.js';
import { getPlannerMaxRp, getSkillLevel } from './planner.js';
import { renderStatSection, appendStatNote } from './stat-grid.js';

export function createUpgradePlanner({ gameData, recipeById, recipeByName }, picker) {
    const container = document.getElementById('upgrade-planner-container');
    const equipmentNames = new Set(Object.values(EQUIPMENT_CATEGORIES));
    // Anything with an upgrade effect or difficulty that is not itself equipment
    const materials = gameData.recipes
        .filter(recipe => (recipe.upgradeStats || recipe.difficulty) && !equipmentNames.has(recipe.subtype))
        .map(recipe => recipe.name)
        .sort();
    let shownItem = null;
    let details = null;
    let body = null;
    let changed = () => {};

    function update() {
        changed();
        render();
    }

    function upgradeRow(item, step, index) {
        const row = document.createElement('div');
        row.className = 'craft-material-row upgrade-row';

        const name = document.createElement('span');
        name.textContent = `${index + 1}. ${step.name}`;
        row.appendChild(name);

        const level = document.createElement('input');
        level.type = 'number';
        level.min = 1;
        level.max = 10;
        level.value = step.level;
        level.setAttribute('aria-label', `Upgrade ${index + 1} ${step.name} level`);
        level.addEventListener('change', () => {
            item.setUpgradeLevel(index, parseInt(level.value, 10));
            update();
        });
        row.appendChild(level);

        const cost = document.createElement('small');
        cost.textContent = `${step.cost} RP → Lv.${step.levelAfter}`;
        row.appendChild(cost);

        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'link-btn';
        remove.textContent = '✕';
        remove.setAttribute('aria-label', `Remove upgrade ${index + 1}`);
        remove.addEventListener('click', () => {
            item.removeUpgrade(index);
            update();
        });
        row.appendChild(remove);
        return row;
    }

    function render() {
        const item = shownItem;
        const recipe = item.baseRecipe;
        const stats = equipmentStats(item, {
            recipeByName, recipeById, skillLevel: getSkillLevel(recipe.skill)
        });
        body.replaceChildren();

        const hint = document.createElement('p');
        hint.className = 'planner-hint';
        hint.textContent = `Costs and totals use ${recipe.skill} ${stats.skill} (set it in the Crafting Planner or Planner tab).`;
        body.appendChild(hint);

        const list = document.createElement('div');
        list.className = 'craft-material-list';
        stats.upgrades.forEach((step, i) => list.appendChild(upgradeRow(item, step, i)));
        body.appendChild(list);

        if (stats.upgrades.length < MAX_UPGRADES) {
            const add = document.createElement('button');
            add.type = 'button';
            add.className = 'chip chip-add';
            add.textContent = '+ Upgrade material';
            add.addEventListener('click', () => picker.open('Add an upgrade material', materials, name => {
                item.addUpgrade(name);
                update();
            }));
            body.appendChild(add);
        }

        if (stats.upgrades.length === 0) return;

        const results = document.createElement('div');
        results.className = 'upgrade-results';
        renderStatSection(results, `Stats at Lv.${stats.upgrades.at(-1).levelAfter}`, stats.total, 'stat-total');
        const notes = document.createElement('div');
        notes.className = 'stats-grid';
        const spent = stats.upgrades.reduce((sum, step) => sum + step.cost, 0);
        appendStatNote(notes, `${spent} RP for all upgrades. TLU ${stats.tlu}, total rarity ${stats.tru}.`);
        const bonuses = bonusText(stats.levelBonus);
        if (bonuses) appendStatNote(notes, `Total level bonus: ${bonuses}`);
        if (bonusText(stats.rarityBonus)) appendStatNote(notes, `Total rarity bonus: ${bonusText(stats.rarityBonus)}`);
        const maxRp = getPlannerMaxRp();
        if (maxRp !== null && stats.upgrades.some(step => step.cost > maxRp)) {
            appendStatNote(notes, `Some steps cost more than your max RP of ${maxRp}.`);
        }
        const negative = Object.entries(stats.upgradeEffects).filter(([, value]) => value < 0);
        if (negative.length > 0) {
            appendStatNote(notes, `Upgrades lower: ${negative.map(([stat, value]) => `${stat} ${formatStat(stat, value)}`).join(', ')}`);
        }
        results.appendChild(notes);
        body.appendChild(results);
    }

    // Shows the section for an item; onChange runs after each edit
    return function showUpgradePlanner(item, isEquipment, onChange) {
        shownItem = item;
        changed = onChange;
        container.hidden = !isEquipment;
        container.replaceChildren();
        if (!isEquipment) return;

        details = document.createElement('details');
        details.className = 'craft-planner upgrade-planner';
        details.open = item.upgrades.length > 0;
        const summary = document.createElement('summary');
        summary.textContent = 'Upgrade Planner';
        details.appendChild(summary);
        body = document.createElement('div');
        body.className = 'craft-planner-body';
        details.appendChild(body);
        container.appendChild(details);
        render();
    };
}
