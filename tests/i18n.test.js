import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_LANGUAGE, LANGUAGE_CODES, formatTemplate, translations } from '../i18n.js';
import { CART_TYPES, createSimulation, updateSimulation } from '../simulation.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const reference = translations[DEFAULT_LANGUAGE];

function htmlKeys(attribute) {
  return [...html.matchAll(new RegExp(`${attribute}="([^"]+)"`, 'g'))].map((match) => match[1]);
}

test('Engels is de default en alle drie de talen zijn beschikbaar', () => {
  assert.equal(DEFAULT_LANGUAGE, 'en');
  assert.deepEqual(LANGUAGE_CODES, ['nl', 'en', 'it']);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<option value="en" selected>English<\/option>/);
  assert.match(html, /<option value="nl">Nederlands<\/option>/);
  assert.match(html, /<option value="it">Italiano<\/option>/);
});

test('alle HTML-vertaalsleutels bestaan in elke taal', () => {
  const keys = new Set([
    ...htmlKeys('data-i18n'),
    ...htmlKeys('data-i18n-aria-label'),
    ...htmlKeys('data-i18n-content')
  ]);

  assert.ok(keys.size > 40);
  for (const code of LANGUAGE_CODES) {
    const strings = translations[code].static;
    assert.deepEqual(Object.keys(strings).sort(), Object.keys(reference.static).sort(), `${code}: statische sleutels`);
    for (const key of keys) {
      assert.ok(strings[key], `${code}: ontbrekende HTML-sleutel ${key}`);
    }
  }
});

test('statussen, karren en gebeurtenissen hebben volledige vertalingen', () => {
  for (const code of LANGUAGE_CODES) {
    const language = translations[code];
    assert.deepEqual(Object.keys(language.status).sort(), Object.keys(reference.status).sort());
    assert.deepEqual(Object.keys(language.events).sort(), Object.keys(reference.events).sort());
    assert.deepEqual(Object.keys(language.carts).sort(), Object.keys(reference.carts).sort());

    for (const cart of CART_TYPES) {
      const translatedCart = language.carts[cart.id];
      assert.ok(translatedCart.label);
      assert.ok(translatedCart.shortLabel);
      assert.ok(translatedCart.symbolLabel);
    }

    for (const template of Object.values(language.events)) {
      const result = formatTemplate(template, { cart: 'Cart', vlm: '01', count: 5 });
      assert.doesNotMatch(result, /\{(?:cart|vlm|count)\}/);
    }
  }
});

test('simulatiegebeurtenissen zijn taalneutraal en vertaalbaar', () => {
  const state = createSimulation();
  let sawPutawayEvent = false;
  for (let index = 0; index < 2000; index += 1) {
    updateSimulation(state, 0.05);
    sawPutawayEvent ||= state.events.some((event) => event.messageKey.startsWith('putaway'));
  }

  assert.ok(sawPutawayEvent);
  assert.ok(state.events.length > 0);
  for (const event of state.events) {
    assert.ok(reference.events[event.messageKey]);
    assert.ok(reference.carts[event.params.cartId]);
    assert.equal(event.message, undefined);
    for (const code of LANGUAGE_CODES) {
      const language = translations[code];
      const result = formatTemplate(language.events[event.messageKey], {
        cart: language.carts[event.params.cartId].label,
        vlm: '01',
        count: event.params.count ?? 0
      });
      assert.doesNotMatch(result, /\{(?:cart|vlm|count)\}/);
    }
  }
});

test('formatTemplate vervangt alle placeholders', () => {
  assert.equal(
    formatTemplate('{cart} start bij VLM {vlm} met {count} picks', { cart: 'Blauw', vlm: '02', count: 3 }),
    'Blauw start bij VLM 02 met 3 picks'
  );
});
