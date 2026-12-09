// -----------------------------------------------------------------------------
// The Gladys device of a MOBOTIX camera: one per camera.
//
// Identity: the MAC address the camera reports ($(ID.MAC)), never its address
// or its name: `gladys.externalIds('mobotix', '0003c5…')`. Feature keys are
// permanent once published (test/gladys-rules.test.js checks the couples
// against the core table).
//
// Features, each one only when the camera has the sensor (a number read once
// is enough, and a sensor once seen stays: features never vanish because one
// reading failed):
//   image                 camera/image                      snapshots
//   motion                motion-sensor/binary              video motion (VM windows)
//   pir                   motion-sensor/binary              PIR level ≥ the threshold set
//   illuminance           light-sensor/decimal (lux)        right lens, else left lens
//   internal_temperature  device-temperature-sensor/decimal inside the camera
//   outdoor_temperature   temperature-sensor/decimal        ambient sensor, some models
//   input                 input/binary                      signal input (on-board or ExtIO)
// The signal outputs (relays) are never a feature: on a door station they
// open the door, so they are a scene action only, off by default.
//
// should_poll: false: the integration reads the cameras on its own timer
// (src/hub.js), never waiting for Gladys to poll (GladysAssistant/Gladys#3198).
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as C,
  DEVICE_FEATURE_TYPES as T,
  DEVICE_FEATURE_UNITS as U,
} from '@gladysassistant/integration-sdk';

export const DEVICE_TYPE = 'mobotix';

export const KEYS = Object.freeze({
  IMAGE: 'image',
  MOTION: 'motion',
  PIR: 'pir',
  ILLUMINANCE: 'illuminance',
  INTERNAL_TEMPERATURE: 'internal_temperature',
  OUTDOOR_TEMPERATURE: 'outdoor_temperature',
  INPUT: 'input',
});

/** The optional sensors, in display order. */
export const SENSOR_KEYS = Object.freeze([
  KEYS.PIR,
  KEYS.ILLUMINANCE,
  KEYS.INTERNAL_TEMPERATURE,
  KEYS.OUTDOOR_TEMPERATURE,
  KEYS.INPUT,
]);

// Feature names, in the language of the configuration. Frozen at creation.
export const NAMES = {
  en: {
    image: 'Image',
    motion: 'Video motion',
    pir: 'PIR sensor',
    illuminance: 'Illuminance',
    internal_temperature: 'Internal temperature',
    outdoor_temperature: 'Outdoor temperature',
    input: 'Signal input',
  },
  fr: {
    image: 'Image',
    motion: 'Mouvement vidéo',
    pir: 'Détecteur PIR',
    illuminance: 'Luminosité',
    internal_temperature: 'Température interne',
    outdoor_temperature: 'Température extérieure',
    input: 'Entrée',
  },
  de: {
    image: 'Bild',
    motion: 'Videobewegung',
    pir: 'PIR-Sensor',
    illuminance: 'Helligkeit',
    internal_temperature: 'Innentemperatur',
    outdoor_temperature: 'Außentemperatur',
    input: 'Signaleingang',
  },
  es: {
    image: 'Imagen',
    motion: 'Movimiento de vídeo',
    pir: 'Sensor PIR',
    illuminance: 'Luminosidad',
    internal_temperature: 'Temperatura interna',
    outdoor_temperature: 'Temperatura exterior',
    input: 'Entrada de señal',
  },
};

const binary = (category) => ({
  category,
  type: T.SENSOR.BINARY,
  read_only: true,
  has_feedback: false,
  keep_history: true,
  min: 0,
  max: 1,
});

const temperature = (category) => ({
  category,
  type: T.SENSOR.DECIMAL,
  unit: U.CELSIUS,
  read_only: true,
  has_feedback: false,
  keep_history: true,
  min: -50,
  max: 100,
});

