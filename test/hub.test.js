// -----------------------------------------------------------------------------
// The integration end to end, against the SDK's fake Gladys and two fake
// MOBOTIX cameras (test/helpers/fakeMobotix.js): discovery, states, events,
// images, offline cameras, a refused password, the own timer, quiet logs.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_CONFIG,
  FakeMobotix,
  MACS,
  PASSWORD,
  createAll,
  createCameras,
  createWorld,
  ids,
} from './helpers/world.js';

async function world(t, options) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

const keysOf = (device) => device.features.map((feature) => feature.external_id.split(':').pop());

/** Capture the lines of the SDK logger at a level. */
function captureLogs(t, level = 'info') {
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  t.after(() => {
    process.env.LOG_LEVEL = previous;
  });
  const lines = [];
  const record = (...args) => lines.push(args.map(String).join(' '));
  t.mock.method(console, 'log', record);
  t.mock.method(console, 'error', record);
  t.mock.method(console, 'warn', record);
  return { lines, clear: () => lines.splice(0) };
}

test('discovers one device per camera, with the sensors it has', async (t) => {
  const w = await world(t);
  const [m16, t26] = w.fake.discoveredDevices;
  assert.equal(m16.external_id, ids(w.gladys, 'm16').device);
  assert.equal(m16.name, 'MOBOTIX mx10-10-11-12');
  assert.equal(m16.should_poll, false);
  assert.deepEqual(keysOf(m16), [
    'image',
    'motion',
    'pir',
    'illuminance',
    'internal_temperature',
    'input',
  ]);
  // The door station prints its missing sensors unreplaced: no PIR, no input.
  assert.deepEqual(keysOf(t26), [
    'image',
    'motion',
    'illuminance',
    'internal_temperature',
    'outdoor_temperature',
  ]);
  assert.deepEqual(w.fake.connectionStatus, { connected: true });
});

test('publishes nothing before the cameras are added, everything once they are', async (t) => {
  const w = await world(t);
  assert.equal(w.fake.states.length, 0);
  await createAll(w);
  const m16 = ids(w.gladys, 'm16');
  assert.equal(w.fake.lastState(m16.feature('illuminance')), 230);
  assert.equal(w.fake.lastState(m16.feature('internal_temperature')), 38.5);
  assert.equal(w.fake.lastState(m16.feature('motion')), 0);
  assert.equal(w.fake.lastState(m16.feature('pir')), 0);
  assert.equal(w.fake.lastState(m16.feature('input')), 0);
  assert.equal(w.fake.lastState(ids(w.gladys, 't26').feature('outdoor_temperature')), 4.5);
  // A fresh image and the local badge for each camera added.
  assert.equal(w.fake.cameraImages.length, 2);
  assert.ok(w.fake.cameraImages[0].image.startsWith('image/jpg;base64,/9'));
  assert.deepEqual(
    w.fake.transports.map((entry) => entry.transport),
    ['local', 'local'],
  );
});

test('publishes only the changes, then the PIR threshold and motion', async (t) => {
  const w = await world(t);
  await createAll(w);
  const count = w.fake.states.length;
  await w.read();
  assert.equal(w.fake.states.length, count, 'nothing changed, nothing sent');

  const m16 = ids(w.gladys, 'm16');
  w.cameras.m16.set('SEN.VM1', '1,3');
  w.cameras.m16.set('SEN.PIR', '75');
  w.cameras.m16.set('SEN.INA', '1');
  w.cameras.m16.set('SEN.LXR', '1234.6');
  await w.read();
  assert.equal(w.fake.lastState(m16.feature('motion')), 1);
  assert.equal(w.fake.lastState(m16.feature('pir')), 1);
  assert.equal(w.fake.lastState(m16.feature('input')), 1);
  assert.equal(w.fake.lastState(m16.feature('illuminance')), 1235);
  assert.equal(w.fake.states.length, count + 4);

  w.cameras.m16.set('SEN.VM1', '');
  w.cameras.m16.set('SEN.PIR', '49');
  await w.read();
  assert.equal(w.fake.lastState(m16.feature('motion')), 0);
  assert.equal(w.fake.lastState(m16.feature('pir')), 0);
});

test('reads the cameras on its own timer, without Gladys polling', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const clock = { time: 0, now: () => clock.time };
  const w = await world(t, { timers: true, clock: { ...clock, advance() {} } });
  await createAll(w);
  const before = w.cameras.m16.requests.length;
  w.cameras.m16.set('SEN.VM1', '2');
  clock.time += 5000;
  t.mock.timers.tick(5000);
  await w.hub.reading;
  assert.ok(w.cameras.m16.requests.length > before);
  assert.equal(w.fake.lastState(ids(w.gladys, 'm16').feature('motion')), 1);
});

