// -----------------------------------------------------------------------------
// The dashboard widget: valid for the core (validateWidgetContent), within its
// budget, in the four languages, with its optional blocks hidden on request.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { BASE_CONFIG, createAll, createWorld, ids } from './helpers/world.js';

async function world(t, options) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

const get = async (w, settings = {}, language = 'fr') => {
  const ack = await w.fake.widgetGet('mobotix', { settings, language });
  assert.equal(ack.success, true, JSON.stringify(ack.error));
  return ack.data.content ?? ack.data;
};

function assertBudget(content) {
  validateWidgetContent(content);
  assert.ok(content.components.length <= 8);
  assert.ok(content.components.filter((component) => component.type === 'text').length <= 2);
}

test('tiles, last events and the state of each camera, in every language', async (t) => {
  const w = await world(t);
  await createAll(w);
  w.cameras.m16.set('LEV.DATE', '2026-12-01 10:05:00');
  await w.read(20_000);
  w.cameras.t26.online = false;
  await w.read();
  await w.read();
  for (const language of ['en', 'fr', 'de', 'es']) {
    const content = await get(w, {}, language);
    assertBudget(content);
    const types = content.components.map((component) => component.type);
    assert.deepEqual(types, ['value', 'value', 'card-list', 'status']);
    assert.equal(content.components[0].value, '1/2');
    assert.equal(content.components[1].value, 1);
  }
  const content = await get(w);
  assert.equal(content.components[2].items[0].title, 'MOBOTIX mx10-10-11-12');
  assert.deepEqual(
    content.components[3].items.map((item) => item.value),
    ['En ligne · 38.5 °C', 'Hors ligne'],
  );
  assert.ok(w.fake.widgetRefreshes.length > 0, 'events and state changes nudge the widget');
});

test('one camera, the blocks hidden, the names given in Gladys', async (t) => {
  const w = await world(t);
  const [m16] = w.fake.discoveredDevices;
  await w.fake.deviceCreated({ ...m16, name: 'Entrée' });
  const content = await get(w, {
    camera: ids(w.gladys, 'm16').device,
    show_events: false,
    show_status: false,
  });
  assertBudget(content);
  assert.deepEqual(
    content.components.map((component) => component.type),
    ['value', 'value'],
  );
  assert.equal(content.components[0].value, '1/1');

  const shown = await get(w, { camera: ids(w.gladys, 'm16').device });
  assert.equal(shown.components.at(-1).items[0].label, 'Entrée');
  assert.equal(shown.components[2].type, 'text', 'no event yet: a caption says so');
});

test('a message when nothing is configured or the camera is gone', async (t) => {
  const empty = await world(t, { config: { ...BASE_CONFIG, hosts: '' } });
  const content = await get(empty, {}, 'de');
  assertBudget(content);
  assert.match(content.components[0].text, /Keine Kameraadresse/);

  const w = await world(t);
  const gone = await get(w, { camera: 'ext:test-integration:mobotix:000000000000' }, 'es');
  assert.match(gone.components[0].text, /ya no está configurada/);
});
