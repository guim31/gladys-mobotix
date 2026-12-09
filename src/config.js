// -----------------------------------------------------------------------------
// Configuration of the integration: defaults (they mirror the `default` values
// of the manifest `config_schema`, test/manifest.test.js checks it) and the
// normalization of what Gladys sends (strings from the forms, missing keys).
// -----------------------------------------------------------------------------

import { toOrigin } from './mobotix/client.js';

export const LANGUAGES = Object.freeze(['en', 'fr', 'de', 'es']);
export const INTERVALS_S = Object.freeze(['2', '5', '10', '30', '60']);
export const SNAPSHOT_INTERVALS_MIN = Object.freeze(['0', '1', '5', '15', '60']);

export const DEFAULT_CONFIG = Object.freeze({
  hosts: '',
  username: 'admin',
  password: '',
  interval: '5',
  snapshot_interval: '5',
  pir_threshold: 50,
  allow_outputs: false,
  language: 'fr',
});

/** The camera origins of a comma-separated list, without duplicates or invalid entries. */
export function parseHosts(text) {
  const origins = String(text ?? '')
    .split(/[,;\s]+/)
    .map(toOrigin)
    .filter(Boolean);
  return [...new Set(origins)];
}

const pickFrom = (list, value, fallback) =>
  list.includes(String(value ?? '')) ? String(value) : fallback;

/**
 * @param {Record<string, unknown>} raw configuration from Gladys
 */
export function normalizeConfig(raw = {}) {
  const threshold = Math.round(Number(raw.pir_threshold));
  return {
    origins: parseHosts(raw.hosts),
    username: String(raw.username ?? '').trim() || DEFAULT_CONFIG.username,
    password: String(raw.password ?? ''),
    intervalMs: Number(pickFrom(INTERVALS_S, raw.interval, DEFAULT_CONFIG.interval)) * 1000,
    snapshotIntervalMs:
      Number(
        pickFrom(SNAPSHOT_INTERVALS_MIN, raw.snapshot_interval, DEFAULT_CONFIG.snapshot_interval),
      ) * 60_000,
    pirThreshold:
      Number.isFinite(threshold) && threshold >= 1 && threshold <= 100
        ? threshold
        : DEFAULT_CONFIG.pir_threshold,
    allowOutputs: raw.allow_outputs === true || raw.allow_outputs === 'true',
    language: pickFrom(LANGUAGES, raw.language, DEFAULT_CONFIG.language),
  };
}
