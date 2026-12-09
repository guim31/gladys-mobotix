// -----------------------------------------------------------------------------
// Scene actions: a success is green (resolved), every failure is red (thrown,
// with its message in the four languages). The signal output stays refused
// until allowed in the configuration.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE_CONFIG, createAll, createWorld, ids } from './helpers/world.js';

async function world(t, config = BASE_CONFIG) {
  const w = await createWorld({ config });
  t.after(() => w.app.stop());
  await createAll(w);
  return w;
}

function assertFailure(ack, pattern) {
  assert.equal(ack.success, false);
  assert.deepEqual(Object.keys(ack.error).sort(), ['de', 'en', 'es', 'fr']);
  assert.match(ack.error.fr, pattern);
}

test('refresh_snapshot sends a fresh image of the camera', async (t) => {
  const w = await world(t);
  const camera = ids(w.gladys, 'm16').device;
  const images = w.fake.cameraImages.length;
  w.clock.advance(10_000); // the image sent when the camera was added is no longer fresh
  const ack = await w.fake.sceneAction('refresh_snapshot', { camera });
  assert.equal(ack.success, true);
  assert.equal(w.fake.cameraImages.length, images + 1);
  assert.equal(w.fake.cameraImages.at(-1).device_external_id, camera);

  assertFailure(await w.fake.sceneAction('refresh_snapshot', { camera: 'nope' }), /Choisissez/);
  w.cameras.m16.online = false;
  w.clock.advance(10_000);
  assertFailure(await w.fake.sceneAction('refresh_snapshot', { camera }), /ne répond pas/);
});

test('play_sound plays a sound file of the camera', async (t) => {
  const w = await world(t);
  const camera = ids(w.gladys, 't26').device;
  const ack = await w.fake.sceneAction('play_sound', { camera, sound: 'Ding' });
  assert.equal(ack.success, true);
  assert.deepEqual(w.cameras.t26.commands, [{ action: 'sound', file: 'Ding' }]);

  assertFailure(await w.fake.sceneAction('play_sound', { camera, sound: 'Nope' }), /refusé/);
  assertFailure(await w.fake.sceneAction('play_sound', { camera, sound: ' ' }), /est vide/);
});

test('send_message sends a MxMessageSystem message', async (t) => {
  const w = await world(t);
  const camera = ids(w.gladys, 'm16').device;
  const ack = await w.fake.sceneAction('send_message', { camera, message: 'gladys_alarm' });
  assert.equal(ack.success, true);
  assert.deepEqual(w.cameras.m16.commands, [{ action: 'message', name: 'gladys_alarm' }]);
  assertFailure(await w.fake.sceneAction('send_message', { camera }), /est vide/);
});

test('trigger_output is refused until allowed, then triggers the profile once', async (t) => {
  const off = await world(t);
  const camera = ids(off.gladys, 't26').device;
  assertFailure(
    await off.fake.sceneAction('trigger_output', { camera, profile: 'Door' }),
    /pas autorisées/,
  );
  assert.deepEqual(off.cameras.t26.commands, []);

  const on = await world(t, { ...BASE_CONFIG, allow_outputs: true });
  const ack = await on.fake.sceneAction('trigger_output', { camera, profile: 'Door' });
  assert.equal(ack.success, true);
  assert.deepEqual(on.cameras.t26.commands, [{ action: 'sigout', profile: 'Door' }]);
  const requests = on.cameras.t26.requests.filter((path) => path.includes('sigout'));
  assert.equal(requests.length, 1, 'sent once, never retried');

  assertFailure(
    await on.fake.sceneAction('trigger_output', { camera, profile: 'Gate' }),
    /refusé la commande/,
  );
});
