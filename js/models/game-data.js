// Turns the compressed dump in data/data.json into recipe and item objects.
import { EQUIPMENT_CATEGORIES, categoryName, sheetProduces, fixText, materialName as cleanMaterialName, ingredientGroups } from './item-data.js';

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

export function processData(rawData) {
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
