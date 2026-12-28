/* ==========================================================================
   Vinyl Studio — Dominant Color Palette Extractor for Adaptive Backgrounds
   ========================================================================== */

window.ColorExtractor = (() => {
  const cache = new Map();
  const SORT_CACHE_KEY = 'vinyl_studio_color_cache_v1';
  let sortCache = {};

  try {
    sortCache = JSON.parse(localStorage.getItem(SORT_CACHE_KEY) || '{}') || {};
  } catch {
    sortCache = {};
  }

  function saveSortCache() {
    try {
      localStorage.setItem(SORT_CACHE_KEY, JSON.stringify(sortCache));
    } catch {
      // ignore quota errors
    }
  }

  const FALLBACK = {
    c1: 'rgba(130, 92, 62, 0.72)',
    c2: 'rgba(72, 54, 42, 0.62)',
    c3: 'rgba(196, 146, 92, 0.50)',
    bg: '#14100d',
  };

  // Precomputed palettes for seeded covers (also guarantees rich colors on file://)
  const SEED_PALETTES = {
    'absolution.jpg': {
      c1: 'rgba(71, 108, 152, 0.74)',
      c2: 'rgba(176, 186, 194, 0.50)',
      c3: 'rgba(98, 124, 154, 0.56)',
      bg: '#12171f',
    },
    'clancy.jpg': {
      c1: 'rgba(225, 64, 48, 0.78)',
      c2: 'rgba(252, 206, 40, 0.56)',
      c3: 'rgba(168, 42, 32, 0.62)',
      bg: '#1b0d0a',
    },
    'romance.jpg': {
      c1: 'rgba(252, 108, 142, 0.72)',
      c2: 'rgba(18, 114, 190, 0.72)',
      c3: 'rgba(116, 182, 204, 0.54)',
      bg: '#111420',
    },
    'royal-blood.jpg': {
      c1: 'rgba(168, 172, 180, 0.48)',
      c2: 'rgba(84, 88, 96, 0.58)',
      c3: 'rgba(222, 224, 230, 0.34)',
      bg: '#121315',
    },
    'swimming.jpg': {
      c1: 'rgba(218, 176, 178, 0.62)',
      c2: 'rgba(148, 162, 184, 0.56)',
      c3: 'rgba(232, 224, 218, 0.44)',
      bg: '#1a1618',
    },
  };

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    const l = (max + min) / 2;

    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        case b: h = (r - g) / d + 4; break;
      }
      h /= 6;
    }
    return [h, s, l];
  }

  function hslToRgb(h, s, l) {
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    let r, g, b;
    if (s === 0) {
      r = g = b = l;
    } else {
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r = hue2rgb(p, q, h + 1 / 3);
      g = hue2rgb(p, q, h);
      b = hue2rgb(p, q, h - 1 / 3);
    }
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
  }

  function colorDistance(a, b) {
    const dr = a.r - b.r;
    const dg = a.g - b.g;
    const db = a.b - b.b;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  }

  function boostTone(c, minSat, targetMinL, targetMaxL, alpha) {
    const [h, s, l] = rgbToHsl(c.r, c.g, c.b);
    const ns = s < 0.08 ? s : Math.min(0.92, Math.max(s * 1.18, minSat));
    const nl = Math.max(targetMinL, Math.min(targetMaxL, l));
    const [r, g, b] = hslToRgb(h, ns, nl);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function makeBaseBg(c) {
    const [h, s] = rgbToHsl(c.r, c.g, c.b);
    const ns = s < 0.08 ? s : Math.min(0.42, s * 0.72);
    const [r, g, b] = hslToRgb(h, ns, 0.095);
    return `rgb(${r}, ${g}, ${b})`;
  }

  function extractFromImage(imgEl) {
    const canvas = document.createElement('canvas');
    const size = 64;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(imgEl, 0, 0, size, size);

    const { data } = ctx.getImageData(0, 0, size, size);
    const buckets = new Map();

    for (let i = 0; i < data.length; i += 8) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];
      if (a < 200) continue;

      const [, s, l] = rgbToHsl(r, g, b);
      // Skip near-pure black/white so the backdrop stays vivid and expressive
      if (l < 0.12 || l > 0.92) continue;

      const kr = Math.round(r / 24) * 24;
      const kg = Math.round(g / 24) * 24;
      const kb = Math.round(b / 24) * 24;
      const key = `${kr},${kg},${kb}`;

      // Heavily favor vibrant midtones over muddy dark grays
      const satBoost = s * s * 10 + s * 3.5;
      const lumScore = 1 - Math.abs(l - 0.52) * 1.3;
      const weight = 0.8 + satBoost + Math.max(0, lumScore);

      if (!buckets.has(key)) {
        buckets.set(key, { r: 0, g: 0, b: 0, count: 0, weight: 0, sat: 0 });
      }
      const bucket = buckets.get(key);
      bucket.r += r;
      bucket.g += g;
      bucket.b += b;
      bucket.count += 1;
      bucket.weight += weight;
      bucket.sat += s;
    }

    const sorted = Array.from(buckets.values())
      .map((bk) => ({
        r: Math.round(bk.r / bk.count),
        g: Math.round(bk.g / bk.count),
        b: Math.round(bk.b / bk.count),
        weight: bk.weight,
        sat: bk.sat / bk.count,
      }))
      .sort((a, b) => b.weight - a.weight);

    if (sorted.length === 0) {
      return {
        c1: 'rgba(155, 160, 168, 0.48)',
        c2: 'rgba(72, 76, 84, 0.56)',
        c3: 'rgba(215, 218, 224, 0.30)',
        bg: '#111214',
      };
    }

    const hasVivid = sorted.some((c) => c.sat > 0.25);
    const candidates = hasVivid
      ? [...sorted.filter((c) => c.sat > 0.14), ...sorted.filter((c) => c.sat <= 0.14)]
      : sorted;

    const picked = [candidates[0]];
    for (const candidate of candidates.slice(1)) {
      if (picked.length >= 3) break;
      const isDistinct = picked.every((p) => colorDistance(p, candidate) > 54);
      if (isDistinct) picked.push(candidate);
    }

    while (picked.length < 3) {
      const ref = picked[picked.length - 1];
      picked.push({
        r: Math.max(24, Math.min(230, Math.round(ref.r * 0.78))),
        g: Math.max(24, Math.min(230, Math.round(ref.g * 0.78))),
        b: Math.max(24, Math.min(235, Math.round(ref.b * 0.85))),
      });
    }

    return {
      c1: boostTone(picked[0], 0.32, 0.34, 0.62, 0.74),
      c2: boostTone(picked[1], 0.26, 0.30, 0.66, 0.60),
      c3: boostTone(picked[2], 0.22, 0.32, 0.68, 0.48),
      bg: makeBaseBg(picked[0]),
    };
  }

  function lookupSeedPalette(url) {
    if (!url) return null;
    for (const [filename, palette] of Object.entries(SEED_PALETTES)) {
      if (url.endsWith(filename)) return palette;
    }
    return null;
  }

  function getPalette(url) {
    if (!url) return Promise.resolve(FALLBACK);
    if (cache.has(url)) return Promise.resolve(cache.get(url));

    const seedFallback = lookupSeedPalette(url);

    return new Promise((resolve) => {
      const img = new Image();
      if (/^https?:\/\//i.test(url)) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        try {
          const palette = extractFromImage(img);
          cache.set(url, palette);
          resolve(palette);
        } catch {
          // e.g. canvas tainted when opened via file://
          const chosen = seedFallback || FALLBACK;
          cache.set(url, chosen);
          resolve(chosen);
        }
      };
      img.onerror = () => resolve(seedFallback || FALLBACK);
      img.src = url;
    });
  }

  function rgbStringToHsl(str) {
    const m = String(str || '').match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (!m) return [0, 0, 0.5];
    return rgbToHsl(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  function computeSortKeyFromPalette(palette) {
    if (!palette || !palette.c1) {
      return { h: 0, s: 0, l: 0.5, isNeutral: true, rank: 999 };
    }
    const [h, s, l] = rgbStringToHsl(palette.c1);
    const isNeutral = s < 0.14;
    // Order vivid hues continuously around the wheel (reds → oranges → yellows → greens → blues → purples → pinks)
    // and place neutrals (dark → gray → light) neatly at the end.
    const hueDeg = ((h * 360) + 10) % 360;
    const rank = isNeutral ? 1000 + l * 100 : hueDeg;
    return { h: hueDeg, s: Number(s.toFixed(3)), l: Number(l.toFixed(3)), isNeutral, rank: Number(rank.toFixed(2)) };
  }

  function getCachedSortKey(url) {
    if (!url) return null;
    if (sortCache[url]) return sortCache[url];
    const seed = lookupSeedPalette(url);
    if (seed) {
      const key = computeSortKeyFromPalette(seed);
      sortCache[url] = key;
      return key;
    }
    return null;
  }

  function extractSortKeyFromImage(imgEl) {
    const canvas = document.createElement('canvas');
    const size = 32;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(imgEl, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);

    // Weighted average luminance/saturation + dominant hue bin for harmonious shelf grouping
    let totalW = 0;
    let sumSat = 0;
    let sumLum = 0;
    const hueBins = new Array(24).fill(0);

    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 200) continue;
      const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
      sumSat += s;
      sumLum += l;
      totalW += 1;
      if (s > 0.16 && l > 0.1 && l < 0.92) {
        const bin = Math.floor(h * 24) % 24;
        hueBins[bin] += s * s * 2 + 0.5;
      }
    }

    if (!totalW) return { h: 0, s: 0, l: 0.5, isNeutral: true, rank: 1050 };
    const avgSat = sumSat / totalW;
    const avgLum = sumLum / totalW;
    const maxBinWeight = Math.max(...hueBins);
    const bestBin = hueBins.indexOf(maxBinWeight);

    // If cover is mostly black/white/gray, classify as neutral sorted from dark to bright
    if (avgSat < 0.14 || maxBinWeight < totalW * 0.08) {
      return {
        h: 0,
        s: Number(avgSat.toFixed(3)),
        l: Number(avgLum.toFixed(3)),
        isNeutral: true,
        rank: Number((1000 + avgLum * 100).toFixed(2)),
      };
    }

    const hueDeg = ((bestBin + 0.5) / 24) * 360;
    return {
      h: Number(hueDeg.toFixed(1)),
      s: Number(avgSat.toFixed(3)),
      l: Number(avgLum.toFixed(3)),
      isNeutral: false,
      rank: Number((((hueDeg + 10) % 360) + (1 - avgLum) * 2).toFixed(2)),
    };
  }

  function fetchSortKey(url) {
    if (!url) return Promise.resolve({ h: 0, s: 0, l: 0.5, isNeutral: true, rank: 1050 });
    if (sortCache[url]) return Promise.resolve(sortCache[url]);

    const seed = lookupSeedPalette(url);
    if (seed) {
      const k = computeSortKeyFromPalette(seed);
      sortCache[url] = k;
      saveSortCache();
      return Promise.resolve(k);
    }

    return new Promise((resolve) => {
      const img = new Image();
      if (/^https?:\/\//i.test(url)) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        try {
          const k = extractSortKeyFromImage(img);
          sortCache[url] = k;
          saveSortCache();
          resolve(k);
        } catch {
          const fallback = { h: 0, s: 0, l: 0.5, isNeutral: true, rank: 1200 };
          resolve(fallback);
        }
      };
      img.onerror = () => resolve({ h: 0, s: 0, l: 0.5, isNeutral: true, rank: 1200 });
      img.src = url;
    });
  }

  return { getPalette, getCachedSortKey, getSortKey: fetchSortKey, FALLBACK };
})();
