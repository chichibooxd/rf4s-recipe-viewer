// DOM helpers shared by the screens that show stats
import { attachStatInfo, formatStat } from '../utils/stat-info.js';

export function textSpan(className, text) {
    const element = document.createElement('span');
    element.className = className;
    element.textContent = text;
    return element;
}

// Render a stat grid section into the stats container
export function renderStatSection(container, heading, statValues, extraClass = '', context = 'general') {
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

export // Render a full-width note inside a stats grid
function appendStatNote(grid, text) {
    const note = document.createElement('div');
    note.className = 'stat-note';
    note.textContent = text;
    grid.appendChild(note);
}
