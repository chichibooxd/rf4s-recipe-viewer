// Loads the data and connects the router, search, detail and loadout
import { LoadoutBuilder } from './loadout-builder.js';
import { createSearch } from './search.js';
import { createPicker } from './picker.js';
import { createItemSources } from './item-sources.js';
import { buildSources } from '../models/sources.js';
import { createUpgradePlanner } from './upgrade-planner.js';
import { createDetail } from './detail.js';
import { initPlanner } from './planner.js';
import { createRouter } from '../router.js';
import { processData } from '../models/game-data.js';
import { CustomItem } from '../models/custom-item.js';

export async function initRecipeViewer() {
    let inheritanceTarget = null;
    let currentDetailItem = null;
    let pendingDetailItem = null;

    const pickBanner = document.getElementById('pick-banner');
    const pickBannerText = document.getElementById('pick-banner-text');

    let rawData;
    try {
        const res = await fetch('data/data.json');
        if (!res.ok) throw new Error("Network response was not ok");
        rawData = await res.json();
    } catch (error) {
        console.error("Failed to load database:", error);
        alert("Failed to load recipe database. Please refresh.");
        return null;
    }

    const gameData = processData(rawData);
    const recipeById = new Map(gameData.recipes.map(r => [r.id, r]));
    const recipeByName = new Map(gameData.recipes.map(r => [r.name, r]));

    initPlanner(rawData);

    const router = createRouter(onRoute);
    const { navigateTo } = router;

    const loadoutBuilder = new LoadoutBuilder(gameData,
        (slotName) => {
            // Empty slot clicked: navigate to search, filtered for that slot
            setPickMode(null);
            search.showSlot(slotName);
            navigateTo('#/search');
        },
        (item) => openDetail(item),
        (path) => navigateTo(path)
    );

    const picker = createPicker();
    const search = createSearch(gameData, chooseRecipe, picker);
    const context = { gameData, recipeById, recipeByName, loadoutBuilder };
    const showRecipeDetail = createDetail(context, {
        showUpgradePlanner: createUpgradePlanner(context, picker),
        showItemSources: createItemSources(buildSources(rawData)),
        openDetail,
        startPick(item, slotIndex) {
            setPickMode({ targetItem: item, slotIndex });
            navigateTo('#/search', { replace: true });
        }
    });

    function onRoute(route, previousRoute) {
        picker.close();

        // Pick mode never survives navigation away from the search screen
        if (route.screen !== 'search') {
            setPickMode(null);
        }

        if (route.screen === 'recipe') {
            const item = resolveDetailItem(route.id, previousRoute);
            if (!item) {
                navigateTo('#/search', { replace: true });
                return false;
            }
            currentDetailItem = item;
            showRecipeDetail(item);
        } else if (route.screen === 'loadout') {
            loadoutBuilder.refresh();
        }
        return true;
    }

    // Opens the detail view for the given CustomItem. The item itself is
    // carried through navigation so slot edits (inheritance) survive the
    // pick flow and mutate the original object (e.g. an equipped item).
    function openDetail(item) {
        pendingDetailItem = item;
        navigateTo('#/recipe/' + encodeURIComponent(item.baseRecipe.id));
    }

    function resolveDetailItem(id, previousRoute) {
        const recipe = recipeById.get(id);
        if (!recipe) return null;
        if (pendingDetailItem && pendingDetailItem.baseRecipe.id === id) {
            const item = pendingDetailItem;
            pendingDetailItem = null;
            return item;
        }
        // Same-item back/forward navigation keeps the in-memory instance
        if (currentDetailItem && currentDetailItem.baseRecipe.id === id &&
            previousRoute && previousRoute.screen === 'recipe' && previousRoute.id === id) {
            return currentDetailItem;
        }
        return new CustomItem(recipe);
    }

    // --- Inheritance pick mode ---

    function setPickMode(target) {
        inheritanceTarget = target;
        if (target) {
            pickBannerText.textContent = `Select an item to add to material slot ${target.slotIndex + 1}`;
            pickBanner.hidden = false;
        } else {
            pickBanner.hidden = true;
        }
    }

    function chooseRecipe(id) {
        const recipe = recipeById.get(id);
        if (!recipe) return;

        if (inheritanceTarget) {
            // Inheritance: Add item to target slot
            inheritanceTarget.targetItem.setSlot(inheritanceTarget.slotIndex, new CustomItem(recipe));
            const itemToView = inheritanceTarget.targetItem;
            loadoutBuilder.persist(); // the target may be an equipped item
            setPickMode(null); // clear state
            openDetail(itemToView);
        } else {
            // Normal view
            openDetail(new CustomItem(recipe));
        }
    }

    function reset() {
        setPickMode(null);
        search.reset();
    }

    document.getElementById('pick-cancel-btn').addEventListener('click', () => setPickMode(null));
    document.getElementById('back-btn').onclick = router.back;
    document.getElementById('reset-btn').onclick = reset;
    router.start();

    return {
        getDetailItem: () => currentDetailItem,
        resetFilters: reset,
        refreshLoadout: () => loadoutBuilder.refresh(),
        isPickMode: () => !!inheritanceTarget,
        cancelPickMode: () => setPickMode(null)
    };
}
