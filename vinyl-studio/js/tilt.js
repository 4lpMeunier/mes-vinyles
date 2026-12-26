/* ==========================================================================
   Vinyl Studio — Subtle 3D Sleeve Tilt + Angle-Driven Studio Reflections
   Works seamlessly with mouse hover (PC) AND touch drag (mobile)
   ========================================================================== */

window.SleeveTilt = (() => {
  const MAX_ROT = 7.5; // softer, more realistic tilt angle (degrees)
  const LIFT_PX = -6;  // subtle physical lift
  const SCALE = 1.022;

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function applyTilt(sleeve, clientX, clientY) {
    const rect = sleeve.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const px = clamp((clientX - rect.left) / rect.width, 0, 1);
    const py = clamp((clientY - rect.top) / rect.height, 0, 1);

    // Normalized tilt coordinates in [-1, 1]
    const nx = (px - 0.5) * 2;
    const ny = (py - 0.5) * 2;

    // Tilt sleeve gently toward pointer / finger
    const ry = nx * MAX_ROT;
    const rx = -ny * MAX_ROT;

    // Physical shadow drifts opposite the tilt & tightens slightly on lifted side
    const shadowX = -ry * 1.45;
    const shadowY = 18 + rx * 1.05;
    const shadowBlur = 32 + Math.hypot(nx, ny) * 8;

    // Fixed overhead studio light reflection:
    // Tilting the sleeve sweeps a broad specular band ACROSS the surface
    // (opposite the cursor, NOT a spotlight stuck beneath the pointer).
    const bandPos = 50 - nx * 42 - ny * 26;
    const bandAngle = 118 + ry * 2.2 - rx * 1.4;
    const tiltStrength = clamp(Math.hypot(nx, ny) / 1.15, 0.15, 1);

    // Secondary soft counter-sheen (warm ambient studio bounce)
    const bounceX = 50 - nx * 38;
    const bounceY = 50 - ny * 38;

    // Directional rim lighting on the 4 cardboard edges based on facing angle
    const edgeTop = clamp(0.14 + (rx / MAX_ROT) * 0.24, 0.04, 0.42);
    const edgeBottom = clamp(0.08 - (rx / MAX_ROT) * 0.14, 0.02, 0.26);
    const edgeLeft = clamp(0.14 - (ry / MAX_ROT) * 0.24, 0.04, 0.42);
    const edgeRight = clamp(0.08 + (ry / MAX_ROT) * 0.22, 0.02, 0.36);

    sleeve.classList.add('is-tilting');
    sleeve.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
    sleeve.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
    sleeve.style.setProperty('--lift', `${LIFT_PX}px`);
    sleeve.style.setProperty('--scale', `${SCALE}`);
    sleeve.style.setProperty('--band-pos', `${bandPos.toFixed(1)}%`);
    sleeve.style.setProperty('--band-angle', `${bandAngle.toFixed(1)}deg`);
    sleeve.style.setProperty('--bounce-x', `${bounceX.toFixed(1)}%`);
    sleeve.style.setProperty('--bounce-y', `${bounceY.toFixed(1)}%`);
    sleeve.style.setProperty('--sheen-opacity', `${(0.55 + tiltStrength * 0.45).toFixed(2)}`);
    sleeve.style.setProperty('--edge-top', `rgba(255, 248, 236, ${edgeTop.toFixed(2)})`);
    sleeve.style.setProperty('--edge-bottom', `rgba(255, 236, 210, ${edgeBottom.toFixed(2)})`);
    sleeve.style.setProperty('--edge-left', `rgba(255, 248, 236, ${edgeLeft.toFixed(2)})`);
    sleeve.style.setProperty('--edge-right', `rgba(255, 238, 216, ${edgeRight.toFixed(2)})`);
    sleeve.style.setProperty('--shadow-x', `${shadowX.toFixed(1)}px`);
    sleeve.style.setProperty('--shadow-y', `${shadowY.toFixed(1)}px`);
    sleeve.style.setProperty('--shadow-blur', `${shadowBlur.toFixed(1)}px`);
  }

  function resetTilt(sleeve) {
    sleeve.classList.remove('is-tilting');
    sleeve.style.setProperty('--rx', '0deg');
    sleeve.style.setProperty('--ry', '0deg');
    sleeve.style.setProperty('--lift', '0px');
    sleeve.style.setProperty('--scale', '1');
    sleeve.style.setProperty('--band-pos', '28%');
    sleeve.style.setProperty('--band-angle', '118deg');
    sleeve.style.setProperty('--sheen-opacity', '0');
    sleeve.style.setProperty('--edge-top', 'rgba(255, 255, 255, 0.12)');
    sleeve.style.setProperty('--edge-bottom', 'rgba(0, 0, 0, 0.36)');
    sleeve.style.setProperty('--edge-left', 'rgba(255, 255, 255, 0.16)');
    sleeve.style.setProperty('--edge-right', 'rgba(0, 0, 0, 0.32)');
    sleeve.style.setProperty('--shadow-x', '0px');
    sleeve.style.setProperty('--shadow-y', '14px');
    sleeve.style.setProperty('--shadow-blur', '28px');
  }

  function attach(rootEl) {
    const sleeves = rootEl.querySelectorAll('.sleeve');
    sleeves.forEach((sleeve) => {
      if (sleeve.dataset.tiltBound === '1') return;
      sleeve.dataset.tiltBound = '1';

      // PC Pointer Move / Leave
      sleeve.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'mouse') {
          applyTilt(sleeve, e.clientX, e.clientY);
        }
      });
      sleeve.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'mouse') {
          resetTilt(sleeve);
        }
      });

      // Mobile Touch Support (responds to finger press & slide)
      sleeve.addEventListener(
        'touchstart',
        (e) => {
          const t = e.touches[0];
          if (t) applyTilt(sleeve, t.clientX, t.clientY);
        },
        { passive: true }
      );
      sleeve.addEventListener(
        'touchmove',
        (e) => {
          const t = e.touches[0];
          if (t) applyTilt(sleeve, t.clientX, t.clientY);
        },
        { passive: true }
      );
      sleeve.addEventListener('touchend', () => resetTilt(sleeve), { passive: true });
      sleeve.addEventListener('touchcancel', () => resetTilt(sleeve), { passive: true });
    });
  }

  return { attach, resetTilt };
})();
