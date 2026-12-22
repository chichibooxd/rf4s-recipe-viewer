import { CustomItem, sumStats } from '../models/custom-item.js';
import { getSkillLevel, getPlannerStats } from './planner.js';
import { equipmentStats, bonusText, shieldStats, characterTotals } from '../models/equipment.js';
import { attachStatInfo, formatStat, COMBAT_STAT_ORDER } from '../utils/stat-info.js';

export class LoadoutBuilder {
    constructor(gameData, onSlotEmptyClick, onSlotFilledClick, onNavigate) {
        this.gameData = gameData;
        this.onSlotEmptyClick = onSlotEmptyClick;
        this.onSlotFilledClick = onSlotFilledClick;
        this.onNavigate = onNavigate;
        this.recipeByName = new Map(gameData.recipes.map(recipe => [recipe.name, recipe]));
        this.recipeById = new Map(gameData.recipes.map(recipe => [recipe.id, recipe]));
        this.slots = {
            Weapon: null,
            Shield: null,
            Headgear: null,
            Armor: null,
            Shoes: null,
            Accessory: null
        };
        
        this.weaponSubtypes = [
            'Short Sword', 'Long Sword', 'Spear', 'Axe', 'Hammer', 
            'Dual Blade', 'Fist', 'Staff', 'Tool'
        ];

        // Named loadouts; this.slots holds the items of the active one
        this.loadouts = [{ name: 'Loadout 1', data: {} }];
        this.active = 0;

        this.initUI();
        this.restoreLoadouts();
    }

    initUI() {
        this.slotsContainer = document.getElementById('loadout-slots');
        this.statsGrid = document.getElementById('loadout-stats-grid');
        
        document.getElementById('share-loadout-btn').addEventListener('click', () => this.openExportModal());
        document.getElementById('import-loadout-btn').addEventListener('click', () => this.openImportModal());
        document.getElementById('code-copy-btn').addEventListener('click', () => this.copyFromModal());
        document.getElementById('code-import-btn').addEventListener('click', () => this.importFromModal());
        document.getElementById('code-close-btn').addEventListener('click', () => this.closeModal());

        this.characterGrid = document.getElementById('character-stats-grid');
        this.loadoutSelect = document.getElementById('loadout-select');
        this.nameInput = document.getElementById('loadout-name');
        this.deleteButton = document.getElementById('loadout-delete-btn');
        this.loadoutSelect.addEventListener('change', () => this.switchTo(Number(this.loadoutSelect.value)));
        this.nameInput.addEventListener('change', () => this.rename(this.nameInput.value));
        document.getElementById('loadout-new-btn').addEventListener('click', () => this.addLoadout());
        this.deleteButton.addEventListener('click', () => this.requestDelete());

        const toggle = document.getElementById('stats-toggle');
        toggle.addEventListener('click', () => {
            const showAll = !this.statsGrid.classList.contains('show-all');
            this.statsGrid.classList.toggle('show-all', showAll);
            toggle.textContent = showAll ? 'Hide zeros' : 'Show all';
            toggle.setAttribute('aria-pressed', String(showAll));
        });

        this.renderSlots();
        this.renderStats();
    }

    // Re-render slots and totals (called whenever the loadout screen is shown)
    refresh() {
        this.renderPicker();
        this.renderSlots();
        this.renderStats();
    }

    getSlotForSubtype(subtype) {
        if (this.weaponSubtypes.includes(subtype)) return 'Weapon';
        if (subtype === 'Shield') return 'Shield';
        if (subtype === 'Headgear') return 'Headgear';
        if (subtype === 'Armor') return 'Armor';
        if (subtype === 'Shoes') return 'Shoes';
        if (subtype === 'Accessory') return 'Accessory';
        return null;
    }

    equipItem(item) {
        const baseRecipe = item instanceof CustomItem ? item.baseRecipe : item;
        const slot = this.getSlotForSubtype(baseRecipe.subtype);
        if (slot) {
            this.slots[slot] = item instanceof CustomItem ? item : new CustomItem(item);
            this.refresh();
            this.persist();
            this.onNavigate('#/loadout');
        } else {
            alert("This item cannot be equipped.");
        }
    }

