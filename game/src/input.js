// input.js — keyboard and mouse for the pilot: arrows/WASD fly, Shift/Ctrl work
// the throttles, C swaps chase/cockpit, Space drops cargo, 1/2 answer the
// divert call, and the mouse aims the drop and clicks the hangar cards.

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  const input = {
    keys,
    mouse: { x: 0, y: 0, down: false, clicked: false },
    lookYaw: 0,
    lookPitch: 0,
    anyGesture: false,
    wasPressed(code) { return pressed.has(code); },
    endFrame() { pressed.clear(); input.mouse.clicked = false; },
    controls() {
      const down = (...codes) => codes.some((c) => keys.has(c));
      return {
        pitchIn: (down('ArrowUp', 'KeyW') ? 1 : 0) - (down('ArrowDown', 'KeyS') ? 1 : 0),
        rollIn: (down('ArrowRight', 'KeyD') ? 1 : 0) - (down('ArrowLeft', 'KeyA') ? 1 : 0),
        throttleIn: (down('ShiftLeft', 'ShiftRight', 'KeyR') ? 1 : 0) - (down('ControlLeft', 'ControlRight', 'KeyF') ? 1 : 0),
        brake: down('KeyB', 'Space') && input.brakeArmed,
      };
    },
    brakeArmed: false,
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    keys.add(e.code);
    input.anyGesture = true;
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    input.mouse.x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    input.mouse.y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    if (input.mouse.down) {
      input.lookYaw = Math.max(-1.1, Math.min(1.1, input.lookYaw + e.movementX * 0.0035));
      input.lookPitch = Math.max(-0.5, Math.min(0.5, input.lookPitch - e.movementY * 0.003));
    }
  });
  canvas.addEventListener('mousedown', () => {
    input.mouse.down = true;
    input.mouse.clicked = true;
    input.anyGesture = true;
  });
  window.addEventListener('mouseup', () => {
    input.mouse.down = false;
    input.lookYaw *= 0.4;
    input.lookPitch *= 0.4;
  });
  canvas.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    const rect = canvas.getBoundingClientRect();
    input.mouse.x = ((t.clientX - rect.left) / rect.width) * canvas.width;
    input.mouse.y = ((t.clientY - rect.top) / rect.height) * canvas.height;
    input.mouse.clicked = true;
    input.anyGesture = true;
  }, { passive: true });
  return input;
}

// On-screen control legend, bottom-right, small but complete.
export function drawControlLegend(ctx, w, h, mode) {
  const lines = mode === 'flight'
    ? ['W/S pitch · A/D bank & turn', 'SHIFT/CTRL throttle · B brake', 'SPACE drop crate · C cockpit', 'Drag mouse to look around']
    : ['ENTER fly sortie · F fuel planner', 'Click refit cards to fit them', '1–9,0,-,= quick-fit refits'];
  ctx.textAlign = 'right';
  ctx.font = `600 ${Math.round(h * 0.022)}px system-ui, sans-serif`;
  lines.forEach((line, i) => {
    ctx.fillStyle = 'rgba(8,12,22,0.55)';
    const tw = ctx.measureText(line).width + 20;
    ctx.fillRect(w - tw - w * 0.018, h * 0.845 + i * h * 0.036, tw, h * 0.032);
    ctx.fillStyle = 'rgba(247,239,221,0.92)';
    ctx.fillText(line, w - w * 0.028, h * 0.845 + i * h * 0.036 + h * 0.023);
  });
  ctx.textAlign = 'left';
}
