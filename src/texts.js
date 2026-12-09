// -----------------------------------------------------------------------------
// Every text the container produces, in the four languages of the Gladys
// interface (German says "du", Spanish "usted"). Gladys does not tell a device
// integration the user's language: the `language` setting picks it, except for
// the connection status (Gladys picks among the four itself).
// -----------------------------------------------------------------------------

import { ERROR_KINDS } from './mobotix/client.js';

/** The text of a multi-language object, English as the fallback. */
export const pick = (text, language) => text?.[language] ?? text?.en ?? '';

/** Fills `{name}` placeholders. */
export const fill = (template, values) =>
  template.replace(/\{(\w+)\}/g, (match, key) => String(values[key] ?? match));

/** A failure shown in red by Gladys, with its message in the four languages. */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.name = 'ActionFailure';
    this.message = text;
  }
}

/** Fills every language of a multi-language object. */
export const fillAll = (text, values) =>
  Object.fromEntries(Object.entries(text).map(([lang, value]) => [lang, fill(value, values)]));

export const ERROR_TEXT = {
  [ERROR_KINDS.UNREACHABLE]: {
    en: 'The camera does not answer: check its address and that it is on.',
    fr: "La caméra ne répond pas : vérifiez son adresse et qu'elle est allumée.",
    de: 'Die Kamera antwortet nicht: Prüfe ihre Adresse und ob sie eingeschaltet ist.',
    es: 'La cámara no responde: compruebe su dirección y que esté encendida.',
  },
  [ERROR_KINDS.AUTH]: {
    en: 'User name or password refused by the camera.',
    fr: "Nom d'utilisateur ou mot de passe refusé par la caméra.",
    de: 'Benutzername oder Passwort von der Kamera abgelehnt.',
    es: 'Nombre de usuario o contraseña rechazados por la cámara.',
  },
  [ERROR_KINDS.BLOCKED]: {
    en: 'Stopped after a refused password: correct it, or test the connection.',
    fr: 'Arrêté après un mot de passe refusé : corrigez-le, ou testez la connexion.',
    de: 'Nach einem abgelehnten Passwort gestoppt: Korrigiere es oder teste die Verbindung.',
    es: 'Detenido tras una contraseña rechazada: corríjala o pruebe la conexión.',
  },
  [ERROR_KINDS.FORBIDDEN]: {
    en: 'The user group of this account may not do this on the camera.',
    fr: "Le groupe d'utilisateurs de ce compte n'a pas ce droit sur la caméra.",
    de: 'Die Benutzergruppe dieses Kontos darf das an der Kamera nicht.',
    es: 'El grupo de usuarios de esta cuenta no tiene este permiso en la cámara.',
  },
  [ERROR_KINDS.REFUSED]: {
    en: 'The camera refused the command: check the name of the profile or of the file.',
    fr: 'La caméra a refusé la commande : vérifiez le nom du profil ou du fichier.',
    de: 'Die Kamera hat den Befehl abgelehnt: Prüfe den Namen des Profils oder der Datei.',
    es: 'La cámara rechazó la orden: compruebe el nombre del perfil o del archivo.',
  },
  [ERROR_KINDS.BUSY]: {
    en: 'The camera was busy: the command was not sent, try again.',
    fr: "La caméra était occupée : la commande n'a pas été envoyée, réessayez.",
    de: 'Die Kamera war beschäftigt: Der Befehl wurde nicht gesendet, versuche es erneut.',
    es: 'La cámara estaba ocupada: la orden no se envió, inténtelo de nuevo.',
  },
  [ERROR_KINDS.HTTP]: {
    en: 'The camera gave an unexpected answer: is it a MOBOTIX camera?',
    fr: 'La caméra a donné une réponse inattendue : est-ce bien une caméra MOBOTIX ?',
    de: 'Die Kamera hat unerwartet geantwortet: Ist es eine MOBOTIX-Kamera?',
    es: 'La cámara dio una respuesta inesperada: ¿es una cámara MOBOTIX?',
  },
};

export const errorText = (err) => ERROR_TEXT[err?.kind] ?? ERROR_TEXT[ERROR_KINDS.HTTP];

