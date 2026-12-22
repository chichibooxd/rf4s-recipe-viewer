import { LoadoutBuilder } from './loadout-builder.js';
import { CustomItem, sumStats, inheritedStats, extraItemEffects } from '../models/custom-item.js';
import { attachStatInfo, formatStat, formatBonus } from '../utils/stat-info.js';
import { EQUIPMENT_CATEGORIES, categoryName, sheetProduces, fixText, materialName as cleanMaterialName, ingredientGroups, usesMaterials } from '../models/item-data.js';
import { initPlanner, getPlannerMaxRp, getSkillLevel } from './planner.js';
import { totalLevelUsed, totalRarityUsed, tluBonus, truBonus, craftRpCost, dishLevel, scaleUseStats, detectCores, ELEMENTS } from '../models/craft-calculator.js';

// Base effects of usable items (dishes, medicine) from the Item Use Values sheet
const USE_COLS = [
    'HP', 'RP', 'HP %', 'RP %', 'HP Max', 'RP Max', 'STR', 'INT', 'VIT',
    'HP Max%', 'RP Max%', 'STR %', 'INT %', 'VIT %', 'Crit%',
    'Knock Res%', 'Crit Res%', 'Psn Res%', 'Seal Res%', 'Par Res%', 'Slp Res%', 'Ftg Res%', 'Sick Res%', 'Fnt Res%',
    'Psn Atk%', 'Seal Atk%', 'Par Atk%', 'Slp Atk%', 'Ftg Atk%', 'Sick Atk%', 'Fnt Atk%',
    'Fire Res%', 'Water Res%', 'Earth Res%', 'Wind Res%', 'Light Res%', 'Dark Res%', 'Love Res%',
    'Perm HP', 'Perm STR', 'Perm INT', 'Perm VIT'
];

// Hidden cooking effects of ingredients from the Upgrade Values sheet
const COOK_COLS = [
    'HP cook', 'RP cook', 'HP% cook', 'RP% cook', 'HP max cook', 'RP max cook',
    'STR cook', 'INT cook', 'VIT cook', 'HP max% cook', 'RP max% cook', 'STR% cook', 'INT% cook', 'VIT% cook',
    'Crit% cook', 'Knock Res% cook', 'Crit Res% cook',
    'Poison Res% cook', 'Seal Res% cook', 'Para Res% cook', 'Sleep Res% cook',
    'Fatigue Res% cook', 'Sick Res% cook', 'Faint Res% cook', 'Poison Atk% cook'
];

