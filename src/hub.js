// -----------------------------------------------------------------------------
// The hub: the configured cameras, the reading loop, the snapshots, the scene
// events and the commands.
//
// Reading: every `interval` seconds (2 to 60, own timer, Gladys#3198), one
// gettext request per camera reads its identity and every sensor
// (src/mobotix/sensors.js). Only the changes are published, plus a heartbeat
// every 6 hours, and only for the cameras added in Gladys. A camera that does
// not answer twice in a row is offline: badge "unreachable", one log line,
// the `camera_offline` scene trigger; one line again when it is back.
//
// Events: $(LEV.DATE), the date of the last event the camera recorded, moving
// means a new event (motion, PIR, signal input, whatever the camera is set to
// record on): a fresh image and the `event_recorded` scene trigger.
//
// Snapshots: every `snapshot_interval` minutes (0: only on events and when
// Gladys asks), at most one every 10 s per camera, 5 s on an event or a scene
// (Gladys takes 12 a minute).
//
// What is learned of each camera (MAC address, name, firmware, sensors) is
// kept under /data, so a camera that is off when the integration starts keeps
// its device in the Discovery tab.
// -----------------------------------------------------------------------------

import { DEVICE_TRANSPORTS, createLogger } from '@gladysassistant/integration-sdk';
import { DEVICE_TYPE, KEYS, buildDevice, cameraName, featureValues, sensorsOf } from './devices.js';
import { fittedSnapshot } from './image.js';
import { ERROR_KINDS, MobotixClient } from './mobotix/client.js';
import { SENSOR_MESSAGE, parseSensors } from './mobotix/sensors.js';
import { ActionFailure, SENSOR_LABELS, TEXT, errorText, fill, fillAll, pick } from './texts.js';

const logger = createLogger({ name: 'mobotix' });

export const WIDGET_KEY = 'mobotix';
export const HEARTBEAT_MS = 6 * 60 * 60 * 1000;
export const MIN_SNAPSHOT_GAP_MS = 10_000;
export const OFFLINE_AFTER_FAILURES = 2;
const RECENT_EVENTS = 20;
const DAY_MS = 24 * 60 * 60 * 1000;
const LANGS = ['en', 'fr', 'de', 'es'];

/** A multi-language object built by a function of the language. */
const localized = (build) => Object.fromEntries(LANGS.map((lang) => [lang, build(lang)]));

export class MobotixHub {
  /**
   * @param {object} options
   * @param {object} options.gladys SDK client
   * @param {object} options.store persistence under /data (src/store.js)
   * @param {Function} [options.request] network seam of the clients
   * @param {boolean} [options.timers] start the reading and snapshot timers
   * @param {() => number} [options.now] clock
   */
  constructor({ gladys, store, request, timers = true, now = () => Date.now() }) {
    this.gladys = gladys;
    this.store = store;
    this.request = request;
    this.useTimers = timers;
    this.now = now;
    this.config = null;
    /** origin → camera state */
    this.cameras = new Map();
    this.saved = {};
    this.recent = [];
    this.timers = [];
    this.statusKey = null;
    this.reading = null;
  }

  get language() {
    return this.config?.language ?? 'fr';
  }

  /** Start, reconfigure and resync run one after the other, never interleaved. */
  serialize(task) {
    const run = (this.lifecycle ?? Promise.resolve()).then(task, task);
    this.lifecycle = run.catch(() => {});
    return run;
  }

  start(config) {
    return this.serialize(async () => {
      this.saved = (await this.store.load()).cameras ?? {};
      await this.apply(config);
      logger.info(`Started with ${this.cameras.size} camera(s)`);
    });
  }

  reconfigure(config) {
    return this.serialize(async () => {
      this.stopTimers();
      await this.reading;
      await this.apply(config);
      logger.info(`Configuration applied: ${this.cameras.size} camera(s)`);
    });
  }

