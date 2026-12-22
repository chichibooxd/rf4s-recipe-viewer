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
    await page.getByText('Crafting Planner').click();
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

test('character planner computes stats', async ({ page }) => {
    await page.getByRole('button', { name: 'Planner' }).click();
    await page.getByText('Other Skills').click();
    const axe = page.getByRole('spinbutton', { name: 'Axe/Hammer level' });
    await axe.fill('601');
    await axe.blur();
    await expect(page.locator('#planner-stats')).toContainText('STR: 905');
    await expectNoSidewaysScroll(page);
});