export async function initRecipeViewer() {
    let gameData = { materials: [], recipes: [], groups: {} };
    let selectedMaterials = [];
    let nameQuery = "";
    let selectedSkill = "All";
    let selectedSubtype = "All";
    let loadoutBuilder = null;
    let inheritanceTarget = null;
    let currentDetailItem = null;
    let pendingDetailItem = null;
    let recipeById = new Map();
    let recipeByName = new Map();
    let currentRoute = null;
    let previousRoute = null;
    let navigatedSinceLoad = false;

    const inputGrid = document.getElementById('input-grid');
    const recipeList = document.getElementById('recipe-list');
    const detailGrid = document.getElementById('detail-grid');
    const detailTitle = document.getElementById('detail-title');
    const backBtn = document.getElementById('back-btn');
    const resetBtn = document.getElementById('reset-btn');
    const nameSearch = document.getElementById('name-search');
    const picker = document.getElementById('picker');
    const pickerSearch = document.getElementById('picker-search');
    const pickerList = document.getElementById('picker-list');
    const equipBtn = document.getElementById('equip-btn');
    const skillFilter = document.getElementById('skill-filter');
    const subtypeFilter = document.getElementById('subtype-filter');
    const statsContainer = document.getElementById('stats-container');
    const resultsStatus = document.getElementById('results-status');
    const pickBanner = document.getElementById('pick-banner');
    const pickBannerText = document.getElementById('pick-banner-text');

    try {
        const res = await fetch('data/data.json');
        if (!res.ok) throw new Error("Network response was not ok");
        const rawData = await res.json();
        
        gameData = processData(rawData);
        recipeById = new Map(gameData.recipes.map(r => [r.id, r]));
        recipeByName = new Map(gameData.recipes.map(r => [r.name, r]));

        initPlanner(rawData);

        loadoutBuilder = new LoadoutBuilder(gameData,
            (slotName) => {
                // Empty slot clicked: navigate to search, filter by subtype
                setPickMode(null);
                clearNameSearch();
                if (slotName === 'Weapon') {
                    skillFilter.value = 'Forging';
                    selectedSkill = 'Forging';
                    selectedSubtype = 'All';
                } else {
                    skillFilter.value = 'Crafting';
                    selectedSkill = 'Crafting';
                    selectedSubtype = slotName;
                }
                updateSubtypeDropdown();
                updateMaterialDropdowns();
                filterRecipes();
                navigateTo('#/search');
            },
            (item) => {
                // Filled slot clicked: show recipe details
                openDetail(item);
            },
            (path) => navigateTo(path)
        );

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
        pickerSearch.addEventListener('input', renderPickerList);
        document.getElementById('picker-close-btn').addEventListener('click', closePicker);
        picker.addEventListener('click', (e) => { if (e.target === picker) closePicker(); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePicker(); });
        buildDetailGrid();
        filterRecipes();

        document.getElementById('pick-cancel-btn').addEventListener('click', () => setPickMode(null));
        backBtn.onclick = () => {
            if (navigatedSinceLoad) {
                history.back();
            } else {
                // App was loaded directly on a detail route: nothing to go back to
                navigateTo('#/search', { replace: true });
            }
        };

        resetBtn.onclick = () => {
            setPickMode(null);
            selectedMaterials = [];
            clearNameSearch();
            skillFilter.value = "All";
            selectedSkill = "All";
            selectedSubtype = "All";
            updateSubtypeDropdown();
            updateMaterialDropdowns();
            filterRecipes();
        };

        window.addEventListener('hashchange', renderRoute);
        if (!location.hash) {
            history.replaceState(null, '', '#/search');
        }
        renderRoute();
    } catch (error) {
        console.error("Failed to load database:", error);
        alert("Failed to load recipe database. Please refresh.");
    }

    // --- Routing (single source of truth for screen visibility) ---

    function parseHash() {
        const h = location.hash;
        if (h.startsWith('#/recipe/')) {
            return { screen: 'recipe', id: decodeURIComponent(h.slice('#/recipe/'.length)) };
        }
        if (h === '#/loadout') return { screen: 'loadout' };
        if (h === '#/planner') return { screen: 'planner' };
        return { screen: 'search' };
    }

    function navigateTo(path, { replace = false } = {}) {
        if (location.hash === path) {
            renderRoute();
            return;
        }
        navigatedSinceLoad = true;
        if (replace) {
            history.replaceState(null, '', path);
            renderRoute();
        } else {
            location.hash = path;
        }
    }

    function renderRoute() {
        const route = parseHash();
        previousRoute = currentRoute;
        currentRoute = route;

        closePicker();

        // Pick mode never survives navigation away from the search screen
        if (route.screen !== 'search') {
            setPickMode(null);
        }

        document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));

        if (route.screen === 'recipe') {
            const item = resolveDetailItem(route.id);
            if (!item) {
                navigateTo('#/search', { replace: true });
                return;
            }
            currentDetailItem = item;
            document.getElementById('recipe-screen').classList.add('active');
            showRecipeDetail(item);
        } else if (route.screen === 'loadout') {
            document.getElementById('loadout-screen').classList.add('active');
            loadoutBuilder.refresh();
        } else if (route.screen === 'planner') {
            document.getElementById('planner-screen').classList.add('active');
        } else {
            document.getElementById('search-screen').classList.add('active');
        }

        window.dispatchEvent(new CustomEvent('routechange', { detail: route.screen }));
    }

    // Opens the detail view for the given CustomItem. The item itself is
    // carried through navigation so slot edits (inheritance) survive the
    // pick flow and mutate the original object (e.g. an equipped item).
    function openDetail(item) {
        pendingDetailItem = item;
        navigateTo('#/recipe/' + encodeURIComponent(item.baseRecipe.id));
    }

    function resolveDetailItem(id) {
        const recipe = recipeById.get(id);
        if (!recipe) return null;
        if (pendingDetailItem && pendingDetailItem.baseRecipe.id === id) {
            const item = pendingDetailItem;
            pendingDetailItem = null;
            return item;
        }
        // Same-item back/forward navigation keeps the in-memory instance
        if (currentDetailItem && currentDetailItem.baseRecipe.id === id &&
            previousRoute && previousRoute.screen === 'recipe' && previousRoute.id === id) {
            return currentDetailItem;
        }
        return new CustomItem(recipe);
    }

    // --- Inheritance pick mode ---

    function setPickMode(target) {
        inheritanceTarget = target;
        if (target) {
            pickBannerText.textContent = `Select an item to inherit into material slot ${target.slotIndex + 1}`;
            pickBanner.hidden = false;
        } else {
            pickBanner.hidden = true;
        }
    }

    // --- Data processing ---

    function processData(rawData) {
        const strings = rawData.strings.map(fixText);
        const sheets = rawData.data;
        
        const stringToIndex = {};
        strings.forEach((s, i) => stringToIndex[s] = i);
        
        const recipes = [];
        const materialNames = new Set();
        const baseStatsByItem = {};
        const useEffectsByItem = {};
        // Different items can share a name (Gloves, Venti's Charm), so these
        // hold one entry per row, in sheet order
        const equipmentByItem = {};
        const upgradesByItem = {};
        
        // Parse Equipment List to get stats
        const equipmentSheetId = stringToIndex['Equipment List'];
        
        const statColumns = [
            'ATK', 'MATK', 'DEF', 'MDEF', 'STR', 'INT', 'VIT', 'Diz', 'Crit%', 'Knock%', 'Stun%',
            'Psn Atk%', 'Seal Atk%', 'Par Atk%', 'Slp Atk%', 'Ftg Atk%', 'Sick Atk%', 'Faint Atk%', 'Drain Atk%',
            'Fire Res%', 'Water Res%', 'Earth Res%', 'Wind Res%', 'Light Res%', 'Dark Res%', 'Love Res%',
            'Diz Res%', 'Crt Res%', 'Knock Res%', 'Psn Res%', 'Seal Res%', 'Par Res%', 'Slp Res%', 'Ftg Res%', 'Sick Res%', 'Fnt Res%', 'Drain Res%'
        ];

        if (equipmentSheetId !== undefined && sheets[equipmentSheetId]) {
            const equipmentRows = sheets[equipmentSheetId];
            const equipmentHeaders = equipmentRows[0].map(id => strings[id]);
            const itemColumnIndex = equipmentHeaders.indexOf('Item');
            const statColumnIndices = statColumns.map(col => ({ name: col, index: equipmentHeaders.indexOf(col) })).filter(c => c.index !== -1);
            const attributeColumnIndex = equipmentHeaders.indexOf('Attribute');
            
            for (let i = 1; i < equipmentRows.length; i++) {
                const row = equipmentRows[i];
                if (itemColumnIndex !== -1 && itemColumnIndex < row.length && row[itemColumnIndex] !== 0 && row[itemColumnIndex] !== undefined) {
                    const itemName = strings[row[itemColumnIndex]];
                    const statValues = {};
                    statColumnIndices.forEach(column => {
                        if (column.index < row.length) {
                            const value = row[column.index];
                            if (value !== 0 && value !== undefined && value !== null) {
                                statValues[column.name] = value;
                            }
                        }
                    });
                    const hasStats = Object.keys(statValues).length > 0;
                    if (hasStats) baseStatsByItem[itemName] = statValues;
                    (equipmentByItem[itemName] ||= []).push({
                        baseStats: hasStats ? statValues : null,
                        element: (attributeColumnIndex !== -1 && attributeColumnIndex < row.length && row[attributeColumnIndex])
                            ? strings[row[attributeColumnIndex]] : null
                    });
                }
            }
        }

        // Parse Upgrade Values: per-item upgrade effects (combat stats),
        // hidden cooking effects, and difficulty (used for the RP cost of extra items)
        const upgradeSheetId = stringToIndex['Upgrade Values'];
        if (upgradeSheetId !== undefined && sheets[upgradeSheetId]) {
            const upgradeRows = sheets[upgradeSheetId];
            const readHeaders = rows => rows[0].map(id => strings[id]);
            const headers = readHeaders(upgradeRows);
            const itemColumnIndex = headers.indexOf('Item');
            const statColumnIndices = statColumns.map(col => ({ name: col, index: headers.indexOf(col) })).filter(c => c.index !== -1);
            const cookColumnIndices = COOK_COLS.map(col => ({ name: col, index: headers.indexOf(col) })).filter(c => c.index !== -1);
            const difficultyColumnIndex = headers.indexOf('Diff');
            
            for (let i = 1; i < upgradeRows.length; i++) {
                const row = upgradeRows[i];
                if (itemColumnIndex !== -1 && itemColumnIndex < row.length && row[itemColumnIndex] !== 0 && row[itemColumnIndex] !== undefined) {
                    const itemName = strings[row[itemColumnIndex]];
                    const statValues = {};
                    const cookValues = {};
                    statColumnIndices.forEach(column => {
                        if (column.index < row.length) {
                            const value = row[column.index];
                            if (value !== 0 && value !== undefined && value !== null) {
                                statValues[column.name] = value;
                            }
                        }
                    });
                    cookColumnIndices.forEach(column => {
                        if (column.index < row.length) {
                            const value = row[column.index];
                            if (value !== 0 && value !== undefined && value !== null) {
                                cookValues[column.name] = value;
                            }
                        }
                    });
                    const hasDifficulty = difficultyColumnIndex !== -1 && difficultyColumnIndex < row.length
                        && typeof row[difficultyColumnIndex] === 'number';
                    (upgradesByItem[itemName] ||= []).push({
                        upgradeStats: Object.keys(statValues).length > 0 ? statValues : null,
                        cookStats: Object.keys(cookValues).length > 0 ? cookValues : null,
                        difficulty: hasDifficulty ? row[difficultyColumnIndex] : 0
                    });
                }
            }
        }

        // Parse Item Use Values: base effects of usable items (dishes, medicine)
        const useValuesSheetId = stringToIndex['Item Use Values'];
        if (useValuesSheetId !== undefined && sheets[useValuesSheetId]) {
            const useValuesRows = sheets[useValuesSheetId];
            const useValuesHeaders = useValuesRows[0].map(id => strings[id]);
            const itemColumnIndex = useValuesHeaders.indexOf('Item');
            const useColumnIndices = USE_COLS.map(col => ({ name: col, index: useValuesHeaders.indexOf(col) })).filter(c => c.index !== -1);
            
            for (let i = 1; i < useValuesRows.length; i++) {
                const row = useValuesRows[i];
                if (itemColumnIndex !== -1 && itemColumnIndex < row.length && row[itemColumnIndex] !== 0 && row[itemColumnIndex] !== undefined) {
                    const itemName = strings[row[itemColumnIndex]];
                    const statValues = {};
                    useColumnIndices.forEach(column => {
                        if (column.index < row.length) {
                            const value = row[column.index];
                            if (value !== 0 && value !== undefined && value !== null) {
                                statValues[column.name] = value;
                            }
                        }
                    });
                    if (Object.keys(statValues).length > 0) {
                        useEffectsByItem[itemName] = statValues;
                    }
                }
            }
        }

        // Item Values: the numeric category and type of every item
        const itemEntries = [];
        const entriesByName = {};
        const itemValuesRows = sheets[stringToIndex['Item Values']] || [[]];
        const itemValuesHeaders = itemValuesRows[0].map(id => strings[id]);
        const nameColumn = itemValuesHeaders.indexOf('Item');
        const itemTypeColumn = itemValuesHeaders.indexOf('Item Type');
        const categoryColumn = itemValuesHeaders.indexOf('Category');
        const itemIdColumn = itemValuesHeaders.indexOf('Dec ID');
        const rarityColumn = itemValuesHeaders.indexOf('Rarity');
        for (let i = 1; i < itemValuesRows.length; i++) {
            const row = itemValuesRows[i];
            if (!row[nameColumn]) continue;
            const entry = { name: strings[row[nameColumn]], itemType: row[itemTypeColumn] || 0, category: row[categoryColumn] || 0, itemId: row[itemIdColumn] || 0, rarity: row[rarityColumn] || 0 };
            itemEntries.push(entry);
            (entriesByName[entry.name] ||= []).push(entry);
        }
        const groups = ingredientGroups(itemEntries);

        // Stats of the index-th item with this name
        function statsFor(name, index = 0) {
            const entries = entriesByName[name] || [];
            const upgrade = upgradesByItem[name]?.[index] || upgradesByItem[name]?.[0];
            const equipmentIndex = entries.slice(0, index).filter(e => e.category in EQUIPMENT_CATEGORIES).length;
            const equipment = equipmentByItem[name]?.[equipmentIndex] || equipmentByItem[name]?.[0];
            return {
                baseStats: equipment?.baseStats || null,
                upgradeStats: upgrade?.upgradeStats || null,
                useStats: useEffectsByItem[name] || null,
                cookStats: upgrade?.cookStats || null,
                difficulty: upgrade?.difficulty || 0,
                itemId: entries[index]?.itemId ?? null,
                rarity: entries[index]?.rarity || 0,
                element: equipment?.element || null
            };
        }

        const recipeSheets = ['Craft Recipes', 'Forge Recipes', 'Cook & Chem Recipes'];
        
        recipeSheets.forEach(sheetName => {
            const sheetId = stringToIndex[sheetName];
            if (sheetId === undefined || !sheets[sheetId]) return;
            
            const rows = sheets[sheetId];
            const recipeCounts = {};
            const headers = rows[0].map(id => strings[id]);
            
            const typeColumnIndex = headers.indexOf('Type');
            const recipeColumnIndex = headers.indexOf('Recipe');
            const levelColumnIndex = headers.indexOf('Level');
            const subtypeColumnIndex = headers.indexOf('craftSubClass');
            
            const materialColumnIndices = [];
            for (let i = 1; i <= 6; i++) {
                const columnIndex = headers.indexOf(`Material ${i}`);
                if (columnIndex !== -1) materialColumnIndices.push(columnIndex);
            }
            
            for (let i = 1; i < rows.length; i++) {
                const row = rows[i];
                
                let typeName = typeColumnIndex !== -1 && typeColumnIndex < row.length && row[typeColumnIndex] !== 0 && row[typeColumnIndex] !== undefined ? strings[row[typeColumnIndex]] : "Unknown";
                let recipeName = recipeColumnIndex !== -1 && recipeColumnIndex < row.length && row[recipeColumnIndex] !== 0 && row[recipeColumnIndex] !== undefined ? strings[row[recipeColumnIndex]] : "Unknown";
                let subtypeName = subtypeColumnIndex !== -1 && subtypeColumnIndex < row.length && row[subtypeColumnIndex] !== 0 && row[subtypeColumnIndex] !== undefined ? strings[row[subtypeColumnIndex]] : "Unknown";

                if (!typeName) typeName = "Unknown";
                if (!recipeName || recipeName === "Unknown") continue; // Skip placeholders/empties
                
                let skill = "";
                if (sheetName === 'Craft Recipes') {
                    skill = 'Crafting';
                } else if (sheetName === 'Forge Recipes') {
                    skill = 'Forging';
                } else if (sheetName === 'Cook & Chem Recipes') {
                    if (typeName === 'Chemistry' || subtypeName === 'Medicine') {
                        skill = 'Chemistry';
                    } else {
                        skill = 'Cooking';
                    }
                }

                let level = levelColumnIndex !== -1 && levelColumnIndex < row.length ? row[levelColumnIndex] : 0;
                if (typeof level !== 'number') {
                    level = strings[level] || 0;
                    level = parseInt(level, 10) || 0;
                }
                
                const materials = [];
                materialColumnIndices.forEach(columnIndex => {
                    if (columnIndex < row.length) {
                        const materialValue = row[columnIndex];
                        if (materialValue !== 0 && materialValue !== undefined) {
                            const materialName = cleanMaterialName(strings[materialValue] || '');
                            if (materialName) {
                                materials.push(materialName);
                                materialNames.add(materialName);
                            }
                        }
                    }
                });

                // Which item of this name does this recipe make?
                const entries = entriesByName[recipeName] || [];
                const fitting = entries.map((entry, index) => index).filter(index => sheetProduces(sheetName, entries[index].category));
                const occurrence = recipeCounts[recipeName] || 0;
                recipeCounts[recipeName] = occurrence + 1;
                const entryIndex = fitting[Math.min(occurrence, fitting.length - 1)] ?? 0;
                const equipmentSubtype = EQUIPMENT_CATEGORIES[entries[entryIndex]?.category];
                if (equipmentSubtype) subtypeName = equipmentSubtype;
                else if (subtypeName === 'Unknown' && typeName !== 'Unknown') subtypeName = typeName;

                recipes.push({
                    id: i + '_' + sheetId,
                    skill: skill,
                    type: typeName,
                    subtype: subtypeName,
                    name: recipeName,
                    level: level,
                    materials: materials,
                    ...statsFor(recipeName, entryIndex)
                });
            }
        });
        
        const knownRecipeNames = new Set(recipes.map(r => r.name));

        function addItem(prefix, name, type, subtype) {
            if (knownRecipeNames.has(name)) return;
            knownRecipeNames.add(name);
            recipes.push({
                id: prefix + (stringToIndex[name] || name.replace(/\s+/g, '_')),
                skill: 'Ingredient',
                type: type,
                subtype: subtype,
                name: name,
                level: 0,
                materials: [],
                ...statsFor(name)
            });
        }

        // All other items, then any remaining materials and equipment
        itemEntries.forEach(entry => addItem('item_', entry.name, categoryName(entry.category), categoryName(entry.category)));
        materialNames.forEach(name => addItem('mat_', name, 'Ingredient', 'Ingredient'));
        Object.keys(baseStatsByItem).forEach(name => addItem('eq_', name, 'Equipment', 'Equipment'));

        return {
            materials: Array.from(materialNames).sort(),
            recipes: recipes,
            groups: groups
        };
    }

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
        pickerSearch.value = '';
        renderPickerList();
        picker.hidden = false;
        pickerSearch.focus();
    }

    function closePicker() {
        picker.hidden = true;
    }

    function renderPickerList() {
        const query = pickerSearch.value.trim().toLowerCase();
        const matches = availableMaterials().filter(name => name.toLowerCase().includes(query));
        pickerList.replaceChildren();
        matches.forEach(name => {
            const row = document.createElement('li');
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = name;
            button.addEventListener('click', () => {
                selectedMaterials.push(name);
                closePicker();
                renderMaterialBar();
                filterRecipes();
            });
            row.appendChild(button);
            pickerList.appendChild(row);
        });
    }

    function clearNameSearch() {
        nameQuery = "";
        nameSearch.value = "";
    }

    function buildDetailGrid() {
        for (let i = 0; i < 6; i++) {
            const slotElement = document.createElement('div');
            slotElement.className = 'detail-slot';
            slotElement.textContent = 'Empty';
            detailGrid.appendChild(slotElement);
        }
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

    function textSpan(className, text) {
        const element = document.createElement('span');
        element.className = className;
        element.textContent = text;
        return element;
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

    function chooseRecipe(e) {
        const clickedElement = e.target.closest('.recipe-item');
        if (!clickedElement) return;
        const recipe = recipeById.get(clickedElement.dataset.id);
        if (!recipe) return;

        if (inheritanceTarget) {
            // Inheritance: Add item to target slot
            inheritanceTarget.targetItem.setSlot(inheritanceTarget.slotIndex, new CustomItem(recipe));
            const itemToView = inheritanceTarget.targetItem;
            loadoutBuilder.persist(); // the target may be an equipped item
            setPickMode(null); // clear state
            openDetail(itemToView);
        } else {
            // Normal view
            openDetail(new CustomItem(recipe));
        }
    }

    recipeList.addEventListener('click', chooseRecipe);
    recipeList.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        chooseRecipe(e);
    });

    let equipButtonClickHandler = null;

    function slotRecipe(slot) {
        return slot instanceof CustomItem ? slot.baseRecipe : recipeByName.get(slot);
    }

    // Skill level used in formulas; an unset planner skill counts as level 1
    function craftingSkill(recipe) {
        return Math.max(1, getSkillLevel(recipe.skill));
    }

    // Items added beyond the recipe's own materials, which cost extra RP
    function extraItems(item, isAdded) {
        return item.slots
            .map((slot, i) => (slot != null && i >= item.baseRecipe.materials.length && isAdded(i) ? slotRecipe(slot) : null))
            .filter(Boolean);
    }

    function rpCostText(recipe, cost) {
        const maxRp = getPlannerMaxRp();
        const limit = cost > maxRp ? `more than your max RP of ${maxRp}, so the craft would fail` : `planner max RP ${maxRp}`;
        return `Crafting costs ${cost} RP (${recipe.skill} ${craftingSkill(recipe)}; ${limit})`;
    }

    // Crafting cost for this recipe at the planner's skill level
    function renderCraftCost(item) {
        const recipe = item.baseRecipe;
        if (recipe.skill === 'Ingredient' || getPlannerMaxRp() === null) return;

        const grid = document.createElement('div');
        grid.className = 'stats-grid';
        const cost = craftRpCost({
            recipeLevel: recipe.level,
            skillLevel: craftingSkill(recipe),
            extras: extraItems(item, i => item.inherited[i])
        });
        appendStatNote(grid, rpCostText(recipe, cost));
        statsContainer.appendChild(grid);
    }

    // Interactive crafting planner: material levels, extra items, elemental
    // stones, cores, Light Ore override → predicted final stats.
    function renderCraftPlanner(item, recipe, isEquipment, isWeapon) {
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

            const materials = slotControls.map(control => slotRecipe(item.slots[control.slotIndex]));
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
                    extras: extraItems(item, i => slotControls.some(control => control.slotIndex === i && control.extraCheckbox.checked))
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

    // Render a stat grid section into the stats container
    function renderStatSection(heading, statValues, extraClass = '', context = 'general', container = statsContainer) {
        if (!statValues || Object.keys(statValues).length === 0) return;
        const sectionHeading = document.createElement('h3');
        sectionHeading.textContent = heading;
        container.appendChild(sectionHeading);
        
        const grid = document.createElement('div');
        grid.className = 'stats-grid';
        
        const boxFragment = document.createDocumentFragment();
        for (const [statName, statValue] of Object.entries(statValues)) {
            const statBox = document.createElement('div');
            statBox.className = 'stat-box' + (extraClass ? ' ' + extraClass : '');
            
            const nameLabel = document.createElement('strong');
            nameLabel.textContent = `${statName}:`;
            
            statBox.appendChild(nameLabel);
            statBox.appendChild(document.createTextNode(` ${formatStat(statName, statValue)}`));
            attachStatInfo(statBox, statName, context);
            boxFragment.appendChild(statBox);
        }
        grid.appendChild(boxFragment);
        container.appendChild(grid);
    }

    // Render a full-width note inside a stats grid
    function appendStatNote(grid, text) {
        const note = document.createElement('div');
        note.className = 'stat-note';
        note.textContent = text;
        grid.appendChild(note);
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

        // Only equipment supports inheritance in-game (weapons/armor/accessories);
        // food and medicine cannot have items added to them.
        const isEquipment = !!loadoutBuilder && !!loadoutBuilder.getSlotForSubtype(recipe.subtype);
        const isWeapon = isEquipment && loadoutBuilder.weaponSubtypes.includes(recipe.subtype);
        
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
                    slotElements[i].textContent = `[Inherit] ${slotValue.baseRecipe.name}`;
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
            } else if (isEquipment) {
                slotElements[i].textContent = 'Empty (+ Add Item)';
                slotElements[i].classList.add('empty-fillable');
                slotElements[i].onclick = () => {
                    setPickMode({ targetItem: item, slotIndex: i });
                    navigateTo('#/search', { replace: true });
                };
            } else {
                slotElements[i].textContent = 'Empty';
                slotElements[i].classList.add('unused');
            }
        }
        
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

        renderCraftCost(item);
        renderUsedIn(recipe);
        renderCraftPlanner(item, recipe, isEquipment, isWeapon);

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
    // + the total rarity bonus.
    function renderEquipmentStats(item, recipe) {
        const inheritedContributions = inheritedStats(item, recipeByName);

        const totalRarity = totalRarityUsed(
            item.slots.map(slot => (slot == null ? 0 : slotRecipe(slot)?.rarity || 0)), craftingSkill(recipe));
        const rarityBonus = truBonus(totalRarity, recipe.itemId);
        const bonusText = Object.entries(rarityBonus).map(([stat, value]) => `+${value} ${stat}`).join(', ');

        const totalStatValues = sumStats(recipe.baseStats, inheritedContributions.stats, rarityBonus);
        if (Object.keys(totalStatValues).length > 0 &&
            (Object.keys(inheritedContributions.stats).length > 0 || bonusText)) {
            const totalHeading = document.createElement('h3');
            totalHeading.textContent = 'Total Stats';
            statsContainer.appendChild(totalHeading);
            
            const totalGrid = document.createElement('div');
            totalGrid.className = 'stats-grid';
            
            const totalFragment = document.createDocumentFragment();
            for (const [statName, statValue] of Object.entries(totalStatValues)) {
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
            if (bonusText) {
                appendStatNote(totalGrid, `Includes the total rarity bonus: ${bonusText} (total rarity ${totalRarity})`);
            }
            statsContainer.appendChild(totalGrid);
        }

        renderStatSection('Base Combat Stats', recipe.baseStats, '', 'general');

        if (inheritedContributions.count > 0) {
            renderStatSection('Inheritance Effects', inheritedContributions.stats, '', 'upgrade');
            if (inheritedContributions.count >= 3) {
                const noteGrid = document.createElement('div');
                noteGrid.className = 'stats-grid';
                appendStatNote(noteGrid, 'In-game only 3 extra items impart their effects — further inherited items are not counted.');
                statsContainer.appendChild(noteGrid);
            }
        }

        // What this item contributes when used as a material in another item
        renderStatSection('As Upgrade Material', recipe.upgradeStats, '', 'upgrade');
    }

    // Food/medicine: use effects at the dish level given by the ingredient
    // levels, plus the hidden cooking effects of the ingredients.
    function renderFoodStats(item, recipe) {
        const levelled = document.createElement('div');
        const materials = item.slots.filter(slot => slot != null);

        function renderDishEffects(levels) {
            const level = dishLevel(levels, recipe);
            levelled.replaceChildren();
            renderStatSection(`Dish Effects (Lv.${level})`, scaleUseStats(recipe.useStats, level, recipe.itemId), '', 'general', levelled);
        }

        if (recipe.useStats && recipe.skill !== 'Ingredient' && materials.length > 0) {
            const inputs = materials.map(slot => {
                const name = slot instanceof CustomItem ? slot.baseRecipe.name : slot;
                const row = document.createElement('label');
                row.className = 'craft-material-row';
                row.appendChild(textSpan('', `${name} level`));
                const input = document.createElement('input');
                input.type = 'number';
                input.min = 1;
                input.max = 10;
                input.value = 1;
                input.setAttribute('aria-label', `${name} level`);
                row.appendChild(input);
                return { row, input };
            });
            const levelList = document.createElement('div');
            levelList.className = 'craft-material-list dish-levels';
            inputs.forEach(({ row, input }) => {
                levelList.appendChild(row);
                input.addEventListener('change', () => renderDishEffects(
                    inputs.map(control => Math.min(10, Math.max(1, parseInt(control.input.value, 10) || 1)))));
            });
            statsContainer.appendChild(levelList);
            statsContainer.appendChild(levelled);
            renderDishEffects(materials.map(() => 1));
        } else {
            renderStatSection('Use Effects', recipe.useStats, '', 'general');
        }

        const totalCookEffects = sumStats(...item.slots.map(material => {
            const materialRecipe = recipeByName.get(material);
            return materialRecipe ? materialRecipe.cookStats : null;
        }));
        if (Object.keys(totalCookEffects).length > 0) {
            renderStatSection('Ingredient Cooking Effects', totalCookEffects, '', 'cook');
        }
    }

    return {
        getDetailItem: () => currentDetailItem,
        resetFilters: () => resetBtn.onclick(),
        refreshLoadout: () => loadoutBuilder.refresh(),
        isPickMode: () => !!inheritanceTarget,
        cancelPickMode: () => setPickMode(null)
    };
}
