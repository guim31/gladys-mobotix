// -----------------------------------------------------------------------------
// The HTTP API client of ONE MOBOTIX camera (MOBOTIX HTTP API, the "Camera
// Software Manual", chapter "Remote-Controlling the MOBOTIX Camera"):
//   - /control/rcontrol?action=gettext&message=… replaces the camera
//     variables ($(ID.MAC), $(SEN.TIN.CELSIUS)…) in the message and prints it
//     as plain text: one request reads the identity and every sensor;
//   - /control/rcontrol?action=sound|message|sigout&… plays a sound, sends a
//     MxMessageSystem message, triggers a signal output profile;
//   - /cgi-bin/image.jpg?size=…&quality=… a snapshot scaled by the camera,
//     /record/current.jpg as a fallback (no parameter).
//
// Authentication: the camera web server asks for Basic (the default) or Digest;
// both are answered. A refused password is never retried on its own: one 401
// on fresh credentials stops every request to the camera (`blocked`) until the
// configuration changes or the user tests the connection. The password never
// appears in a log, an error or a URL.
// -----------------------------------------------------------------------------

import { authorization, basicAuthorization, parseChallenges } from './digest.js';
import { request as defaultRequest } from './transport.js';

export const ERROR_KINDS = Object.freeze({
  UNREACHABLE: 'unreachable',
  AUTH: 'auth',
  BLOCKED: 'blocked',
  FORBIDDEN: 'forbidden',
  REFUSED: 'refused',
  BUSY: 'busy',
  HTTP: 'http',
});

export class MobotixError extends Error {
  constructor(kind, message, status = null) {
    super(message);
    this.name = 'MobotixError';
    this.kind = kind;
    this.status = status;
  }
}

export const REQUEST_TIMEOUT_MS = 10_000;
// A command (sound, message, signal output) answers at once or not at all:
// short, so that a failure shows before the scene action times out.
export const COMMAND_TIMEOUT_MS = 5_000;
// A command still waiting for its turn after this long is dropped, never sent
// late: a signal output may open a door, it must not happen after Gladys
// showed the scene action as failed.
export const COMMAND_DEADLINE_MS = 10_000;

/** `192.0.2.10`, `cam.local:8080`, `https://192.0.2.10` → an origin, or null. */
export function toOrigin(host) {
  const text = String(host ?? '').trim();
  if (!text) {
    return null;
  }
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `http://${text}`);
    if (url.username || url.password || (url.pathname !== '/' && url.pathname !== '')) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

/** The error of a non-2xx answer. */
export function httpError(status) {
  if (status === 401) {
    return new MobotixError(ERROR_KINDS.AUTH, 'User name or password refused', 401);
  }
  if (status === 403) {
    return new MobotixError(ERROR_KINDS.FORBIDDEN, 'The user group may not do this', 403);
  }
  return new MobotixError(ERROR_KINDS.HTTP, `The camera answered HTTP ${status}`, status);
}

// An rcontrol answer that is an error message rather than a result: the
// camera prints a short text line, never a page, for these.
const RCONTROL_ERROR = /^\s*(error|unknown action|invalid|not (found|allowed|available))/im;

export class MobotixClient {
  /**
   * @param {object} options
   * @param {string} options.origin `http://192.0.2.10` or `https://…:port`
   * @param {string} options.username
   * @param {string} options.password
   * @param {Function} [options.request] network seam (src/mobotix/transport.js)
   */
  constructor({ origin, username, password, request, commandDeadlineMs = COMMAND_DEADLINE_MS }) {
    this.commandDeadlineMs = commandDeadlineMs;
    this.origin = origin;
    this.username = username;
    this.password = password;
    this.request = request ?? defaultRequest;
    this.blocked = false;
    this.challenge = null;
    this.basic = false;
    this.nc = 0;
    // One request at a time: the Digest nonce and counter are shared, and a
    // camera web server serves its own clients too.
    this.queue = Promise.resolve();
    /** false once the camera answered that it has no /cgi-bin/image.jpg. */
    this.imageJpg = null;
  }

  /** Talk to the camera again after a refused password (user action), scheme learned again. */
  unblock() {
    this.blocked = false;
    this.basic = false;
    this.challenge = null;
  }

  refuse() {
    this.blocked = true;
    this.challenge = null;
    return new MobotixError(ERROR_KINDS.AUTH, 'User name or password refused', 401);
  }

