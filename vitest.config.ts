import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { svelteTesting } from '@testing-library/svelte/vite';
import { defineConfig } from 'vitest/config';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const afeDir = resolve(here('.'), process.env.AFE_DIR ?? '../../agent-for-everyone');

export default defineConfig({
	plugins: [svelte({ compilerOptions: { runes: true } }), svelteTesting()],
	resolve: {
		alias: { $afe: here('./tests/cmp/afe.ts'), '@afe-lib': `${afeDir}/src/lib` },
		dedupe: ['svelte']
	},
	test: { environment: 'jsdom', include: ['tests/cmp/**/*.test.ts'], setupFiles: ['tests/cmp/setup.ts'] }
});
