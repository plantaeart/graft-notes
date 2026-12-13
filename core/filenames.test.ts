import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileNameOf } from './filenames.ts';

test('T-NOTES-UNIT-006 a file name is a safe slug plus the id, never a path, whatever the title or id', () => {
	assert.equal(fileNameOf({ title: 'Hello, World!', id: 'n1' }), 'hello-world-n1.md');
	assert.equal(fileNameOf({ title: 'Café crème', id: 'n2' }), 'cafe-creme-n2.md');
	const hostileTitles = ['../../etc/passwd', 'a/b\\c', '..', '', ' ..\\..\\x', '日本語', 'x'.repeat(500), 'a\u0000b', '.hidden', 'CON:'];
	const hostileIds = ['../x', 'a/b', '..', 'N1', 'a.b', '', '/abs', 'é\\'];
	for (const title of hostileTitles)
		for (const id of hostileIds) {
			const name = fileNameOf({ title, id });
			assert.match(name, /^[a-z0-9][a-z0-9_-]*\.md$/, `${JSON.stringify({ title, id })} -> ${name}`);
			assert.ok(!name.includes('..') && !name.includes('/') && !name.includes('\\'));
			assert.ok(name.length <= 120);
		}
});
