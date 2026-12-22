import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.errors = errors;
    await page.goto('/');
    await expect(page.locator('#bottom-nav')).toBeVisible();
});

test.afterEach(async ({ page }) => {
    expect(page.errors).toEqual([]);
});

async function expectNoSidewaysScroll(page) {
    const overflow = await page.evaluate(() => {
        const active = document.querySelector('.screen.active');
        return Math.max(
            document.documentElement.scrollWidth - window.innerWidth,
            ...[active, ...active.querySelectorAll('*')]
                .filter(el => getComputedStyle(el).overflowX !== 'hidden' && el.tagName !== 'INPUT')
                .map(el => (el.clientWidth ? el.scrollWidth - el.clientWidth : 0)));
    });
    expect(overflow).toBeLessThanOrEqual(1);
}

async function openRecipe(page, name) {
    await page.getByRole('searchbox', { name: 'Search by name' }).fill(name);
    await page.locator(`.recipe-item[data-name="${name}"]`).first().click();
    await expect(page.locator('#detail-title')).toHaveText(name);
}

test('search by name and by material', async ({ page }) => {
    await page.getByRole('searchbox', { name: 'Search by name' }).fill('steel edge');
    await expect(page.locator('.recipe-item[data-name="Steel Edge"]')).toBeVisible();

    await page.getByRole('button', { name: 'Clear' }).click();
    await page.getByRole('button', { name: '+ Material' }).click();
    await page.getByRole('searchbox', { name: 'Filter materials' }).fill('Bronze');
    await page.locator('#picker-list button', { hasText: /^Bronze$/ }).click();
    await expect(page.locator('.recipe-item[data-name="Steel Edge"]')).toBeVisible();
    await expectNoSidewaysScroll(page);
});

test('equip an item and see it in the loadout', async ({ page }) => {
    await openRecipe(page, 'Steel Edge');
    await expectNoSidewaysScroll(page);
    await page.getByRole('button', { name: 'Equip' }).click();
    await expect(page.locator('#loadout-screen')).toHaveClass(/active/);
    await expect(page.locator('#loadout-stats-grid')).toContainText('ATK: 58');
    await expectNoSidewaysScroll(page);

    await page.reload();
    await page.getByRole('button', { name: 'Loadout' }).click();
    await expect(page.locator('#loadout-slots')).toContainText('Steel Edge');
});

test('inherit an item into an empty slot', async ({ page }) => {
    await openRecipe(page, 'Steel Edge');
    await page.locator('.detail-slot.empty-fillable').first().click();
    await expect(page.locator('#pick-banner')).toBeVisible();
    await page.getByRole('searchbox', { name: 'Search by name' }).fill('Iron');
    await page.locator('.recipe-item[data-name="Iron"]').first().click();
    await expect(page.locator('#detail-title')).toHaveText('Steel Edge');
    await expect(page.locator('#stats-container')).toContainText('Inheritance Effects');
    await expect(page.locator('#pick-banner')).toBeHidden();
});

test('crafting planner updates its totals', async ({ page }) => {
    await openRecipe(page, 'Steel Edge');
    await page.locator('summary', { hasText: 'Crafting Planner' }).click();
    await page.getByRole('spinbutton', { name: 'Forging crafting level' }).fill('50');
    await page.getByRole('spinbutton', { name: 'Forging crafting level' }).blur();
    await expect(page.locator('.craft-planner-results')).toContainText('Crafting costs');
    await expectNoSidewaysScroll(page);
});

test('dish level follows ingredient levels', async ({ page }) => {
    await openRecipe(page, 'Salad');
    await expect(page.locator('#stats-container')).toContainText('Dish Effects (Lv.1)');
    for (const input of await page.locator('.dish-levels input').all()) {
        await input.fill('10');
        await input.blur();
    }
    await expect(page.locator('#stats-container')).toContainText('Dish Effects (Lv.10)');
    await expectNoSidewaysScroll(page);
});

test('add an extra ingredient to a dish', async ({ page }) => {
    await openRecipe(page, 'Onigiri');
    await page.locator('.detail-slot.empty-fillable').first().click();
    await page.getByRole('searchbox', { name: 'Search by name' }).fill('Iron');
    await page.locator('.recipe-item[data-name="Iron"]').first().click();
    await expect(page.locator('#detail-title')).toHaveText('Onigiri');
    await expect(page.locator('#stats-container')).toContainText('effects of a Failed Dish');
    await expectNoSidewaysScroll(page);
});

