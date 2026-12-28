/* ==========================================================================
   Vinyl Studio — Subtle 3D Sleeve Tilt + Angle-Driven Studio Reflections
   - Grid: mouse hover only (no scroll-blocking touch handlers on mobile!)
   - Inspector (allowTouch: true): smooth rAF-throttled touch + mouse tilt
   ========================================================================== */

window.SleeveTilt = (() => {
  const MAX_ROT = 7.5;
  const LIFT_PX = -6;
  const SCALE = 1.022;

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function applyTilt(sleeve, clientX, clientY, opts = {}) {
    const rect = sleeve.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const maxRot = opts.maxRot || MAX_ROT;
    const liftPx = opts.liftPx !== undefined ? opts.liftPx : LIFT_PX;
    const scale = opts.scale || SCALE;

    const px = clamp((clientX - rect.left) / rect.width, 0, 1);
    const py = clamp((clientY - rect.top) / rect.height, 0, 1);

    const nx = (px - 0.5) * 2;
    const ny = (py - 0.5) * 2;

    const ry = nx * maxRot;
    const rx = -ny * maxRot;

    const shadowX = -ry * 1.45;
    const shadowY = 18 + rx * 1.05;
    const shadowBlur = 32 + Math.hypot(nx, ny) * 8;

    const bandPos = 50 - nx * 42 - ny * 26;
    const bandAngle = 118 + ry * 2.2 - rx * 1.4;
    const tiltStrength = clamp(Math.hypot(nx, ny) / 1.15, 0.15, 1);

    const bounceX = 50 - nx * 38;
    const bounceY = 50 - ny * 38;

    const edgeTop = clamp(0.14 + (rx / maxRot) * 0.24, 0.04, 0.42);
    const edgeBottom = clamp(0.08 - (rx / maxRot) * 0.14, 0.02, 0.26);
    const edgeLeft = clamp(0.14 - (ry / maxRot) * 0.24, 0.04, 0.42);
    const edgeRight = clamp(0.08 + (ry / maxRot) * 0.22, 0.02, 0.36);

    sleeve.classList.add('is-tilting');
    sleeve.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
    sleeve.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
    sleeve.style.setProperty('--lift', `${liftPx}px`);
    sleeve.style.setProperty('--scale', `${scale}`);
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

  function bindSleeve(sleeve, options = {}) {
    if (sleeve.dataset.tiltBound === '1') return;
    sleeve.dataset.tiltBound = '1';

    let rafId = null;
    let lastX = 0;
    let lastY = 0;

    const scheduleTilt = (x, y) => {
      lastX = x;
      lastY = y;
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        applyTilt(sleeve, lastX, lastY, options);
      });
    };

    const cancelAndReset = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      resetTilt(sleeve);
    };

    // Desktop mouse hover tilt (skipped in lite mode for grid sleeves)
    sleeve.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      if (!options.allowTouch && document.documentElement.classList.contains('perf-lite')) return;
      scheduleTilt(e.clientX, e.clientY);
    });
    sleeve.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') cancelAndReset();
    });

    // Touch drag tilt ONLY when explicitly enabled (e.g. Detail Cover Inspector)
    if (options.allowTouch) {
      sleeve.addEventListener(
        'touchstart',
        (e) => {
          const t = e.touches[0];
          if (t) {
            e.preventDefault();
            scheduleTilt(t.clientX, t.clientY);
          }
        },
        { passive: false }
      );
      sleeve.addEventListener(
        'touchmove',
        (e) => {
          const t = e.touches[0];
          if (t) {
            e.preventDefault();
            scheduleTilt(t.clientX, t.clientY);
          }
        },
        { passive: false }
      );
      sleeve.addEventListener('touchend', cancelAndReset, { passive: true });
      sleeve.addEventListener('touchcancel', cancelAndReset, { passive: true });
    }
  }

  function attach(rootEl, options = {}) {
    const sleeves = rootEl.querySelectorAll('.sleeve');
    sleeves.forEach((sleeve) => bindSleeve(sleeve, options));
  }

  return { attach, bindSleeve, resetTilt };
})();
