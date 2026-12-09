# MOBOTIX for Gladys Assistant

An external integration for [Gladys Assistant](https://gladysassistant.com) that
brings **MOBOTIX cameras and door stations** into Gladys, on your local network,
through the HTTP API of the cameras. Nothing goes through a cloud.

> **Developed without the hardware: feedback welcome.** The integration follows
> the MOBOTIX HTTP API documentation and was tested against a simulated camera
> faithful to that documentation, not a real one. Please report what works and
> what does not in the [issues](https://github.com/guim31/gladys-mobotix/issues).

## Features

- One Gladys device per camera, identified by its MAC address, named after the
  camera.
- **Image**: a snapshot scaled by the camera to fit Gladys (under 150 KB),
  refreshed on a chosen interval, on every new event, and when Gladys asks.
- **Sensors**, each one when the camera has it: video motion, PIR sensor (with
  a threshold), illuminance (lux), internal temperature, outdoor temperature,
  signal input. Read every 2 to 60 seconds; only the changes are sent.
- **Scene triggers**: an event recorded by a camera (with a fresh image), a
  camera offline.
- **Scene actions**: refresh a camera image, play a sound file, send a
  MxMessageSystem message (so the action groups of the camera react), trigger a
  signal output profile — the last one **off by default** and never a switch, as
  on a door station it opens the door.
- **Dashboard widget**: cameras online, events over 24 hours, the last events,
  the state of each camera.
- "Test the connection" action, listing the firmware and the sensors of each
  camera.
- English, French, German and Spanish.

## Requirements

- Gladys Assistant 5.1 or later.
- A MOBOTIX camera with the classic firmware (MX cameras: M16, S16, D16, Q26,
  T26, M26, S26, c26, p26, v26…), reachable from Gladys.
- A camera account whose user group has the **HTTP API** right.

## Installation

In Gladys: **Integrations → Install from GitHub**, then enter
`https://github.com/guim31/gladys-mobotix`. Fill in the camera addresses, the
user name and the password in the configuration; the cameras appear in the
**Discovery** tab. The [documentation](docs/en.md) (also in
[French](docs/fr.md), [German](docs/de.md) and [Spanish](docs/es.md)) details
every setting.

## How it works

- **One request per camera and reading**: `/control/rcontrol?action=gettext`
  replaces the camera variables of a message and prints it. The integration
  asks for `$(ID.MAC)`, `$(ID.NAM)`, `$(ID.SWV)`, `$(SEN.VM1)` (motion windows
  triggered), `$(SEN.PIR)`, `$(SEN.LXR)`/`$(SEN.LXL)`, `$(SEN.TIN.CELSIUS)`,
  `$(SEN.TOU.CELSIUS)`, `$(SEN.INA)` and `$(LEV.DATE)` (last event) at once.
  A variable the camera does not have comes back empty or unreplaced: no
  feature for it.
- **Events**: when `$(LEV.DATE)` moves, the camera recorded a new event: a fresh
  image is sent and the `event_recorded` scene trigger fires.
- **Images**: `/cgi-bin/image.jpg?size=640x480&quality=60`, then 320×240 at
  quality 40 when too large, `/record/current.jpg` when `image.jpg` is missing.
- **Commands**: `rcontrol?action=sound`, `action=message`, `action=sigout`.
- **Authentication**: Basic or Digest, as the camera asks. A refused password
  stops every request to that camera until the configuration changes or the
  user tests the connection.
- The devices are published with `should_poll: false`: the integration reads
  the cameras on its own timer (GladysAssistant/Gladys#3198).
- What is learned of each camera is kept under `/data`, so a camera off at
  start keeps its device.

## What could not be checked

- No real camera: the exact text of a `gettext` answer, how a missing sensor
  is printed (handled: empty, unreplaced, or a placeholder) and the error lines
  of `rcontrol` come from the documentation, not from a device.
- The MOBOTIX 7 platform (M73, S74…): not verified.
- The success of `sound`, `message` and `sigout` is read as "no error line in
  the answer"; the parameter names (`soundfile`, `name`, `profile`) come from
  the manual and were not tried on a camera.
- The `size=640x480` / `320x240` values of `image.jpg`.

## Limitations

- Motion is read, not pushed: a motion shorter than the reading interval can be
  missed by the motion feature (the event it triggers is not).
- No live video in Gladys; the image is a snapshot.
- Only the first signal input; the output states are not read.

## Development

```bash
npm ci
npm run format:check
npm run lint
npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests use the fake Gladys of the SDK (`@gladysassistant/integration-sdk/testing`)
and a simulated MOBOTIX camera (`test/helpers/fakeMobotix.js`) that answers the
HTTP API with Basic or Digest authentication. See [`CLAUDE.md`](CLAUDE.md) for
the project rules.

### Releasing

Describe each change under `## [Unreleased]` in
[`CHANGELOG.md`](CHANGELOG.md), then **Actions → Release → Run workflow**
(`patch`, `minor` or `major`): the workflow bumps the version everywhere, moves
the changelog section, tags, builds the multi-arch image to `ghcr.io` and
publishes the GitHub Release.

> A hand-pushed tag (`git tag v1.2.3 && git push --tags`) triggers the same
> build and Release, but does **not** bump anything: update `version` in
> `package.json` and in `gladys-assistant-integration.json` (with the
> `docker_image` tag) and commit it before tagging.

## Credits

- The MOBOTIX Camera Software Manual (HTTP API, rcontrol actions, variables),
  the source of the protocol and of the simulated camera.
- Home Assistant has no MOBOTIX integration to build on.
- The architecture, the conformity tests, the quiet logs and the Digest
  authentication follow [gladys-axis](https://github.com/guim31/gladys-axis),
  after [gladys-dahua](https://github.com/guim31/gladys-dahua) and
  [gladys-wled](https://github.com/guim31/gladys-wled).
- Cover: the MOBOTIX logo by MOBOTIX AG,
  [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:MOBOTIX_AG.png),
  CC BY 4.0, recoloured in white on the brand blue.

## Disclaimer

This project is not affiliated with, endorsed or sponsored by MOBOTIX AG.
MOBOTIX is a trademark of MOBOTIX AG.

## License

Apache-2.0 — see [`LICENSE`](LICENSE).
