// -----------------------------------------------------------------------------
// A fake MOBOTIX camera, after the MOBOTIX Camera Software Manual (HTTP API,
// "Remote-Controlling the MOBOTIX Camera", "Variable Description"):
//   - /control/rcontrol?action=gettext&message=… replaces the $(GROUP.VAR)
//     variables it knows; a sensor the model lacks comes back empty or
//     unreplaced (both are handled, the manual does not say which);
//   - /control/rcontrol?action=sound|message|sigout&… ;
//   - /cgi-bin/image.jpg?size=…&quality=… and /record/current.jpg;
//   - Basic (the default of the cameras) or Digest authentication, 401 with a
//     challenge on missing or wrong credentials.
// It serves the unit tests as a transport (`fake.request`), and the Docker
// test as a real HTTP server (`serve()`).
// -----------------------------------------------------------------------------

import { createHash, randomBytes } from 'node:crypto';
import http from 'node:http';

export const USER = 'admin';
export const PASSWORD = 'meinsm';

// Variables of each model; `absent` is how it prints a sensor it lacks.
export const MODELS = {
  // An outdoor camera with PIR, both lenses, internal temperature and an input.
  m16: {
    absent: 'empty',
    vars: {
      'ID.MAC': '00:03:C5:0A:0B:0C',
      'ID.NAM': 'mx10-10-11-12',
      'ID.SWV': 'MX-V5.2.6.10',
      'SEN.VM1': '',
      'SEN.PIR': '12',
      'SEN.LXR': '230',
      'SEN.LXL': '228',
      'SEN.TIN.CELSIUS': '38.5',
      'SEN.INA': '0',
      'LEV.DATE': '2026-12-01 10:00:00',
    },
  },
  // A door station: no PIR, ambient temperature, the left lens only.
  t26: {
    absent: 'literal',
    vars: {
      'ID.MAC': '00:03:C5:1A:2B:3C',
      'ID.NAM': 'Portier',
      'ID.SWV': 'MX-V5.2.6.10',
      'SEN.VM1': '',
      'SEN.LXL': '120',
      'SEN.TIN.CELSIUS': '31',
      'SEN.TOU.CELSIUS': '4.5',
      'LEV.DATE': '2026-12-01 09:00:00',
    },
  },
};

export const SOUNDS = ['Alarm', 'Ding'];
export const OUTPUT_PROFILES = ['Door'];

const md5 = (text) => createHash('md5').update(text).digest('hex');

// A JPEG of `size` bytes: only the markers matter to the integration.
export function jpeg(size = 2000) {
  const bytes = Buffer.alloc(size, 0x11);
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes[size - 2] = 0xff;
  bytes[size - 1] = 0xd9;
  return bytes;
}

function parseAuth(header) {
  const params = {};
  for (const [, key, quoted, bare] of String(header).matchAll(/(\w+)=(?:"([^"]*)"|([^,\s]*))/g)) {
    params[key] = quoted ?? bare;
  }
  return params;
}

export class FakeMobotix {
  /**
   * @param {object} [options]
   * @param {string} [options.model] a key of MODELS
   * @param {'basic'|'digest'} [options.auth]
   * @param {string} [options.password]
   */
  constructor({ model = 'm16', auth = 'basic', password = PASSWORD } = {}) {
    this.model = MODELS[model];
    this.vars = { ...this.model.vars };
    this.auth = auth;
    this.password = password;
    this.nonce = randomBytes(8).toString('hex');
    this.online = true;
    this.requests = [];
    this.commands = [];
    this.bigImages = 0; // how many next snapshots are too large for Gladys
    this.imageJpg = true; // false: an older firmware without image.jpg
    this.request = (url, options) => this.handleUrl(url, options);
  }

  set(variable, value) {
    this.vars[variable] = value;
  }

