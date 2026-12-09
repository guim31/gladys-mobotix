# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-09

### Added

- MOBOTIX cameras and door stations on the local network, through their HTTP
  API (Basic or Digest authentication, HTTP or HTTPS): one Gladys device per
  camera, named after the camera.
- Camera image (fitted under 150 KB), refreshed on a chosen interval, on every
  new event and when Gladys asks for one.
- Video motion, PIR sensor (with a threshold), illuminance, internal and
  outdoor temperature and signal input, each one when the camera has it, read
  every 2 to 60 seconds; only the changes are sent.
- Scene triggers: an event recorded by a camera, a camera offline.
- Scene actions: refresh a camera image, play a sound, send a MxMessage, and
  trigger a signal output profile (off by default, allowed in the settings).
- "Test the connection" action, listing the firmware and the sensors of each
  camera.
- Dashboard widget: cameras online, events over 24 hours, last events, state
  of each camera.
- Texts and documentation in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-mobotix/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-mobotix/releases/tag/v1.0.0
