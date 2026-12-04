// ---------------------------------------------------------------- input (page code, replaces the upstream pointer lock)
// Two camera modes. Fly: drag to look, keys / dock buttons / wheel / pinch to swim.
// Orbit: drag to swing around a pivot in front of the camera, wheel / pinch to change the distance, the swim
// controls move the pivot. The camera always goes through collide(), so it cannot enter the rock.
const SENS_TOUCH = 1100 / Math.min(innerWidth, innerHeight, 900), PIVOT0 = 10, DISTMIN = 1.5, DISTMAX = 70;
let mode = 'fly', odist = PIVOT0, poseI = 0, wheelZ = 0, pinchZ = 0, fast = false, menu = true;
const pivot = new Float64Array(3), pvel = new Float64Array(3);
const clampY = (y) => (y < -52 ? -52 : y > -1.2 ? -1.2 : y);
function setMode(m) {
  if (m === mode) return;
  mode = m;
  if (m === 'orbit') { // pivot goes where the camera is looking
    const cp = cos(F[PIT]), fx = cp * sin(F[YAW]), fy = sin(F[PIT]), fz = -cp * cos(F[YAW]);
    pivot[0] = F[CX] + fx * odist; pivot[1] = clampY(F[CY] + fy * odist); pivot[2] = F[CZ] + fz * odist; pvel.fill(0);
  }
  const b = $('b-mode'); b.textContent = m === 'orbit' ? 'Orbit' : 'Fly'; b.setAttribute('aria-pressed', m === 'orbit');
}
function stepCamera(dt) {
  // look: the vendor's two cascaded low-pass stages
  const kq = 1 - exp(-dt * 30); lkx += mdx * 0.0022; lky += mdy * 0.0022; mdx = 0; mdy = 0;
  const ax = lkx * kq, ay = lky * kq; lkx -= ax; lky -= ay; l2x += ax; l2y += ay;
  const dyw = l2x * kq, dpt = l2y * kq; l2x -= dyw; l2y -= dpt;
  const yaw = F[YAW] + dyw; let pitch = F[PIT] - dpt; pitch = pitch < -1.55 ? -1.55 : pitch > 1.55 ? 1.55 : pitch;
  const sp = ks || fast ? 26 : 7, k = 1 - exp(-dt * 4.5), cp = cos(pitch), sy = sin(yaw), cw = cos(yaw);
  // wheel and pinch: fly pushes forward, orbit changes the distance
  wheelZ *= exp(-dt * 6);
  let mf = kf - kb + (mode === 'fly' ? Math.max(-1, Math.min(1, wheelZ)) : 0), mr = kr - kl, mu = ku - kd;
  if (mode === 'orbit') { odist = Math.min(DISTMAX, Math.max(DISTMIN, odist * exp(-wheelZ * dt * 0.8 + pinchZ))); pinchZ = 0; }
  F[YAW] = yaw; F[PIT] = pitch;
  let x, y, z;
  if (mode === 'fly') {
    const vx = F[VX] + ((sy * cp * mf + cw * mr) * sp - F[VX]) * k, vy = F[VY] + ((sin(pitch) * mf + mu) * sp - F[VY]) * k, vz = F[VZ] + ((-cw * cp * mf + sy * mr) * sp - F[VZ]) * k;
    x = F[CX] + vx * dt + sy * cp * pinchZ; y = F[CY] + vy * dt + sin(pitch) * pinchZ; z = F[CZ] + vz * dt - cw * cp * pinchZ; pinchZ = 0;
    F[VX] = vx; F[VY] = vy; F[VZ] = vz;
  } else {
    // the pivot swims like the free camera did; the camera sits `odist` behind it
    pvel[0] += ((sy * cp * mf + cw * mr) * sp - pvel[0]) * k; pvel[1] += ((sin(pitch) * mf + mu) * sp - pvel[1]) * k; pvel[2] += ((-cw * cp * mf + sy * mr) * sp - pvel[2]) * k;
    pivot[0] += pvel[0] * dt; pivot[1] = clampY(pivot[1] + pvel[1] * dt); pivot[2] += pvel[2] * dt;
    const pr = sqrt(pivot[0] * pivot[0] + pivot[2] * pivot[2]); if (pr > 150) { pivot[0] *= 150 / pr; pivot[2] *= 150 / pr; }
    x = pivot[0] - sy * cp * odist; y = pivot[1] - sin(pitch) * odist; z = pivot[2] + cw * cp * odist; F[VX] = F[VY] = F[VZ] = 0;
  }
  const rad = sqrt(x * x + z * z); if (rad > 150) { x *= 150 / rad; z *= 150 / rad; }
  y = clampY(y);
  F[MX] = x - F[CX]; F[MY] = y - F[CY]; F[MZ] = z - F[CZ];
  collide();
}

function gotoPose(i) {
  poseI = (i + POSES.length) % POSES.length; lookAt(...POSES[poseI]); F[VX] = F[VY] = F[VZ] = 0; pvel.fill(0);
  if (mode === 'orbit') { mode = 'fly'; setMode('orbit'); } // pivot follows the new view
  $('b-view').textContent = 'View ' + (poseI + 1);
}
const setHud = (v) => { hud = v; hTot = 0; hPer = 1e9; info.textContent = ''; $('b-hud').setAttribute('aria-pressed', v); };
const toggleMute = () => { sound(); if (!OUT) return; mute(); $('b-mute').setAttribute('aria-pressed', muted); $('b-mute').textContent = muted ? 'Sound off' : 'Sound on'; };

