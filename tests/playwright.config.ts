import { defineConfig, devices } from '@playwright/test'
const baseURL=process.env.PAPERFLOW_URL || 'http://localhost:4173/testing-power/'
export default defineConfig({
  testDir:'.', testMatch:'**/*.spec.ts', timeout:60000, workers:2,
  use:{baseURL, trace:'retain-on-failure'},
  projects:[{name:'chromium',use:{...devices['Desktop Chrome'], launchOptions:process.env.PAPERFLOW_CHROMIUM?{executablePath:process.env.PAPERFLOW_CHROMIUM}:undefined}},
    ...(process.env.PAPERFLOW_CROSS_BROWSER?[{name:'firefox',use:devices['Desktop Firefox']},{name:'webkit',use:devices['Desktop Safari']}]:[])],
  webServer:process.env.PAPERFLOW_NO_SERVER ? undefined : {command:'npx vite --host 127.0.0.1 --port 4173',cwd:'..',url:'http://localhost:4173/testing-power/',reuseExistingServer:true},
})
