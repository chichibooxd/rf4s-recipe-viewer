// "Where to get it" section on an item page
const byLevel = monsters => [...monsters].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
    .map(([name, level]) => level ? `${name} (Lv.${level})` : name).join(', ');
const names = set => [...set].sort().join(', ');

function cropText({ seed, days, regrowth, quantity }) {
    return [
        `${seed || 'seed'}: ${days} days of growth`,
        regrowth ? `regrows every ${regrowth} days` : '',
        quantity ? `${quantity} per harvest` : ''
    ].filter(Boolean).join(', ');
}

export function sourceLines(source) {
    const { fishing, crop, buy, sell } = source;
    return [
        ['Dropped by', byLevel(source.droppedBy)],
        ['Produced by', byLevel(source.producedBy)],
        ['Grown from', crop ? cropText(crop) : ''],
        ['Fished in', fishing ? fishing.seasons.join(', ') : ''],
        ['Fishing spots', fishing ? fishing.places.join(', ') : ''],
        ['Price', [buy ? `buy ${buy}G` : '', sell ? `sell ${sell}G` : ''].filter(Boolean).join(', ')],
        ['Loved by', names(source.lovedBy)],
        ['Liked by', names(source.likedBy)],
        ['Disliked by', names(source.dislikedBy)],
        ['Monsters that like it', names(source.tamingGiftFor)]
    ].filter(([, text]) => text);
}

export function createItemSources(sources) {
    const container = document.getElementById('sources-container');

    return function showItemSources(recipe) {
        container.replaceChildren();
        const source = sources.get(recipe.name);
        const lines = source ? sourceLines(source) : [];
        container.hidden = lines.length === 0;
        if (lines.length === 0) return;

        const details = document.createElement('details');
        details.className = 'craft-planner item-sources';
        details.open = recipe.materials.length === 0; // raw items: this is the point of the page
        const summary = document.createElement('summary');
        summary.textContent = 'Where to get it';
        details.appendChild(summary);
        const body = document.createElement('div');
        body.className = 'craft-planner-body';
        lines.forEach(([label, text]) => {
            const line = document.createElement('p');
            const heading = document.createElement('strong');
            heading.textContent = `${label}: `;
            line.appendChild(heading);
            line.appendChild(document.createTextNode(text));
            body.appendChild(line);
        });
        details.appendChild(body);
        container.appendChild(details);
    };
}
