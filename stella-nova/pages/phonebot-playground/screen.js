// ============================================================================
//  PHONEBOT PLAYGROUND  ·  screen.js — the face on the phone screen
// ----------------------------------------------------------------------------
//  Draws into a 256 x 482 canvas (the shape of the screen part): two eyes and a
//  status readout. The face changes with faceState (signals.js). No three here:
//  drawFace takes a 2D context, so node can run it with a stub.
//
//  GREP MAP
//    export const SCREEN_W / SCREEN_H
//    export const FACES ......... colour and caption of each state
//    export function drawFace ... (g, { state, t, speed, load, turn })
// ============================================================================
export const SCREEN_W = 256, SCREEN_H = 482;
export const FACES = {
  idle: { col: '#6fe3ff', text: 'READY' },
  walking: { col: '#7dffb0', text: 'WALKING' },
  pose: { col: '#c3a6ff', text: 'POSE' },
  pushed: { col: '#ffc061', text: 'PUSHED!' },
  fallen: { col: '#ff6b62', text: 'FALLEN' },
};

export function drawFace(g, { state = 'idle', t = 0, speed = 0, load = 0, turn = 0 } = {}) {
  const F = FACES[state] || FACES.idle, W = SCREEN_W, H = SCREEN_H;
  g.fillStyle = '#04070d'; g.fillRect(0, 0, W, H);
  g.fillStyle = F.col; g.strokeStyle = F.col; g.lineCap = 'round'; g.textAlign = 'center';
  // status bar
  g.font = '600 20px system-ui'; g.fillText('phonebot', W / 2, 62);
  g.globalAlpha = 0.25; g.fillRect(34, 78, W - 68, 2); g.globalAlpha = 1;
  // eyes
  const ey = 190, look = -turn * 14, blink = state === 'idle' && t % 3.4 > 3.22;
  for (const ex of [W / 2 - 52, W / 2 + 52]) {
    g.lineWidth = 14;
    if (state === 'fallen') {
      g.beginPath(); g.moveTo(ex - 24, ey - 24); g.lineTo(ex + 24, ey + 24); g.moveTo(ex + 24, ey - 24); g.lineTo(ex - 24, ey + 24); g.stroke();
    } else if (state === 'pushed') {
      g.beginPath(); g.arc(ex, ey, 32, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(ex, ey, 9, 0, Math.PI * 2); g.fill();
    } else {
      const h = blink ? 10 : state === 'walking' ? 52 : state === 'pose' ? 40 : 66;
      g.lineWidth = 46; g.beginPath(); g.moveTo(ex + look, ey - Math.max(0.5, h - 46) / 2); g.lineTo(ex + look, ey + Math.max(0.5, h - 46) / 2); g.stroke();
    }
  }
  // mouth
  g.lineWidth = 9; g.beginPath();
  if (state === 'pushed') g.arc(W / 2, 278, 13, 0, Math.PI * 2);
  else if (state === 'fallen') g.arc(W / 2, 292, 28, Math.PI * 1.15, Math.PI * 1.85);
  else g.arc(W / 2, 250, 34, Math.PI * 0.25, Math.PI * 0.75);
  g.stroke();
  g.font = '700 34px system-ui'; g.fillText(F.text, W / 2, 348);
  g.font = '500 22px system-ui'; g.fillText(`${speed.toFixed(2)} m/s`, W / 2, 382);
  // servo load bars (a live strip)
  for (let i = 0; i < 13; i++) {
    const wave = state === 'walking' ? 0.55 + 0.45 * Math.sin(t * 9 + i * 0.9) : 0.8;
    const h = 6 + 38 * Math.min(1, load * wave);
    g.globalAlpha = 0.85; g.fillRect(31 + i * 15, 446 - h, 9, h); g.globalAlpha = 1;
  }
}