  async apply(config) {
    this.config = config;
    this.cameras = new Map(
      config.origins.map((origin) => {
        const saved = this.saved[origin] ?? {};
        return [
          origin,
          {
            origin,
            client: new MobotixClient({
              origin,
              username: config.username,
              password: config.password,
              request: this.request,
            }),
            id: saved.id ?? null,
            name: saved.name ?? null,
            firmware: saved.firmware ?? null,
            sensors: Array.isArray(saved.sensors) ? saved.sensors : [],
            online: null,
            failures: 0,
            error: null,
            reading: null,
            lastEvent: null,
            lastReadAt: 0,
            lastSnapshotAt: 0,
            lastImage: null,
            events: [],
          },
        ];
      }),
    );
    this.statusKey = null;
    this.gladys.forgetPublishedStates?.();
    await this.publishDevices();
    await this.readAll({ force: true });
    this.stopTimers();
    this.startTimers();
  }

  /** Gladys restarted: send again what it may have lost. */
  resync(config) {
    return this.serialize(async () => {
      this.stopTimers();
      await this.reading;
      await this.apply(config);
    });
  }

  startTimers() {
    if (!this.useTimers) {
      return;
    }
    this.timers.push(setInterval(() => this.tick(), this.config.intervalMs));
    if (this.config.snapshotIntervalMs > 0) {
      this.timers.push(setInterval(() => this.snapshotTick(), this.config.snapshotIntervalMs));
    }
    for (const timer of this.timers) {
      timer.unref?.();
    }
  }

  stopTimers() {
    for (const timer of this.timers) {
      clearInterval(timer);
    }
    this.timers = [];
  }

  async stop() {
    this.stopTimers();
    await this.reading;
    await this.store.flush();
  }

  // ---------------------------------------------------------------------------
  // Devices
  // ---------------------------------------------------------------------------

  ids(camera) {
    return this.gladys.externalIds(DEVICE_TYPE, camera.id);
  }

  /** The Gladys device of a camera, when the user added it. */
  added(camera) {
    if (!camera.id) {
      return null;
    }
    const id = this.ids(camera).device;
    return (this.gladys.devices ?? []).find((device) => device.external_id === id) ?? null;
  }

  /** The name shown: the one given in Gladys, else the camera's own. */
  displayName(camera) {
    return this.added(camera)?.name ?? (camera.id ? cameraName(camera) : camera.origin);
  }

  /** The cameras whose identity is known, one per MAC address (two addresses, one camera). */
  known() {
    const seen = new Set();
    return [...this.cameras.values()].filter((camera) => {
      if (!camera.id || seen.has(camera.id)) {
        return false;
      }
      seen.add(camera.id);
      return true;
    });
  }

  async publishDevices() {
    const devices = this.known().map((camera) => buildDevice(this.gladys, camera, this.language));
    await this.gladys.publishDiscoveredDevices(devices);
  }

  rediscover() {
    return this.publishDevices();
  }

  findCamera(externalId) {
    if (!externalId) {
      return null;
    }
    return this.known().find((camera) => this.ids(camera).device === externalId) ?? null;
  }

  requireCamera(externalId) {
    const camera = this.findCamera(externalId);
    if (!camera) {
      throw new ActionFailure(TEXT.unknownCamera);
    }
    return camera;
  }

  saveCameras() {
    for (const camera of this.known()) {
      this.saved[camera.origin] = {
        id: camera.id,
        name: camera.name,
        firmware: camera.firmware,
        sensors: camera.sensors,
      };
    }
    // Forget the cameras no longer configured.
    for (const origin of Object.keys(this.saved)) {
      if (!this.cameras.has(origin)) {
        delete this.saved[origin];
      }
    }
    return this.store.save({ cameras: this.saved });
  }

  // ---------------------------------------------------------------------------
  // Reading
  // ---------------------------------------------------------------------------

