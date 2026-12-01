// Global teardown for Playwright MSW integration
import { stopServer } from './msw-worker';

export default async function globalTeardown() {
  stopServer();
}