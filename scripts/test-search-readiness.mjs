import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { parse } from 'parse5';
import middleware from '../middleware.js';
import { MARKDOWN_ROUTES, CONTENT_SIGNAL } from '../markdown-routes.mjs';

const base = 'https://www.a2b.sa';
const locales = { en:'en_US', ar:'ar_SA', de:'de_DE', it:'it_IT', es:'es_ES', fr:'fr_FR', 'zh-Hans':'zh_CN' };
const paths = Object.keys(MARKDOWN_ROUTES);
const sitemap = await readFile('sitemap.xml', 'utf8');
const entries = new Map([...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([,s]) =>
  [new URL(s.match(/<loc>([^<]+)<\/loc>/)[1]).pathname, s]));
assert.equal(paths.length, 65);
assert.deepEqual([...entries.keys()].sort(), [...paths].sort());
const graph = new Map();
const text = node => node.value ?? (node.childNodes || []).map(text).join('');
const attrs = node => Object.fromEntries((node.attrs || []).map(a => [a.name, a.value]));
const classes = node => (attrs(node).class || '').split(/\s+/);
function all(node, tag) {
  return (node.tagName === tag ? [node] : []).concat(...(node.childNodes || []).map(n => all(n, tag)));
}
const unique = (arr, label) => { assert.equal(arr.length, 1, label); return arr[0]; };
const visit = (path, method = 'GET', accept = 'text/html') =>
  middleware(new Request(base + path, {method, headers:{accept}}));