  /** The timer: every camera not read during the last half period. */
  tick() {
    if (this.reading) {
      return this.reading;
    }
    return this.readAll({ force: false });
  }

  readAll({ force }) {
    const run = async () => {
      const owners = new Map();
      for (const camera of this.cameras.values()) {
        if (camera.id && !owners.has(camera.id)) {
          owners.set(camera.id, camera);
        }
      }
      const due = [...this.cameras.values()].filter(
        (camera) =>
          // A second address of the same camera is not read twice.
          (!camera.id || owners.get(camera.id) === camera) &&
          !camera.client.blocked &&
          (force || this.now() - camera.lastReadAt >= this.config.intervalMs / 2),
      );
      await Promise.all(due.map((camera) => this.readCamera(camera)));
      await this.updateStatus();
    };
    this.reading = run()
      .catch((err) => logger.error('Reading the cameras failed', err))
      .finally(() => {
        this.reading = null;
      });
    return this.reading;
  }

  async readCamera(camera) {
    camera.lastReadAt = this.now();
    let reading;
    try {
      reading = parseSensors(await camera.client.getText(SENSOR_MESSAGE));
      if (!reading.id) {
        throw Object.assign(new Error('The camera did not give its MAC address'), {
          kind: ERROR_KINDS.HTTP,
        });
      }
    } catch (err) {
      await this.readFailed(camera, err);
      return;
    }
    await this.readSucceeded(camera, reading);
  }

  async readFailed(camera, err) {
    camera.error = err;
    camera.failures += 1;
    if (err.kind === ERROR_KINDS.AUTH) {
      logger.warn(`${camera.origin}: user name or password refused, reading stopped`);
    } else if (camera.failures === 1) {
      logger.warn(`${camera.origin}: ${err.message}`);
    } else {
      logger.debug(`${camera.origin}: ${err.message}`);
    }
    const offline =
      err.kind === ERROR_KINDS.AUTH ||
      err.kind === ERROR_KINDS.BLOCKED ||
      camera.failures >= OFFLINE_AFTER_FAILURES;
    if (offline && camera.online !== false) {
      const wasOnline = camera.online === true;
      camera.online = false;
      const device = this.added(camera);
      if (device) {
        await this.safe(() =>
          this.gladys.publishTransports([
            { external_id: device.external_id, transport: DEVICE_TRANSPORTS.UNREACHABLE },
          ]),
        );
        if (wasOnline) {
          await this.safe(() =>
            this.gladys.publishSceneEvent('camera_offline', {
              camera: device.external_id,
              camera_name: this.displayName(camera),
            }),
          );
        }
      }
      if (wasOnline) {
        logger.warn(`${this.displayName(camera)} is offline`);
      }
      this.refreshWidget();
    }
  }

  async readSucceeded(camera, reading) {
    const wasOffline = camera.online === false;
    if (!wasOffline && camera.failures > 0) {
      logger.info(`${camera.origin} answers again`);
    }
    camera.error = null;
    camera.failures = 0;
    camera.online = true;
    camera.reading = reading;

    // Identity and sensors: a new camera, or a sensor seen for the first time,
    // goes to the Discovery tab; a sensor once seen stays.
    const sensors = sensorsOf(reading);
    const learned = sensors.filter((key) => !camera.sensors.includes(key));
    const changed =
      camera.id !== reading.id ||
      learned.length > 0 ||
      camera.name !== (reading.name ?? camera.name) ||
      camera.firmware !== (reading.firmware ?? camera.firmware);
    if (camera.id !== reading.id || learned.length > 0) {
      if (camera.id !== reading.id) {
        // Another camera at this address: its events are not the old one's.
        camera.lastEvent = null;
        camera.sensors = [];
      }
      camera.id = reading.id;
      camera.name = reading.name ?? camera.name;
      camera.firmware = reading.firmware ?? camera.firmware;
      camera.sensors = [
        ...camera.sensors,
        ...sensors.filter((key) => !camera.sensors.includes(key)),
      ];
      await this.safe(() => this.publishDevices());
    } else {
      camera.name = reading.name ?? camera.name;
      camera.firmware = reading.firmware ?? camera.firmware;
    }
    if (changed) {
      this.saveCameras();
    }

    const device = this.added(camera);
    if (wasOffline) {
      logger.info(`${this.displayName(camera)} is back online`);
      this.refreshWidget();
    }
    if (device && (wasOffline || camera.transportSent !== true)) {
      camera.transportSent = true;
      await this.safe(() =>
        this.gladys.publishTransports([
          { external_id: device.external_id, transport: DEVICE_TRANSPORTS.LOCAL },
        ]),
      );
    }
    if (device) {
      await this.publishValues(camera);
    }

    // A new event recorded by the camera.
    const previous = camera.lastEvent;
    if (reading.lastEvent) {
      camera.lastEvent = reading.lastEvent;
    }
    if (previous && reading.lastEvent && reading.lastEvent !== previous) {
      await this.newEvent(camera, reading.lastEvent);
    }
  }