    removeItem(slot) {
        this.slots[slot] = null;
        this.refresh();
        this.persist();
    }

    // --- localStorage persistence (survives service-worker cache updates) ---

    persist() {
        this.loadouts[this.active].data = this.toData();
        try {
            localStorage.setItem('rf4-loadouts', JSON.stringify({ active: this.active, loadouts: this.loadouts }));
        } catch (e) { /* storage unavailable */ }
    }

    restoreLoadouts() {
        try {
            const saved = JSON.parse(localStorage.getItem('rf4-loadouts') || 'null');
            const valid = (saved?.loadouts || []).filter(loadout => loadout && typeof loadout.name === 'string');
            if (valid.length > 0) {
                this.loadouts = valid;
                this.active = valid[saved.active] ? saved.active : 0;
            } else {
                // Before there were several loadouts, the only one was stored here
                const single = JSON.parse(localStorage.getItem('rf4-loadout') || 'null');
                if (single) this.loadouts[0].data = single;
            }
            this.fromData(this.loadouts[this.active].data);
        } catch (e) { /* storage unavailable or corrupt data */ }
        this.refresh();
    }

    // The equipped items as plain data, as saved and shared
    toData() {
        const data = {};
        for (const slot in this.slots) {
            if (this.slots[slot]) data[slot] = this.slots[slot].toJSON();
        }
        return data;
    }

    fromData(data) {
        for (const slot in this.slots) {
            this.slots[slot] = data?.[slot] ? CustomItem.fromJSON(data[slot], this.gameData) : null;
        }
    }

    switchTo(index) {
        if (!this.loadouts[index]) return;
        this.persist();
        this.active = index;
        this.fromData(this.loadouts[index].data);
        this.persist();
        this.refresh();
    }

    addLoadout() {
        this.persist();
        this.loadouts.push({ name: `Loadout ${this.loadouts.length + 1}`, data: {} });
        this.switchTo(this.loadouts.length - 1);
    }

    rename(name) {
        if (name.trim()) this.loadouts[this.active].name = name.trim().slice(0, 40);
        this.persist();
        this.renderPicker();
    }

    // Deleting takes a second tap; the last loadout is emptied instead
    requestDelete() {
        if (!this.confirmingDelete) {
            this.confirmingDelete = true;
            this.deleteButton.textContent = 'Tap again to delete';
            return;
        }
        this.loadouts.splice(this.active, 1);
        if (this.loadouts.length === 0) this.loadouts.push({ name: 'Loadout 1', data: {} });
        this.active = Math.min(this.active, this.loadouts.length - 1);
        this.fromData(this.loadouts[this.active].data);
        this.persist();
        this.refresh();
    }

    renderPicker() {
        this.confirmingDelete = false;
        this.deleteButton.textContent = 'Delete';
        this.loadoutSelect.replaceChildren();
        this.loadouts.forEach((loadout, i) => {
            const option = document.createElement('option');
            option.value = i;
            option.textContent = loadout.name;
            this.loadoutSelect.appendChild(option);
        });
        this.loadoutSelect.value = this.active;
        this.nameInput.value = this.loadouts[this.active].name;
    }

