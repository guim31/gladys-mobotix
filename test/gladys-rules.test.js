// -----------------------------------------------------------------------------
// Conformity with the Gladys core, on every device discovered from realistic
// fixtures (test/helpers/fakeMobotix.js, after the MOBOTIX HTTP API manual):
// an outdoor camera with PIR, both lenses and an input, a door station with
// an ambient temperature sensor — after motion, PIR and input changes, in
// every feature-name language.
//
// The table (test/fixtures/gladys-feature-table.json) is extracted from the
// core code: a category/type couple missing there shows as "undefined" or
// without icon in Gladys, a poll frequency outside its list is a 400 on
// discovery, a feature without min/max is a 422 on "Add to Gladys".
// Do not loosen this test to make it pass: fix the integration.
// (From guim31/gladys-axis, after guim31/gladys-wled.)
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BASE_CONFIG, createAll, createWorld } from './helpers/world.js';

const table = JSON.parse(
  await readFile(new URL('./fixtures/gladys-feature-table.json', import.meta.url), 'utf8'),
);

for (const language of ['en', 'fr', 'de', 'es']) {
  test(`every discovered device follows the Gladys rules (${language})`, async () => {
    const world = await createWorld({ config: { ...BASE_CONFIG, language } });
    try {
      await createAll(world);
      world.cameras.m16.set('SEN.VM1', '1,2');
      world.cameras.m16.set('SEN.PIR', '100');
      world.cameras.m16.set('SEN.INA', '1');
      world.cameras.m16.set('SEN.LXR', '99999.9');
      world.cameras.t26.set('SEN.TOU.CELSIUS', '-12.36');
      await world.read();

      const devices = world.fake.discoveredDevices;
      assert.equal(devices.length, 2);
      const deviceIds = new Set();
      for (const device of devices) {
        const where = device.name;
        assert.ok(!deviceIds.has(device.external_id), `${where}: duplicate device external_id`);
        deviceIds.add(device.external_id);

        if (device.poll_frequency === undefined) {
          assert.notEqual(device.should_poll, true, `${where}: should_poll without poll_frequency`);
        } else {
          assert.equal(device.should_poll, true, `${where}: poll_frequency without should_poll`);
          assert.ok(table.poll_frequencies_ms.includes(device.poll_frequency), `${where}: poll`);
        }

        assert.ok(device.features.length > 0, `${where}: no feature`);
        const externalIds = new Set();
        const names = new Set();
        for (const feature of device.features) {
          const at = `${where} / ${feature.name}`;
          const pair = table.pairs[`${feature.category}/${feature.type}`];
          assert.ok(
            pair,
            `${at}: ${feature.category}/${feature.type} is not a couple Gladys knows`,
          );
          assert.ok(pair.label_en && pair.label_fr && pair.icon, `${at}: couple without label`);
          assert.equal(typeof feature.min, 'number', `${at}: min must be a number`);
          assert.equal(typeof feature.max, 'number', `${at}: max must be a number`);
          assert.ok(Number.isFinite(feature.min) && Number.isFinite(feature.max), `${at}: finite`);
          assert.ok(feature.min <= feature.max, `${at}: min > max`);
          assert.equal(typeof feature.read_only, 'boolean', `${at}: read_only`);
          assert.equal(typeof feature.has_feedback, 'boolean', `${at}: has_feedback`);
          assert.equal(typeof feature.keep_history, 'boolean', `${at}: keep_history`);
          if (feature.unit !== undefined) {
            assert.ok(table.units.includes(feature.unit), `${at}: unknown unit ${feature.unit}`);
            const allowed = table.units_by_category[feature.category];
            if (allowed) {
              assert.ok(allowed.includes(feature.unit), `${at}: unit for ${feature.category}`);
            }
          }
          assert.ok(feature.external_id.startsWith(`${device.external_id}:`), `${at}: id`);
          assert.ok(!externalIds.has(feature.external_id), `${at}: duplicate external_id`);
          externalIds.add(feature.external_id);
          assert.ok(!names.has(feature.name), `${at}: duplicate feature name on the device`);
          names.add(feature.name);

          if (feature.category === 'camera') {
            continue;
          }
          const states = world.fake.states.filter(
            (entry) => entry.device_feature_external_id === feature.external_id,
          );
          assert.ok(states.length > 0, `${at}: no value published`);
          for (const { state } of states) {
            assert.equal(typeof state, 'number', `${at}: non-numeric state`);
            assert.ok(
              state >= feature.min && state <= feature.max,
              `${at}: ${state} out of bounds`,
            );
            if (feature.type === 'binary') {
              assert.ok(state === 0 || state === 1, `${at}: ${state} is not 0/1`);
            }
          }
        }
      }
    } finally {
      await world.app.stop();
    }
  });
}
