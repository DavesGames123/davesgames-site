// ============================================================================
//  POOL PHYSICS  ·  view/quality-ui.js — the Low / High quality button
// ----------------------------------------------------------------------------
//  mountQualityToggle(V, pane) adds one small button at the right of the
//  caption strip under the 3D canvas (JS-set styles; the tap
//  target is 44 px high, so --cap-h in style.css is at least 44 px). A tap switches
//  V.setQuality. The label follows V.quality, also after the frame governor
//  drops High to Low ("Quality: Low (auto)").
//  Returns the button (removed by V.dispose's owner: it has no listeners on
//  the window).
// ============================================================================
export function mountQualityToggle(V, pane) {
  if (!V || !V.setQuality || !pane || typeof document === 'undefined') return null;
  const b = document.createElement('button');
  b.type = 'button'; b.id = 'qualityBtn';
  Object.assign(b.style, {
    position: 'absolute', right: '6px', bottom: '0px', minHeight: '44px', minWidth: '44px', padding: '0 12px',
    font: '600 13px/1 Inter, Helvetica, Arial, sans-serif', color: '#e8ecee', background: 'rgba(12,16,18,.55)',
    border: '1px solid rgba(255,255,255,.18)', borderRadius: '8px', opacity: '.8', cursor: 'pointer', touchAction: 'manipulation',
  });
  const paint = () => {
    b.textContent = V.quality === 'high' ? 'HD' : 'SD';
    b.title = `Graphics: ${V.quality === 'high' ? 'High' : 'Low'}${V.auto && V.quality === 'low' ? ' (set automatically: slow frames)' : ''}. Tap to switch.`;
    b.setAttribute('aria-label', `Graphics quality: ${V.quality === 'high' ? 'High' : 'Low'}. Tap to switch.`);
    b.setAttribute('aria-pressed', V.quality === 'high' ? 'true' : 'false');
  };
  b.addEventListener('click', () => { V.auto = false; V.setQuality(V.quality === 'high' ? 'low' : 'high'); paint(); });
  V.onQuality = paint;
  paint();
  pane.appendChild(b);
  return b;
}