    renderSlots() {
        this.slotsContainer.replaceChildren();
        const slotFragment = document.createDocumentFragment();
        Object.keys(this.slots).forEach(slot => {
            const item = this.slots[slot];
            const slotElement = document.createElement('div');
            slotElement.className = item ? 'loadout-slot' : 'loadout-slot empty';
            
            const slotTitle = document.createElement('h4');
            slotTitle.textContent = slot;
            slotElement.appendChild(slotTitle);

            if (item) {
                const itemNameEl = document.createElement('div');
                itemNameEl.className = 'item-name';
                itemNameEl.textContent = item instanceof CustomItem ? item.baseRecipe.name : item.name;
                slotElement.appendChild(itemNameEl);

                // Disseminate the item's inheritance and element at a glance
                const materialInfo = [];
                const inheritedNames = [];
                if (item instanceof CustomItem) {
                    item.slots.forEach((slotValue, i) => {
                        if (slotValue instanceof CustomItem) {
                            inheritedNames.push(slotValue.baseRecipe.name);
                        } else if (typeof slotValue === 'string' && item.isExtra(i)) {
                            inheritedNames.push(slotValue);
                        }
                    });
                }
                if (item.upgrades.length > 0) {
                    materialInfo.push(`Lv.${item.upgrades.length + 1}`);
                }
                if (inheritedNames.length > 0) {
                    materialInfo.push(`Inherits: ${inheritedNames.join(', ')}`);
                }
                const baseRecipe = item instanceof CustomItem ? item.baseRecipe : item;
                const { element } = equipmentStats(item, this.statsContext(baseRecipe));
                if (element) {
                    materialInfo.push(`Element: ${element}`);
                }
                if (materialInfo.length > 0) {
                    const infoEl = document.createElement('div');
                    infoEl.className = 'slot-upgrade-info';
                    infoEl.textContent = materialInfo.join(' · ');
                    slotElement.appendChild(infoEl);
                }

                const removeBtn = document.createElement('button');
                removeBtn.className = 'remove-btn';
                removeBtn.textContent = '✕';
                removeBtn.setAttribute('aria-label', `Remove ${slot}`);
                removeBtn.addEventListener('click', () => this.removeItem(slot));
                slotElement.appendChild(removeBtn);
            } else {
                const emptyLabel = document.createElement('div');
                emptyLabel.className = 'empty-text';
                emptyLabel.textContent = 'Empty — tap to equip';
                slotElement.appendChild(emptyLabel);
            }
            
            slotElement.addEventListener('click', (e) => {
                // Ignore if clicked the remove button
                if (e.target.classList.contains('remove-btn')) return;
                
                if (item) {
                    this.onSlotFilledClick(item);
                } else {
                    this.onSlotEmptyClick(slot);
                }
            });

            slotFragment.appendChild(slotElement);
        });
        this.slotsContainer.appendChild(slotFragment);
    }

    // The Planner's character with this loadout equipped
    renderCharacter(gear) {
        this.characterGrid.replaceChildren();
        const character = getPlannerStats();
        if (!character) return;
        Object.entries(characterTotals(character, gear)).forEach(([stat, value]) => {
            const statBox = document.createElement('div');
            statBox.className = 'stat-box';
            const nameLabel = document.createElement('strong');
            nameLabel.textContent = `${stat}:`;
            statBox.appendChild(nameLabel);
            statBox.appendChild(document.createTextNode(` ${value}`));
            attachStatInfo(statBox, stat, 'general');
            this.characterGrid.appendChild(statBox);
        });
    }

    statsContext(recipe) {
        return { recipeByName: this.recipeByName, recipeById: this.recipeById, skillLevel: getSkillLevel(recipe.skill) };
    }

    renderStats() {
        this.statsGrid.replaceChildren();

        // Each equipped item adds its base stats, the effects of its extra
        // items (max 3) and its total level and rarity bonuses
        const contributionParts = [];
        const levelTotals = [];
        const rarityTotals = [];
        Object.entries(this.slots).forEach(([slot, item]) => {
            if (!item) return;
            const stats = equipmentStats(item, this.statsContext(item.baseRecipe));
            levelTotals.push(stats.levelBonus);
            rarityTotals.push(stats.rarityBonus);
            contributionParts.push(slot === 'Shield'
                ? shieldStats(stats.total, this.slots.Weapon, item)
                : stats.total);
        });
        const totalStats = sumStats(...contributionParts);
        this.renderCharacter(totalStats);

        // Show the complete stat list (zeros included) so nothing is hidden
        const boxFragment = document.createDocumentFragment();
        COMBAT_STAT_ORDER.forEach(stat => {
            const statBox = document.createElement('div');
            statBox.className = 'stat-box';
            if (['ATK', 'MATK', 'DEF', 'MDEF'].includes(stat)) statBox.classList.add('primary');
            else if (!totalStats[stat]) statBox.classList.add('zero');
            
            const nameLabel = document.createElement('strong');
            nameLabel.textContent = `${stat}:`;
            
            statBox.appendChild(nameLabel);
            statBox.appendChild(document.createTextNode(` ${formatStat(stat, totalStats[stat] || 0)}`));
            attachStatInfo(statBox, stat, 'general');
            boxFragment.appendChild(statBox);
        });

        const { Weapon: weapon, Shield: shield } = this.slots;
        if (weapon && shield) {
            const full = equipmentStats(shield, this.statsContext(shield.baseRecipe)).total;
            const held = shieldStats(full, weapon, shield);
            if (Object.keys(full).some(stat => full[stat] !== held[stat])) {
                const note = document.createElement('div');
                note.className = 'stat-note';
                note.textContent = `The shield counts for less with a ${weapon.baseRecipe.subtype}.`;
                boxFragment.appendChild(note);
            }
        }

        [['total level', levelTotals], ['total rarity', rarityTotals]].forEach(([label, bonuses]) => {
            const text = bonusText(sumStats(...bonuses));
            if (!text) return;
            const note = document.createElement('div');
            note.className = 'stat-note';
            note.textContent = `Includes ${label} bonuses: ${text}`;
            boxFragment.appendChild(note);
        });

        this.statsGrid.appendChild(boxFragment);
    }

