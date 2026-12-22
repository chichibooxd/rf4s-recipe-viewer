// Search screen: name, skill, subtype and material filters, and the result list
import { usesMaterials } from '../models/item-data.js';
import { textSpan } from './stat-grid.js';

export function createSearch(gameData, onChoose, picker) {
    let selectedMaterials = [];
    let nameQuery = "";
    let selectedSkill = "All";
    let selectedSubtype = "All";

    const inputGrid = document.getElementById('input-grid');
    const recipeList = document.getElementById('recipe-list');
    const nameSearch = document.getElementById('name-search');
    const skillFilter = document.getElementById('skill-filter');
    const subtypeFilter = document.getElementById('subtype-filter');
    const resultsStatus = document.getElementById('results-status');

    function updateSubtypeDropdown() {
        let availableSubtypes = new Set();

        if (selectedSkill === "All") {
            gameData.recipes.forEach(recipe => availableSubtypes.add(recipe.subtype));
        } else {
            gameData.recipes.forEach(recipe => {
                if (recipe.skill === selectedSkill) {
                    availableSubtypes.add(recipe.subtype);
                }
            });
        }

        // Remove Unknown if present
        availableSubtypes.delete("Unknown");

        const subtypeOptions = Array.from(availableSubtypes).sort();

        // Securely replace children
        subtypeFilter.replaceChildren();
        const allOption = document.createElement('option');
        allOption.value = "All";
        allOption.textContent = "All Subtypes";
        subtypeFilter.appendChild(allOption);

        const optionFragment = document.createDocumentFragment();
        subtypeOptions.forEach(sub => {
            const optionElement = document.createElement('option');
            optionElement.value = sub;
            optionElement.textContent = sub;
            optionFragment.appendChild(optionElement);
        });

        subtypeFilter.appendChild(optionFragment);
        subtypeFilter.value = selectedSubtype;
    }

    // Materials usable under the current skill / subtype filters
    function availableMaterials() {
        const available = new Set();
        gameData.recipes.forEach(recipe => {
            const skillMatch = selectedSkill === "All" || recipe.skill === selectedSkill;
            const subtypeMatch = selectedSubtype === "All" || recipe.subtype === selectedSubtype;
            if (skillMatch && subtypeMatch) {
                recipe.materials.forEach(material => {
                    available.add(material);
                    (gameData.groups[material] || []).forEach(member => available.add(member));
                });
            }
        });
        return [...available].sort();
    }

    // Drop selections the current filters no longer offer
    function updateMaterialDropdowns() {
        const available = new Set(availableMaterials());
        selectedMaterials = selectedMaterials.filter(name => available.has(name));
        renderMaterialBar();
    }

    function renderMaterialBar() {
        inputGrid.replaceChildren();
        selectedMaterials.forEach((name, i) => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'chip chip-selected';
            chip.textContent = `${name} ✕`;
            chip.setAttribute('aria-label', `Remove ${name}`);
            chip.addEventListener('click', () => {
                selectedMaterials.splice(i, 1);
                renderMaterialBar();
                filterRecipes();
            });
            inputGrid.appendChild(chip);
        });
        if (selectedMaterials.length < 6) {
            const addButton = document.createElement('button');
            addButton.type = 'button';
            addButton.className = 'chip chip-add';
            addButton.textContent = '+ Material';
            addButton.addEventListener('click', openPicker);
            inputGrid.appendChild(addButton);
        }
    }

    function openPicker() {
        picker.open('Add a material', availableMaterials(), name => {
            selectedMaterials.push(name);
            renderMaterialBar();
            filterRecipes();
        });
    }

    function clearNameSearch() {
        nameQuery = "";
        nameSearch.value = "";
    }

    function filterRecipes() {
        recipeList.replaceChildren();

        const noFilters = !nameQuery && selectedMaterials.length === 0 && selectedSkill === "All" && selectedSubtype === "All";
        if (noFilters) {
            resultsStatus.textContent = 'Type a name, or pick a skill, subtype or material to search.';
            resultsStatus.hidden = false;
            return;
        }

        const matchingRecipes = gameData.recipes.filter(recipe => {
            if (selectedSkill !== "All" && recipe.skill !== selectedSkill) return false;
            if (selectedSubtype !== "All" && recipe.subtype !== selectedSubtype) return false;
            if (nameQuery && !recipe.name.toLowerCase().includes(nameQuery)) return false;
            return selectedMaterials.length === 0 || usesMaterials(recipe.materials, selectedMaterials, gameData.groups);
        });

        // Names starting with the query first, then craftable before plain items
        const rank = recipe => (nameQuery && recipe.name.toLowerCase().startsWith(nameQuery) ? 0 : 2)
            + (recipe.skill === 'Ingredient' ? 1 : 0);
        matchingRecipes.sort((a, b) => rank(a) - rank(b) || a.level - b.level);

        resultsStatus.textContent = matchingRecipes.length === 0
            ? 'No recipes match your filters'
            : `${matchingRecipes.length} result${matchingRecipes.length === 1 ? '' : 's'}`;
        resultsStatus.hidden = false;

        const resultFragment = document.createDocumentFragment();
        matchingRecipes.forEach(recipe => resultFragment.appendChild(recipeRow(recipe)));
        recipeList.appendChild(resultFragment);
    }

    function recipeRow(recipe) {
        const row = document.createElement('li');
        row.className = 'recipe-item';
        row.dataset.id = recipe.id;
        row.dataset.name = recipe.name;
        row.dataset.skill = recipe.skill;
        row.tabIndex = 0;
        row.setAttribute('role', 'button');

        const type = recipe.subtype !== 'Unknown' ? recipe.subtype : recipe.skill;
        row.appendChild(textSpan('recipe-name', recipe.name));
        row.appendChild(textSpan('recipe-meta', recipe.skill === 'Ingredient' ? type : `${type} Lv.${recipe.level}`));
        if (recipe.materials.length > 0) {
            row.appendChild(textSpan('recipe-materials', recipe.materials.join(', ')));
        }
        return row;
    }

    function applyFilters(skill, subtype) {
        skillFilter.value = skill;
        selectedSkill = skill;
        selectedSubtype = subtype;
        updateSubtypeDropdown();
        updateMaterialDropdowns();
        filterRecipes();
    }

    function reset() {
        selectedMaterials = [];
        clearNameSearch();
        applyFilters('All', 'All');
    }

    // The filters that show what can go in an empty loadout slot
    function showSlot(slotName) {
        clearNameSearch();
        if (slotName === 'Weapon') applyFilters('Forging', 'All');
        else applyFilters('Crafting', slotName);
    }

    function chooseFrom(e) {
        const clickedElement = e.target.closest('.recipe-item');
        if (clickedElement) onChoose(clickedElement.dataset.id);
    }

    // Populate Skill Filter
    const uniqueSkills = [...new Set(gameData.recipes.map(r => r.skill))].sort();
    const skillFragment = document.createDocumentFragment();
    uniqueSkills.forEach(skill => {
        const optionElement = document.createElement('option');
        optionElement.value = skill;
        optionElement.textContent = skill;
        skillFragment.appendChild(optionElement);
    });
    skillFilter.appendChild(skillFragment);

    skillFilter.addEventListener('change', (e) => {
        selectedSkill = e.target.value;
        selectedSubtype = "All"; // Reset subtype when skill changes
        updateSubtypeDropdown();
        updateMaterialDropdowns();
        filterRecipes();
    });

    subtypeFilter.addEventListener('change', (e) => {
        selectedSubtype = e.target.value;
        updateMaterialDropdowns();
        filterRecipes();
    });

    updateSubtypeDropdown();
    renderMaterialBar();
    nameSearch.addEventListener('input', () => {
        nameQuery = nameSearch.value.trim().toLowerCase();
        filterRecipes();
    });
    recipeList.addEventListener('click', chooseFrom);
    recipeList.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        chooseFrom(e);
    });
    filterRecipes();

    return { reset, showSlot };
}