  /**
   * GET a path until it is answered with something else than 401. Signed with
   * a challenge the camera just gave, a 401 is the password; signed with a
   * cached Digest one, the camera may have moved to a new nonce: one more try.
   * @returns {Promise<{ status: number, headers: object, body: Buffer }>}
   */
  get(path, options = {}) {
    let expired = false;
    const timer =
      options.deadlineMs > 0
        ? setTimeout(() => {
            expired = true;
          }, options.deadlineMs)
        : null;
    timer?.unref?.();
    const run = this.queue.then(() => {
      clearTimeout(timer);
      if (expired) {
        throw new MobotixError(ERROR_KINDS.BUSY, 'The camera was busy: command not sent');
      }
      return this.exchange(path, options);
    });
    this.queue = run.catch(() => {});
    return run;
  }

  async exchange(path, { timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
    let fresh = false;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (this.blocked) {
        throw new MobotixError(
          ERROR_KINDS.BLOCKED,
          'Stopped after refused credentials: change them or test the connection',
        );
      }
      const headers = {};
      if (this.basic) {
        headers.Authorization = basicAuthorization(this.username, this.password);
      } else if (this.challenge) {
        this.nc += 1;
        headers.Authorization = authorization({
          challenge: this.challenge,
          username: this.username,
          password: this.password,
          method: 'GET',
          uri: path,
          nc: this.nc,
        });
      }
      let response;
      try {
        response = await this.request(`${this.origin}${path}`, {
          headers,
          timeoutMs,
        });
      } catch (err) {
        const code = err?.code ? ` (${err.code})` : '';
        throw new MobotixError(ERROR_KINDS.UNREACHABLE, `No answer from the camera${code}`);
      }
      if (response.status !== 401) {
        if (response.status < 200 || response.status >= 300) {
          throw httpError(response.status);
        }
        return response;
      }
      if (headers.Authorization && (fresh || this.basic)) {
        throw this.refuse();
      }
      const { digest, basic } = parseChallenges(response.headers?.['www-authenticate']);
      if (digest) {
        this.challenge = digest;
        this.nc = 0;
        this.basic = false;
      } else if (basic) {
        this.basic = true;
      } else {
        // A challenge we cannot answer: not a wrong password, never counted.
        throw new MobotixError(ERROR_KINDS.HTTP, 'The camera asks for an unknown authentication');
      }
      fresh = true;
    }
    throw this.refuse();
  }

  /** The text of a message with the camera variables replaced. */
  async getText(message) {
    const { body } = await this.get(
      `/control/rcontrol?action=gettext&message=${encodeURIComponent(message)}`,
    );
    return body.toString('utf8');
  }

  /**
   * Runs an rcontrol action (`sound`, `message`, `sigout`…).
   * @param {string} action
   * @param {Record<string, string>} params
   * @returns {Promise<string>} the text the camera printed
   */
  async rcontrol(action, params = {}) {
    const query = new URLSearchParams({ action, ...params }).toString();
    const { body } = await this.get(`/control/rcontrol?${query}`, {
      timeoutMs: COMMAND_TIMEOUT_MS,
      deadlineMs: this.commandDeadlineMs,
    });
    const text = body.toString('utf8');
    if (RCONTROL_ERROR.test(text.slice(0, 500))) {
      throw new MobotixError(ERROR_KINDS.REFUSED, text.trim().split('\n')[0].slice(0, 120));
    }
    return text;
  }

  /**
   * A JPEG snapshot scaled and encoded by the camera.
   * @param {{ size: string, quality: number }} options
   * @returns {Promise<Buffer>}
   */
  async snapshot({ size, quality }) {
    if (this.imageJpg !== false) {
      try {
        const { body } = await this.get(
          `/cgi-bin/image.jpg?size=${size}&quality=${quality}&error=empty`,
        );
        if (body.length > 0) {
          this.imageJpg = true;
          return body;
        }
      } catch (err) {
        if (err.kind !== ERROR_KINDS.HTTP && err.kind !== ERROR_KINDS.FORBIDDEN) {
          throw err;
        }
        if (err.status === 404) {
          this.imageJpg = false;
        }
      }
    }
    // No image.jpg (or no image for these parameters): the live image as set
    // on the camera.
    const { body } = await this.get('/record/current.jpg');
    return body;
  }
}
