// -----------------------------------------------------------------------------
// The MOBOTIX protocol pieces on their own: the gettext answer, the hosts of
// the configuration, the client authentication (Basic and Digest, a refused
// password never retried), the rcontrol error lines.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, parseHosts } from '../src/config.js';
import { ERROR_KINDS, MobotixClient, toOrigin } from '../src/mobotix/client.js';
import { SENSOR_MESSAGE, macId, numberOf, parseSensors } from '../src/mobotix/sensors.js';
import { FakeMobotix, PASSWORD, USER } from './helpers/fakeMobotix.js';

const client = (camera, password = PASSWORD) =>
  new MobotixClient({
    origin: 'http://192.0.2.10',
    username: USER,
    password,
    request: camera.request,
  });

test('parses a full gettext answer, inside an HTML wrapper too', () => {
  const camera = new FakeMobotix({ model: 'm16' });
  camera.set('SEN.VM1', '1,3');
  const text = `<html><body><pre>${camera.substitute(SENSOR_MESSAGE)}\n</pre></body></html>`;
  assert.deepEqual(parseSensors(text), {
    id: '0003c50a0b0c',
    name: 'mx10-10-11-12',
    firmware: 'MX-V5.2.6.10',
    motion: true,
    motionWindows: '1,3',
    pir: 12,
    lux: 230,
    internalTemperature: 38.5,
    outdoorTemperature: null,
    input: 0,
    lastEvent: '2026-12-01 10:00:00',
  });
});

test('a sensor the model lacks, empty or unreplaced, is null', () => {
  const camera = new FakeMobotix({ model: 't26' });
  const reading = parseSensors(camera.substitute(SENSOR_MESSAGE));
  assert.equal(reading.pir, null);
  assert.equal(reading.input, null);
  assert.equal(reading.lux, 120, 'the left lens when the right one is missing');
  assert.equal(reading.motion, false);
  assert.equal(numberOf('n/a'), null);
  assert.equal(numberOf('21,5'), 21.5);
  assert.equal(macId('00:03:C5:0A:0B:0C'), '0003c50a0b0c');
  assert.equal(macId('$(ID.MAC)'), null);
  assert.throws(() => parseSensors('Error: unknown action'), /did not answer/);
});

test('hosts: addresses, ports and HTTPS kept; credentials or paths refused', () => {
  assert.deepEqual(parseHosts('192.0.2.10, cam.local:8080 ; https://192.0.2.11, 192.0.2.10'), [
    'http://192.0.2.10',
    'http://cam.local:8080',
    'https://192.0.2.11',
  ]);
  assert.equal(toOrigin('http://user:pw@192.0.2.10'), null);
  assert.equal(toOrigin('192.0.2.10/control'), null);
  const config = normalizeConfig({ hosts: '192.0.2.10', interval: '7', pir_threshold: '0' });
  assert.equal(config.intervalMs, 5000);
  assert.equal(config.pirThreshold, 50);
  assert.equal(config.language, 'fr');
  assert.equal(config.allowOutputs, false);
});

for (const auth of ['basic', 'digest']) {
  test(`${auth} authentication: answered, then a refused password stops the client`, async () => {
    const camera = new FakeMobotix({ model: 'm16', auth });
    const ok = client(camera);
    assert.match(await ok.getText('$(ID.NAM)'), /mx10-10-11-12/);
    assert.match(await ok.getText('$(ID.NAM)'), /mx10-10-11-12/);

    const wrong = client(camera, 'wrong');
    await assert.rejects(wrong.getText('x'), { kind: ERROR_KINDS.AUTH });
    const count = camera.requests.length;
    await assert.rejects(wrong.getText('x'), { kind: ERROR_KINDS.BLOCKED });
    assert.equal(camera.requests.length, count, 'no request once blocked');
    wrong.unblock();
    await assert.rejects(wrong.getText('x'), { kind: ERROR_KINDS.AUTH });
  });
}

test('the password never shows in an error', async () => {
  const camera = new FakeMobotix({ model: 'm16' });
  camera.online = false;
  const error = await client(camera)
    .getText('x')
    .catch((err) => err);
  assert.equal(error.kind, ERROR_KINDS.UNREACHABLE);
  assert.ok(!error.message.includes(PASSWORD));
});

test('an rcontrol error line is a refusal', async () => {
  const camera = new FakeMobotix({ model: 'm16' });
  await assert.rejects(client(camera).rcontrol('sound', { soundfile: 'Nope' }), {
    kind: ERROR_KINDS.REFUSED,
  });
  await client(camera).rcontrol('sound', { soundfile: 'Alarm' });
  assert.deepEqual(camera.commands, [{ action: 'sound', file: 'Alarm' }]);
});

test('a camera name holding the separator still parses', () => {
  const camera = new FakeMobotix({ model: 'm16' });
  camera.set('ID.NAM', 'Garage | east');
  const reading = parseSensors(camera.substitute(SENSOR_MESSAGE));
  assert.equal(reading.name, 'Garage | east');
  assert.equal(reading.internalTemperature, 38.5);
});

test('concurrent requests share one Digest session without a false refusal', async () => {
  const camera = new FakeMobotix({ model: 'm16', auth: 'digest' });
  const shared = client(camera);
  const answers = await Promise.all(Array.from({ length: 5 }, () => shared.getText('$(ID.NAM)')));
  assert.ok(answers.every((text) => text.includes('mx10-10-11-12')));
  assert.equal(shared.blocked, false);
});

test('a command still waiting behind a slow request is dropped, never sent late', async () => {
  const camera = new FakeMobotix({ model: 'm16' });
  let release;
  const slow = new Promise((resolve) => {
    release = resolve;
  });
  const request = async (url, options) => {
    if (url.includes('gettext')) {
      await slow; // a reading stuck on a slow camera
    }
    return camera.request(url, options);
  };
  const shared = new MobotixClient({
    origin: 'http://192.0.2.10',
    username: USER,
    password: PASSWORD,
    request,
    commandDeadlineMs: 20,
  });
  const reading = shared.getText('$(ID.NAM)');
  const command = shared.rcontrol('sigout', { profile: 'Door' });
  await new Promise((resolve) => setTimeout(resolve, 50));
  release();
  await reading;
  await assert.rejects(command, { kind: ERROR_KINDS.BUSY });
  assert.ok(!camera.requests.some((path) => path.includes('sigout')), 'never sent');
});
