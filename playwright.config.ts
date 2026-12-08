import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  use: {
    baseURL: 'http://localhost:4173',
    colorScheme: 'dark',
    // Chromium's built-in fake camera, so the scanner can start without a real device.
    permissions: ['camera'],
    launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
  },
  // Local-only build (no Supabase), so tests never touch the real project or need sign-in.
  webServer: {
    command:
      'VITE_SUPABASE_URL= VITE_SUPABASE_ANON_KEY= VITE_AI_WITHOUT_SIGNIN=1 npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --port 4173',
    port: 4173,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'narrow', use: { ...devices['Galaxy S24'], viewport: { width: 360, height: 800 } } },
    { name: 's24fe', use: { ...devices['Galaxy S24'], viewport: { width: 412, height: 915 } } },
  ],
})
