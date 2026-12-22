import { CustomItem, sumStats, extraItemEffects } from '../models/custom-item.js';
import { totalLevelUsed, totalRarityUsed, tluBonus, truBonus, craftRpCost, detectCores, ELEMENTS } from '../models/craft-calculator.js';
import { attachStatInfo, formatStat, formatBonus } from '../utils/stat-info.js';
import { getPlannerMaxRp, getSkillLevel } from './planner.js';
import { slotRecipe, extraItems } from './recipe-context.js';

// Interactive crafting planner: material levels, extra items, elemental
// stones, cores, Light Ore override → predicted final stats.
export function renderCraftPlanner({ gameData, recipeById, recipeByName, loadoutBuilder }, item, isEquipment, isWeapon) {
    const recipe = item.baseRecipe;
    const container = document.getElementById('craft-planner-container');
    if (!container) return;
    if (!isEquipment) {
        container.hidden = true;
        return;
    }
    container.hidden = false;
    container.replaceChildren();

    const details = document.createElement('details');
    details.className = 'craft-planner';
    const summary = document.createElement('summary');
    summary.textContent = 'Crafting Planner';
    details.appendChild(summary);

    const body = document.createElement('div');
    body.className = 'craft-planner-body';

    // Skill level for the craft
    const skillRow = document.createElement('label');
    skillRow.className = 'craft-field';
    skillRow.appendChild(document.createTextNode(`${recipe.skill} level: `));
    const skillInput = document.createElement('input');
    skillInput.type = 'number';
    skillInput.setAttribute("aria-label", `${recipe.skill} crafting level`);
    skillInput.min = 1;
    skillInput.max = 999;
    skillInput.value = getSkillLevel(recipe.skill) || 1;
    skillRow.appendChild(skillInput);
    body.appendChild(skillRow);

    // Material rows: name + level (1-10) + "Extra" checkbox (max 3)
    const materialList = document.createElement('div');
    materialList.className = 'craft-material-list';
    const slotControls = [];
    for (let i = 0; i < 6; i++) {
        const slotValue = item.slots[i];
        if (slotValue == null) continue;
        const slotName = slotValue instanceof CustomItem ? slotValue.baseRecipe.name : slotValue;

        const row = document.createElement('div');
        row.className = 'craft-material-row';
        const nameSpan = document.createElement('span');
        nameSpan.textContent = slotName;
        const levelInput = document.createElement('input');
        levelInput.type = 'number';
        levelInput.min = 1;
        levelInput.max = 10;
        levelInput.value = 1;
        levelInput.setAttribute('aria-label', `${slotName} level`);
        const extraLabel = document.createElement('label');
        const extraCheckbox = document.createElement('input');
        extraCheckbox.type = 'checkbox';
        extraCheckbox.checked = item.inherited[i];
        extraCheckbox.setAttribute('aria-label', `Use ${slotName} as extra item`);
        extraLabel.appendChild(extraCheckbox);
        extraLabel.appendChild(document.createTextNode(' Extra'));
        row.appendChild(nameSpan);
        row.appendChild(levelInput);
        row.appendChild(extraLabel);
        materialList.appendChild(row);
        slotControls.push({ slotIndex: i, levelInput, extraCheckbox });
    }
    body.appendChild(materialList);

    // Elemental stone
    const elementRow = document.createElement('label');
    elementRow.className = 'craft-field';
    elementRow.appendChild(document.createTextNode('Element (stone): '));
    const elementSelect = document.createElement('select');
    elementSelect.setAttribute('aria-label', 'Element stone');
    ['None', ...ELEMENTS].forEach(element => {
        const optionElement = document.createElement('option');
        optionElement.value = element;
        optionElement.textContent = element;
        elementSelect.appendChild(optionElement);
    });
    elementSelect.value = recipe.element || 'None';
    elementRow.appendChild(elementSelect);
    body.appendChild(elementRow);

    // Light Ore + override
    const lightOreRow = document.createElement('label');
    lightOreRow.className = 'craft-field';
    const lightOreCheckbox = document.createElement('input');
    lightOreCheckbox.type = 'checkbox';
    lightOreCheckbox.setAttribute('aria-label', 'Light Ore');
    lightOreRow.appendChild(lightOreCheckbox);
    lightOreRow.appendChild(document.createTextNode(' Light Ore (cross-category override)'));
    body.appendChild(lightOreRow);

    const overrideRow = document.createElement('label');
    overrideRow.className = 'craft-field';
    overrideRow.appendChild(document.createTextNode('Override base stats with: '));
    const overrideSelect = document.createElement('select');
    overrideSelect.setAttribute('aria-label', 'Override base stats');
    body.appendChild(overrideRow);
    overrideRow.appendChild(overrideSelect);

    function populateOverrideOptions() {
        overrideSelect.replaceChildren();
        const noneOption = document.createElement('option');
        noneOption.value = '';
        noneOption.textContent = 'None (recipe base stats)';
        overrideSelect.appendChild(noneOption);

        const useLightOre = lightOreCheckbox.checked && isWeapon;
        const candidates = gameData.recipes.filter(candidate =>
            candidate.id !== recipe.id &&
            (useLightOre
                ? loadoutBuilder.weaponSubtypes.includes(candidate.subtype)
                : candidate.subtype === recipe.subtype) &&
            candidate.baseStats && Object.keys(candidate.baseStats).length > 0);

        candidates.sort((a, b) => a.level - b.level);
        candidates.forEach(candidate => {
            const optionElement = document.createElement('option');
            optionElement.value = candidate.id;
            optionElement.textContent = `${candidate.name} (${candidate.subtype})`;
            overrideSelect.appendChild(optionElement);
        });
    }
    populateOverrideOptions();

    // Both raise the RP cost when unticked
    function addCheckbox(text) {
        const row = document.createElement('label');
        row.className = 'craft-field';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = true;
        checkbox.setAttribute('aria-label', text);
        row.appendChild(checkbox);
        row.appendChild(document.createTextNode(` ${text}`));
        body.appendChild(row);
        return checkbox;
    }
    const learnedCheckbox = addCheckbox('Recipe learned');
    const madeCheckbox = addCheckbox('Made this item before');

    // Results
    const resultsGrid = document.createElement('div');
    resultsGrid.className = 'stats-grid craft-planner-results';
    body.appendChild(resultsGrid);
    details.appendChild(body);
    container.appendChild(details);

    const TLU_STAT_NAMES = { atk: 'ATK', matk: 'MATK', def: 'DEF', mdef: 'MDEF' };

    function renderStatBox(statName, statValue) {
        const statBox = document.createElement('div');
        statBox.className = 'stat-box';
        const nameLabel = document.createElement('strong');
        nameLabel.textContent = `${statName}:`;
        statBox.appendChild(nameLabel);
        statBox.appendChild(document.createTextNode(` ${statValue}`));
        attachStatInfo(statBox, statName, 'general');
        resultsGrid.appendChild(statBox);
    }

    function renderResultNote(text) {
        const note = document.createElement('div');
        note.className = 'stat-note';
        note.textContent = text;
        resultsGrid.appendChild(note);
    }

    function recompute() {
        resultsGrid.replaceChildren();

        const skillLevel = parseInt(skillInput.value, 10) || 1;
        const levels = slotControls.map(control => parseInt(control.levelInput.value, 10) || 1);
        const extraFlags = slotControls.map(control => control.extraCheckbox.checked);

        const materials = slotControls.map(control => slotRecipe(item.slots[control.slotIndex], recipeByName));
        const tlu = totalLevelUsed(levels, skillLevel);
        const tru = totalRarityUsed(materials.map(material => material?.rarity || 0), skillLevel);
        const tluBonusStats = tluBonus(tlu, recipe.itemId);
        const truBonusStats = truBonus(tru, recipe.itemId);

        // Inherited effects: checked extras, max 3 in-game
        const extras = item.slots.filter(slot => slot != null)
            .filter((slot, i) => extraFlags[i])
            .slice(0, 3);
        const inheritedEffectValues = extraItemEffects(extras, recipeByName);
        const extraCount = extras.length;

        // Override base stats
        const overrideRecipe = overrideSelect.value ? recipeById.get(overrideSelect.value) : null;
        const baseStats = overrideRecipe ? overrideRecipe.baseStats : recipe.baseStats;
        const overrideElement = overrideRecipe && overrideRecipe.element;

        // Element: elemental stone overrides, otherwise the item's element
        const element = elementSelect.value === 'None'
            ? (overrideElement || recipe.element || null)
            : elementSelect.value;

        // Cores among the materials
        const coreDetection = detectCores(slotControls.map((control, i) =>
            item.slots[i] instanceof CustomItem ? item.slots[i].baseRecipe.name : item.slots[i]));

        const totalStats = sumStats(baseStats, inheritedEffectValues, tluBonusStats, truBonusStats);

        const renderBonus = (label, stats) => Object.entries(stats).forEach(([statName, statValue]) =>
            renderStatBox(`${label} ${TLU_STAT_NAMES[statName] || statName}`, `+${statValue}`));
        renderStatBox('TLU', tlu);
        renderBonus('TLU', tluBonusStats);
        renderStatBox('Total rarity', tru);
        renderBonus('Rarity', truBonusStats);
        if (extraCount > 0) {
            Object.entries(inheritedEffectValues).forEach(([statName, statValue]) => renderStatBox(`Extra ${statName}`, formatBonus(statName, statValue)));
        }
        renderStatBox('Total Stats', Object.entries(totalStats)
            .map(([statName, statValue]) => `${TLU_STAT_NAMES[statName] || statName} ${formatStat(statName, statValue)}`).join(', ') || '—');

        if (overrideRecipe) {
            renderResultNote(`In game, this override needs ${overrideRecipe.name} added as an ingredient.`);
        }
        if (element) renderResultNote(`Element: ${element}${elementSelect.value !== 'None' ? ' (elemental stone)' : ''}`);
        if (coreDetection.count > 0) {
            renderResultNote(coreDetection.allFour
                ? 'All 4 cores present — +10% resistance to non-elemental damage.'
                : `${coreDetection.count}/4 cores present — all four grant +10% non-elemental resistance.`);
        }
        if (skillLevel < 50) {
            renderResultNote(`Below skill 50, total rarity is halved and TLU is ${skillLevel < 30 ? 'quartered' : 'halved'}.`);
        }
        const checkedExtras = extraFlags.filter(Boolean).length;
        if (checkedExtras > 3) {
            renderResultNote('In-game only 3 extra items impart their effects — extra slots beyond 3 are not counted.');
        }
        if (getPlannerMaxRp() !== null) {
            const cost = craftRpCost({
                recipeLevel: recipe.level,
                skillLevel,
                learned: learnedCheckbox.checked,
                madeBefore: madeCheckbox.checked,
                extras: extraItems(item, i => slotControls.some(control => control.slotIndex === i && control.extraCheckbox.checked), recipeByName)
            });
            const maxRp = getPlannerMaxRp();
            renderResultNote(`Crafting costs ${cost} RP at ${recipe.skill} ${skillLevel} (planner max RP ${maxRp}${cost > maxRp ? ' — too little, the craft would fail' : ''}).`);
        }
    }

    const allInputs = [skillInput, elementSelect, lightOreCheckbox, overrideSelect, learnedCheckbox, madeCheckbox,
        ...slotControls.flatMap(control => [control.levelInput, control.extraCheckbox])];
    allInputs.forEach(input => {
        input.addEventListener('change', () => {
            if (input === lightOreCheckbox) populateOverrideOptions();
            recompute();
        });
    });

    recompute();
}
