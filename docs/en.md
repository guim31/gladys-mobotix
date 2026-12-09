# MOBOTIX

MOBOTIX cameras and door stations in Gladys, on your local network, through the
HTTP API of the cameras: a camera image, video motion, the PIR sensor, the
illuminance, the temperatures and the signal input of each camera, the events it
records, and scene actions to play a sound, send a message to the camera or
trigger a signal output. Nothing goes through a cloud.

> **Developed without the hardware: feedback welcome.** The integration follows
> the MOBOTIX HTTP API documentation and was tested against a simulated camera,
> not a real one. Tell us what works and what does not on
> [GitHub](https://github.com/guim31/gladys-mobotix/issues).

## What you need

- A MOBOTIX camera or door station with the classic MOBOTIX firmware (MX
  cameras such as M16, S16, D16, Q26, T26, M26, S26, c26, p26, v26), reachable
  from Gladys on your network.
- A user account of the camera whose user group has the **HTTP API** right
  (Admin Menu → Security → Group Access Control Lists). The `admin` account
  works; a dedicated account is better.
- Gladys 5.1 or later.

## Set up

### Settings

- **Camera addresses**: the IP addresses or names of your cameras, separated by
  commas. Add `:port` if the web server of the camera does not listen on 80, and
  `https://` in front for HTTPS (a self-signed certificate is accepted).
- **User name** and **Password**: the account of the cameras (the same on every
  camera). At the first refusal the integration stops talking to the camera, so
  as not to insist with a wrong password: correct it and save, or use **Test the
  connection**.
- **Sensor reading**: how often motion, sensors and new events are read (every
  5 seconds by default, from 2 seconds to a minute).
- **Camera images**: how often the image of each camera added to Gladys is
  refreshed (every 5 minutes by default). A new event always sends a fresh one.
- **PIR threshold (%)**: the PIR level from which the PIR sensor reads motion
  (50 by default). Use the threshold of the PIR event of your camera.
- **Allow the signal outputs**: lets scenes trigger the signal output profiles
  of the cameras. Off by default: on a door station an output opens the door.
- **Language of the names**: the language of the feature names (set when a
  camera is added) and of the messages of the actions.

### Configuration actions

- **Test the connection**: reads every camera once and lists, for each one, its
  firmware and the sensors found, or why it does not answer.

## The devices

Each camera appears in the **Discovery** tab once it answered, named after its
camera name. Its features, each one only when the camera has the sensor:

- **Image**: the camera image (640×480, smaller when needed to stay under the
  150 KB Gladys takes).
- **Video motion**: on while a video motion window of the camera sees motion
  (the VM windows set on the camera).
- **PIR sensor**: on while the PIR level is at or above the **PIR threshold
  (%)**.
- **Illuminance**: in lux, from the right lens, else the left one.
- **Internal temperature**: inside the camera.
- **Outdoor temperature**: the ambient sensor of the models that have one.
- **Signal input**: the state of the first signal input (on the camera, or on
  an ExtIO or MX-232-IO-Box).

A sensor found once stays: the feature does not vanish when a reading fails. The
signal outputs are never a switch of a device: they are a scene action only.

## Dashboard

The **MOBOTIX** widget shows the cameras online, the events recorded over 24
hours, the last events with their time, and the state of each camera (with its
temperature when it has a sensor). Its settings choose one camera or all of
them, and hide the last events or the state of the cameras.

## Scenes

### Triggers

- **Event recorded by a MOBOTIX camera**: the camera recorded a new event,
  whatever it is set to record on (motion, PIR, input, sound…). The image of the
  camera is fresh: a following "send the camera image" action sends it. The
  variables give the camera name and the event date (camera clock).
- **MOBOTIX camera offline**: a camera that answered stops answering (two
  readings in a row) or refuses the password.

### Actions

- **Refresh a camera image**: takes a fresh image, to send it in a message right
  after.
- **Play a sound on a camera**: plays a sound file of the camera (cameras with a
  speaker), by its name in the Sound Profiles of the camera, for example
  `Alarm`.
- **Send a MxMessage to a camera**: sends a MxMessageSystem message (for example
  `gladys_alarm`): the action groups of the camera that wait for this message
  react (start recording, switch a light, play a sound, send an email…).
- **Trigger a signal output**: triggers a signal output profile of the camera,
  by its name in Signal Output Profiles. Only once **Allow the signal outputs**
  is on; the command is sent once, never retried.

A failure (camera not answering, unknown file or profile, empty field) shows in
red in the scene logs.

## Refresh and limits

- One request per camera at each reading: the `gettext` action of the HTTP API,
  which prints the camera variables (`$(SEN.PIR)`, `$(SEN.TIN.CELSIUS)`,
  `$(LEV.DATE)`…). Only the changes are sent to Gladys.
- Motion is read, not pushed: a motion shorter than the reading interval can be
  missed by the motion feature, but the event it triggers on the camera is not
  (the event date moves).
- Images: at most one every 10 seconds per camera, 5 seconds on an event or a
  scene action (a fresh image is reused).

## Troubleshooting

- **User name or password refused**: check the account, and that its group has
  the HTTP API right. Then save, or **Test the connection**.
- **The camera does not answer**: check the address, the port, and that Gladys
  reaches the camera network.
- **A sensor is missing**: the camera did not give a number for it. Check that
  the sensor exists on the model and is enabled.
- Detailed logs: set `LOG_LEVEL=debug` on the integration.

## Limits

- Classic MOBOTIX firmware (MX cameras). The MOBOTIX 7 platform (M73, S74, c71,
  p71…) is not verified.
- No live video in Gladys: the image is a snapshot.
- Only the first signal input is read; the state of the outputs is not.
- Developed without the hardware: feedback welcome.

This integration is not affiliated with MOBOTIX AG. Report problems on
[GitHub](https://github.com/guim31/gladys-mobotix/issues).
