// Keyboard and mouse input. Arrows / WASD bank and pitch, Space or Shift
// boosts. Holding the mouse button steers toward the pointer: the glider
// banks and pitches toward where you point, which is how the mouse flies.
import { clamp } from './random.js';

export function createInput(canvas) {
  const keys = new Set();
  const mouse = { down: false, x: 0, y: 0 };
  const pressed = new Set(); // edge-triggered keys, drained each frame

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (!keys.has(k)) pressed.add(k);
    keys.add(k);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (e) => {
    mouse.down = true;
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    pressed.add('mouse');
  });
  window.addEventListener('pointerup', () => {
    mouse.down = false;
  });
  canvas.addEventListener('pointermove', (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  });

  return {
    // Flight input for this step: roll/pitch in [-1, 1], boost boolean.
    flightInput(width, height) {
      let roll = 0;
      let pitch = 0;
      if (keys.has('arrowleft') || keys.has('a')) roll -= 1;
      if (keys.has('arrowright') || keys.has('d')) roll += 1;
      if (keys.has('arrowup') || keys.has('w')) pitch += 1;
      if (keys.has('arrowdown') || keys.has('s')) pitch -= 1;
      if (mouse.down) {
        const dx = (mouse.x - width / 2) / (width / 2);
        const dy = (mouse.y - height / 2) / (height / 2);
        if (Math.abs(dx) > 0.06) roll = clamp(dx * 1.6, -1, 1);
        if (Math.abs(dy) > 0.06) pitch = clamp(-dy * 1.6, -1, 1);
      }
      const boost = keys.has(' ') || keys.has('shift');
      const brake = keys.has('b') || keys.has('control');
      return { roll, pitch, boost, brake };
    },
    takePressed() {
      const out = new Set(pressed);
      pressed.clear();
      return out;
    },
    mouse,
  };
}