    // --- Share / Import modal ---

    getModal() {
        if (!this.modal) {
            this.modal = {
                overlay: document.getElementById('code-modal'),
                textarea: document.getElementById('code-textarea'),
                status: document.getElementById('code-modal-status'),
                title: document.getElementById('code-modal-title')
            };
        }
        return this.modal;
    }

    openModal(mode) {
        const modal = this.getModal();
        modal.title.textContent = mode === 'export' ? 'Your Loadout Code' : 'Import Loadout Code';
        modal.status.textContent = '';
        modal.status.className = 'modal-status';
        modal.overlay.hidden = false;
        document.getElementById('code-copy-btn').classList.toggle('primary', mode === 'export');
        document.getElementById('code-import-btn').classList.toggle('primary', mode === 'import');
    }

    closeModal() {
        const modal = this.getModal();
        modal.overlay.hidden = true;
        modal.status.textContent = '';
    }

    openExportModal() {
        const modal = this.getModal();
        modal.textarea.value = this.encodeLoadout();
        this.openModal('export');
        modal.textarea.focus();
        modal.textarea.select();
    }

    openImportModal() {
        const modal = this.getModal();
        modal.textarea.value = '';
        this.openModal('import');
        modal.textarea.focus();
    }

    encodeLoadout() {
        // Use encodeURIComponent to handle unicode safely before btoa
        return btoa(encodeURIComponent(JSON.stringify(this.toData())));
    }

    decodeLoadout(loadoutCode) {
        const decodedJson = decodeURIComponent(atob(loadoutCode));
        return JSON.parse(decodedJson);
    }

    copyFromModal() {
        const modal = this.getModal();
        const loadoutCode = modal.textarea.value;
        if (!loadoutCode) {
            modal.status.className = 'modal-status error';
            modal.status.textContent = 'Nothing to copy — generate a code first.';
            return;
        }
        navigator.clipboard.writeText(loadoutCode).then(() => {
            modal.status.className = 'modal-status';
            modal.status.textContent = 'Copied to clipboard!';
        }).catch(() => {
            // Non-secure context (file:// or LAN): fall back to manual selection
            modal.textarea.focus();
            modal.textarea.select();
            modal.status.className = 'modal-status';
            modal.status.textContent = 'Copy failed — the text is selected, press copy on your device.';
        });
    }

    importFromModal() {
        const modal = this.getModal();
        const loadoutCode = modal.textarea.value.trim();
        if (!loadoutCode) {
            modal.status.className = 'modal-status error';
            modal.status.textContent = 'Paste a loadout code first.';
            return;
        }
        try {
            this.fromData(this.decodeLoadout(loadoutCode));
            this.refresh();
            this.persist();
            this.closeModal();
            this.onNavigate('#/loadout');
        } catch (e) {
            console.error(e);
            modal.status.className = 'modal-status error';
            modal.status.textContent = 'Invalid loadout code.';
        }
    }
}