test('a new event of the camera: a fresh image and the scene trigger', async (t) => {
  const w = await world(t);
  await createAll(w);
  const images = w.fake.cameraImages.length;
  w.cameras.m16.set('LEV.DATE', '2026-12-01 10:00:07');
  await w.read(20_000);
  assert.equal(w.fake.cameraImages.length, images + 1);
  assert.deepEqual(w.fake.sceneEvents, [
    {
      key: 'event_recorded',
      data: {
        camera: ids(w.gladys, 'm16').device,
        camera_name: 'MOBOTIX mx10-10-11-12',
        event_date: '2026-12-01 10:00:07',
      },
    },
  ]);
  // Same date again: no new event.
  await w.read();
  assert.equal(w.fake.sceneEvents.length, 1);
  assert.equal(w.hub.view().cameras[0].eventsToday, 1);
});

test('the first reading after a start never counts as an event', async (t) => {
  const w = await world(t);
  await createAll(w);
  await w.read();
  assert.deepEqual(w.fake.sceneEvents, []);
});

test('a camera that stops answering: unreachable, camera_offline once, back online', async (t) => {
  const w = await world(t);
  await createAll(w);
  w.cameras.t26.online = false;
  await w.read();
  assert.equal(w.fake.sceneEvents.length, 0, 'one failure is not offline yet');
  await w.read();
  await w.read();
  assert.deepEqual(w.fake.sceneEvents, [
    {
      key: 'camera_offline',
      data: { camera: ids(w.gladys, 't26').device, camera_name: 'MOBOTIX Portier' },
    },
  ]);
  assert.equal(w.fake.transports.at(-1).transport, 'unreachable');
  assert.deepEqual(w.fake.connectionStatus, { connected: true }, 'the other camera answers');

  w.cameras.t26.online = true;
  await w.read();
  assert.equal(w.fake.transports.at(-1).transport, 'local');
  assert.equal(w.fake.sceneEvents.length, 1);
});

test('no camera answers: the connection status says why, in four languages', async (t) => {
  const cameras = createCameras();
  cameras.m16.online = false;
  cameras.t26.online = false;
  const w = await world(t, { cameras });
  await w.read();
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.deepEqual(Object.keys(w.fake.connectionStatus.message).sort(), ['de', 'en', 'es', 'fr']);
  assert.match(w.fake.connectionStatus.message.fr, /Aucune caméra ne répond/);
});

test('a refused password stops the requests to the camera at once', async (t) => {
  const cameras = createCameras();
  cameras.m16 = new FakeMobotix({ model: 'm16', auth: 'basic', password: 'other' });
  cameras.t26 = new FakeMobotix({ model: 't26', auth: 'digest', password: 'other' });
  const w = await world(t, { cameras });
  // One request without credentials (the challenge), one signed: refused.
  assert.equal(cameras.m16.requests.length, 2);
  assert.equal(cameras.t26.requests.length, 2);
  await w.read();
  await w.read();
  assert.equal(cameras.m16.requests.length, 2, 'never retried on its own');
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.en, /Password refused by 2 camera/);
  assert.equal(w.fake.discoveredDevices.length, 0);
});

test('Test the connection: lists the sensors, retries a refused password once', async (t) => {
  const cameras = createCameras();
  cameras.m16 = new FakeMobotix({ model: 'm16', password: 'other' });
  const w = await world(t, { cameras });
  const partial = await w.fake.action('test_connection', {});
  assert.equal(partial.success, true);
  assert.match(partial.data.message.fr, /192\.0\.2\.10 : Nom d'utilisateur ou mot de passe refusé/);
  assert.match(partial.data.message.fr, /MOBOTIX Portier : connectée, firmware MX-V5\.2\.6\.10/);
  assert.match(partial.data.message.en, /outdoor temperature/);

  cameras.m16.password = PASSWORD;
  const fixed = await w.fake.action('test_connection', {});
  assert.equal(fixed.success, true);
  assert.match(fixed.data.message.en, /MOBOTIX mx10-10-11-12: connected/);
});

test('Test the connection fails in red when no camera answers', async (t) => {
  const cameras = createCameras();
  cameras.m16.online = false;
  cameras.t26.online = false;
  const w = await world(t, { cameras });
  const ack = await w.fake.action('test_connection', {});
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /La caméra ne répond pas/);
});

test('no address configured: a red status and a red test', async (t) => {
  const w = await world(t, { config: { ...BASE_CONFIG, hosts: '' } });
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.de, /Keine Kameraadresse/);
  const ack = await w.fake.action('test_connection', {});
  assert.equal(ack.success, false);
  assert.ok(ack.error.es);
});

