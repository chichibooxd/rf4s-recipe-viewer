import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { processData } from './js/models/game-data.js';

const { recipes, materials, groups } = processData(
    JSON.parse(readFileSync(new URL('./data/data.json', import.meta.url), 'utf8')));
const byName = name => recipes.filter(recipe => recipe.name === name);
const one = name => byName(name)[0];

assert.strictEqual(new Set(recipes.map(r => r.id)).size, recipes.length, 'ids are unique');

const steelEdge = one('Steel Edge');
assert.strictEqual(steelEdge.skill, 'Forging');
assert.strictEqual(steelEdge.subtype, 'Dual Blade');
assert.deepStrictEqual(steelEdge.materials, ['Iron', 'Iron', 'Bronze']);
assert.strictEqual(steelEdge.baseStats.ATK, 58);

assert.strictEqual(one('Broadsword').itemId, 328);
assert.strictEqual(one('Iron').rarity, 1);
assert.strictEqual(one('Iron').difficulty, 2);
assert.strictEqual(one('Salad').useStats.HP, 5000);
assert.ok(materials.includes('Minerals'));
assert.ok(groups.Minerals.includes('Iron'));

// Items sharing a name keep their own stats
const gloves = byName('Gloves');
assert.strictEqual(gloves.length, 2);
assert.notStrictEqual(gloves[0].itemId, gloves[1].itemId);

console.log('Game data tests passed!');
