// -----------------------------------------------------------------------------
// One request reads the identity and every sensor of a camera: the gettext
// action of rcontrol replaces the camera variables of a message (MOBOTIX
// Camera Software Manual, "Variable Description"), at most 25 per message.
//
// The answer is one line of fields between `|`, framed by markers so that a
// banner or an HTML wrapper around it does not matter. A variable the camera
// does not have (no PIR, no ambient temperature sensor, no signal input) comes
// back empty, unreplaced or as a placeholder: anything but a number means "no
// such sensor". $(SEN.VM1) lists the motion windows triggered right now
// ("1,3"), empty when nothing moves.
// -----------------------------------------------------------------------------

export const FIELDS = Object.freeze([
  ['mac', 'ID.MAC'],
  ['firmware', 'ID.SWV'],
  ['motionWindows', 'SEN.VM1'],
  ['pir', 'SEN.PIR'],
  ['luxRight', 'SEN.LXR'],
  ['luxLeft', 'SEN.LXL'],
  ['internalTemperature', 'SEN.TIN.CELSIUS'],
  ['outdoorTemperature', 'SEN.TOU.CELSIUS'],
  ['input', 'SEN.INA'],
  ['lastEvent', 'LEV.DATE'],
  // Last: a free name may hold the separator; what goes beyond is its own.
  ['name', 'ID.NAM'],
]);

const START = 'GLADYS-MX[';
const END = ']GLADYS-MX';

/** The message given to gettext. */
export const SENSOR_MESSAGE = `${START}${FIELDS.map(([, variable]) => `$(${variable})`).join('|')}${END}`;

const NUMBER = /^-?\d+(?:[.,]\d+)?$/;

/** A number, or null for an empty, unreplaced or placeholder value. */
export function numberOf(text) {
  const value = String(text ?? '').trim();
  return NUMBER.test(value) ? Number(value.replace(',', '.')) : null;
}

/** A real text value, or null (empty, unreplaced variable, placeholder). */
function textOf(text) {
  const value = String(text ?? '').trim();
  if (!value || value.includes('$(') || /^[-?]+$|^n\/?a$/i.test(value)) {
    return null;
  }
  return value;
}

/** `00:03:C5:0A:0B:0C` → `0003c50a0b0c`, or null. */
export function macId(text) {
  const hex = String(text ?? '')
    .toLowerCase()
    .replace(/[^0-9a-f]/g, '');
  return hex.length === 12 ? hex : null;
}

/**
 * Parses the answer to SENSOR_MESSAGE.
 * @param {string} text the body of the gettext answer
 * @returns {object} { id, name, firmware, motion, motionWindows, pir, lux,
 *   internalTemperature, outdoorTemperature, input, lastEvent } (null: absent)
 */
export function parseSensors(text) {
  const body = String(text ?? '');
  const start = body.indexOf(START);
  const end = body.lastIndexOf(END);
  if (start < 0 || end < start + START.length) {
    throw new Error('The camera did not answer the gettext request');
  }
  const parts = body.slice(start + START.length, end).split('|');
  if (parts.length < FIELDS.length) {
    throw new Error('Unexpected gettext answer');
  }
  parts.splice(FIELDS.length - 1, parts.length, parts.slice(FIELDS.length - 1).join('|'));
  const raw = Object.fromEntries(FIELDS.map(([key], index) => [key, parts[index]]));
  const windows = String(raw.motionWindows ?? '').trim();
  const lux = numberOf(raw.luxRight) ?? numberOf(raw.luxLeft);
  const input = numberOf(raw.input);
  return {
    id: macId(raw.mac),
    name: textOf(raw.name),
    firmware: textOf(raw.firmware),
    // Window numbers listed: something moves. Empty: nothing.
    motion: windows.includes('$(') ? null : /\d/.test(windows),
    motionWindows: /\d/.test(windows) && !windows.includes('$(') ? windows : '',
    pir: numberOf(raw.pir),
    lux,
    internalTemperature: numberOf(raw.internalTemperature),
    outdoorTemperature: numberOf(raw.outdoorTemperature),
    input: input === 0 || input === 1 ? input : null,
    lastEvent: textOf(raw.lastEvent),
  };
}