const DEFINITIONS = {
  [KEYS.IMAGE]: {
    category: C.CAMERA,
    type: T.CAMERA.IMAGE,
    read_only: true,
    has_feedback: false,
    // Images travel on their own channel, never in the states history.
    keep_history: false,
    min: 0,
    max: 0,
  },
  [KEYS.MOTION]: binary(C.MOTION_SENSOR),
  [KEYS.PIR]: binary(C.MOTION_SENSOR),
  [KEYS.ILLUMINANCE]: {
    category: C.LIGHT_SENSOR,
    type: T.SENSOR.DECIMAL,
    unit: U.LUX,
    read_only: true,
    has_feedback: false,
    keep_history: true,
    min: 0,
    max: 100000,
  },
  [KEYS.INTERNAL_TEMPERATURE]: temperature(C.DEVICE_TEMPERATURE_SENSOR),
  [KEYS.OUTDOOR_TEMPERATURE]: temperature(C.TEMPERATURE_SENSOR),
  [KEYS.INPUT]: binary(C.INPUT),
};

/** The sensors a reading shows (a number came back). */
export function sensorsOf(reading) {
  return SENSOR_KEYS.filter((key) => {
    if (key === KEYS.ILLUMINANCE) {
      return reading.lux !== null;
    }
    if (key === KEYS.INTERNAL_TEMPERATURE) {
      return reading.internalTemperature !== null;
    }
    if (key === KEYS.OUTDOOR_TEMPERATURE) {
      return reading.outdoorTemperature !== null;
    }
    return reading[key] !== null;
  });
}

/** The default name of a camera: its name on the camera, else its MAC address. */
export const cameraName = (camera) =>
  camera.name ? `MOBOTIX ${camera.name}` : `MOBOTIX ${camera.id.slice(-6).toUpperCase()}`;

/**
 * The discovery payload of a camera.
 * @param {object} gladys SDK client
 * @param {object} camera { id, name, firmware, origin, sensors: string[] }
 * @param {string} language
 */
export function buildDevice(gladys, camera, language = 'fr') {
  const ids = gladys.externalIds(DEVICE_TYPE, camera.id);
  const names = NAMES[language] ?? NAMES.en;
  const keys = [
    KEYS.IMAGE,
    KEYS.MOTION,
    ...SENSOR_KEYS.filter((key) => camera.sensors.includes(key)),
  ];
  return {
    name: cameraName(camera),
    external_id: ids.device,
    model: 'MOBOTIX',
    should_poll: false,
    params: [{ name: 'host', value: camera.origin }],
    features: keys.map((key) => ({
      ...DEFINITIONS[key],
      name: names[key],
      external_id: ids.feature(key),
    })),
  };
}

const round1 = (value) => Math.round(value * 10) / 10;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * The value of every sensor feature of a camera (image excluded); a sensor
 * without a reading this time is left out.
 * @param {object} reading parseSensors()
 * @param {string[]} sensors the sensors of the device
 * @param {number} pirThreshold percent
 */
export function featureValues(reading, sensors, pirThreshold) {
  const values = {};
  if (reading.motion !== null) {
    values[KEYS.MOTION] = reading.motion ? 1 : 0;
  }
  if (sensors.includes(KEYS.PIR) && reading.pir !== null) {
    values[KEYS.PIR] = reading.pir >= pirThreshold ? 1 : 0;
  }
  if (sensors.includes(KEYS.ILLUMINANCE) && reading.lux !== null) {
    values[KEYS.ILLUMINANCE] = clamp(Math.round(reading.lux), 0, 100000);
  }
  if (sensors.includes(KEYS.INTERNAL_TEMPERATURE) && reading.internalTemperature !== null) {
    values[KEYS.INTERNAL_TEMPERATURE] = clamp(round1(reading.internalTemperature), -50, 100);
  }
  if (sensors.includes(KEYS.OUTDOOR_TEMPERATURE) && reading.outdoorTemperature !== null) {
    values[KEYS.OUTDOOR_TEMPERATURE] = clamp(round1(reading.outdoorTemperature), -50, 100);
  }
  if (sensors.includes(KEYS.INPUT) && reading.input !== null) {
    values[KEYS.INPUT] = reading.input;
  }
  return values;
}
