// -----------------------------------------------------------------------------
// Scene action handlers (manifest `scene_actions`, Gladys 5.1+):
//   - refresh_snapshot: a fresh image of a camera, sent to Gladys, so the next
//     action ("send the camera image" in a message) sends what it sees now;
//   - play_sound: plays a sound stored on the camera (rcontrol action=sound);
//   - send_message: sends a MxMessageSystem message, so the action groups set
//     on the camera react to Gladys (record, switch the light…);
//   - trigger_output: triggers a signal output profile of the camera. On a
//     door station an output opens the door: disabled by default, it only
//     works once allowed in the configuration, it is never a switch of a
//     device, and the command is sent once, never retried.
// A failure throws an ActionFailure: Gladys shows it in red, the scene logs
// it and carries on.
// -----------------------------------------------------------------------------

export const SCENE_ACTIONS = {
  async refresh_snapshot(hub, { fields = {} }) {
    await hub.refreshSnapshot(fields.camera);
  },

  async play_sound(hub, { fields = {} }) {
    await hub.playSound(fields.camera, fields.sound);
  },

  async send_message(hub, { fields = {} }) {
    await hub.sendMessage(fields.camera, fields.message);
  },

  async trigger_output(hub, { fields = {} }) {
    await hub.triggerOutput(fields.camera, fields.profile);
  },
};