  async publishValues(camera, { all = false } = {}) {
    if (!camera.reading) {
      return;
    }
    const ids = this.ids(camera);
    const values = featureValues(camera.reading, camera.sensors, this.config.pirThreshold);
    const states = Object.entries(values).map(([key, state]) => ({
      device_feature_external_id: ids.feature(key),
      state,
    }));
    if (states.length === 0) {
      return;
    }
    await this.safe(async () => {
      if (all) {
        this.gladys.forgetPublishedStates?.(ids.device);
      }
      const result = await this.gladys.publishChangedStates(states, { heartbeat: HEARTBEAT_MS });
      if (result?.count > 0) {
        logger.debug(`${this.displayName(camera)}: ${result.count} state(s) published`);
      }
    });
  }

  async newEvent(camera, date) {
    const at = this.now();
    camera.events = camera.events.filter((time) => at - time < DAY_MS);
    camera.events.push(at);
    this.recent.unshift({ origin: camera.origin, at, date });
    this.recent.length = Math.min(this.recent.length, RECENT_EVENTS);
    logger.debug(`${this.displayName(camera)}: event of ${date}`);
    const device = this.added(camera);
    if (device) {
      await this.publishSnapshot(camera, { force: true }).catch((err) =>
        logger.debug(`${camera.origin}: no event image (${err.message})`),
      );
      await this.safe(() =>
        this.gladys.publishSceneEvent('event_recorded', {
          camera: device.external_id,
          camera_name: this.displayName(camera),
          event_date: date,
        }),
      );
    }
    this.refreshWidget();
  }

