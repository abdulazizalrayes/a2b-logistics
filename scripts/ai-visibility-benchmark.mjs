import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';

const readJson = async file => JSON.parse(await readFile(new URL('../' + file, import.meta.url), 'utf8'));
const baseline = await readJson('data/ai-visibility-queries.json');
const paired = await readJson('scripts/fixtures/ai-visibility-prompts.json');
const sitemap = await readFile(new URL('../sitemap.xml', import.meta.url), 'utf8');
const site = 'https://www.a2b.sa';
const publicUrls = new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]));
// The placeholder for additional owner-approved engines is not a measurement target.
const engines = baseline.measurementTargets.filter(name => !name.startsWith('other '));
const seriesNames = ['paired', 'legacy'];
const today = () => new Date().toISOString().slice(0, 10);
const blank = {
  status: 'UNTESTED', date: null, a2bMentioned: null, a2bRankOrPosition: null,
  sourceUrls: [], citedUrls: [], factsCorrect: null, verifiedAgainst: []
};

function prompts(series) {
  if (series === 'legacy') {
    return baseline.querySets.flatMap(group => group.queries.map(query => ({
      category: group.category, kind: /\ba2b\b/i.test(query) ? 'brand' : 'generic',
      locale: 'en-SA', query, referenceUrl: site + '/'
    })));
  }
  return paired.flatMap(({ id, kind, path, en, ar }) => [
    { category: id, kind, locale: 'en-SA', query: en, referenceUrl: site + path },
    { category: id, kind, locale: 'ar-SA', query: ar, referenceUrl: site + (path === '/' ? '/ar' : '/ar' + path) }
  ]);
}

export function scorecard(series = 'paired', engine = 'all') {
  if (!seriesNames.includes(series) || (engine !== 'all' && !engines.includes(engine)))
    throw new Error('Unknown prompt series or engine.');
  const targets = engine === 'all' ? engines : [engine];
  const rows = prompts(series).flatMap(prompt => {
    if (!publicUrls.has(prompt.referenceUrl)) throw new Error('Check benchmark reference against the sitemap.');
    return targets.map(name => ({ ...prompt, engine: name, ...structuredClone(blank) }));
  });
  return { version: 2, company: baseline.company, series, engine, rows };
}

// Record only public A2B URLs. No raw answers, tracking parameters, private paths,
// usernames, contact details, account URLs or additional free-text fields.
function publicLinks(value) {
  return Array.isArray(value) && value.every(url => publicUrls.has(url)) && new Set(value).size === value.length;
}

function check(row, template, number) {
  const invalid = () => { throw new Error('Invalid observation or modified prompt at row ' + number); };
  if (!row || !isDeepStrictEqual({ ...row, ...blank }, template)) invalid();
  if (row.status === 'UNTESTED') {
    if (!isDeepStrictEqual(row, template)) invalid();
    return;
  }
  const { date, a2bMentioned, a2bRankOrPosition: rank, factsCorrect, sourceUrls, citedUrls, verifiedAgainst } = row;
  if (row.status !== 'MEASURED' || typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date)
      || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date || date > today()
      || typeof a2bMentioned !== 'boolean' || ![null, true, false].includes(factsCorrect)
      || ![sourceUrls, citedUrls, verifiedAgainst].every(publicLinks)) invalid();
  if (rank !== null && (!Number.isSafeInteger(rank) || rank < 1 || !a2bMentioned)) invalid();
  if ((factsCorrect !== null) !== (verifiedAgainst.length > 0) || (!a2bMentioned && factsCorrect !== null)) invalid();
}

export function summarize(card) {
  const template = scorecard(card.series, card.engine);
  if (!Array.isArray(card.rows) || template.rows.length !== card.rows.length ||
      !isDeepStrictEqual({ ...card, rows: [] }, { ...template, rows: [] }))
    throw new Error('Invalid scorecard or missing rows.');
  const groups = new Map();
  card.rows.forEach((row, index) => {
    check(row, template.rows[index], index + 1);
    const { engine, locale, kind } = row;
    const key = [engine, locale, kind].join('|');
    if (!groups.has(key)) groups.set(key, {
      engine, locale, kind, firstDate: null, lastDate: null, measured: 0, untested: 0,
      mentions: 0, linked: 0, cited: 0, factsChecked: 0, factsCorrect: 0
    });
    const group = groups.get(key);
    if (row.status === 'UNTESTED') { group.untested++; return; }
    group.measured++;
    if (!group.firstDate || row.date < group.firstDate) group.firstDate = row.date;
    if (!group.lastDate || row.date > group.lastDate) group.lastDate = row.date;
    if (row.a2bMentioned) group.mentions++;
    if (row.sourceUrls.length) group.linked++;
    if (row.citedUrls.length) group.cited++;
    if (row.factsCorrect !== null) group.factsChecked++;
    if (row.factsCorrect) group.factsCorrect++;
  });
  const results = [...groups.values()].map(group => ({
    ...group,
    mentionShare: group.measured ? group.mentions / group.measured : null,
    citationShare: group.measured ? group.cited / group.measured : null,
    accuracy: group.factsChecked ? group.factsCorrect / group.factsChecked : null
  }));
  return { series: card.series, measured: results.reduce((sum, g) => sum + g.measured, 0),
    untested: results.reduce((sum, g) => sum + g.untested, 0), results };
}

async function main() {
  const { values } = parseArgs({ options: {
    summary: { type: 'string' }, out: { type: 'string' }, legacy: { type: 'boolean' }, engine: { type: 'string' }
  } });
  if (values.summary) {
    if (values.out || values.legacy || values.engine) throw new Error('Use --summary only with the scorecard path.');
    console.log(JSON.stringify(summarize(JSON.parse(await readFile(values.summary, 'utf8'))), null, 2));
    return;
  }
  const card = scorecard(values.legacy ? 'legacy' : 'paired', values.engine);
  const output = values.out || join('reports', 'ai-visibility-benchmark-' + today() + '.json');
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(card, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log('Created ' + card.rows.length + ' UNTESTED prompts in ' + output + '. No engines queried.');
}

if (import.meta.main) main().catch(error => {
  // Never echo file contents, URLs, prompts or parser excerpts on validation failure.
  if (error.code === 'EEXIST') console.error('Scorecard already exists. Choose a new path with --out.');
  else if (/^Invalid observation/.test(error.message)) console.error(error.message);
  else console.error('Unable to process benchmark. Check arguments, template and JSON against docs/AI_VISIBILITY_BENCHMARK.md.');
  process.exitCode = 1;
});
