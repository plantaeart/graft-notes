// After AFE is up: install this Graft for everyone (an add-on keeps its modules) and give it the vault folder, read-write.
import { GRAFT_DIR, GRAFT_ID, PORT, TOKEN, VAULT_DIR } from './env.ts';

const base = `http://127.0.0.1:${PORT}`;
const headers = { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' };

async function post(path: string, body: unknown): Promise<void> {
	const res = await fetch(`${base}${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
	if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
}

export default async function setup(): Promise<void> {
	await post('/api/grafts', { scope: 'server', source: GRAFT_DIR });
	await post(`/api/graft-grants/${GRAFT_ID}`, { place: 'server', path: VAULT_DIR, label: 'Vault', mode: 'read-write' });
}
