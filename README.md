# rf4s-recipe-viewer

Offline-capable recipe lookup for Rune Factory 4 Special: crafting, forging, chemistry, and
cooking recipes with where to get each item, craft and upgrade planners, and saved
loadouts with character totals. Vanilla JS PWA — no frameworks.

- **Specifications:** [specs.md](specs.md)
- **Implementation details:** [implementation.md](implementation.md)
- **Formula reference & sources:** [docs/formulas.md](docs/formulas.md), [docs/sources.md](docs/sources.md)
- **Changelog:** [changelogs.md](changelogs.md)

## Usage

Serve the directory over HTTP(S) (any static server, e.g. `python3 -m http.server`) and open
`index.html`. Service Worker and installability require HTTPS (or `localhost`).

## Tests

```sh
npm test          # formulas, data decoding and a DOM-stub pass, no dependencies
npm install       # once, for the browser tests
npx playwright install chromium
npm run test:e2e  # phone-sized checks in a real browser
```

`test_custom_item.js` covers the CustomItem model and formulas; `test_game_data.js` the data
decoding; `test_smoke.mjs` runs a DOM-stub
end-to-end pass over routing, filtering, pick mode, the loadout, and stat totals.
