# MOBOTIX

MOBOTIX-Kameras und Türstationen in Gladys, in deinem lokalen Netzwerk, über
die HTTP-API der Kameras: das Kamerabild, die Videobewegung, der PIR-Sensor, die
Helligkeit, die Temperaturen und der Signaleingang jeder Kamera, die Ereignisse,
die sie aufzeichnet, und Szenenaktionen, um einen Ton abzuspielen, der Kamera
eine Nachricht zu senden oder einen Signalausgang auszulösen. Nichts läuft über
eine Cloud.

> **Ohne die Hardware entwickelt: Rückmeldungen willkommen** („Developed without the hardware: feedback welcome“). Die Integration folgt der
> Dokumentation der MOBOTIX-HTTP-API und wurde gegen eine simulierte Kamera
> getestet, nicht gegen eine echte. Sag uns auf
> [GitHub](https://github.com/guim31/gladys-mobotix/issues), was funktioniert
> und was nicht.

## Was du brauchst

- Eine MOBOTIX-Kamera oder Türstation mit der klassischen MOBOTIX-Firmware
  (MX-Kameras wie M16, S16, D16, Q26, T26, M26, S26, c26, p26, v26), die Gladys
  in deinem Netzwerk erreicht.
- Ein Konto der Kamera, dessen Benutzergruppe das Recht **HTTP-API** hat
  (Admin-Menü → Sicherheit → Gruppen-Zugriffskontrolllisten). Das Konto `admin`
  geht; ein eigenes Konto ist besser.
- Gladys 5.1 oder neuer.

## Einrichtung

### Einstellungen

- **Adressen der Kameras**: die IP-Adressen oder Namen deiner Kameras, durch
  Kommas getrennt. Füge `:Port` hinzu, wenn der Webserver der Kamera nicht auf
  80 lauscht, und `https://` davor für HTTPS (ein selbstsigniertes Zertifikat
  wird akzeptiert).
- **Benutzername** und **Passwort**: das Konto der Kameras (auf jeder Kamera
  dasselbe). Bei der ersten Ablehnung fragt die Integration die Kamera nicht
  mehr ab, um mit einem falschen Passwort nicht weiterzuprobieren: Korrigiere es
  und speichere, oder nutze **Verbindung testen**.
- **Lesen der Sensoren**: wie oft Bewegung, Sensoren und neue Ereignisse gelesen
  werden (standardmäßig alle 5 Sekunden, von 2 Sekunden bis zu einer Minute).
- **Kamerabilder**: wie oft das Bild jeder zu Gladys hinzugefügten Kamera
  erneuert wird (standardmäßig alle 5 Minuten). Ein neues Ereignis sendet immer
  ein neues.
- **PIR-Schwelle (%)**: der PIR-Pegel, ab dem der PIR-Sensor Bewegung meldet
  (standardmäßig 50). Nimm die Schwelle des PIR-Ereignisses deiner Kamera.
- **Signalausgänge erlauben**: erlaubt Szenen, die Signalausgangsprofile der
  Kameras auszulösen. Standardmäßig aus: An einer Türstation öffnet ein Ausgang
  die Tür.
- **Sprache der Namen**: die Sprache der Funktionsnamen (beim Hinzufügen einer
  Kamera festgelegt) und der Meldungen der Aktionen.

### Konfigurationsaktionen

- **Verbindung testen**: liest jede Kamera einmal und zeigt für jede ihre
  Firmware und die gefundenen Sensoren, oder warum sie nicht antwortet.

## Die Geräte

Jede Kamera erscheint im Tab **Entdecken**, sobald sie geantwortet hat, unter
ihrem Kameranamen. Die Funktionen, jede nur, wenn die Kamera den Sensor hat:

- **Bild**: das Kamerabild (640×480, kleiner falls nötig, um unter den 150 KB zu
  bleiben, die Gladys annimmt).
- **Videobewegung**: an, solange ein Videobewegungsfenster der Kamera Bewegung
  sieht (die auf der Kamera eingestellten VM-Fenster).
- **PIR-Sensor**: an, solange der PIR-Pegel die **PIR-Schwelle (%)** erreicht.
- **Helligkeit**: in Lux, vom rechten Objektiv, sonst vom linken.
- **Innentemperatur**: im Inneren der Kamera.
- **Außentemperatur**: der Umgebungssensor der Modelle, die einen haben.
- **Signaleingang**: der Zustand des ersten Signaleingangs (an der Kamera oder
  an einer ExtIO oder MX-232-IO-Box).

Ein einmal gefundener Sensor bleibt: Die Funktion verschwindet nicht, wenn eine
Lesung fehlschlägt. Die Signalausgänge sind nie ein Schalter eines Geräts,
sondern nur eine Szenenaktion.

## Dashboard

Das Widget **MOBOTIX** zeigt die Kameras online, die in 24 Stunden
aufgezeichneten Ereignisse, die letzten Ereignisse mit ihrer Uhrzeit und den
Zustand jeder Kamera (mit ihrer Temperatur, wenn sie einen Sensor hat). In
seinen Einstellungen wählst du eine Kamera oder alle und blendest die letzten
Ereignisse oder den Zustand der Kameras aus.

## Szenen

### Auslöser

- **Ereignis von einer MOBOTIX-Kamera aufgezeichnet**: Die Kamera hat ein neues
  Ereignis aufgezeichnet, egal was es laut ihren Einstellungen auslöst
  (Bewegung, PIR, Eingang, Ton…). Das Kamerabild ist aktuell: Eine folgende
  Aktion „Kamerabild senden“ sendet es. Die Variablen liefern den Namen der
  Kamera und das Datum des Ereignisses (Uhr der Kamera).
- **MOBOTIX-Kamera offline**: Eine Kamera, die geantwortet hat, antwortet nicht
  mehr (zwei Lesungen in Folge) oder lehnt das Passwort ab.

### Aktionen

- **Kamerabild aktualisieren**: nimmt ein neues Bild auf, um es danach in einer
  Nachricht zu senden.
- **Ton an einer Kamera abspielen**: spielt eine Tondatei der Kamera ab (Kameras
  mit Lautsprecher), nach ihrem Namen in den Tonprofilen der Kamera, zum
  Beispiel `Alarm`.
- **MxMessage an eine Kamera senden**: sendet eine MxMessageSystem-Nachricht
  (zum Beispiel `gladys_alarm`): Die Aktionsgruppen der Kamera, die auf diese
  Nachricht warten, reagieren (Aufnahme starten, Licht schalten, Ton abspielen,
  E-Mail senden…).
- **Signalausgang auslösen**: löst ein Signalausgangsprofil der Kamera aus, nach
  seinem Namen in den Signalausgangsprofilen. Nur wenn **Signalausgänge
  erlauben** an ist; der Befehl wird einmal gesendet, nie wiederholt.

Ein Fehler (Kamera antwortet nicht, unbekannte Datei oder unbekanntes Profil,
leeres Feld) erscheint rot in den Protokollen der Szene.

## Aktualisierung und Grenzen

- Eine Anfrage pro Kamera bei jeder Lesung: die Aktion `gettext` der HTTP-API,
  die die Variablen der Kamera ausgibt (`$(SEN.PIR)`, `$(SEN.TIN.CELSIUS)`,
  `$(LEV.DATE)`…). Nur die Änderungen gehen an Gladys.
- Bewegung wird gelesen, nicht gepusht: Eine Bewegung, die kürzer als das
  Leseintervall ist, kann der Bewegungsfunktion entgehen, das Ereignis, das sie
  auf der Kamera auslöst, aber nicht (das Ereignisdatum ändert sich).
- Bilder: höchstens eins alle 10 Sekunden pro Kamera, 5 Sekunden bei einem
  Ereignis oder einer Szenenaktion (ein frisches Bild wird wiederverwendet).

## Fehlerbehebung

- **Benutzername oder Passwort abgelehnt**: Prüfe das Konto und ob seine Gruppe
  das Recht HTTP-API hat. Dann speichern oder **Verbindung testen**.
- **Die Kamera antwortet nicht**: Prüfe Adresse und Port und ob Gladys das Netz
  der Kamera erreicht.
- **Ein Sensor fehlt**: Die Kamera hat keine Zahl für ihn geliefert. Prüfe, ob
  das Modell den Sensor hat und ob er aktiviert ist.
- Ausführliche Protokolle: Setze `LOG_LEVEL=debug` für die Integration.

## Grenzen

- Klassische MOBOTIX-Firmware (MX-Kameras). Die Plattform MOBOTIX 7 (M73, S74,
  c71, p71…) ist nicht geprüft.
- Kein Live-Video in Gladys: Das Bild ist eine Momentaufnahme.
- Nur der erste Signaleingang wird gelesen; der Zustand der Ausgänge nicht.
- Ohne die Hardware entwickelt: Rückmeldungen willkommen.

Diese Integration ist nicht mit MOBOTIX AG verbunden. Melde Probleme auf
[GitHub](https://github.com/guim31/gladys-mobotix/issues).
