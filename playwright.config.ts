import { join } from 'node:path';
import { defineConfig } from '@playwright/test';
import { AFE_DIR, CWD_DIR, DATA_DIR, HOME_DIR, PORT, TOKEN } from './tests/e2e/env.ts';

// A real AFE (built in AFE_DIR) with AFE's scripted fake agent as engine; the Graft is installed by global-setup.
export default defineConfig({
	testDir: 'tests/e2e',
	testMatch: '**/*.e2e.ts',
	globalSetup: './tests/e2e/global-setup.ts',
	timeout: process.env.CI ? 90_000 : 45_000,
	expect: { timeout: process.env.CI ? 20_000 : 10_000 },
	workers: 1,
	reporter: 'list',
	use: { baseURL: `http://127.0.0.1:${PORT}` },
	webServer: {
		command: `node ${join(AFE_DIR, 'bin/afe.ts')} --no-open --port ${PORT}`,
		cwd: CWD_DIR,
		port: PORT,
		reuseExistingServer: false,
		timeout: 120_000,
		env: {
			AFE_TOKEN: TOKEN,
			AFE_DATA: DATA_DIR,
			AFE_ENGINE_CMD: `node ${join(AFE_DIR, 'tests/fixtures/fake-acp-agent.ts')}`,
			FAKE_AGENT_STATE: join(DATA_DIR, 'fake-agent.json'),
			HOME: HOME_DIR,
			// No account of the developer's own shows up, and nothing reaches the network.
			AFE_DEFAULT_GRAFT: '',
			AFE_GRAFTS: ''
		}
	}
});
