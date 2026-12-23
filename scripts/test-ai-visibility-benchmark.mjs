import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { scorecard, summarize } from './ai-visibility-benchmark.mjs';

const untouched = scorecard();
const baseline = summarize(untouched);
assert.equal(baseline.measured, 0);
assert.equal(baseline.untested, 168);
assert.equal(baseline.results.length, 24);
assert.ok(baseline.results.every(group => group.mentionShare === null && group.citationShare === null && group.accuracy === null));
assert.equal(summarize(scorecard('legacy')).untested, 114);
const oneEngine = scorecard('paired', 'Google Search');
assert.equal(new Set(oneEngine.rows.map(row => row.query)).size, 28);
for (const row of oneEngine.rows) {
  assert.equal(/\ba2b\b/i.test(row.query), row.kind === 'brand');
  assert.equal(/\p{Script=Arabic}/u.test(row.query), row.locale === 'ar-SA');
  assert.equal(oneEngine.rows.filter(item => item.category === row.category && item.kind === row.kind && item.locale !== row.locale).length, 1);
  assert.equal(row.referenceUrl.startsWith('https://www.a2b.sa/ar'), row.locale === 'ar-SA');
  assert.ok(!row.citedUrls.length && !row.sourceUrls.length && !row.verifiedAgainst.length);
}
assert.throws(() => scorecard('paired', 'invented engine'));
const measured = structuredClone(oneEngine);
const [first, second, third] = measured.rows.filter(row => row.locale === 'ar-SA' && row.kind === 'generic');
Object.assign(first, {
  status: 'MEASURED', date: '2026-06-30', a2bMentioned: true, a2bRankOrPosition: 2,
  citedUrls: [first.referenceUrl, 'https://www.a2b.sa/'], verifiedAgainst: [first.referenceUrl], factsCorrect: true
});
Object.assign(second, { status: 'MEASURED', date: '2026-06-28', a2bMentioned: false });
Object.assign(third, {
  status: 'MEASURED', date: '2026-06-29', a2bMentioned: true,
  sourceUrls: [third.referenceUrl], verifiedAgainst: [third.referenceUrl], factsCorrect: false
});
const summary = summarize(measured);
assert.equal(summary.measured, 3);
assert.equal(summary.untested, 25);
assert.deepEqual(summary.results.find(group => group.measured), {
  engine: 'Google Search', locale: 'ar-SA', kind: 'generic', firstDate: '2026-06-28', lastDate: '2026-06-30',
  measured: 3, untested: 4, mentions: 2, linked: 1, cited: 1, factsChecked: 2, factsCorrect: 1,
  mentionShare: 2 / 3, citationShare: 1 / 3, accuracy: 0.5
});
assert.ok(summary.results.filter(group => group.measured === 0).every(group => group.mentionShare === null));
for (const change of [
  { status: 'UNTESTED' }, { status: 'LIVE' }, { date: null }, { date: '2026-02-30' }, { date: '2999-12-31' },
  { a2bMentioned: null }, { a2bMentioned: false }, { a2bRankOrPosition: 0 }, { verifiedAgainst: [] },
  { citedUrls: ['https://www.a2b.sa/?q=synthetic'] }, { sourceUrls: ['https://www.a2b.sa/private'] },
  { citedUrls: ['https://example.invalid/'] }, { rawAnswer: 'synthetic' }, { engine: 'other' }, { query: 'modified' },
  { locale: 'de' }, { category: 'other' }
]) {
  const malformed = structuredClone(measured);
  Object.assign(malformed.rows[measured.rows.indexOf(first)], change);
  assert.throws(() => summarize(malformed), /Invalid observation/);
}
const incomplete = structuredClone(measured);
incomplete.rows.pop();
assert.throws(() => summarize(incomplete), /missing rows/);

// Exercise the CLI in an isolated scratch directory, never in the owner's actual scorecard.
const dir = await mkdtemp(join(process.cwd(), '.a2b-benchmark-test-'));
try {
  const output = join(dir, 'synthetic.json');
  const run = (...args) => spawnSync(process.execPath, ['scripts/ai-visibility-benchmark.mjs', ...args], { encoding: 'utf8' });
  const generated = run('--engine', 'Google Search', '--out', output);
  assert.equal(generated.status, 0);
  assert.deepEqual(JSON.parse(await readFile(output, 'utf8')), oneEngine);
  assert.equal(run('--out', output).status, 1);
  assert.equal(JSON.parse(run('--summary', output).stdout).untested, 28);
} finally {
  await rm(dir, { recursive: true, force: true });
}
console.log('Offline benchmark passed. Paired EN/AR prompts, separate legacy set, denominators, privacy and overwrite protection checked.');