const key = (e, v) => {
  switch (e.code) {
    case 'KeyW': case 'ArrowUp': kf = v; break; case 'KeyS': case 'ArrowDown': kb = v; break;
    case 'KeyA': case 'ArrowLeft': kl = v; break; case 'KeyD': case 'ArrowRight': kr = v; break;
    case 'KeyE': case 'Space': ku = v; break; case 'KeyQ': kd = v; break; case 'ShiftLeft': case 'ShiftRight': ks = v; break;
    default: if (v && !e.repeat) {
      if (e.code === 'KeyH') setHud(!hud);
      else if (e.code === 'KeyM') toggleMute();
      else if (e.code === 'KeyV') setMode(mode === 'fly' ? 'orbit' : 'fly');
      else if (e.code === 'Escape') ui(true);
      else if (e.code >= 'Digit1' && e.code <= 'Digit6') gotoPose(e.code.charCodeAt(5) - 49);
    }
  }
};
// behind the menu only the stats and mute keys work
const onKeyDown = (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; if (menu && e.code !== 'KeyH' && e.code !== 'KeyM') return; if (e.code === 'Space') e.preventDefault(); sound(); key(e, 1); };
const onKeyUp = (e) => key(e, 0);
addEventListener('keydown', onKeyDown);
addEventListener('keyup', onKeyUp);
const release = () => { kf = kb = kl = kr = ku = kd = ks = 0; ptr.clear(); pinchD = 0; };
addEventListener('blur', release);

// pointers on the canvas: one finger or the mouse drags the view, two fingers pinch
const ptr = new Map(); let pinchD = 0;
const pdist = () => { const a = [...ptr.values()]; return a.length > 1 ? Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) : 0; };
canvas.addEventListener('pointerdown', (e) => {
  if (menu) return;
  sound(); canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.pointerType }); pinchD = pdist();
});
canvas.addEventListener('pointermove', (e) => {
  const p = ptr.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (ptr.size > 1) { const d = pdist(); if (pinchD) pinchZ += mode === 'orbit' ? Math.log(pinchD / d) : (d - pinchD) * 0.06; pinchD = d; }
  else { const s = p.t === 'mouse' ? 1 : SENS_TOUCH; mdx += dx * s; mdy += dy * s; }
});
const pend = (e) => { ptr.delete(e.pointerId); pinchD = pdist(); };
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, pend);
canvas.addEventListener('wheel', (e) => { if (menu) return; e.preventDefault(); sound(); wheelZ = Math.max(-3, Math.min(3, wheelZ - e.deltaY * (e.deltaMode ? 0.05 : 0.004))); }, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// dock buttons: swim / rise / sink are hold buttons
const hold = (id, on) => {
  const b = $(id); let id0 = -1;
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); sound(); id0 = e.pointerId; b.setPointerCapture(id0); b.classList.add('held'); on(1); });
  const up = (e) => { if (e.pointerId !== id0) return; id0 = -1; b.classList.remove('held'); on(0); };
  b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
  b.addEventListener('keydown', (e) => { if (e.code === 'Enter') on(1); }); b.addEventListener('keyup', (e) => { if (e.code === 'Enter') on(0); });
};
hold('b-swim', (v) => { kf = v; }); hold('b-up', (v) => { ku = v; }); hold('b-down', (v) => { kd = v; });
$('b-fast').onclick = () => { fast = !fast; $('b-fast').setAttribute('aria-pressed', fast); };
$('b-mode').onclick = () => setMode(mode === 'fly' ? 'orbit' : 'fly');
$('b-view').onclick = () => gotoPose(poseI + 1);
$('b-hud').onclick = () => setHud(!hud);
$('b-mute').onclick = toggleMute;

// ---------------------------------------------------------------- menu
// The scene keeps rendering (blurred by CSS) behind the menu. Esc or the Menu button open it.
const bDive = $('d');
const ui = (m) => {
  if (dead) return;
  menu = m; body.className = m ? 'm' : 'g';
  // focus the dive button so Enter works (delayed: it can't take focus while still hidden)
  if (m) { release(); setTimeout(() => menu && bDive.focus(), 100); } else document.activeElement.blur();
};
const go = () => { sound(); ui(false); bDive.textContent = 'Resume'; };
bDive.onclick = go; $('b-menu').onclick = () => ui(true);
// detail buttons: the current level is lit, the others reload the page with theirs
$('q').querySelectorAll('button').forEach((b, i) => { if (i === 2 - LV) { b.className = 'on'; b.setAttribute('aria-pressed', 'true'); } else b.onclick = () => { keep('swDive', 2 - i); location.reload(); }; });
$('q-note').textContent = mob ? 'Phones start on Low.' : '';

// draw the first frame and wait for the GPU to finish it (pipelines get compiled on first use) before the reveal
gotoPose(0);
await say('Letting the light in…', 1, 400);
render(); await Q.onSubmittedWorkDone();
setTimeout(keep, 15e3, 'swDiveLoad', ''); // the load counts as survived after 15 s of frames
ui(true);
rafId = requestAnimationFrame((t) => { F[LAST] = t; rafId = requestAnimationFrame(frame); });
cleanups.push(() => { removeEventListener('keydown', onKeyDown); removeEventListener('keyup', onKeyUp); removeEventListener('blur', release); });
