import { CustomItem } from '../models/custom-item.js';
import { craftRpCost, detectCores, ELEMENTS } from '../models/craft-calculator.js';
import { equipmentStats } from '../models/equipment.js';
import { attachStatInfo, formatStat, formatBonus } from '../utils/stat-info.js';
import { getPlannerMaxRp, getSkillLevel } from './planner.js';
import { extraItems } from './recipe-context.js';

// Interactive crafting planner: material levels, extra items, elemental
// stones, cores, Light Ore override → predicted final stats.
export function renderCraftPlanner({ gameData, recipeById, recipeByName, loadoutBuilder }, item, isEquipment, isWeapon, onChange) {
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
    skillInput.value = item.craft.skill ?? (getSkillLevel(recipe.skill) || 1);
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
        levelInput.value = item.level(i);
        levelInput.setAttribute('aria-label', `${slotName} level`);
        const extraLabel = document.createElement('label');
        const extraCheckbox = document.createElement('input');
        extraCheckbox.type = 'checkbox';
        extraCheckbox.checked = item.isExtra(i);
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
    elementSelect.value = item.craft.element || recipe.element || 'None';
    elementRow.appendChild(elementSelect);
    body.appendChild(elementRow);

    // Light Ore + override
    const lightOreRow = document.createElement('label');
    lightOreRow.className = 'craft-field';
    const lightOreCheckbox = document.createElement('input');
    lightOreCheckbox.type = 'checkbox';
    lightOreCheckbox.setAttribute('aria-label', 'Light Ore');
    lightOreCheckbox.checked = !!item.craft.lightOre;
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
    overrideSelect.value = item.craft.override || '';

    // Both raise the RP cost when unticked
    function addCheckbox(text, checked) {
        const row = document.createElement('label');
        row.className = 'craft-field';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = checked;
        checkbox.setAttribute('aria-label', text);
        row.appendChild(checkbox);
        row.appendChild(document.createTextNode(` ${text}`));
        body.appendChild(row);
        return checkbox;
    }
    const learnedCheckbox = addCheckbox('Recipe learned', item.craft.learned ?? true);
    const madeCheckbox = addCheckbox('Made this item before', item.craft.madeBefore ?? true);

    // Results
    const resultsGrid = document.createElement('div');
    resultsGrid.className = 'stats-grid craft-planner-results';
    body.appendChild(resultsGrid);
    details.appendChild(body);
    container.appendChild(details);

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

        const stats = equipmentStats(item, {
            recipeByName, recipeById, skillLevel: parseInt(skillInput.value, 10) || 1
        });
        const extraFlags = slotControls.map(control => control.extraCheckbox.checked);

        // Cores among the materials
        const coreDetection = detectCores(item.slots.map(slot =>
            (slot instanceof CustomItem ? slot.baseRecipe.name : slot)));

        const renderBonus = (label, bonus) => Object.entries(bonus).forEach(([statName, statValue]) =>
            renderStatBox(`${label} ${statName}`, `+${statValue}`));
        renderStatBox('TLU', stats.tlu);
        renderBonus('TLU', stats.levelBonus);
        renderStatBox('Total rarity', stats.tru);
        renderBonus('Rarity', stats.rarityBonus);
        if (stats.extraCount > 0) {
            Object.entries(stats.inherited).forEach(([statName, statValue]) => renderStatBox(`Extra ${statName}`, formatBonus(statName, statValue)));
        }
        renderStatBox('Total Stats', Object.entries(stats.total)
            .map(([statName, statValue]) => `${statName} ${formatStat(statName, statValue)}`).join(', ') || '—');

        if (stats.override) {
            renderResultNote(`In game, this override needs ${stats.override.name} added as an ingredient.`);
        }
        if (stats.element) renderResultNote(`Element: ${stats.element}${stats.stone ? ' (elemental stone)' : ''}`);
        if (coreDetection.count > 0) {
            renderResultNote(coreDetection.allFour
                ? 'All 4 cores present — +10% resistance to non-elemental damage.'
                : `${coreDetection.count}/4 cores present — all four grant +10% non-elemental resistance.`);
        }
        if (stats.skill < 50) {
            renderResultNote(`Below skill 50, total rarity is halved and TLU is ${stats.skill < 30 ? 'quartered' : 'halved'}.`);
        }
        const checkedExtras = extraFlags.filter(Boolean).length;
        if (checkedExtras > 3) {
            renderResultNote('In-game only 3 extra items impart their effects — extra slots beyond 3 are not counted.');
        }
        if (getPlannerMaxRp() !== null) {
            const cost = craftRpCost({
                recipeLevel: recipe.level,
                skillLevel: stats.skill,
                learned: learnedCheckbox.checked,
                madeBefore: madeCheckbox.checked,
                extras: extraItems(item, i => slotControls.some(control => control.slotIndex === i && control.extraCheckbox.checked), recipeByName)
            });
            const maxRp = getPlannerMaxRp();
            renderResultNote(`Crafting costs ${cost} RP at ${recipe.skill} ${stats.skill} (planner max RP ${maxRp}${cost > maxRp ? ' — too little, the craft would fail' : ''}).`);
        }
    }

    // Each input saves what it changed onto the item
    function watch(input, save) {
        input.addEventListener('change', () => {
            save();
            recompute();
            onChange();
        });
    }
    watch(skillInput, () => { item.craft.skill = Math.max(1, parseInt(skillInput.value, 10) || 1); });
    watch(elementSelect, () => { item.craft.element = elementSelect.value; });
    watch(lightOreCheckbox, () => {
        item.craft.lightOre = lightOreCheckbox.checked;
        populateOverrideOptions();
        overrideSelect.value = '';
        delete item.craft.override;
    });
    watch(overrideSelect, () => { item.craft.override = overrideSelect.value; });
    watch(learnedCheckbox, () => { item.craft.learned = learnedCheckbox.checked; });
    watch(madeCheckbox, () => { item.craft.madeBefore = madeCheckbox.checked; });
    slotControls.forEach(({ slotIndex, levelInput, extraCheckbox }) => {
        watch(levelInput, () => item.setLevel(slotIndex, parseInt(levelInput.value, 10)));
        watch(extraCheckbox, () => item.setExtra(slotIndex, extraCheckbox.checked));
    });

    recompute();
}
