// Checks specs/**/S-*.md against the tests: frontmatter, acceptance coverage, and test codes (S-NOTES-* / T-NOTES-*).
// Run: node scripts/spec-check.ts
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const STATUSES = ['draft', 'approved', 'implemented', 'deprecated', 'removed'];
const TEST_DIRS = ['core', 'tests'];
const errors: string[] = [];
const fail = (where: string, message: string) => errors.push(`${where}: ${message}`);

const walk = (dir: string): string[] =>
	readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
		const path = join(dir, e.name);
		return e.isDirectory() ? (e.name === 'node_modules' ? [] : walk(path)) : [path];
	});

/** The `- item` list under `key:` of the front matter. */
const list = (front: string, key: string): string[] => {
	const m = new RegExp(`^${key}:[ \\t]*\\n((?:[ \\t]+-[ \\t]+.*\\n?)*)`, 'm').exec(front);
	return m ? [...m[1].matchAll(/-[ \t]+(\S+)/g)].map((x) => x[1]) : [];
};
const scalar = (front: string, key: string) => new RegExp(`^${key}:[ \\t]*(.+)$`, 'm').exec(front)?.[1].trim();

// Test titles: code -> files that carry it in a test title.
const titles = new Map<string, string[]>();
for (const file of TEST_DIRS.filter(existsSync).flatMap(walk).filter((f) => /\.(test|e2e)\.ts$/.test(f)))
	for (const m of readFileSync(file, 'utf8').matchAll(/\b(?:test|it)\(\s*(['"`])(T-[A-Z]+-[A-Z0-9]+-\d+)\b/g))
		titles.set(m[2], [...(titles.get(m[2]) ?? []), file]);
for (const [code, files] of titles) if (files.length > 1) fail(code, `used in ${files.length} test titles: ${files.join(', ')}`);

const specFiles = walk('specs').filter((f) => /S-[A-Z]+-\d+\.md$/.test(f));
const codes = new Set<string>();
const named = new Set<string>();
const parsed = specFiles.map((file) => {
	const text = readFileSync(file, 'utf8');
	const front = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? '';
	return { file, text, front, code: scalar(front, 'code') ?? '' };
});
for (const { code } of parsed) codes.add(code);

for (const { file, text, front, code } of parsed) {
	if (!front) fail(file, 'no front matter');
	if (!file.endsWith(`${code}.md`)) fail(file, `code ${code} does not match the file name`);
	const type = scalar(front, 'type');
	if (type !== code.split('-')[1]) fail(file, 'type must equal the area of the code');
	const status = scalar(front, 'status') ?? '';
	if (!STATUSES.includes(status)) fail(file, `status "${status}" is not one of ${STATUSES.join(', ')}`);
	if ((scalar(front, 'title') ?? '').length > 80 || !scalar(front, 'title')) fail(file, 'title missing or over 80 characters');
	if ((scalar(front, 'summary') ?? '').length > 140 || !scalar(front, 'summary')) fail(file, 'summary missing or over 140 characters');
	for (const ref of list(front, 'refs')) if (!existsSync(ref)) fail(file, `ref ${ref} does not exist`);
	for (const rel of list(front, 'related')) if (!codes.has(rel)) fail(file, `related ${rel} is not a spec`);

	const tests = list(front, 'tests');
	const acceptance = /## Acceptance\n([\s\S]*?)(?=\n## |$)/.exec(text)?.[1] ?? '';
	const items = [...acceptance.matchAll(/^- (A\d+) \(([^)]*)\).*\[([^\]]*)\]\s*$/gm)];
	const inAcceptance = new Set(items.flatMap((i) => i[3].split(/[,\s]+/).filter(Boolean)));
	if ([...inAcceptance].sort().join() !== [...tests].sort().join()) fail(file, 'tests: must equal the codes named in Acceptance');
	for (const t of tests) named.add(t);
	const covered = new Set(items.flatMap((i) => i[2].split(/[,\s]+/)));
	for (const m of text.matchAll(/^- ([RI]\d+) /gm))
		if (!covered.has(m[1])) {
			// A rule must be covered; an invariant without its own scenario is reported, not fatal (the spec is the owner's).
			if (m[1].startsWith('R')) fail(file, `${m[1]} is not covered by an Acceptance item`);
			else console.warn(`warning: ${file}: ${m[1]} is not covered by an Acceptance item`);
		}
	if (status === 'implemented')
		for (const t of tests) if (!titles.has(t)) fail(file, `${t} is named by an implemented spec but no test title carries it`);
}
for (const code of titles.keys()) if (!named.has(code)) fail(code, 'a test title carries a code no spec names');

if (errors.length) {
	console.error(errors.join('\n'));
	process.exit(1);
}
console.log(`spec-check: ${parsed.length} specs, ${titles.size} test codes: PASS`);
