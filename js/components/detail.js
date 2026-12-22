// Recipe detail screen: material slots, stats, RP cost and "used in"
import { CustomItem, sumStats } from '../models/custom-item.js';
import { craftRpCost, dishLevel, scaleUseStats, isMedicineLike, isSpoiled } from '../models/craft-calculator.js';
import { equipmentStats, bonusText } from '../models/equipment.js';
import { usesMaterials } from '../models/item-data.js';
import { formatStat } from '../utils/stat-info.js';
import { getPlannerMaxRp } from './planner.js';
import { slotRecipe, craftingSkill, extraItems, rpCostText } from './recipe-context.js';
import { textSpan, renderStatSection, appendStatNote } from './stat-grid.js';
import { renderCraftPlanner } from './craft-planner.js';

export function createDetail(context, { openDetail, startPick, showUpgradePlanner, showItemSources }) {
    const { gameData, recipeById, recipeByName, loadoutBuilder } = context;
    const detailGrid = document.getElementById('detail-grid');
    const detailTitle = document.getElementById('detail-title');
    const equipBtn = document.getElementById('equip-btn');
    const statsContainer = document.getElementById('stats-container');
    let equipButtonClickHandler = null;

    function buildDetailGrid() {
        for (let i = 0; i < 6; i++) {
            const slotElement = document.createElement('div');
            slotElement.className = 'detail-slot';
            slotElement.textContent = 'Empty';
            detailGrid.appendChild(slotElement);
        }
    }

    // Crafting cost for this recipe at the planner's skill level. levels holds
    // the entered level of each slot, which medicine extras are charged by.
    function renderCraftCost(item, container, levels = []) {
        const recipe = item.baseRecipe;
        if (recipe.skill === 'Ingredient' || getPlannerMaxRp() === null) return;

        const grid = document.createElement('div');
        grid.className = 'stats-grid';
        const extras = [];
        const { craft } = item;
        item.slots.forEach((slot, i) => {
            if (slot == null || i < recipe.materials.length || !item.inherited[i]) return;
            extras.push({ difficulty: slotRecipe(slot, recipeByName)?.difficulty || 0, level: levels[i] || 1 });
        });
        const cost = craftRpCost({
            recipeLevel: recipe.level,
            skillLevel: craft.skill ?? craftingSkill(recipe),
            learned: craft.learned,
            madeBefore: craft.madeBefore,
            medicine: isMedicineLike(recipe),
            extras
        });
        appendStatNote(grid, rpCostText(recipe, cost, craft.skill));
        container.appendChild(grid);
    }

    // Re-render after a slot changed, saving it if the item is equipped
    function slotChanged(item) {
        loadoutBuilder.persist();
        showRecipeDetail(item);
    }

    function addRemoveButton(slotElement, item, index) {
        const removeButton = document.createElement('button');
        removeButton.type = 'button';
        removeButton.className = 'slot-remove';
        removeButton.textContent = '✕';
        removeButton.setAttribute('aria-label', 'Remove inherited item');
        removeButton.addEventListener('click', (e) => {
            e.stopPropagation();
            item.clearSlot(index);
            slotChanged(item);
        });
        slotElement.appendChild(removeButton);
    }

    // Drop-down choosing which item fills a group material
    function addGroupSelect(slotElement, item, index, group) {
        const select = document.createElement('select');
        select.setAttribute('aria-label', `Choose ${group}`);
        [group, ...gameData.groups[group]].forEach(name => {
            const option = document.createElement('option');
            option.value = name;
            option.textContent = name === group ? `Any: ${group}` : name;
            select.appendChild(option);
        });
        select.value = item.slots[index];
        select.addEventListener('change', () => {
            item.chooseMaterial(index, select.value);
            slotChanged(item);
        });
        slotElement.appendChild(select);
    }

    function showRecipeDetail(item) {
        // item is now always a CustomItem when viewing details
        const recipe = item.baseRecipe;
        detailTitle.textContent = recipe.name;

        // Every craft takes extra items; only equipment inherits their stats
        const isEquipment = !!loadoutBuilder && !!loadoutBuilder.getSlotForSubtype(recipe.subtype);
        const isWeapon = isEquipment && loadoutBuilder.weaponSubtypes.includes(recipe.subtype);
        const takesExtras = isEquipment || recipe.skill === 'Cooking' || recipe.skill === 'Chemistry';

        const slotElements = detailGrid.children;
        for (let i = 0; i < 6; i++) {
            const slotValue = item.slots[i];

            // Clear slot
            slotElements[i].textContent = '';
            slotElements[i].className = 'detail-slot'; // reset class
            slotElements[i].onclick = null; // clear previous handlers

            const group = recipe.materials[i];
            if (slotValue && gameData.groups[group] && !item.inherited[i]) {
                slotElements[i].classList.add('filled-base');
                addGroupSelect(slotElements[i], item, i, group);
            } else if (slotValue) {
                if (slotValue instanceof CustomItem) {
                    slotElements[i].textContent = `[${isEquipment ? 'Inherit' : 'Extra'}] ${slotValue.baseRecipe.name}`;
                    slotElements[i].classList.add('filled-nested');
                } else {
                    slotElements[i].textContent = slotValue;
                    slotElements[i].classList.add('filled-base');
                    // Drill down into the material's own recipe if it has one
                    const materialRecipe = recipeByName.get(slotValue);
                    if (materialRecipe) {
                        slotElements[i].classList.add('clickable');
                        slotElements[i].title = 'View material details';
                        slotElements[i].onclick = () => openDetail(new CustomItem(materialRecipe));
                    }
                }
                if (item.inherited[i]) addRemoveButton(slotElements[i], item, i);
            } else if (takesExtras) {
                slotElements[i].textContent = 'Empty (+ Add Item)';
                slotElements[i].classList.add('empty-fillable');
                slotElements[i].onclick = () => startPick(item, i);
            } else {
                slotElements[i].textContent = 'Empty';
                slotElements[i].classList.add('unused');
            }
        }

        renderStats(item, isEquipment);
        // Each planner saves to the item and refreshes the stats above; the
        // upgrade totals also depend on what the Crafting Planner holds
        const changed = () => {
            loadoutBuilder.persist(); // the item may be equipped
            renderStats(item, isEquipment);
        };
        renderCraftPlanner(context, item, isEquipment, isWeapon, () => {
            changed();
            showUpgradePlanner(item, isEquipment, changed);
        });
        showUpgradePlanner(item, isEquipment, changed);
        showItemSources(item.baseRecipe);

        if (loadoutBuilder && isEquipment) {
            equipBtn.style.display = 'inline-block';
            if (equipButtonClickHandler) {
                equipBtn.removeEventListener('click', equipButtonClickHandler);
            }
            equipButtonClickHandler = () => loadoutBuilder.equipItem(item);
            equipBtn.addEventListener('click', equipButtonClickHandler);
        } else {
            equipBtn.style.display = 'none';
        }
    }

    // Everything between the material slots and the Crafting Planner
    function renderStats(item, isEquipment) {
        const recipe = item.baseRecipe;
        statsContainer.replaceChildren();

        const meta = document.createElement('div');
        meta.className = 'detail-meta';
        const isIngredient = recipe.skill === 'Ingredient';
        meta.appendChild(textSpan('tag', isIngredient ? recipe.subtype : recipe.skill));
        if (!isIngredient) meta.appendChild(textSpan('tag', `Lv. ${recipe.level}`));
        if (recipe.element) meta.appendChild(textSpan('tag', `Element: ${recipe.element}`));
        statsContainer.appendChild(meta);

        if (isEquipment) {
            renderEquipmentStats(item, recipe);
        } else {
            renderFoodStats(item, recipe);
        }

        // Food shows its cost with the ingredient levels, which can change it
        if (isEquipment) renderCraftCost(item, statsContainer);
        renderUsedIn(recipe);
    }

    // Recipes that call for this item, directly or through its group
    function renderUsedIn(recipe) {
        const users = gameData.recipes
            .filter(other => usesMaterials(other.materials, [recipe.name], gameData.groups))
            .sort((a, b) => a.level - b.level);
        if (users.length === 0) return;

        const details = document.createElement('details');
        details.className = 'used-in';
        details.open = recipe.skill === 'Ingredient';
        const summary = document.createElement('summary');
        summary.textContent = `Used in ${users.length} recipe${users.length === 1 ? '' : 's'}`;
        details.appendChild(summary);

        const list = document.createElement('div');
        list.className = 'used-in-list';
        users.forEach(user => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'chip';
            button.textContent = user.name;
            button.addEventListener('click', () => openDetail(new CustomItem(user)));
            list.appendChild(button);
        });
        details.appendChild(list);
        statsContainer.appendChild(details);
    }

    // Equipment: base + inherited-only contributions (max 3 extra items in-game)
    // + the total level and total rarity bonuses.
    function renderEquipmentStats(item, recipe) {
        const stats = equipmentStats(item, { recipeByName, recipeById, skillLevel: craftingSkill(recipe) });
        const changed = stats.override || stats.upgrades.length > 0 || Object.keys(stats.inherited).length > 0 ||
            Object.keys(stats.levelBonus).length > 0 || Object.keys(stats.rarityBonus).length > 0;

        if (changed && Object.keys(stats.total).length > 0) {
            const totalHeading = document.createElement('h3');
            totalHeading.textContent = 'Total Stats';
            statsContainer.appendChild(totalHeading);

            const totalGrid = document.createElement('div');
            totalGrid.className = 'stats-grid';

            const totalFragment = document.createDocumentFragment();
            for (const [statName, statValue] of Object.entries(stats.total)) {
                const statBox = document.createElement('div');
                statBox.className = 'stat-box';
                statBox.classList.add('stat-total');

                const nameLabel = document.createElement('strong');
                nameLabel.textContent = `${statName}:`;

                statBox.appendChild(nameLabel);
                statBox.appendChild(document.createTextNode(` ${formatStat(statName, statValue)}`));
                totalFragment.appendChild(statBox);
            }
            totalGrid.appendChild(totalFragment);
            if (stats.override) {
                appendStatNote(totalGrid, `Base stats from ${stats.override.name}.`);
            }
            if (bonusText(stats.levelBonus)) {
                appendStatNote(totalGrid, `Includes the total level bonus: ${bonusText(stats.levelBonus)} (TLU ${stats.tlu})`);
            }
            if (bonusText(stats.rarityBonus)) {
                appendStatNote(totalGrid, `Includes the total rarity bonus: ${bonusText(stats.rarityBonus)} (total rarity ${stats.tru})`);
            }
            statsContainer.appendChild(totalGrid);
        }

        renderStatSection(statsContainer, 'Base Combat Stats', recipe.baseStats, '', 'general');

        if (stats.extraCount > 0) {
            renderStatSection(statsContainer, 'Inheritance Effects', stats.inherited, '', 'upgrade');
            if (stats.extraCount >= 3) {
                const noteGrid = document.createElement('div');
                noteGrid.className = 'stats-grid';
                appendStatNote(noteGrid, 'In-game only 3 extra items impart their effects — further inherited items are not counted.');
                statsContainer.appendChild(noteGrid);
            }
        }

        if (stats.upgrades.length > 0) {
            renderStatSection(statsContainer, 'Upgrade Effects', stats.upgradeEffects, '', 'upgrade');
        }

        // What this item contributes when used as a material in another item
        renderStatSection(statsContainer, 'As Upgrade Material', recipe.upgradeStats, '', 'upgrade');
    }

    // Food/medicine: use effects at the dish level given by the ingredient
    // levels, the RP cost, and the hidden cooking effects of the ingredients.
    function renderFoodStats(item, recipe) {
        const levelled = document.createElement('div');
        const craftable = recipe.skill !== 'Ingredient';
        const used = item.slots
            .map((slot, index) => ({ slot, index }))
            .filter(({ slot }) => slot != null);

        function renderDish() {
            const levels = item.slots.map((slot, index) => item.level(index));
            const ingredients = used.map(({ slot, index }) => ({
                level: levels[index],
                extra: index >= recipe.materials.length,
                itemId: slotRecipe(slot, recipeByName)?.itemId
            }));
            const level = dishLevel(ingredients, recipe);
            const spoiled = isSpoiled(ingredients, recipe);
            const base = spoiled ? recipeByName.get('Failed Dish') : recipe;
            levelled.replaceChildren();
            renderStatSection(levelled, `Dish Effects (Lv.${level})`, scaleUseStats(base.useStats, level, base.itemId), '', 'general');
            if (spoiled) {
                const grid = document.createElement('div');
                grid.className = 'stats-grid';
                appendStatNote(grid, 'An inedible ingredient ruins the dish: it has the effects of a Failed Dish.');
                levelled.appendChild(grid);
            }
            renderCraftCost(item, levelled, levels);
        }

        if (recipe.useStats && craftable && used.length > 0) {
            const levelList = document.createElement('div');
            levelList.className = 'craft-material-list dish-levels';
            used.forEach(({ slot, index }) => {
                const name = slot instanceof CustomItem ? slot.baseRecipe.name : slot;
                const row = document.createElement('label');
                row.className = 'craft-material-row';
                row.appendChild(textSpan('', `${name} level`));
                const input = document.createElement('input');
                input.type = 'number';
                input.min = 1;
                input.max = 10;
                input.value = item.level(index);
                input.setAttribute('aria-label', `${name} level`);
                input.addEventListener('change', () => {
                    item.setLevel(index, parseInt(input.value, 10));
                    renderDish();
                });
                row.appendChild(input);
                levelList.appendChild(row);
            });
            statsContainer.appendChild(levelList);
            statsContainer.appendChild(levelled);
            renderDish();
        } else {
            renderStatSection(statsContainer, 'Use Effects', recipe.useStats, '', 'general');
            renderCraftCost(item, statsContainer);
        }

        const totalCookEffects = sumStats(...item.slots.map(slot =>
            (slot == null ? null : slotRecipe(slot, recipeByName)?.cookStats)));
        if (Object.keys(totalCookEffects).length > 0) {
            renderStatSection(statsContainer, 'Ingredient Cooking Effects', totalCookEffects, '', 'cook');
        }
    }

    buildDetailGrid();
    return showRecipeDetail;
}