  authorized(path, headers) {
    const header = headers?.Authorization ?? headers?.authorization;
    if (!header) {
      return false;
    }
    if (this.auth === 'basic') {
      return header === `Basic ${Buffer.from(`${USER}:${this.password}`).toString('base64')}`;
    }
    if (!header.startsWith('Digest ')) {
      return false;
    }
    const p = parseAuth(header.slice(7));
    if (p.username !== USER || p.nonce !== this.nonce || p.uri !== path) {
      return false;
    }
    const ha1 = md5(`${USER}:MOBOTIX Camera User:${this.password}`);
    const ha2 = md5(`GET:${path}`);
    return p.response === md5(`${ha1}:${p.nonce}:${p.nc}:${p.cnonce}:${p.qop}:${ha2}`);
  }

  challenge() {
    return this.auth === 'basic'
      ? 'Basic realm="MOBOTIX Camera User"'
      : `Digest realm="MOBOTIX Camera User", qop="auth", nonce="${this.nonce}", algorithm=MD5`;
  }

  async handleUrl(url, { headers = {} } = {}) {
    const target = new URL(url);
    const path = `${target.pathname}${target.search}`;
    this.requests.push(path);
    if (!this.online) {
      throw Object.assign(new Error('connect EHOSTUNREACH'), { code: 'EHOSTUNREACH' });
    }
    if (!this.authorized(path, headers)) {
      return {
        status: 401,
        headers: { 'www-authenticate': this.challenge() },
        body: Buffer.from('<html><body>401 Unauthorized</body></html>'),
      };
    }
    return this.route(target);
  }

  text(body, status = 200) {
    return { status, headers: { 'content-type': 'text/plain' }, body: Buffer.from(body) };
  }

  route(target) {
    const query = target.searchParams;
    if (target.pathname === '/control/rcontrol') {
      const action = query.get('action');
      if (action === 'gettext') {
        return this.text(this.substitute(query.get('message') ?? ''));
      }
      if (action === 'sound') {
        const file = query.get('soundfile');
        if (!SOUNDS.includes(file)) {
          return this.text(`Error: unknown sound file '${file}'\n`);
        }
        this.commands.push({ action, file });
        return this.text('OK\n');
      }
      if (action === 'message') {
        this.commands.push({ action, name: query.get('name') });
        return this.text('OK\n');
      }
      if (action === 'sigout') {
        const profile = query.get('profile');
        if (!OUTPUT_PROFILES.includes(profile)) {
          return this.text(`Error: unknown profile '${profile}'\n`);
        }
        this.commands.push({ action, profile });
        return this.text('OK\n');
      }
      return this.text('Error: unknown action\n');
    }
    if (target.pathname === '/cgi-bin/image.jpg') {
      if (!this.imageJpg) {
        return this.text('Not found', 404);
      }
      if (this.bigImages > 0) {
        this.bigImages -= 1;
        return { status: 200, headers: { 'content-type': 'image/jpeg' }, body: jpeg(400_000) };
      }
      const [width] = String(query.get('size') ?? '640x480').split('x');
      return {
        status: 200,
        headers: { 'content-type': 'image/jpeg' },
        body: jpeg(Number(width) * 20),
      };
    }
    if (target.pathname === '/record/current.jpg') {
      return { status: 200, headers: { 'content-type': 'image/jpeg' }, body: jpeg(50_000) };
    }
    return this.text('Not found', 404);
  }

  substitute(message) {
    return message.replace(/\$\(([A-Za-z0-9.]+)\)/g, (match, name) => {
      const value = this.vars[name.toUpperCase()];
      if (value !== undefined) {
        return value;
      }
      return this.model.absent === 'literal' ? match : '';
    });
  }

  /** A real HTTP server on the port (Docker test). */
  serve(port, host = '0.0.0.0') {
    const server = http.createServer(async (req, res) => {
      const response = await this.handleUrl(`http://camera${req.url}`, { headers: req.headers });
      res.writeHead(response.status, response.headers);
      res.end(response.body);
    });
    return new Promise((resolve) => server.listen(port, host, () => resolve(server)));
  }
}
