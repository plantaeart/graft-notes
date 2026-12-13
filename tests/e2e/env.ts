// Where the e2e run keeps its files, shared by the config (which starts AFE) and the tests: one temp folder per run.
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const PORT = Number(process.env.NOTES_E2E_PORT ?? 4290);
export const TOKEN = 'e2e';
/** The AFE checkout (built: `bun run build` there). */
export const AFE_DIR = resolve(process.env.AFE_DIR ?? '../../agent-for-everyone');
export const GRAFT_DIR = resolve('.');
/** The Graft id (`id:` of afe.yaml): the name its data and folder grants are kept under. */
export const GRAFT_ID = 'graft-notes';

/** Made once by the runner and inherited by the test workers through the environment. */
export const RUN_DIR = (process.env.NOTES_E2E_DIR ??= mkdtempSync(join(tmpdir(), 'notes-e2e-')));
export const VAULT_DIR = join(RUN_DIR, 'vault');
export const DATA_DIR = join(RUN_DIR, 'afe');
export const HOME_DIR = join(RUN_DIR, 'home');
/** AFE starts here: a folder with no Graft, so Notes is installed as an add-on, the way people get it (`afe add`). */
export const CWD_DIR = join(RUN_DIR, 'cwd');
for (const dir of [VAULT_DIR, HOME_DIR, CWD_DIR]) mkdirSync(dir, { recursive: true });
