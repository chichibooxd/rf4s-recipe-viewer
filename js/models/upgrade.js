// Upgrading and the effects of materials, following the game's code
// (docs/game-code-findings.md §4). Levels passed in are the ones shown in game.

export const MAX_UPGRADES = 9;

const STEELS = { 'Double Steel': 2, '10-Fold Steel': 8 };

// Adds up the effects of up to 3 inherited items and then the upgrade
// materials, each given as { name, stats }. Object X reverses its own and later
// effects until a second one or a steel. From the second upgrade on, the first
// Double Steel and the first 10-Fold Steel repeat the material before them. The
// n-th repeat of an upgrade material gives 1/2^n of its stats.
export function combineEffects(inherited, upgrades = []) {
    const totals = {};
    const usedSteels = new Set();
    let factor = 1;
    const apply = (material, halvings) => {
        Object.entries(material.stats || {}).forEach(([stat, value]) => {
            const reduced = halvings === 0 ? value
                : Number.isInteger(value) ? Math.floor(value / 2 ** halvings)
                    : value / 2 ** halvings;
            totals[stat] = (totals[stat] || 0) + reduced * factor;
        });
    };
    // A steel's multiplier does not carry on to the next material
    const nextFactor = () => (factor === -1 || factor === 1 ? factor : 1);

    inherited.forEach(material => {
        factor = nextFactor();
        if (material.name === 'Object X') factor = -factor;
        apply(material, 0);
    });
    upgrades.forEach((material, i) => {
        factor = nextFactor();
        let applied = material;
        for (const [steel, times] of Object.entries(STEELS)) {
            if (i > 0 && applied.name === steel && !usedSteels.has(steel)) {
                usedSteels.add(steel);
                applied = upgrades[i - 1];
                factor = times;
            }
        }
        if (applied.name === 'Object X') factor = -factor;
        const repeats = upgrades.slice(0, i).filter(earlier => earlier.name === material.name).length;
        apply(applied, repeats);
    });
    return totals;
}

export function upgradeRpCost({ upgradesDone, materialLevel, difficulty, skillLevel }) {
    let value = upgradesDone + (materialLevel - 1) + difficulty;
    if (value > 100) value = 99;
    let cost = 2 * value;
    if (value > skillLevel) cost += (value - skillLevel) * difficulty * 4;
    return Math.min(99999, Math.max(10, cost));
}

// What one upgrade adds to the item's Total Level Used and Total Rarity Used
export function upgradeTotals({ materialLevel, rarity, skillLevel }) {
    let level = materialLevel - 1;
    if (skillLevel < 30) level = Math.floor(level / 2);
    if (skillLevel < 50) level = Math.floor(level / 2);
    return { tlu: level + 1, tru: skillLevel < 50 ? Math.floor(rarity / 2) : rarity };
}
