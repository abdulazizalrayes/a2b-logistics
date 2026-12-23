import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function createLink(href, textContent = '') {
  return {
    href,
    textContent,
    attributes: { href },
    getAttribute(name) {
      return this[name] ?? this.attributes[name] ?? null;
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    insertAdjacentElement(_position, element) {
      this.insertedElement = element;
    }
  };
}

function createCard() {
  const phoneLink = createLink('tel:+966553846446', '+966 55 384 6446');
  return {
    phoneLink,
    querySelector(selector) {
      if (selector === 'a[href*="wa.me/"]') return this.whatsappLink || null;
      if (selector === 'a[href="tel:+966553846446"]') return phoneLink;
      return null;
    }
  };
}

const listeners = {};
const cards = [createCard(), createCard(), createCard()];
const document = {
  addEventListener(name, handler) {
    listeners[name] = handler;
  },
  querySelectorAll(selector) {
    assert.equal(selector, '.contact-grid .contact-card');
    return cards;
  },
  createElement(tagName) {
    assert.equal(tagName, 'a');
    return createLink('');
  }
};
const window = {
  dataLayer: [],
  location: { href: 'https://www.a2b.sa/' }
};

vm.runInNewContext(fs.readFileSync('assets/js/analytics.js', 'utf8'), {
  document,
  window,
  Array,
  URL,
  encodeURIComponent
});

listeners.DOMContentLoaded();

for (const card of cards.slice(0, 2)) {
  const link = card.phoneLink.insertedElement;
  assert.ok(link, 'WhatsApp link should follow the phone link');
  assert.equal(link.target, '_blank');
  assert.equal(link.rel, 'noopener');
  assert.equal(link.textContent, 'WhatsApp');
  assert.match(link.href, /^https:\/\/wa\.me\/966553846446\?text=/);
  assert.equal(
    decodeURIComponent(new URL(link.href).searchParams.get('text')),
    'Hello a2b Logistics, I am contacting you through the a2b website regarding a logistics requirement.'
  );
}
assert.equal(cards[2].phoneLink.insertedElement, undefined, 'Non-buyer contact cards should remain unchanged');

const whatsappLink = cards[0].phoneLink.insertedElement;
listeners.click({ target: { closest: () => whatsappLink } });

const eventEntries = window.dataLayer.filter((entry) => entry[0] === 'event');
const events = eventEntries.map((entry) => entry[1]);
assert.deepEqual(events, ['whatsapp_click', 'contact_click', 'generate_lead']);
assert.equal(eventEntries[0][2].page_location, 'https://www.a2b.sa/');
assert.equal(eventEntries[1][2].contact_type, 'whatsapp');

assert.equal(eventEntries[2][2].contact_method, 'whatsapp');
console.log('WhatsApp contact-click analytics tests passed; generate_lead remains a click signal.');

// All values are synthetic. No browser navigation, messages or live analytics.
const contactExamples = {
  phone: 'tel:+15550100',
  email: 'mailto:test@example.invalid?subject=private-marker',
  whatsapp: 'https://wa.me/15550100?text=private-marker',
};
window.location.origin = 'https://www.a2b.sa';
let taps = 0;
for (const lang of ['en', 'ar', 'fr', 'de', 'es', 'it', 'zh-Hans']) {
  for (const page of ['home','fleet','careers','vendors','service']) {
    const path = ((lang === 'en' ? '' : '/' + lang) + (page === 'home' ? '' : page === 'service' ? '/services/warehousing' : '/' + page)) || '/';
    window.location.href = window.location.origin + path + '?utm_source=private-marker#test';
    for (const [channel, href] of Object.entries(contactExamples)) {
      window.dataLayer.length = 0;
      const link = createLink(href, 'private-marker');
      listeners.click({target:{closest:()=>link}});
      assert.deepEqual(window.dataLayer.map(e=>e[1]), [channel + '_click','contact_click','generate_lead']);
      const params = window.dataLayer[1][2];
      assert.equal(params.contact_type, channel);
      assert.equal(params.page_type, page);
      assert.equal(params.service, page === 'service' ? 'warehousing' : 'none');
      assert.equal(params.page_language, lang);
      assert.equal(params.contact_context, ['careers','vendors'].includes(page) ? page : 'commercial');
      assert.equal(params.page_location, window.location.origin + path);
      assert.doesNotMatch(JSON.stringify(window.dataLayer), /private-marker|15550100|example.invalid|link_url|link_text|event_label/);
      taps++;
    }
    window.dataLayer.length = 0;
    listeners.click({target:{closest:()=>createLink(window.location.origin + (lang === 'en' ? '/' : '/' + lang) + '#contact')}});
    assert.deepEqual(window.dataLayer.map(e=>e[1]), ['cta_click']);
  }
}
window.dataLayer.length = 0;
listeners.click({target:{closest:()=>createLink('https://invalid.example/#contact')}});
assert.equal(window.dataLayer.length, 0);
listeners.submit({target:{id:'private-marker'}});
assert.deepEqual(window.dataLayer.map(e=>e[1]), ['form_submit_attempt']);
assert.doesNotMatch(JSON.stringify(window.dataLayer), /private-marker/);
for (const from of ['careers','vendors','contact','private-marker']) {
  window.location.search = '?from=' + from;
  window.dataLayer.length = 0;
  vm.runInNewContext(fs.readFileSync('assets/js/thankyou.js', 'utf8'), {
    document: { getElementById:()=>null }, window, URLSearchParams
  });
  assert.deepEqual(window.dataLayer.map(e=>e[1]), ['journey_return_view']);
  assert.doesNotMatch(JSON.stringify(window.dataLayer),/private-marker/);
}
console.log(taps + ' synthetic direct contact actions passed across seven languages. No delivery or conversion inferred.');

// Exercise the actual companion script and guard against double installation
// of element-level phone or email handlers on the home and service templates.
let scrollHandlers = 0;
vm.runInNewContext(fs.readFileSync('assets/js/home.js','utf8'), {
  document: {
    readyState: 'complete',
    getElementById: () => null,
    querySelectorAll(selector) {
      assert.equal(selector, 'a[href^="#"]');
      return [];
    }
  },
  window: { addEventListener(name) { if (name === 'scroll') scrollHandlers++; } }
});
assert.equal(scrollHandlers, 2);