test('Gladys asks for an image: a fitted snapshot, smaller when too large', async (t) => {
  const w = await world(t);
  await createAll(w);
  const [device] = w.fake.discoveredDevices;
  w.cameras.m16.bigImages = 1;
  const ack = await w.fake.getImage(device);
  assert.equal(ack.success, true);
  assert.ok(ack.data.image.length <= 150 * 1024);
  assert.ok(w.cameras.m16.requests.some((path) => path.includes('size=320x240')));

  // A firmware without image.jpg: /record/current.jpg.
  w.cameras.m16.imageJpg = false;
  const fallback = await w.fake.getImage(device);
  assert.equal(fallback.success, true);
  assert.ok(w.cameras.m16.requests.includes('/record/current.jpg'));
});

test('a camera off at start keeps its device, from what /data remembers', async (t) => {
  const first = await createWorld();
  await first.app.stop();
  const cameras = createCameras();
  cameras.m16.online = false;
  const w = await world(t, { cameras, dataDir: first.dataDir });
  assert.deepEqual(
    w.fake.discoveredDevices.map((device) => device.external_id.split(':').pop()),
    [MACS.m16, MACS.t26],
  );
  assert.equal(w.fake.discoveredDevices[0].features.length, 6);
});

test('the feature names follow the language setting', async (t) => {
  const w = await world(t, { config: { ...BASE_CONFIG, language: 'fr' } });
  const names = w.fake.discoveredDevices[0].features.map((feature) => feature.name);
  assert.deepEqual(names, [
    'Image',
    'Mouvement vidéo',
    'Détecteur PIR',
    'Luminosité',
    'Température interne',
    'Entrée',
  ]);
});

test('a normal cycle writes nothing at info, and never the password', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t);
  await createAll(w);
  logs.clear();
  w.cameras.m16.set('SEN.VM1', '1');
  w.cameras.m16.set('LEV.DATE', '2026-12-01 10:01:00');
  await w.read(20_000);
  await w.read();
  assert.deepEqual(logs.lines, []);

  // A camera lost: one line, not one per reading; one line when it is back.
  w.cameras.t26.online = false;
  for (let i = 0; i < 5; i += 1) {
    await w.read();
  }
  w.cameras.t26.online = true;
  await w.read();
  const t26Lines = logs.lines.filter((line) => /192\.0\.2\.20|Portier/.test(line));
  assert.equal(t26Lines.length, 3, t26Lines.join('\n')); // first failure, offline, back
  assert.ok(logs.lines.every((line) => !line.includes(PASSWORD)));
});

test('a scene never retries a refused password', async (t) => {
  const cameras = createCameras();
  const w = await world(t, { cameras });
  await createAll(w);
  cameras.m16.password = 'changed-on-the-camera';
  await w.read();
  assert.equal(cameras.m16.requests.length > 0, true);
  const count = cameras.m16.requests.length;
  const ack = await w.fake.sceneAction('play_sound', {
    camera: ids(w.gladys, 'm16').device,
    sound: 'Alarm',
  });
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /Arrêté après un mot de passe refusé/);
  assert.equal(cameras.m16.requests.length, count, 'no request once stopped');
});

test('refresh_snapshot reuses an image of an event, and fails in red when Gladys refuses it', async (t) => {
  const w = await world(t);
  await createAll(w);
  const camera = ids(w.gladys, 'm16').device;
  w.cameras.m16.set('LEV.DATE', '2026-12-01 10:09:00');
  await w.read(20_000);
  const images = w.fake.cameraImages.length;
  assert.equal((await w.fake.sceneAction('refresh_snapshot', { camera })).success, true);
  assert.equal(w.fake.cameraImages.length, images, 'the image of the event is fresh');

  w.clock.advance(10_000);
  t.mock.method(w.gladys, 'publishCameraImage', async () => {
    throw new Error('404 camera disabled');
  });
  const ack = await w.fake.sceneAction('refresh_snapshot', { camera });
  assert.equal(ack.success, false);
  assert.ok(ack.error.fr);
});

test('one camera behind two addresses is one device; a new camera at an address is no event', async (t) => {
  const cameras = createCameras();
  const config = { ...BASE_CONFIG, hosts: '192.0.2.10, 192.0.2.20, 192.0.2.30' };
  const shared = cameras.m16;
  const w = await world(t, {
    cameras: { ...cameras, alias: shared },
    config,
  });
  assert.equal(w.fake.discoveredDevices.length, 2);
  await createAll(w);

  shared.set('ID.MAC', '00:03:C5:99:99:99');
  shared.set('LEV.DATE', '2026-12-01 11:00:00');
  await w.read();
  assert.ok(!w.fake.sceneEvents.some((event) => event.key === 'event_recorded'));
});
