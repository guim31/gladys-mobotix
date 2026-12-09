// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `mobotix`.
//
// The use case: a glance at the wall tablet — "are the cameras up, what did
// they record today?". So the widget shows:
//   - two tiles: cameras online (2/3) and events recorded over 24 hours;
//   - the last events, newest first (card-list, list display, the date under
//     the camera name), unless hidden in the settings;
//   - the state of each camera (online or not, its temperature when it has
//     a sensor), unless hidden in the settings.
// Every camera by default, or the one chosen in the widget settings.
//
// Budget (8 components, ≤ 2 texts): at most one caption, two tiles, one
// card-list, one status. Events are kept in memory: the list starts empty
// after a restart.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { WIDGET_KEY } from './hub.js';
import { TEXT as ACTION_TEXT, pick } from './texts.js';

export const TEXT = {
  unknown: {
    en: 'This camera is no longer configured: choose another one in the widget settings.',
    fr: "Cette caméra n'est plus configurée : choisissez-en une autre dans les réglages du widget.",
    de: 'Diese Kamera ist nicht mehr konfiguriert: Wähle eine andere in den Widget-Einstellungen.',
    es: 'Esta cámara ya no está configurada: elija otra en la configuración del widget.',
  },
  noEvent: {
    en: 'No event recorded since the integration started.',
    fr: "Aucun événement enregistré depuis le démarrage de l'intégration.",
    de: 'Kein Ereignis aufgezeichnet seit dem Start der Integration.',
    es: 'Ningún evento grabado desde el inicio de la integración.',
  },
  online: {
    en: 'Cameras online',
    fr: 'Caméras en ligne',
    de: 'Kameras online',
    es: 'Cámaras en línea',
  },
  events: { en: 'Events 24 h', fr: 'Événements 24 h', de: 'Ereignisse 24 h', es: 'Eventos 24 h' },
  isOnline: { en: 'Online', fr: 'En ligne', de: 'Online', es: 'En línea' },
  isOffline: { en: 'Offline', fr: 'Hors ligne', de: 'Offline', es: 'Sin conexión' },
};

const fit = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

const message = (text, language) => ({
  ttl_seconds: 300,
  components: [{ type: 'text', variant: 'body', text: pick(text, language) }],
});

/** Online, with the temperature when the camera has a sensor: "En ligne · 21.5 °C". */
export function statusValue(camera, language) {
  if (!camera.online) {
    return pick(TEXT.isOffline, language);
  }
  const reading = camera.reading ?? {};
  const temperature = reading.outdoorTemperature ?? reading.internalTemperature ?? null;
  const online = pick(TEXT.isOnline, language);
  return temperature === null ? online : fit(`${online} · ${temperature.toFixed(1)} °C`, 40);
}

async function get(hub, { settings = {}, language = 'en' } = {}) {
  const view = hub.view();
  if (!view.configured) {
    return message(ACTION_TEXT.notConfigured, language);
  }
  let shown = view.cameras;
  if (settings.camera) {
    shown = view.cameras.filter((camera) => camera.externalId === settings.camera);
    if (shown.length === 0) {
      return message(TEXT.unknown, language);
    }
  }
  const origins = new Set(shown.map((camera) => camera.origin));
  const byOrigin = new Map(view.cameras.map((camera) => [camera.origin, camera]));
  const onlineCount = shown.filter((camera) => camera.online).length;
  const components = [
    {
      type: 'value',
      value: `${onlineCount}/${shown.length}`,
      label: pick(TEXT.online, language),
      icon: 'video',
      color: onlineCount === shown.length ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.DANGER,
    },
    {
      type: 'value',
      value: shown.reduce((sum, camera) => sum + camera.eventsToday, 0),
      label: pick(TEXT.events, language),
      icon: 'film',
    },
  ];

  if (settings.show_events !== false) {
    const events = view.recent.filter((event) => origins.has(event.origin));
    if (events.length > 0) {
      components.push({
        type: 'card-list',
        display: 'list',
        items: events.slice(0, 8).map((event) => ({
          title: fit(byOrigin.get(event.origin).name, 60),
          date: new Date(event.at).toISOString(),
        })),
      });
    } else {
      components.push({ type: 'text', variant: 'caption', text: pick(TEXT.noEvent, language) });
    }
  }

  if (settings.show_status !== false) {
    components.push({
      type: 'status',
      items: shown.slice(0, 10).map((camera) => ({
        label: fit(camera.name, 40),
        icon: camera.online ? 'video' : 'video-off',
        value: statusValue(camera, language),
        color: camera.online ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.DANGER,
      })),
    });
  }
  // Events and state changes nudge the widget (requestWidgetRefresh); the TTL is a net.
  return { ttl_seconds: 120, components };
}

export const WIDGETS = {
  [WIDGET_KEY]: { get },
};
