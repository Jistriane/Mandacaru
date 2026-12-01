import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'dispute-flow-e2e.spec.ts',
  fullyParallel: true,
  reporter: 'line',
  outputDir: '/tmp/mandacaru-e2e-results',
  use: {
    ...devices['Desktop Chrome'],
    serviceWorkers: 'block',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5197 --strictPort',
    url: 'http://127.0.0.1:5197/',
    reuseExistingServer: false,
    timeout: 120000,
    env: {
      VITE_RPC_URL: 'https://rpc.invalid',
      VITE_HORIZON_URL: 'https://horizon.invalid',
      VITE_NETWORK: 'futurenet',
      VITE_NETWORK_PASSPHRASE: 'Test SDF Future Network ; October 2022',
      VITE_ESCROW_CORE: 'CAAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQC526',
      VITE_ARBITER_COURT: 'CABAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAFNSZ',
      VITE_RECEIPT_TOKEN: 'CABQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGCK3',
      VITE_REPUTATION: 'CACAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAINCW',
    },
  },
});
