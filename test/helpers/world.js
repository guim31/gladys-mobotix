// -----------------------------------------------------------------------------
// A test world: the SDK's fake Gladys, the integration wired on it
// (src/app.js), two fake MOBOTIX cameras on documentation addresses, a
// manual clock and a store in a temporary directory. No network: the client
// requests go to the fakes.
// -----------------------------------------------------------------------------

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { Store } from '../../src/store.js';
import { FakeMobotix, PASSWORD, USER } from './fakeMobotix.js';

process.env.LOG_LEVEL ??= 'silent';

export const ORIGINS = {
  m16: 'http://192.0.2.10',
  alias: 'http://192.0.2.30',
  t26: 'http://192.0.2.20',
};

export const MACS = {
  m16: '0003c50a0b0c',
  t26: '0003c51a2b3c',
};

export const BASE_CONFIG = {
  hosts: '192.0.2.10, 192.0.2.20',
  username: USER,
  password: PASSWORD,
  interval: '5',
  snapshot_interval: '5',
  pir_threshold: 50,
  allow_outputs: false,
  language: 'en',
};

/** A manual clock. */
export function createClock(start = Date.UTC(2026, 11, 1, 10, 0, 0)) {
  const clock = {
    time: start,
    now: () => clock.time,
    advance(ms) {
      clock.time += ms;
    },
  };
  return clock;
}

export function createCameras() {
  return {
    m16: new FakeMobotix({ model: 'm16', auth: 'basic' }),
    t26: new FakeMobotix({ model: 't26', auth: 'digest' }),
  };
}

/** The request seam: routes each URL to the fake camera of its origin. */
export function network(byOrigin) {
  return async (url, options) => {
    const camera = byOrigin[new URL(url).origin];
    if (!camera) {
      throw Object.assign(new Error('connect ETIMEDOUT'), { code: 'ETIMEDOUT' });
    }
    return camera.request(url, options);
  };
}

/**
 * @param {object} [options]
 * @param {object} [options.cameras] fake cameras by name
 * @param {object} [options.config] raw integration config
 * @param {Array} [options.created] devices already created in Gladys
 * @param {boolean} [options.timers]
 */
export async function createWorld({
  clock = createClock(),
  cameras = createCameras(),
  config = BASE_CONFIG,
  created = [],
  connect = true,
  dataDir = mkdtempSync(join(tmpdir(), 'gladys-mobotix-')),
  timers = false,
} = {}) {
  const gladys = createFakeGladys({ config, devices: created });
  const request = network(
    Object.fromEntries(Object.entries(cameras).map(([name, camera]) => [ORIGINS[name], camera])),
  );
  const app = registerHandlers(gladys, {
    store: new Store(dataDir),
    request,
    timers,
    now: clock.now,
  });
  const world = {
    gladys,
    fake: gladys.fake,
    cameras,
    app,
    hub: app.hub,
    clock,
    dataDir,
    /** One reading of every camera due, as the timer would. */
    async read(ms = 5000) {
      clock.advance(ms);
      await app.hub.tick();
    },
  };
  if (connect) {
    await gladys.connect();
    await app.ready;
  }
  return world;
}

export const ids = (gladys, name) => gladys.externalIds('mobotix', MACS[name]);

/** Add every discovered device in Gladys, as the user would. */
export async function createAll(world) {
  for (const device of world.fake.discoveredDevices) {
    await world.fake.deviceCreated(device);
  }
}

export { FakeMobotix, PASSWORD, USER };