export const TEXT = {
  notConfigured: {
    en: 'No camera address: enter it in the configuration of the integration.',
    fr: "Aucune adresse de caméra : saisissez-la dans la configuration de l'intégration.",
    de: 'Keine Kameraadresse: Gib sie in der Konfiguration der Integration ein.',
    es: 'Ninguna dirección de cámara: introdúzcala en la configuración de la integración.',
  },
  initFailed: {
    en: 'The integration could not start: see its logs.',
    fr: "L'intégration n'a pas pu démarrer : consultez ses journaux.",
    de: 'Die Integration konnte nicht starten: Sieh dir ihre Protokolle an.',
    es: 'La integración no pudo iniciarse: consulte sus registros.',
  },
  noCameraAnswers: {
    en: 'No camera answers: {error}',
    fr: 'Aucune caméra ne répond : {error}',
    de: 'Keine Kamera antwortet: {error}',
    es: 'Ninguna cámara responde: {error}',
  },
  passwordRefused: {
    en: 'Password refused by {count} camera(s): correct it, then save.',
    fr: 'Mot de passe refusé par {count} caméra(s) : corrigez-le, puis enregistrez.',
    de: 'Passwort von {count} Kamera(s) abgelehnt: Korrigiere es und speichere.',
    es: 'Contraseña rechazada por {count} cámara(s): corríjala y guarde.',
  },
  testOk: {
    en: '{name}: connected, firmware {firmware}, {sensors}.',
    fr: '{name} : connectée, firmware {firmware}, {sensors}.',
    de: '{name}: verbunden, Firmware {firmware}, {sensors}.',
    es: '{name}: conectada, firmware {firmware}, {sensors}.',
  },
  testFailed: {
    en: '{host}: {error}',
    fr: '{host} : {error}',
    de: '{host}: {error}',
    es: '{host}: {error}',
  },
  noSensor: {
    en: 'no sensor besides motion',
    fr: 'aucun capteur hors mouvement',
    de: 'kein Sensor außer Bewegung',
    es: 'ningún sensor salvo movimiento',
  },
  unknownFirmware: { en: 'unknown', fr: 'inconnu', de: 'unbekannt', es: 'desconocido' },
  unknownCamera: {
    en: 'Choose a MOBOTIX camera of this integration.',
    fr: 'Choisissez une caméra MOBOTIX de cette intégration.',
    de: 'Wähle eine MOBOTIX-Kamera dieser Integration.',
    es: 'Elija una cámara MOBOTIX de esta integración.',
  },
  missingField: {
    en: 'The field "{field}" is empty.',
    fr: 'Le champ « {field} » est vide.',
    de: 'Das Feld „{field}“ ist leer.',
    es: 'El campo «{field}» está vacío.',
  },
  outputsDisabled: {
    en: 'Signal outputs are not allowed: enable them in the configuration of the integration.',
    fr: "Les sorties ne sont pas autorisées : activez-les dans la configuration de l'intégration.",
    de: 'Die Ausgänge sind nicht erlaubt: Aktiviere sie in der Konfiguration der Integration.',
    es: 'Las salidas no están permitidas: actívelas en la configuración de la integración.',
  },
  publishRefused: {
    en: 'Gladys refused the image: is the camera in private mode?',
    fr: "Gladys a refusé l'image : la caméra est-elle en mode privé ?",
    de: 'Gladys hat das Bild abgelehnt: Ist die Kamera im Privatmodus?',
    es: 'Gladys rechazó la imagen: ¿está la cámara en modo privado?',
  },
  snapshotFailed: {
    en: 'The camera did not send a usable image (JPEG of 150 KB at most).',
    fr: "La caméra n'a pas envoyé d'image utilisable (JPEG de 150 Ko au plus).",
    de: 'Die Kamera hat kein brauchbares Bild gesendet (JPEG bis 150 KB).',
    es: 'La cámara no envió una imagen utilizable (JPEG de 150 KB como máximo).',
  },
};

// Sensor names listed by "Test the connection".
export const SENSOR_LABELS = {
  pir: { en: 'PIR', fr: 'PIR', de: 'PIR', es: 'PIR' },
  illuminance: { en: 'illuminance', fr: 'luminosité', de: 'Helligkeit', es: 'luminosidad' },
  internal_temperature: {
    en: 'internal temperature',
    fr: 'température interne',
    de: 'Innentemperatur',
    es: 'temperatura interna',
  },
  outdoor_temperature: {
    en: 'outdoor temperature',
    fr: 'température extérieure',
    de: 'Außentemperatur',
    es: 'temperatura exterior',
  },
  input: { en: 'signal input', fr: 'entrée', de: 'Signaleingang', es: 'entrada de señal' },
};