const localized = (lang, suffix) => (lang === 'en' ? '' : '/' + lang) + suffix || '/';
const seen = {title:new Set(), h1:new Set(), description:new Set()};
let combinations = 0, triads = 0, shareTags = 0;
for (const path of paths) {
  const stem = path.slice(1);
  let name = (stem ? stem + '/' : '') + 'index.html';
  try { await access(name); } catch { name = stem + '.html'; }
  const doc = parse(await readFile(name, 'utf8'));
  const links = all(doc,'link').map(attrs);
  const anchors = all(doc, 'a').map(attrs);
  const labels = all(doc, 'meta').map(attrs);
  const meta = key => unique(labels.filter(n => n.name === key || n.property === key), path + ' ' + key).content;
  const canonical = unique(links.filter(l => l.rel === 'canonical'), path + ' canonical').href;
  assert.equal(canonical, base + path);
  assert.doesNotMatch(meta('robots'), /noindex|nosnippet/i);
  for (const key of Object.keys(seen)) {
    const value = key === 'description' ? meta(key) : text(unique(all(doc,key), path + ' ' + key)).trim();
    assert.ok(value && !seen[key].has(value), path + ' empty or repeated ' + key);
    seen[key].add(value);
  }
  const html = visit(path);
  assert.equal(html.status, 200);
  assert.equal(html.headers.get('Content-Signal'), CONTENT_SIGNAL);
  assert.equal(visit(MARKDOWN_ROUTES[path].markdownPath).headers.get('X-Robots-Tag'), 'noindex, follow');
  graph.set(path, anchors.map(a => new URL(a.href, canonical)).filter(u => u.origin === base && paths.includes(u.pathname)).map(u => u.pathname));
  if (['/terms-and-conditions','/privacy-policy'].includes(path)) continue;
  const lang = path.split('/')[1] in locales ? path.split('/')[1] : 'en';
  const suffix = lang === 'en' ? (path === '/' ? '' : path) : path.slice(lang.length + 1);
  const el = attrs(all(doc, 'html')[0]);
  assert.equal(el.lang.split('-SA')[0], lang);
  assert.equal(el.dir, lang === 'ar' ? 'rtl' : 'ltr');
  if (!suffix.startsWith('/services/')) {
    assert.equal(el['data-static-i18n'], 'true', path);
    assert.equal(el['data-default-lang'], lang, path);
  }
  assert.equal(meta('og:locale'), locales[lang]);
  assert.equal(meta('og:url'), canonical);
  const xml = [...entries.get(path).matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)].map(([,k,v]) => [k,v]);
  const head = links.filter(l => l.hreflang).map(l => [l.hreflang,l.href]);
  assert.equal(head.length, 9, path);
  assert.deepEqual(head.sort(), xml.sort(), path);
  const targets = Object.fromEntries(head);
  assert.equal(targets['ar-SA'], targets.ar);
  assert.equal(targets['x-default'], targets.en);
  for (const k of Object.keys(locales)) {
    const to = localized(k, suffix);
    assert.equal(targets[k], base + to);
    assert.ok(anchors.some(a => a.hreflang === k && a.href === to), path + ' missing switch to ' + k);
    const redirect = visit(path + '?utm_source=qa&lang=' + k + '&gclid=test&private=omit&utm_medium=offline');
    assert.equal(redirect?.status, 308);
    assert.equal(redirect.headers.get('location'), base + to + '?utm_source=qa&gclid=test&utm_medium=offline');
    assert.equal(visit(to + '?utm_source=qa').status, 200);
    combinations++;
  }
  const schema = all(doc,'script').filter(n=>attrs(n).type === 'application/ld+json').map(n=>JSON.parse(text(n)));
  const cards = cls => all(doc, 'div').filter(node=> classes(node).includes(cls));
  if (!suffix) {
    for (const key of ['og:image','twitter:image']) {
      assert.equal(meta(key), base + '/images/truck_hero.jpg');
      shareTags++;
    }
    assert.ok(!schema.some(s=>s.geo || s.hasCredential), path + ' requires verification of optional claims');
    assert.equal(cards('contact-card').length, 3);
  } else if (suffix.startsWith('/services/')) {
    const service = unique(schema.filter(s=>s['@type']==='Service'), path);
    assert.equal(service.url, canonical);
    assert.equal(service['@id'], canonical + '#service');
    const checklist = unique(all(doc,'aside').filter(n=>classes(n).includes('service-checklist')),path + ' checklist');
    assert.ok(all(checklist,'li').length >= 4);
    assert.equal(cards('service-detail-card').length, 4);
  } else {
    const page = unique(schema.filter(s=>s['@type']==='WebPage'),path);
    assert.equal(page.url, canonical);
    assert.equal(page.breadcrumb.itemListElement.at(-1).item, canonical);
    if (suffix === '/fleet') {
      const names = cards('fleet-card').map(n=>text(unique(all(n,'h3'),path)).trim());
      assert.equal(names.length, 9);
      assert.deepEqual(page.mainEntity.itemListElement.map(n=>n.name),names);
    }
  }
  if (!suffix || suffix.startsWith('/services/')) {
    const groups = suffix ? [unique(cards('service-actions'), path + ' top links'), unique(cards('service-contact-links'), path + ' bottom links')] : cards('contact-card').slice(0,2);
    for (const group of groups) {
      const hrefs = all(group,'a').map(a=>attrs(a).href);
      for (const prefix of ['tel:', 'mailto:', 'https://wa.me/']) {
        assert.equal(hrefs.filter(h=>h.startsWith(prefix)).length,1, path + ' direct channel ' + prefix);
      }
      triads++;
    }
  }
}
const reachable = new Set(['/']);
for (const page of reachable) for (const other of graph.get(page)) reachable.add(other);
assert.equal(reachable.size, paths.length, 'Unreachable from the homepage using regular HTML links');
assert.deepEqual([combinations, triads, shareTags], [441,84,14]);
for (const path of ['/api/mcp','/api/agent-concierge','/docs/test','/data/company.json','/auth','/privacy-policy','/terms-and-conditions','/random','/ar.md','/saudi-freight/gcc-to-ksa']) {
  assert.notEqual(visit(path + '?lang=fr')?.status,308,path);
}
assert.equal(visit('/fleet?lang=de','POST').status,200);
assert.equal(visit('/ar/fleet/?lang=de','HEAD').headers.get('location'),base+'/de/fleet');
assert.equal(visit('/fleet?lang=__proto__').status,200);
assert.equal(visit('/?lang=en&lang=fr').headers.get('location'),base + '/');
assert.equal(CONTENT_SIGNAL, 'search=yes, ai-input=yes, ai-train=no');
const image = await readFile('images/truck_hero.jpg');
assert.equal(image.readUInt16BE(),0xffd8);
assert.equal(image.readUInt16BE(image.length-2),0xffd9);
await access('cli/README.md');
console.log('Search checks passed. 65 reachable pages, 441 language switches, 84 direct contact groups, 14 share tags.');
