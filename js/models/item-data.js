// Helpers for interpreting the raw data dump.

// Numeric 'Category' column of the Item Values sheet
const WEAPON_CATEGORIES = {
    15: 'Short Sword', 16: 'Long Sword', 17: 'Spear', 18: 'Hammer', 19: 'Axe',
    24: 'Staff', 25: 'Dual Blade', 26: 'Fist',
    27: 'Tool', 28: 'Tool', 29: 'Tool', 30: 'Tool', 31: 'Tool', 32: 'Tool',
    40: 'Tool', 41: 'Tool', 45: 'Tool'
};
const GEAR_CATEGORIES = { 33: 'Shield', 34: 'Accessory', 35: 'Headgear', 36: 'Shoes', 37: 'Armor' };
export const EQUIPMENT_CATEGORIES = { ...WEAPON_CATEGORIES, ...GEAR_CATEGORIES };
const OTHER_CATEGORIES = {
    0: 'Crop', 1: 'Fruit', 2: 'Flower & Grass', 3: 'Medicine', 4: 'Failed Dish',
    5: 'Dish', 6: 'Dish', 7: 'Dish', 8: 'Dish', 9: 'Dish', 10: 'Dish', 11: 'Dish',
    12: 'Food', 13: 'Dairy & Eggs', 14: 'Seasoning', 46: 'Seeds', 47: 'Farm Supply',
    48: 'Spell', 49: 'Skill', 50: 'Skill', 51: 'Material', 52: 'Fish', 53: 'Junk',
    54: 'Resource', 55: 'Any-of Group', 57: 'Bread'
};
// 'Category' of the placeholder items that stand for "any item of this group"
const GROUP_CATEGORY = 55;

export function categoryName(category) {
    return EQUIPMENT_CATEGORIES[category] || OTHER_CATEGORIES[category] || 'Ingredient';
}

// Which Item Values categories a recipe sheet can produce
export function sheetProduces(sheetName, category) {
    if (sheetName === 'Forge Recipes') return category in WEAPON_CATEGORIES;
    if (sheetName === 'Craft Recipes') return category in GEAR_CATEGORIES;
    return !(category in EQUIPMENT_CATEGORIES);
}

// Some names were UTF-8 decoded as Windows-1252, once or twice
const CP1252 = '\u20AC\u0081\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u008D\u017D\u008F' +
    '\u0090\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u009D\u017E\u0178';

export function fixText(text) {
    let current = text;
    for (;;) {
        const bytes = [];
        for (const char of current) {
            const code = char.charCodeAt(0);
            const high = CP1252.indexOf(char);
            if (high !== -1) bytes.push(0x80 + high);
            else if (code <= 0xFF) bytes.push(code);
            else return current.replace(/\u3000/g, ' ');
        }
        let decoded;
        try {
            decoded = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes));
        } catch (e) {
            return current.replace(/\u3000/g, ' ');
        }
        if (decoded === current) return current.replace(/\u3000/g, ' ');
        current = decoded;
    }
}

// Material spellings in the recipe sheets that differ from the item name
export function materialName(name) {
    const trimmed = name.trim();
    return trimmed === 'Mushroom (1)' ? 'Mushroom' : trimmed;
}

// { 'Minerals': ['Iron', 'Bronze', ...], ... } from the Item Values entries.
// Names that are also real items (Squid, Turnip) are left as plain items.
export function ingredientGroups(entries) {
    const realNames = new Set(entries.filter(e => e.category !== GROUP_CATEGORY).map(e => e.name));
    const groups = {};
    entries.filter(e => e.category === GROUP_CATEGORY && !realNames.has(e.name)).forEach(group => {
        const members = entries
            .filter(e => e.itemType === group.itemType && e.name !== group.name)
            .map(e => e.name);
        if (members.length > 0) groups[group.name] = members;
    });
    return groups;
}

// Does the recipe use all the selected materials (count-aware)? A group
// material such as 'Minerals' can be satisfied by any of its members.
export function usesMaterials(recipeMaterials, selected, groups) {
    const remaining = [...recipeMaterials];
    const unmatched = selected.filter(name => {
        const index = remaining.indexOf(name);
        if (index === -1) return true;
        remaining.splice(index, 1);
        return false;
    });
    return unmatched.every(name => {
        const index = remaining.findIndex(material => groups[material]?.includes(name));
        if (index === -1) return false;
        remaining.splice(index, 1);
        return true;
    });
}
