// Hash routing: location.hash is the single source of truth for which screen
// is visible. onRoute prepares the screen; returning false means it redirected.
export function createRouter(onRoute) {
    let currentRoute = null;
    let previousRoute = null;
    let navigatedSinceLoad = false;

    function parseHash() {
        const h = location.hash;
        if (h.startsWith('#/recipe/')) {
            return { screen: 'recipe', id: decodeURIComponent(h.slice('#/recipe/'.length)) };
        }
        if (h === '#/loadout') return { screen: 'loadout' };
        if (h === '#/planner') return { screen: 'planner' };
        return { screen: 'search' };
    }

    function navigateTo(path, { replace = false } = {}) {
        if (location.hash === path) {
            renderRoute();
            return;
        }
        navigatedSinceLoad = true;
        if (replace) {
            history.replaceState(null, '', path);
            renderRoute();
        } else {
            location.hash = path;
        }
    }

    function renderRoute() {
        const route = parseHash();
        previousRoute = currentRoute;
        currentRoute = route;

        if (onRoute(route, previousRoute) === false) return;

        document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
        document.getElementById(`${route.screen}-screen`).classList.add('active');
        window.dispatchEvent(new CustomEvent('routechange', { detail: route.screen }));
    }

    function start() {
        window.addEventListener('hashchange', renderRoute);
        if (!location.hash) {
            history.replaceState(null, '', '#/search');
        }
        renderRoute();
    }

    function back() {
        if (navigatedSinceLoad) {
            history.back();
        } else {
            // App was loaded directly on a detail route: nothing to go back to
            navigateTo('#/search', { replace: true });
        }
    }

    return { navigateTo, start, back };
}
