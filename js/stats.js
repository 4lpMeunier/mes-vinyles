/* ==========================================================================
   Vinyl Studio — Statistics View (Cross Timeline + SVG Donut + Fun Records)
   ========================================================================== */

window.StatsView = (() => {
  const GENRE_COLORS = [
    '#d4a36a', // warm brass
    '#c96f53', // terracotta
    '#6fa3b0', // studio slate blue
    '#8ea87c', // sage green
    '#b583a0', // muted rose
    '#d9be6e', // warm ochre
    '#7c8ec4', // indigo
    '#a37c59', // walnut
  ];

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[c]));
  }

  function formatDuration(sec) {
    if (!sec || sec <= 0) return '0 min';
    const h = Math.floor(sec / 3600);
    const m = Math.round((sec % 3600) / 60);
    if (h > 0) return `${h}h${String(m).padStart(2, '0')}`;
    return `${m} min`;
  }

  function buildTimelineSvg(albums) {
    const dated = albums.filter((a) => Number.isFinite(Number(a.year)));
    if (dated.length === 0) {
      return '<p class="search-hint">Ajoute des albums avec une année de sortie pour voir la frise.</p>';
    }

    const years = dated.map((a) => Number(a.year));
    const minYear = Math.min(...years) - 2;
    const maxYear = Math.max(...years) + 2;
    const span = Math.max(4, maxYear - minYear);

    const width = Math.max(760, span * 32);
    const padL = 44;
    const padR = 44;
    const plotW = width - padL - padR;

    // Group albums by exact year so crosses stack cleanly
    const byYear = new Map();
    for (const a of dated) {
      const y = Number(a.year);
      if (!byYear.has(y)) byYear.set(y, []);
      byYear.get(y).push(a);
    }

    const maxStack = Math.max(...Array.from(byYear.values()).map((arr) => arr.length));
    const baseY = Math.max(150, 68 + maxStack * 36);
    const height = baseY + 56;

    const xFor = (year) => padL + ((year - minYear) / span) * plotW;

    // Axis ticks (every 1, 2 or 5 years depending on span)
    const step = span > 35 ? 5 : span > 18 ? 2 : 1;
    let ticks = '';
    const firstTick = Math.ceil(minYear / step) * step;
    for (let y = firstTick; y <= maxYear; y += step) {
      const x = xFor(y);
      const isMajor = y % 5 === 0 || step === 1 && byYear.has(y);
      ticks += `
        <line x1="${x}" y1="${baseY - (isMajor ? 7 : 4)}" x2="${x}" y2="${baseY + (isMajor ? 7 : 4)}"
              stroke="${isMajor ? 'var(--brass)' : 'var(--border-subtle)'}" stroke-width="${isMajor ? 1.5 : 1}" />
        <text x="${x}" y="${baseY + 28}" text-anchor="middle"
              fill="${byYear.has(y) ? 'var(--text-primary)' : 'var(--text-muted)'}"
              font-family="JetBrains Mono, monospace" font-size="${byYear.has(y) ? '12' : '11'}"
              font-weight="${byYear.has(y) ? '600' : '400'}">${y}</text>
      `;
    }

    // Subtle vertical guides + crosses for each album
    let crosses = '';
    byYear.forEach((list, year) => {
      const x = xFor(year);
      crosses += `<line x1="${x}" y1="${baseY}" x2="${x}" y2="${baseY - list.length * 36 + 6}" stroke="rgba(212,163,106,0.22)" stroke-dasharray="3 4" stroke-width="1.2" />`;
      list.forEach((album, idx) => {
        const cy = baseY - 26 - idx * 36;
        const r = 7;
        crosses += `
          <g class="timeline-cross-group" data-album-id="${escapeHtml(album.id)}" tabindex="0" role="button" aria-label="${escapeHtml(album.title)} (${year})">
            <circle class="hit" cx="${x}" cy="${cy}" r="16"></circle>
            <line x1="${x - r}" y1="${cy - r}" x2="${x + r}" y2="${cy + r}"></line>
            <line x1="${x + r}" y1="${cy - r}" x2="${x - r}" y2="${cy + r}"></line>
          </g>
        `;
      });
    });

    return `
      <div class="timeline-scroll">
        <div class="timeline-svg-wrap">
          <svg viewBox="0 0 ${width} ${height}" width="100%" style="min-width:${Math.min(width, 640)}px; display:block;" aria-label="Frise chronologique des vinyles">
            <!-- Horizontal axis line -->
            <line x1="${padL - 12}" y1="${baseY}" x2="${width - padR + 12}" y2="${baseY}" stroke="var(--text-muted)" stroke-opacity="0.45" stroke-width="2" stroke-linecap="round" />
            ${ticks}
            ${crosses}
          </svg>
        </div>
      </div>
    `;
  }

  function polarToCartesian(cx, cy, r, angleDeg) {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad),
    };
  }

  function describeDonutSector(cx, cy, rOuter, rInner, startDeg, endDeg) {
    const p1 = polarToCartesian(cx, cy, rOuter, startDeg);
    const p2 = polarToCartesian(cx, cy, rOuter, endDeg);
    const p3 = polarToCartesian(cx, cy, rInner, endDeg);
    const p4 = polarToCartesian(cx, cy, rInner, startDeg);
    const largeArc = endDeg - startDeg > 180 ? 1 : 0;

    return [
      `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
      `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
      `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
      `A ${rInner} ${rInner} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
      'Z',
    ].join(' ');
  }

  function buildDonutHtml(genreEntries, total) {
    if (genreEntries.length === 0) {
      return '<p class="search-hint">Aucun genre renseigné pour le moment.</p>';
    }

    const size = 210;
    const cx = size / 2;
    const cy = size / 2;
    const rOuter = 92;
    const rInner = 58;
    const gapDeg = genreEntries.length > 1 ? 2.4 : 0;

    let currentDeg = 0;
    let slices = '';

    genreEntries.forEach(([genre, count], idx) => {
      const color = GENRE_COLORS[idx % GENRE_COLORS.length];
      const sweepDeg = (count / total) * 360;

      if (genreEntries.length === 1) {
        // Full 360° ring built from two 180° arcs (SVG arcs can't share start/end points)
        const d1 = describeDonutSector(cx, cy, rOuter, rInner, 0, 180);
        const d2 = describeDonutSector(cx, cy, rOuter, rInner, 180, 360);
        slices += `
          <g class="donut-slice" data-genre-idx="${idx}">
            <path d="${d1}" fill="${color}" />
            <path d="${d2}" fill="${color}" />
          </g>
        `;
      } else {
        const start = currentDeg + gapDeg / 2;
        const end = currentDeg + sweepDeg - gapDeg / 2;
        if (end > start) {
          const d = describeDonutSector(cx, cy, rOuter, rInner, start, end);
          slices += `<path class="donut-slice" data-genre-idx="${idx}" d="${d}" fill="${color}" />`;
        }
      }

      currentDeg += sweepDeg;
    });

    const legend = genreEntries
      .map(([genre, count], idx) => {
        const pct = Math.round((count / total) * 100);
        const color = GENRE_COLORS[idx % GENRE_COLORS.length];
        return `
          <div class="legend-item" data-genre-idx="${idx}" data-genre-name="${escapeHtml(genre)}" data-genre-pct="${pct}%" data-genre-count="${count}">
            <span class="legend-left">
              <span class="legend-swatch" style="background:${color}"></span>
              <span class="legend-name">${escapeHtml(genre)}</span>
            </span>
            <span class="legend-val">${count} · ${pct}%</span>
          </div>
        `;
      })
      .join('');

    return `
      <div class="donut-layout">
        <div class="donut-svg-box">
          <svg class="donut-svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Répartition des genres musicaux">
            <path d="${describeDonutSector(cx, cy, rOuter, rInner, 0, 180)}" fill="rgba(255,255,255,0.06)" />
            <path d="${describeDonutSector(cx, cy, rOuter, rInner, 180, 360)}" fill="rgba(255,255,255,0.06)" />
            ${slices}
          </svg>
          <div class="donut-center" id="donut-center">
            <strong>${genreEntries.length}</strong>
            <span>genre${genreEntries.length > 1 ? 's' : ''}</span>
          </div>
        </div>
        <div class="donut-legend">${legend}</div>
      </div>
    `;
  }

  function render(container, allAlbums, onOpenAlbum) {
    const collection = allAlbums.filter((a) => a.status === 'collection');
    const wishlist = allAlbums.filter((a) => a.status === 'wishlist');

    if (collection.length === 0) {
      container.innerHTML = `
        <section class="stats-view">
          <div class="stats-hero">
            <div>
              <h1>Statistiques</h1>
              <p>Ajoute au moins un album dans ta collection pour voir tes graphiques.</p>
            </div>
          </div>
          <div class="empty-state">
            <div class="empty-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="M18 17V9M13 17V5M8 17v-3"/></svg>
            </div>
            <h3>Pas encore de chiffres à croquer</h3>
            <p>Dès que tu as des vinyles dans ta collection, ta frise chronologique et tes camemberts apparaîtront ici.</p>
          </div>
        </section>
      `;
      return;
    }

    // Core aggregations
    const totalTracks = collection.reduce((sum, a) => sum + (a.tracks?.length || a.trackCount || 0), 0);
    const totalDurationSec = collection.reduce((sum, a) => {
      const dur = a.durationSec || (a.tracks || []).reduce((s, t) => s + (t.durationSec || 0), 0);
      return sum + dur;
    }, 0);
    const avgTrackSec = totalTracks > 0 ? Math.round(totalDurationSec / totalTracks) : 0;

    // Fun vinyl physics stats!
    const totalRevolutions = Math.round((totalDurationSec / 60) * 33.333);
    const totalWeightKg = (collection.length * 0.18).toFixed(2).replace('.', ','); // 180g pressing
    const baguettes = (collection.length * 180 / 250).toFixed(1).replace('.', ',');
    const coverAreaM2 = collection.length * 0.315 * 0.315; // standard 31.5 x 31.5 cm LP sleeve
    const coverAreaLabel = coverAreaM2.toFixed(2).replace('.', ',');
    const a4Sheets = Math.round(coverAreaM2 / (0.21 * 0.297));

    // Genres
    const genreCounts = new Map();
    collection.forEach((a) => {
      const g = (a.genre || 'Autre').trim();
      genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
    });
    const genreEntries = Array.from(genreCounts.entries()).sort((a, b) => b[1] - a[1]);

    // Decades
    const decadeCounts = new Map();
    collection.forEach((a) => {
      const y = Number(a.year);
      if (!Number.isFinite(y)) return;
      const d = `${Math.floor(y / 10) * 10}s`;
      decadeCounts.set(d, (decadeCounts.get(d) || 0) + 1);
    });
    const decadeEntries = Array.from(decadeCounts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    const maxDecade = Math.max(1, ...decadeEntries.map((d) => d[1]));

    // Artists
    const artistCounts = new Map();
    collection.forEach((a) => {
      artistCounts.set(a.artist, (artistCounts.get(a.artist) || 0) + 1);
    });
    const topArtistEntry = Array.from(artistCounts.entries()).sort((a, b) => b[1] - a[1])[0];

    // Extremes
    const dated = collection.filter((a) => Number.isFinite(Number(a.year)));
    const oldest = dated.length ? [...dated].sort((a, b) => a.year - b.year)[0] : null;
    const newest = dated.length ? [...dated].sort((a, b) => b.year - a.year)[0] : null;
    const ageSpan = oldest && newest ? newest.year - oldest.year : 0;

    const withDur = collection.map((a) => ({
      ...a,
      _dur: a.durationSec || (a.tracks || []).reduce((s, t) => s + (t.durationSec || 0), 0),
    })).filter((a) => a._dur > 0);
    const longest = withDur.length ? [...withDur].sort((a, b) => b._dur - a._dur)[0] : null;
    const shortest = withDur.length ? [...withDur].sort((a, b) => a._dur - b._dur)[0] : null;

    const commentedCount = collection.filter((a) => (a.comment || '').trim().length > 0).length;

    container.innerHTML = `
      <section class="stats-view">
        <div class="stats-hero">
          <div>
            <h1>Statistiques de ta collection</h1>
            <p>Un aperçu complet (et un peu geek) de tes ${collection.length} vinyle${collection.length > 1 ? 's' : ''}.</p>
          </div>
        </div>

        <!-- KPI Cards -->
        <div class="kpi-grid">
          <div class="stat-card">
            <span class="stat-label">Albums possédés</span>
            <span class="stat-value"><span class="accent">${collection.length}</span></span>
            <span class="stat-note">${wishlist.length} autre${wishlist.length > 1 ? 's' : ''} en wishlist</span>
          </div>
          <div class="stat-card">
            <span class="stat-label">Durée d'écoute</span>
            <span class="stat-value">${formatDuration(totalDurationSec)}</span>
            <span class="stat-note">${totalTracks} morceaux au total</span>
          </div>
          <div class="stat-card">
            <span class="stat-label">Tours de platine</span>
            <span class="stat-value">${totalRevolutions.toLocaleString('fr-FR')}</span>
            <span class="stat-note">révolutions à 33⅓ tours/min</span>
          </div>
          <div class="stat-card">
            <span class="stat-label">Poids sur l'étagère</span>
            <span class="stat-value">${totalWeightKg} <span style="font-size:1.1rem;font-weight:600;">kg</span></span>
            <span class="stat-note">≈ ${baguettes} baguettes de pain (en 180g)</span>
          </div>
          <div class="stat-card">
            <span class="stat-label">Surface des pochettes</span>
            <span class="stat-value">${coverAreaLabel} <span style="font-size:1.1rem;font-weight:600;">m²</span></span>
            <span class="stat-note">31,5 × 31,5 cm · ≈ ${a4Sheets} feuilles A4</span>
          </div>
        </div>

        <!-- Timeline with Crosses -->
        <div class="chart-card">
          <div class="chart-card-header">
            <h2>Frise chronologique des sorties</h2>
            <span>Chaque × est un vinyle · survole ou clique dessus</span>
          </div>
          ${buildTimelineSvg(collection)}
        </div>

        <!-- Genres Donut + Decades -->
        <div class="stats-two-col">
          <div class="chart-card">
            <div class="chart-card-header">
              <h2>Genres musicaux</h2>
              <span>Répartition de ta collection</span>
            </div>
            ${buildDonutHtml(genreEntries, collection.length)}
          </div>

          <div class="chart-card">
            <div class="chart-card-header">
              <h2>Par décennie</h2>
              <span>Grand écart temporel : ${ageSpan} ans</span>
            </div>
            <div class="decade-bars">
              ${decadeEntries.map(([label, count]) => `
                <div class="decade-row">
                  <span class="decade-label">${label}</span>
                  <div class="decade-track">
                    <div class="decade-fill" style="width:${Math.round((count / maxDecade) * 100)}%"></div>
                  </div>
                  <span class="decade-count">${count} alb.</span>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <!-- Fun Records & Highlights -->
        <div class="chart-card">
          <div class="chart-card-header">
            <h2>Records & anecdotes studio</h2>
            <span>Quelques faits sympathiques sur tes galettes</span>
          </div>
          <div class="fun-records-grid">
            ${oldest ? `
              <div class="record-card" data-open-id="${escapeHtml(oldest.id)}">
                <img src="${escapeHtml(oldest.coverUrl)}" alt="${escapeHtml(oldest.title)}" />
                <div class="record-info">
                  <div class="record-tag">Le doyen</div>
                  <div class="record-title">${escapeHtml(oldest.title)}</div>
                  <div class="record-sub">${escapeHtml(oldest.artist)} · ${oldest.year}</div>
                </div>
              </div>
            ` : ''}
            ${newest ? `
              <div class="record-card" data-open-id="${escapeHtml(newest.id)}">
                <img src="${escapeHtml(newest.coverUrl)}" alt="${escapeHtml(newest.title)}" />
                <div class="record-info">
                  <div class="record-tag">Le plus récent</div>
                  <div class="record-title">${escapeHtml(newest.title)}</div>
                  <div class="record-sub">${escapeHtml(newest.artist)} · ${newest.year}</div>
                </div>
              </div>
            ` : ''}
            ${longest ? `
              <div class="record-card" data-open-id="${escapeHtml(longest.id)}">
                <img src="${escapeHtml(longest.coverUrl)}" alt="${escapeHtml(longest.title)}" />
                <div class="record-info">
                  <div class="record-tag">Le marathon</div>
                  <div class="record-title">${escapeHtml(longest.title)}</div>
                  <div class="record-sub">${formatDuration(longest._dur)} · ${escapeHtml(longest.artist)}</div>
                </div>
              </div>
            ` : ''}
            ${shortest ? `
              <div class="record-card" data-open-id="${escapeHtml(shortest.id)}">
                <img src="${escapeHtml(shortest.coverUrl)}" alt="${escapeHtml(shortest.title)}" />
                <div class="record-info">
                  <div class="record-tag">Le sprint</div>
                  <div class="record-title">${escapeHtml(shortest.title)}</div>
                  <div class="record-sub">${formatDuration(shortest._dur)} · ${escapeHtml(shortest.artist)}</div>
                </div>
              </div>
            ` : ''}
            <div class="record-card is-static">
              <div class="record-icon">♪</div>
              <div class="record-info">
                <div class="record-tag">Durée moyenne</div>
                <div class="record-title">${Math.floor(avgTrackSec / 60)}:${String(avgTrackSec % 60).padStart(2, '0')} / titre</div>
                <div class="record-sub">Sur ${totalTracks} morceaux</div>
              </div>
            </div>
            <div class="record-card is-static">
              <div class="record-icon">#1</div>
              <div class="record-info">
                <div class="record-tag">${topArtistEntry && topArtistEntry[1] > 1 ? 'Artiste favori' : 'Éclectique'}</div>
                <div class="record-title">${topArtistEntry && topArtistEntry[1] > 1 ? escapeHtml(topArtistEntry[0]) : `${artistCounts.size} artistes distincts`}</div>
                <div class="record-sub">${topArtistEntry && topArtistEntry[1] > 1 ? `${topArtistEntry[1]} albums dans le bac` : 'Aucun doublon pour l’instant'}</div>
              </div>
            </div>
            <div class="record-card is-static">
              <div class="record-icon">✎</div>
              <div class="record-info">
                <div class="record-tag">Notes perso</div>
                <div class="record-title">${commentedCount} / ${collection.length} commentés</div>
                <div class="record-sub">${commentedCount === collection.length ? 'Collection 100% annotée !' : 'Écris tes souvenirs sur chaque fiche'}</div>
              </div>
            </div>
            <div class="record-card is-static">
              <div class="record-icon">⇄</div>
              <div class="record-info">
                <div class="record-tag">Faces B incluses</div>
                <div class="record-title">${collection.length * 2} faces à retourner</div>
                <div class="record-sub">Faut bien se lever du canapé ;)</div>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;

    // Bind timeline tooltips + clicks
    const tooltip = document.getElementById('timeline-tooltip');
    const hideTooltip = () => tooltip.classList.remove('is-visible');

    container.querySelectorAll('.timeline-cross-group').forEach((node) => {
      const id = node.dataset.albumId;
      const album = collection.find((a) => a.id === id);
      if (!album) return;

      const show = (clientX, clientY) => {
        tooltip.innerHTML = `
          <img src="${escapeHtml(album.coverUrl)}" alt="" />
          <div>
            <div class="timeline-tooltip-title">${escapeHtml(album.title)}</div>
            <div class="timeline-tooltip-sub">${escapeHtml(album.artist)} · ${album.year}</div>
          </div>
        `;
        const clampedX = Math.max(130, Math.min(window.innerWidth - 130, clientX));
        tooltip.style.left = `${clampedX}px`;
        tooltip.style.top = `${clientY - 12}px`;
        tooltip.classList.add('is-visible');
      };

      node.addEventListener('pointerenter', (e) => show(e.clientX, e.clientY));
      node.addEventListener('pointermove', (e) => show(e.clientX, e.clientY));
      node.addEventListener('pointerleave', hideTooltip);
      node.addEventListener('click', () => {
        hideTooltip();
        onOpenAlbum(id);
      });
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          hideTooltip();
          onOpenAlbum(id);
        }
      });
    });

    // Bind donut hover interactions
    const centerEl = container.querySelector('#donut-center');
    const defaultCenter = centerEl ? centerEl.innerHTML : '';
    const slices = container.querySelectorAll('.donut-slice');
    const legendItems = container.querySelectorAll('.legend-item');

    function highlightGenre(idx) {
      slices.forEach((s) => {
        const match = idx !== null && s.dataset.genreIdx === String(idx);
        s.style.opacity = idx === null ? '1' : match ? '1' : '0.32';
        s.style.transform = match ? 'scale(1.045)' : 'scale(1)';
      });
      legendItems.forEach((l) => {
        l.classList.toggle('is-active', idx !== null && l.dataset.genreIdx === String(idx));
      });
      if (!centerEl) return;
      if (idx === null) {
        centerEl.innerHTML = defaultCenter;
      } else {
        const item = container.querySelector(`.legend-item[data-genre-idx="${idx}"]`);
        if (item) {
          centerEl.innerHTML = `<strong>${item.dataset.genrePct}</strong><span>${escapeHtml(item.dataset.genreName)}</span>`;
        }
      }
    }

    slices.forEach((s) => {
      s.addEventListener('mouseenter', () => highlightGenre(s.dataset.genreIdx));
      s.addEventListener('mouseleave', () => highlightGenre(null));
    });
    legendItems.forEach((l) => {
      l.addEventListener('mouseenter', () => highlightGenre(l.dataset.genreIdx));
      l.addEventListener('mouseleave', () => highlightGenre(null));
    });

    // Clickable record cards
    container.querySelectorAll('.record-card[data-open-id]').forEach((card) => {
      card.addEventListener('click', () => onOpenAlbum(card.dataset.openId));
    });
  }

  return { render };
})();