  /** Connection status of the integration: red when no camera answers. */
  async updateStatus() {
    let status;
    const cameras = [...this.cameras.values()];
    const refused = cameras.filter(
      (camera) =>
        camera.client.blocked ||
        camera.error?.kind === ERROR_KINDS.AUTH ||
        camera.error?.kind === ERROR_KINDS.BLOCKED,
    );
    if (cameras.length === 0) {
      status = { connected: false, message: TEXT.notConfigured };
    } else if (refused.length > 0) {
      status = {
        connected: false,
        message: fillAll(TEXT.passwordRefused, { count: refused.length }),
      };
    } else if (cameras.every((camera) => camera.online === false)) {
      const error = errorText(cameras[0].error);
      status = {
        connected: false,
        message: localized((lang) => fill(TEXT.noCameraAnswers[lang], { error: error[lang] })),
      };
    } else if (cameras.some((camera) => camera.online === true)) {
      status = { connected: true };
    } else {
      return; // first failures, not yet offline
    }
    const key = JSON.stringify(status);
    if (key === this.statusKey) {
      return;
    }
    try {
      if (status.connected) {
        await this.gladys.setConnectionStatus(true);
      } else {
        await this.gladys.setConnectionStatus(false, status.message);
      }
      this.statusKey = key; // only once Gladys took it: a failed call is sent again
      this.statusFailedKey = null;
    } catch (err) {
      if (this.statusFailedKey !== key) {
        this.statusFailedKey = key; // one line, not one per reading
        logger.warn(`Gladys refused the connection status: ${err.message}`);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Images
  // ---------------------------------------------------------------------------

  async takeImage(camera) {
    const image = await fittedSnapshot((options) => camera.client.snapshot(options), {
      // Without image.jpg the second size would fetch the same current.jpg again.
      retry: () => camera.client.imageJpg !== false,
    });
    if (!image) {
      throw new ActionFailure(TEXT.snapshotFailed);
    }
    return image;
  }

  /** A fresh image sent to Gladys (at most one every 10 s, unless forced by an event). */
  async publishSnapshot(camera, { force = false } = {}) {
    const device = this.added(camera);
    if (!device) {
      return;
    }
    const at = this.now();
    if (!force && at - camera.lastSnapshotAt < MIN_SNAPSHOT_GAP_MS) {
      return;
    }
    if (at - camera.lastSnapshotAt < MIN_SNAPSHOT_GAP_MS / 2) {
      return; // Gladys takes 12 images a minute per camera
    }
    camera.lastSnapshotAt = at;
    const image = await this.takeImage(camera);
    await this.gladys.publishCameraImage(device.external_id, image);
    camera.lastImage = { at };
  }

  async snapshotTick() {
    for (const camera of this.cameras.values()) {
      if (camera.online === false || camera.client.blocked) {
        continue;
      }
      await this.publishSnapshot(camera).catch((err) =>
        logger.debug(`${camera.origin}: no image (${err.message})`),
      );
    }
  }

  /** Gladys asks for a fresh image (live view, "send the camera image"). */
  async getImage(device) {
    const camera = this.findCamera(device?.external_id);
    if (!camera) {
      throw new Error('Unknown camera');
    }
    camera.lastSnapshotAt = this.now();
    return this.takeImage(camera);
  }

  async onDeviceCreated(device) {
    const camera = this.findCamera(device?.external_id);
    if (camera) {
      camera.transportSent = false;
      await this.safe(() =>
        this.gladys.publishTransports([
          {
            external_id: device.external_id,
            transport:
              camera.online === false ? DEVICE_TRANSPORTS.UNREACHABLE : DEVICE_TRANSPORTS.LOCAL,
          },
        ]),
      );
      camera.transportSent = camera.online !== false;
      await this.publishValues(camera, { all: true });
      await this.publishSnapshot(camera, { force: true }).catch((err) =>
        logger.debug(`${camera.origin}: no image (${err.message})`),
      );
    }
    this.refreshWidget();
  }

  // ---------------------------------------------------------------------------
  // Commands
  // ---------------------------------------------------------------------------

  async command(externalId, action, params, label) {
    const camera = this.requireCamera(externalId);
    // A camera stopped after a refused password stays stopped: a scene must
    // not send the wrong password again at every run (BLOCKED → red message).
    try {
      await camera.client.rcontrol(action, params);
    } catch (err) {
      logger.warn(`${this.displayName(camera)}: ${label} failed (${err.message})`);
      throw new ActionFailure(errorText(err));
    }
    logger.info(`${this.displayName(camera)}: ${label}`);
  }

  requireText(value, field) {
    const text = String(value ?? '').trim();
    if (!text) {
      throw new ActionFailure(fillAll(TEXT.missingField, { field }));
    }
    return text;
  }

  async refreshSnapshot(externalId) {
    const camera = this.requireCamera(externalId);
    const device = this.added(camera);
    if (!device) {
      throw new ActionFailure(TEXT.unknownCamera);
    }
    const at = this.now();
    // An image of less than 5 s (an event just sent one) is fresh enough:
    // Gladys takes 12 images a minute per camera.
    if (camera.lastImage && at - camera.lastImage.at < MIN_SNAPSHOT_GAP_MS / 2) {
      logger.info(`${this.displayName(camera)}: image already fresh for a scene`);
      return;
    }
    let image;
    try {
      camera.lastSnapshotAt = at;
      image = await this.takeImage(camera);
    } catch (err) {
      throw err instanceof ActionFailure ? err : new ActionFailure(errorText(err));
    }
    try {
      await this.gladys.publishCameraImage(device.external_id, image);
    } catch (err) {
      logger.warn(`${this.displayName(camera)}: image refused by Gladys (${err.message})`);
      throw new ActionFailure(TEXT.publishRefused);
    }
    camera.lastImage = { at };
    logger.info(`${this.displayName(camera)}: image refreshed by a scene`);
  }

  playSound(externalId, sound) {
    const name = this.requireText(sound, 'sound');
    return this.command(externalId, 'sound', { soundfile: name }, `sound "${name}" played`);
  }

  sendMessage(externalId, message) {
    const name = this.requireText(message, 'message');
    return this.command(externalId, 'message', { name }, `message "${name}" sent`);
  }

  triggerOutput(externalId, profile) {
    if (!this.config?.allowOutputs) {
      throw new ActionFailure(TEXT.outputsDisabled);
    }
    const name = this.requireText(profile, 'profile');
    return this.command(
      externalId,
      'sigout',
      { profile: name },
      `signal output profile "${name}" triggered`,
    );
  }

  /** "Test the connection": one more try of every camera, a line per camera. */
  async testConnection() {
    if (this.cameras.size === 0) {
      throw new ActionFailure(TEXT.notConfigured);
    }
    for (const camera of this.cameras.values()) {
      camera.client.unblock();
    }
    await this.reading;
    await this.readAll({ force: true });
    const cameras = [...this.cameras.values()];
    const ok = cameras.filter((camera) => camera.online === true && !camera.error);
    logger.info(`Connection test: ${ok.length} of ${cameras.length} camera(s) answered`);
    const report = localized((lang) =>
      cameras
        .map((camera) => {
          if (camera.error || !camera.reading) {
            return fill(TEXT.testFailed[lang], {
              host: camera.origin,
              error: pick(errorText(camera.error), lang),
            });
          }
          const sensors = camera.sensors.map((key) => pick(SENSOR_LABELS[key], lang));
          return fill(TEXT.testOk[lang], {
            name: this.displayName(camera),
            firmware: camera.firmware ?? pick(TEXT.unknownFirmware, lang),
            sensors: sensors.length > 0 ? sensors.join(', ') : pick(TEXT.noSensor, lang),
          });
        })
        .join('\n'),
    );
    if (ok.length === 0) {
      throw new ActionFailure(report);
    }
    return report;
  }

  // ---------------------------------------------------------------------------
  // Widget
  // ---------------------------------------------------------------------------

  refreshWidget() {
    this.safe(() => this.gladys.requestWidgetRefresh(WIDGET_KEY));
  }

  /** What the widget shows. */
  view() {
    const at = this.now();
    return {
      configured: this.cameras.size > 0,
      cameras: [...this.cameras.values()].map((camera) => ({
        origin: camera.origin,
        externalId: camera.id ? this.ids(camera).device : null,
        name: this.displayName(camera),
        online: camera.online === true,
        reading: camera.reading,
        sensors: camera.sensors,
        eventsToday: camera.events.filter((time) => at - time < DAY_MS).length,
      })),
      recent: this.recent.filter((event) => at - event.at < DAY_MS),
    };
  }

  /** Runs a call to Gladys whose failure must not stop the loop. */
  async safe(call) {
    try {
      return await call();
    } catch (err) {
      logger.warn(`Gladys refused an update: ${err.message}`);
      return undefined;
    }
  }
}

export { KEYS };
