// "Where to get it": an index from item name to what the game data says about
// obtaining it and who wants it
import { fixText } from './item-data.js';

const DROP_SLOTS = [1, 2, 3, 4];
const FISH_SEASONS = ['Spring', 'Spring Rain/Idra 1F', 'Summer', 'Summer Rain',
    'Autumn', 'Autumn Rain', 'Winter', 'Winter Rain'];
// The sheet's columns 'Loc 17' to 'Loc 21' have no names
const FISH_PLACES = ['Sand Pond', 'Idra B2', 'Idra B1', 'Yokmir Waterfall', 'Yokmir Pond',
    'Water Ruins', 'Maya Road', 'Sechs Cave'];
const TASTES = { Loves: 'lovedBy', Likes: 'likedBy', Dislikes: 'dislikedBy' };

export function buildSources(rawData) {
    const strings = rawData.strings.map(fixText);
    const sheetIds = new Map(strings.map((s, i) => [s, i]));

    // Rows of a sheet, with accessors by column name
    function rows(sheetName) {
        const sheet = rawData.data[sheetIds.get(sheetName)];
        if (!sheet) return [];
        const columns = new Map(sheet[0].map((id, i) => [strings[id], i]));
        return sheet.slice(1).map(row => ({
            number: column => Number(row[columns.get(column)]) || 0,
            // Text cells hold an index into strings; 0 and blank mean none
            text: column => {
                const id = row[columns.get(column)];
                return id ? (strings[id] || '').trim() : '';
            }
        }));
    }

    const index = new Map();
    function entry(name) {
        if (!index.has(name)) {
            index.set(name, {
                droppedBy: new Map(), producedBy: new Map(), fishing: null, crop: null,
                buy: 0, sell: 0,
                lovedBy: new Set(), likedBy: new Set(), dislikedBy: new Set(), tamingGiftFor: new Set()
            });
        }
        return index.get(name);
    }

    const presents = rows('Presents');
    // Villagers also have rows in the monster sheet, listing their own gear
    const villagers = new Set(presents.map(row => row.text('Char')));

    presents.forEach(row => {
        const taste = TASTES[row.text('Type')];
        if (!taste) return;
        for (let i = 0; i < 200; i++) {
            const item = row.text(i === 0 ? 'Item' : `Item.${i}`);
            // '#8100' and the like stand for categories that are not decoded
            if (item && !item.startsWith('#')) entry(item)[taste].add(row.text('Char'));
        }
    });

    rows('NPC & Monster Values').forEach(row => {
        const monster = row.text('NPC');
        if (!monster || villagers.has(monster)) return;
        const level = row.number('Base Level');
        const add = (item, list) => {
            if (!item) return;
            const known = entry(item)[list];
            known.set(monster, Math.min(level, known.get(monster) ?? level));
        };
        DROP_SLOTS.forEach(i => add(row.text(`Drop ${i}`), 'droppedBy'));
        add(row.text('Produce'), 'producedBy');
    });

    rows('Monster Gifts').forEach(row => {
        DROP_SLOTS.forEach(i => {
            const item = row.text(`Like ${i}`);
            if (item) entry(item).tamingGiftFor.add(row.text('Monster'));
        });
    });

    rows('Fish Rates NS').forEach(row => {
        const fish = row.text('NPC'); // the fish name column is labelled 'NPC'
        const seasons = FISH_SEASONS.filter(column => row.number(column) > 0);
        const places = FISH_PLACES.filter(column => row.number(column) > 0);
        if (fish) entry(fish).fishing = { seasons, places };
    });

    rows('Crop Values').forEach(row => {
        const stages = [1, 2, 3, 4].map(i => row.number(`Stage ${i} Days`)).filter(days => days > 0);
        const item = row.text('Pickup Item');
        if (!item || stages.length === 0) return; // wild items have no growth stages
        entry(item).crop = {
            seed: row.text('Pickup Seed'),
            days: stages.reduce((a, b) => a + b, 0),
            regrowth: row.number('Regrowth Days'),
            quantity: row.number('Quantity')
        };
    });

    rows('Item Values').forEach(row => {
        const name = row.text('Item');
        const buy = row.number('Buy');
        const sell = row.number('Sell');
        if (!name || (!buy && !sell)) return;
        const item = entry(name);
        item.buy = buy;
        item.sell = sell;
    });

    return index;
}
