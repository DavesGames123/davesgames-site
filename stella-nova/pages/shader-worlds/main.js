// SHADER WORLDS  ·  main.js: boot. Safe to import in node (it starts only when a document exists).
import { errMessage } from './page.js';

let handle = null;

export async function boot() {
  const $ = (id) => document.getElementById(id);
  if (!navigator.gpu) { $('nogpu').hidden = false; $('s').textContent = 'WebGPU is not available here.'; document.body.className = 'l e'; return; }
  addEventListener('pagehide', () => { if (handle) handle.destroy(); }); // engine.js also tears down on pagehide
  try {
    const { startDive } = await import('./engine.js');
    handle = await startDive();
  } catch (e) {
    console.error(e);
    document.body.className = 'l e';
    $('s').textContent = errMessage(e);
  }
}

if (typeof document !== 'undefined') boot();
