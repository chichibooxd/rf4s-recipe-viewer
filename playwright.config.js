import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
    testDir: 'tests/e2e',
    reporter: 'list',
    use: {
        ...devices['Pixel 7'],
        baseURL: `http://localhost:${PORT}`,
        // Tests read the files on disk, not a cached copy
        serviceWorkers: 'block'
    },
    webServer: {
        command: `python3 -m http.server ${PORT}`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: false,
        stdout: 'ignore',
        stderr: 'ignore'
    }
});
