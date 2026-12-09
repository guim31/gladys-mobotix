// -----------------------------------------------------------------------------
// Consistency checks between `gladys-assistant-integration.json` and the code.
// The manifest is validated by the store indexer, but nothing there can know
// which handlers the code actually registers — these tests keep both in sync.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../src/app.js';
import { DEFAULT_CONFIG, INTERVALS_S, SNAPSHOT_INTERVALS_MIN } from '../src/config.js';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { WIDGETS } from '../src/widgets.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const hubSource = await readFile(new URL('../src/hub.js', import.meta.url), 'utf8');

const keysOf = (list) => (list ?? []).map((entry) => entry.key).sort();

test('version, image tag and package agree; the image is the one of this repository', () => {
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.docker_image, `ghcr.io/guim31/gladys-mobotix:${manifest.version}`);
  assert.equal(
    manifest.cover_image,
    'https://raw.githubusercontent.com/guim31/gladys-mobotix/main/cover.png',
  );
  assert.deepEqual(manifest.transports, ['local']);
});

test('gladys_version allows the scene and widget declarations (5.1.0 at least)', () => {
  const match = manifest.gladys_version.match(/^>=\s*(\d+)\.(\d+)\.(\d+)$/);
  assert.ok(match);
  const [major, minor] = match.slice(1).map(Number);
  assert.ok(major > 5 || (major === 5 && minor >= 1));
});

test('every config default mirrors DEFAULT_CONFIG, every select default is an option', () => {
  const fields = manifest.config_schema.filter((field) => field.type !== 'section');
  assert.deepEqual(fields.map((field) => field.key).sort(), Object.keys(DEFAULT_CONFIG).sort());
  for (const field of fields) {
    if (field.type !== 'secret') {
      assert.deepEqual(field.default, DEFAULT_CONFIG[field.key], field.key);
    }
    if (field.type === 'select') {
      assert.ok(
        field.options.some((option) => option.value === field.default),
        field.key,
      );
    }
  }
  const options = (key) =>
    manifest.config_schema.find((field) => field.key === key).options.map((option) => option.value);
  assert.deepEqual(options('interval'), INTERVALS_S);
  assert.deepEqual(options('snapshot_interval'), SNAPSHOT_INTERVALS_MIN);
});

test('every action, scene action and widget of the manifest has a handler, and only those', async () => {
  const gladys = createFakeGladys({ config: { hosts: '' } });
  const registered = { actions: [], scene: [], widgets: [] };
  const spy = (name, list) => {
    const original = gladys[name].bind(gladys);
    gladys[name] = (key, handler) => {
      list.push(key);
      return original(key, handler);
    };
  };
  spy('onAction', registered.actions);
  spy('onSceneAction', registered.scene);
  spy('onWidgetGet', registered.widgets);
  const app = registerHandlers(gladys, { timers: false, store: memoryStore() });
  assert.deepEqual(registered.actions.sort(), keysOf(manifest.actions));
  assert.deepEqual(registered.scene.sort(), keysOf(manifest.scene_actions));
  assert.deepEqual(Object.keys(SCENE_ACTIONS).sort(), keysOf(manifest.scene_actions));
  assert.deepEqual(registered.widgets.sort(), keysOf(manifest.widgets));
  assert.deepEqual(Object.keys(WIDGETS).sort(), keysOf(manifest.widgets));
  await app.stop();
});

test('every scene trigger of the manifest is fired by the code', () => {
  for (const key of keysOf(manifest.scene_triggers)) {
    assert.ok(hubSource.includes(`publishSceneEvent('${key}'`), key);
  }
});

test('no secret field in an action (Gladys#3154)', () => {
  for (const action of manifest.actions) {
    for (const field of action.fields ?? []) {
      assert.notEqual(field.type, 'secret', `${action.key}.${field.key}`);
    }
  }
});

function memoryStore() {
  return { load: async () => ({}), save: async () => {}, flush: async () => {} };
}