test('crafting inputs are saved with the equipped item', async ({ page }) => {
    await openRecipe(page, 'Steel Edge');
    await page.getByRole('button', { name: 'Equip' }).click();
    await page.locator('#loadout-slots .loadout-slot', { hasText: 'Steel Edge' }).click();
    await page.locator('summary', { hasText: 'Crafting Planner' }).click();
    const skill = page.getByRole('spinbutton', { name: 'Forging crafting level' });
    await skill.fill('50');
    await skill.blur();
    for (const input of await page.locator('.craft-material-row input[type="number"]').all()) {
        await input.fill('10');
        await input.blur();
    }
    await expect(page.locator('#stats-container')).toContainText('total level bonus: +10 ATK, +5 MATK (TLU 30)');

    await page.reload();
    await page.getByRole('button', { name: 'Loadout' }).click();
    await expect(page.locator('#loadout-stats-grid')).toContainText('ATK: 68');
});

test('a loadout code from an older version still imports', async ({ page }) => {
    await page.getByRole('button', { name: 'Loadout' }).click();
    await page.getByRole('button', { name: 'Import' }).click();
    const code = await page.evaluate(async () => {
        const data = await (await fetch('data/data.json')).json();
        const { processData } = await import('/js/models/game-data.js');
        const recipe = processData(data).recipes.find(r => r.name === 'Steel Edge');
        const slots = [...recipe.materials, null, null, null];
        return btoa(encodeURIComponent(JSON.stringify({ Weapon: { id: recipe.id, slots } })));
    });
    await page.locator('#code-textarea').fill(code);
    await page.locator('#code-import-btn').click();
    await expect(page.locator('#loadout-stats-grid')).toContainText('ATK: 58');
});

test('plan upgrades and keep them with the item', async ({ page }) => {
    await openRecipe(page, 'Steel Edge');
    await page.getByRole('button', { name: 'Equip' }).click();
    await page.locator('#loadout-slots .loadout-slot', { hasText: 'Steel Edge' }).click();
    await page.locator('summary', { hasText: 'Upgrade Planner' }).click();
    for (let i = 0; i < 2; i++) {
        await page.getByRole('button', { name: '+ Upgrade material' }).click();
        await page.getByRole('searchbox', { name: 'Filter materials' }).fill('Iron');
        await page.locator('#picker-list button', { hasText: /^Iron$/ }).click();
    }
    await expect(page.locator('.upgrade-row')).toHaveCount(2);
    await expect(page.locator('.upgrade-results')).toContainText('Stats at Lv.3');
    await expect(page.locator('#stats-container')).toContainText('Upgrade Effects');
    await expectNoSidewaysScroll(page);

    await page.reload();
    await page.getByRole('button', { name: 'Loadout' }).click();
    await expect(page.locator('#loadout-slots')).toContainText('Lv.3');
});

test('keep several loadouts', async ({ page }) => {
    await openRecipe(page, 'Steel Edge');
    await page.getByRole('button', { name: 'Equip' }).click();
    await expect(page.locator('#character-stats-grid')).toContainText('ATK: 63');

    await page.getByRole('button', { name: 'New' }).click();
    await expect(page.locator('#loadout-slots')).not.toContainText('Steel Edge');
    const name = page.getByRole('textbox', { name: 'Loadout name' });
    await name.fill('Mining');
    await name.blur();
    await expectNoSidewaysScroll(page);

    await page.reload();
    await page.getByRole('button', { name: 'Loadout' }).click();
    const picker = page.getByRole('combobox', { name: 'Saved loadouts' });
    await expect(picker.locator('option')).toHaveText(['Loadout 1', 'Mining']);
    await picker.selectOption({ label: 'Loadout 1' });
    await expect(page.locator('#loadout-slots')).toContainText('Steel Edge');

    await picker.selectOption({ label: 'Mining' });
    await page.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('button', { name: 'Tap again to delete' }).click();
    await expect(picker.locator('option')).toHaveText(['Loadout 1']);
});

test('a loadout saved by an older version is kept', async ({ page }) => {
    await page.evaluate(async () => {
        const data = await (await fetch('data/data.json')).json();
        const { processData } = await import('/js/models/game-data.js');
        const recipe = processData(data).recipes.find(r => r.name === 'Steel Edge');
        localStorage.setItem('rf4-loadout', JSON.stringify({ Weapon: { id: recipe.id } }));
    });
    await page.reload();
    await page.getByRole('button', { name: 'Loadout' }).click();
    await expect(page.locator('#loadout-slots')).toContainText('Steel Edge');
});

test('show where to get an item', async ({ page }) => {
    await openRecipe(page, 'Glue');
    const section = page.locator('#sources-container');
    await expect(section).toContainText('Dropped by');
    await expect(section).toContainText('Orc (Lv.2)');
    await expectNoSidewaysScroll(page);
});

test('character planner computes stats', async ({ page }) => {
    await page.getByRole('button', { name: 'Planner' }).click();
    await page.getByText('Other Skills').click();
    const axe = page.getByRole('spinbutton', { name: 'Axe/Hammer level' });
    await axe.fill('601');
    await axe.blur();
    await expect(page.locator('#planner-stats')).toContainText('STR: 905');
    await expectNoSidewaysScroll(page);
});
