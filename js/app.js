/* ==========================================================================
   Vinyl Studio — Main Application Controller
   ========================================================================== */

(() => {
  const PREFS_KEY = 'vinyl_studio_prefs_v1';
  const BACKGROUNDS = [
    { id: 'wood', label: 'Studio bois' },
    { id: 'felt', label: 'Feutre sombre' },
    { id: 'emerald', label: 'Vert studio' },
    { id: 'midnight', label: "Nuit d'encre" },
    { id: 'terracotta', label: 'Crépuscule' },
    { id: 'paper', label: 'Galerie papier' },
  ];

  function loadPrefs() {
    const defaults = {
      background: 'wood',
      perfMode: 'auto',
      sortByCollection: 'added-desc',
      sortByWishlist: 'added-desc',
    };
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      return { ...defaults, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
    } catch {
      return defaults;
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(state.prefs));
    } catch {
      // ignore
    }
  }

  function applyBackground(bgId) {
    const valid = BACKGROUNDS.some((b) => b.id === bgId) ? bgId : 'wood';
    document.documentElement.setAttribute('data-bg', valid);
    const metaTheme = document.getElementById('meta-theme-color');
    if (metaTheme) {
      const themeColors = {
        wood: '#11100e',
        felt: '#121110',
        emerald: '#0b1411',
        midnight: '#0a101d',
        terracotta: '#191014',
        paper: '#f3ede3',
      };
      metaTheme.setAttribute('content', themeColors[valid] || '#11100e');
    }
  }

  function applyPerfMode(mode) {
    const isTouchSmall =
      window.matchMedia &&
      (window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(max-width: 820px)').matches);
    const enableLite = mode === 'on' || (mode === 'auto' && isTouchSmall);
    document.documentElement.classList.toggle('perf-lite', enableLite);
  }

  const initialPrefs = loadPrefs();
  applyBackground(initialPrefs.background);
  applyPerfMode(initialPrefs.perfMode);

  const state = {
    albums: window.VinylStorage.loadAlbums(),
    prefs: initialPrefs,
    view: 'collection', // 'collection' | 'wishlist' | 'stats'
    activeAlbumId: null,
    searchQuery: '',
    genreFilter: 'all',
    yearFilter: 'all',
    colorSortingBusy: false,
    colorSortToken: 0,
  };

  function getCurrentSort() {
    return state.view === 'wishlist' ? state.prefs.sortByWishlist : state.prefs.sortByCollection;
  }

  function setCurrentSort(val) {
    if (state.view === 'wishlist') state.prefs.sortByWishlist = val;
    else state.prefs.sortByCollection = val;
    savePrefs();
  }

  const mainEl = document.getElementById('main-view');
  const detailRoot = document.getElementById('detail-root');
  const inspectorRoot = document.getElementById('inspector-root');
  const modalRoot = document.getElementById('modal-root');
  const toastContainer = document.getElementById('toast-container');

  // ---------- Helpers ----------
  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[c]));
  }

  function formatTrackDuration(sec) {
    if (!sec || sec <= 0) return '--:--';
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function formatTotalDuration(sec) {
    if (!sec || sec <= 0) return '';
    const h = Math.floor(sec / 3600);
    const m = Math.round((sec % 3600) / 60);
    return h > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${m} min`;
  }

  function formatReleaseDate(dateStr, year) {
    if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      const d = new Date(`${dateStr}T12:00:00`);
      return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    }
    return year ? String(year) : 'Date inconnue';
  }

  function getTimeOfDayPhrase() {
    const h = new Date().getHours();
    if (h >= 5 && h < 12) return 'ce matin';
    if (h >= 12 && h < 18) return 'cet aprem';
    if (h >= 18 && h < 23) return 'ce soir';
    return 'cette nuit';
  }

  function toast(message) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    toastContainer.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'all 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 2800);
  }

  async function persist(autoSyncHint = true) {
    window.VinylStorage.saveAlbums(state.albums);
    updateCounts();

    if (autoSyncHint) {
      const cfg = window.VinylStorage.loadSyncConfig();
      if (cfg.autoSync && cfg.token && cfg.gistId) {
        try {
          await window.VinylStorage.pushToGist(state.albums, cfg);
        } catch {
          toast('Synchro cloud échouée (sauvegardé en local).');
        }
      }
    }
  }

  function updateCounts() {
    const col = state.albums.filter((a) => a.status === 'collection').length;
    const wish = state.albums.filter((a) => a.status === 'wishlist').length;
    const cEl = document.getElementById('count-collection');
    const wEl = document.getElementById('count-wishlist');
    if (cEl) cEl.textContent = col;
    if (wEl) wEl.textContent = wish;
  }

  // ---------- Routing ----------
  function syncFromHash() {
    const hash = window.location.hash || '#/collection';
    if (hash.startsWith('#/album/')) {
      const id = decodeURIComponent(hash.slice('#/album/'.length));
      const exists = state.albums.find((a) => a.id === id);
      if (exists) {
        openDetailView(id, false);
        return;
      }
    }

    closeDetailView(false);
    if (hash.startsWith('#/wishlist')) state.view = 'wishlist';
    else if (hash.startsWith('#/stats')) state.view = 'stats';
    else state.view = 'collection';

    renderMain();
  }

  function navigate(viewName) {
    window.location.hash = `#/${viewName}`;
  }

  function updateNavHighlight() {
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.nav === state.view);
    });
  }

  // ---------- Filtering & Sorting ----------
  function getFilteredAlbums(status) {
    let list = state.albums.filter((a) => a.status === status);

    if (state.genreFilter !== 'all') {
      list = list.filter((a) => (a.genre || 'Autre') === state.genreFilter);
    }

    if (state.yearFilter !== 'all') {
      const targetDecade = Number(state.yearFilter);
      list = list.filter((a) => {
        const y = Number(a.year);
        return Number.isFinite(y) && Math.floor(y / 10) * 10 === targetDecade;
      });
    }

    if (state.searchQuery.trim()) {
      const q = state.searchQuery.toLowerCase().trim();
      list = list.filter(
        (a) =>
          (a.title || '').toLowerCase().includes(q) ||
          (a.artist || '').toLowerCase().includes(q) ||
          (a.genre || '').toLowerCase().includes(q) ||
          String(a.year || '').includes(q)
      );
    }

    const sorted = [...list];
    const sortBy = getCurrentSort();

    switch (sortBy) {
      case 'custom':
        ensureWishOrder(status);
        sorted.sort((a, b) => (a.wishOrder ?? 999999) - (b.wishOrder ?? 999999));
        break;
      case 'title-asc':
        sorted.sort((a, b) => a.title.localeCompare(b.title, 'fr'));
        break;
      case 'artist-asc':
        sorted.sort((a, b) => a.artist.localeCompare(b.artist, 'fr') || a.title.localeCompare(b.title, 'fr'));
        break;
      case 'artist-count-desc': {
        const counts = new Map();
        state.albums
          .filter((a) => a.status === status)
          .forEach((a) => {
            const key = (a.artist || '').trim().toLowerCase();
            counts.set(key, (counts.get(key) || 0) + 1);
          });
        sorted.sort((a, b) => {
          const ca = counts.get((a.artist || '').trim().toLowerCase()) || 0;
          const cb = counts.get((b.artist || '').trim().toLowerCase()) || 0;
          if (cb !== ca) return cb - ca;
          return a.artist.localeCompare(b.artist, 'fr') || a.title.localeCompare(b.title, 'fr');
        });
        break;
      }
      case 'color': {
        sorted.sort((a, b) => {
          const ka = window.ColorExtractor.getCachedSortKey(a.coverUrl);
          const kb = window.ColorExtractor.getCachedSortKey(b.coverUrl);
          const ra = ka ? ka.rank : 2000;
          const rb = kb ? kb.rank : 2000;
          if (ra !== rb) return ra - rb;
          return a.title.localeCompare(b.title, 'fr');
        });
        break;
      }
      case 'year-desc':
        sorted.sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0));
        break;
      case 'year-asc':
        sorted.sort((a, b) => (Number(a.year) || 9999) - (Number(b.year) || 9999));
        break;
      case 'genre-asc':
        sorted.sort((a, b) => (a.genre || '').localeCompare(b.genre || '', 'fr') || a.title.localeCompare(b.title, 'fr'));
        break;
      case 'added-desc':
      default:
        sorted.sort((a, b) => (b.addedAt || '').localeCompare(a.addedAt || ''));
        break;
    }

    return sorted;
  }

  function ensureWishOrder(status = 'wishlist') {
    if (status !== 'wishlist') return;
    const wish = state.albums.filter((a) => a.status === 'wishlist');
    const missing = wish.some((a) => typeof a.wishOrder !== 'number');
    if (!missing) return;
    const sorted = [...wish].sort((a, b) => {
      const ha = typeof a.wishOrder === 'number';
      const hb = typeof b.wishOrder === 'number';
      if (ha && hb) return a.wishOrder - b.wishOrder;
      if (ha) return -1;
      if (hb) return 1;
      return (b.addedAt || '').localeCompare(a.addedAt || '');
    });
    sorted.forEach((a, i) => {
      a.wishOrder = i;
    });
  }

  async function moveWishlistItem(albumId, delta) {
    ensureWishOrder('wishlist');
    const wish = state.albums
      .filter((a) => a.status === 'wishlist')
      .sort((a, b) => (a.wishOrder ?? 0) - (b.wishOrder ?? 0));
    const idx = wish.findIndex((a) => a.id === albumId);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= wish.length) return;
    const [item] = wish.splice(idx, 1);
    wish.splice(targetIdx, 0, item);
    wish.forEach((a, i) => {
      a.wishOrder = i;
    });
    await persist();
    updateGridOnly();
  }

  async function reorderWishlistToTarget(dragId, targetId) {
    if (!dragId || !targetId || dragId === targetId) return;
    ensureWishOrder('wishlist');
    const wish = state.albums
      .filter((a) => a.status === 'wishlist')
      .sort((a, b) => (a.wishOrder ?? 0) - (b.wishOrder ?? 0));
    const fromIdx = wish.findIndex((a) => a.id === dragId);
    const toIdx = wish.findIndex((a) => a.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = wish.splice(fromIdx, 1);
    wish.splice(toIdx, 0, moved);
    wish.forEach((a, i) => {
      a.wishOrder = i;
    });
    await persist();
    updateGridOnly();
  }

  async function ensureColorsForCurrentView() {
    if (getCurrentSort() !== 'color') return;
    const list = state.albums.filter((a) => a.status === state.view);
    const missing = list.filter((a) => !window.ColorExtractor.getCachedSortKey(a.coverUrl));
    if (missing.length === 0) {
      state.colorSortingBusy = false;
      return;
    }

    const token = ++state.colorSortToken;
    state.colorSortingBusy = true;
    const statusSlot = mainEl.querySelector('#sort-status-note');
    if (statusSlot) statusSlot.classList.remove('hidden');

    await Promise.all(missing.map((a) => window.ColorExtractor.getSortKey(a.coverUrl)));
    if (token !== state.colorSortToken) return;
    state.colorSortingBusy = false;
    if (statusSlot) statusSlot.classList.add('hidden');
    if (state.view !== 'stats' && getCurrentSort() === 'color') {
      updateGridOnly();
    }
  }

  function buildCardHtml(album, i, total, isCustomWish) {
    const delayStyle = document.documentElement.classList.contains('perf-lite')
      ? ''
      : ` style="animation-delay:${Math.min(i * 35, 280)}ms"`;
    const dragAttrs = isCustomWish ? 'draggable="true"' : '';
    const wishControls = isCustomWish
      ? `
        <div class="wish-order-controls" data-order-controls>
          <button type="button" class="wish-order-btn" data-move-wish="-1" data-album-id="${escapeHtml(album.id)}" ${i === 0 ? 'disabled' : ''} aria-label="Monter dans la wishlist" title="Monter">↑</button>
          <span class="wish-order-rank">#${i + 1}</span>
          <button type="button" class="wish-order-btn" data-move-wish="1" data-album-id="${escapeHtml(album.id)}" ${i === total - 1 ? 'disabled' : ''} aria-label="Descendre dans la wishlist" title="Descendre">↓</button>
        </div>
      `
      : '';

    return `
      <article class="album-card" data-album-id="${escapeHtml(album.id)}" ${dragAttrs} tabindex="0" role="button" aria-label="${escapeHtml(album.title)} de ${escapeHtml(album.artist)}"${delayStyle}>
        <div class="sleeve-stage">
          <div class="sleeve">
            <img src="${escapeHtml(album.coverUrl)}" alt="Pochette de ${escapeHtml(album.title)}" loading="lazy" decoding="async" />
            <div class="sleeve-spine" aria-hidden="true"></div>
            <div class="sleeve-sheen" aria-hidden="true"></div>
            <div class="sleeve-gloss" aria-hidden="true"></div>
          </div>
        </div>
        <div class="album-meta">
          <div class="album-title">${escapeHtml(album.title)}</div>
          <div class="album-artist">${escapeHtml(album.artist)}</div>
        </div>
        ${wishControls}
      </article>
    `;
  }

  function bindGridInteractions(root, isCustomWish) {
    window.SleeveTilt.attach(root);

    let dragId = null;
    root.querySelectorAll('.album-card').forEach((card) => {
      const id = card.dataset.albumId;
      const open = () => openDetailView(id);
      card.addEventListener('click', (e) => {
        if (e.target.closest('[data-order-controls]')) return;
        open();
      });
      card.addEventListener('keydown', (e) => {
        if (e.target.closest('[data-order-controls]')) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      });

      if (isCustomWish) {
        card.addEventListener('dragstart', (e) => {
          dragId = id;
          card.classList.add('is-dragging');
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', id);
          }
        });
        card.addEventListener('dragend', () => {
          dragId = null;
          card.classList.remove('is-dragging');
          root.querySelectorAll('.is-drag-over').forEach((el) => el.classList.remove('is-drag-over'));
        });
        card.addEventListener('dragover', (e) => {
          if (!dragId || dragId === id) return;
          e.preventDefault();
          card.classList.add('is-drag-over');
        });
        card.addEventListener('dragleave', () => {
          card.classList.remove('is-drag-over');
        });
        card.addEventListener('drop', (e) => {
          e.preventDefault();
          card.classList.remove('is-drag-over');
          const from = dragId || e.dataTransfer?.getData('text/plain');
          reorderWishlistToTarget(from, id);
        });
      }
    });

    if (isCustomWish) {
      root.querySelectorAll('[data-move-wish]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          moveWishlistItem(btn.dataset.albumId, Number(btn.dataset.moveWish));
        });
      });
    }
  }

  // ---------- Main Grid Rendering ----------
  function renderMain() {
    updateNavHighlight();
    updateCounts();

    if (state.view === 'stats') {
      window.StatsView.render(mainEl, state.albums, (id) => openDetailView(id));
      return;
    }

    const isCollection = state.view === 'collection';
    const baseList = state.albums.filter((a) => a.status === state.view);
    const genres = Array.from(new Set(baseList.map((a) => a.genre || 'Autre'))).sort((a, b) => a.localeCompare(b, 'fr'));
    const decades = Array.from(
      new Set(
        baseList
          .map((a) => (Number.isFinite(Number(a.year)) ? Math.floor(Number(a.year) / 10) * 10 : null))
          .filter((d) => d !== null)
      )
    ).sort((a, b) => b - a);

    // Reset stale filters if genre/decade disappeared
    if (state.genreFilter !== 'all' && !genres.includes(state.genreFilter)) state.genreFilter = 'all';
    if (state.yearFilter !== 'all' && !decades.includes(Number(state.yearFilter))) state.yearFilter = 'all';

    const filtered = getFilteredAlbums(state.view);
    const phrase = getTimeOfDayPhrase();
    const sortBy = getCurrentSort();
    const canReorderCustom =
      !isCollection &&
      sortBy === 'custom' &&
      !state.searchQuery.trim() &&
      state.genreFilter === 'all' &&
      state.yearFilter === 'all';

    const cardsHtml =
      filtered.length > 0
        ? filtered.map((album, i) => buildCardHtml(album, i, filtered.length, canReorderCustom)).join('')
        : `
          <div class="empty-state">
            <div class="empty-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/></svg>
            </div>
            <h3>${baseList.length === 0 ? (isCollection ? 'Ta collection est encore vide' : 'Ta wishlist est vide') : 'Aucun vinyle ne correspond'}</h3>
            <p>${baseList.length === 0 ? 'Clique sur « Ajouter » pour chercher un album par son nom ou son artiste.' : 'Essaie d’élargir tes filtres ou ta recherche.'}</p>
            ${
              baseList.length === 0
                ? `<button class="btn btn-primary" id="empty-add-btn">Ajouter un vinyle</button>`
                : `<button class="btn" id="empty-reset-btn">Réinitialiser les filtres</button>`
            }
          </div>
        `;

    mainEl.innerHTML = `
      <section>
        <div class="collection-header">
          <div class="collection-heading">
            <h1>${isCollection ? 'Ma collection' : 'Wishlist'}</h1>
            <p>${baseList.length} vinyle${baseList.length > 1 ? 's' : ''} ${isCollection ? 'sur l’étagère du studio' : 'à chiner prochainement'}</p>
          </div>
          ${
            isCollection && baseList.length > 0
              ? `
            <button class="btn-picker" id="btn-random-picker">
              <span class="picker-dot" aria-hidden="true"></span>
              <span>Qu’est-ce que j’écoute <strong>${phrase}</strong> ?</span>
            </button>
          `
              : ''
          }
        </div>

        ${
          baseList.length > 0
            ? `
          <div class="controls-bar">
            <div class="search-filter">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
              <input class="input" id="filter-search" type="search" placeholder="Filtrer par album, artiste, année…" value="${escapeHtml(state.searchQuery)}" />
            </div>
            <div class="select-wrap">
              <select class="select" id="filter-genre" aria-label="Filtrer par genre">
                <option value="all">Tous les genres</option>
                ${genres.map((g) => `<option value="${escapeHtml(g)}" ${state.genreFilter === g ? 'selected' : ''}>${escapeHtml(g)}</option>`).join('')}
              </select>
            </div>
            <div class="select-wrap">
              <select class="select" id="filter-year" aria-label="Filtrer par décennie">
                <option value="all">Toutes les époques</option>
                ${decades.map((d) => `<option value="${d}" ${String(state.yearFilter) === String(d) ? 'selected' : ''}>Années ${d}</option>`).join('')}
              </select>
            </div>
            <div class="select-wrap">
              <select class="select" id="filter-sort" aria-label="Trier par">
                ${!isCollection ? `<option value="custom" ${sortBy === 'custom' ? 'selected' : ''}>Ordre personnalisé</option>` : ''}
                <option value="added-desc" ${sortBy === 'added-desc' ? 'selected' : ''}>Ajouts récents</option>
                <option value="artist-count-desc" ${sortBy === 'artist-count-desc' ? 'selected' : ''}>Artiste (nb d’albums ↓)</option>
                <option value="artist-asc" ${sortBy === 'artist-asc' ? 'selected' : ''}>Artiste (A→Z)</option>
                <option value="color" ${sortBy === 'color' ? 'selected' : ''}>Couleur de pochette</option>
                <option value="title-asc" ${sortBy === 'title-asc' ? 'selected' : ''}>Titre (A→Z)</option>
                <option value="year-desc" ${sortBy === 'year-desc' ? 'selected' : ''}>Année (récent)</option>
                <option value="year-asc" ${sortBy === 'year-asc' ? 'selected' : ''}>Année (ancien)</option>
                <option value="genre-asc" ${sortBy === 'genre-asc' ? 'selected' : ''}>Genre (A→Z)</option>
              </select>
            </div>
            <span class="controls-meta">${filtered.length} / ${baseList.length}</span>
          </div>
          <div class="sort-status-note ${sortBy === 'color' && state.colorSortingBusy ? '' : 'hidden'}" id="sort-status-note">
            Analyse des couleurs des pochettes en cours…
          </div>
          ${canReorderCustom ? `<div class="sort-status-note">Glisse-dépose (PC) ou utilise ↑ / ↓ pour classer tes envies en priorité.</div>` : ''}
        `
            : ''
        }

        <div class="album-grid" id="album-grid">
          ${cardsHtml}
        </div>
      </section>
    `;

    // Bind tilt (mouse desktop only) & card actions
    bindGridInteractions(mainEl, canReorderCustom);

    // If sorting by cover color, compute any uncached color keys in background
    ensureColorsForCurrentView();

    // Bind controls
    const searchInput = mainEl.querySelector('#filter-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        // Re-render only grid & meta to keep focus smooth
        updateGridOnly();
      });
    }
    const genreSel = mainEl.querySelector('#filter-genre');
    if (genreSel) {
      genreSel.addEventListener('change', (e) => {
        state.genreFilter = e.target.value;
        renderMain();
      });
    }
    const yearSel = mainEl.querySelector('#filter-year');
    if (yearSel) {
      yearSel.addEventListener('change', (e) => {
        state.yearFilter = e.target.value;
        renderMain();
      });
    }
    const sortSel = mainEl.querySelector('#filter-sort');
    if (sortSel) {
      sortSel.addEventListener('change', (e) => {
        setCurrentSort(e.target.value);
        renderMain();
      });
    }

    const pickerBtn = mainEl.querySelector('#btn-random-picker');
    if (pickerBtn) pickerBtn.addEventListener('click', openRandomPicker);

    const emptyAdd = mainEl.querySelector('#empty-add-btn');
    if (emptyAdd) emptyAdd.addEventListener('click', () => openAddModal(state.view));

    const emptyReset = mainEl.querySelector('#empty-reset-btn');
    if (emptyReset) {
      emptyReset.addEventListener('click', () => {
        state.searchQuery = '';
        state.genreFilter = 'all';
        state.yearFilter = 'all';
        renderMain();
      });
    }
  }

  function updateGridOnly() {
    const grid = mainEl.querySelector('#album-grid');
    if (!grid) return;
    const baseList = state.albums.filter((a) => a.status === state.view);
    const filtered = getFilteredAlbums(state.view);
    const meta = mainEl.querySelector('.controls-meta');
    if (meta) meta.textContent = `${filtered.length} / ${baseList.length}`;

    if (filtered.length === 0) {
      grid.innerHTML = `
        <div class="empty-state">
          <h3>Aucun vinyle ne correspond</h3>
          <p>Essaie avec un autre mot-clé ou réinitialise tes filtres.</p>
          <button class="btn" id="empty-reset-inline">Réinitialiser</button>
        </div>
      `;
      grid.querySelector('#empty-reset-inline')?.addEventListener('click', () => {
        state.searchQuery = '';
        state.genreFilter = 'all';
        state.yearFilter = 'all';
        renderMain();
      });
      return;
    }

    const canReorderCustom =
      state.view === 'wishlist' &&
      getCurrentSort() === 'custom' &&
      !state.searchQuery.trim() &&
      state.genreFilter === 'all' &&
      state.yearFilter === 'all';

    grid.innerHTML = filtered.map((album, i) => buildCardHtml(album, i, filtered.length, canReorderCustom)).join('');
    bindGridInteractions(grid, canReorderCustom);
  }

  // ---------- Fullscreen Adaptive Detail View + Turntable Animation ----------
  async function openDetailView(albumId, pushHash = true) {
    const album = state.albums.find((a) => a.id === albumId);
    if (!album) return;

    state.activeAlbumId = albumId;
    if (pushHash) {
      window.location.hash = `#/album/${encodeURIComponent(albumId)}`;
    }

    document.body.style.overflow = 'hidden';

    const tracks = album.tracks || [];
    const totalSec = album.durationSec || tracks.reduce((s, t) => s + (t.durationSec || 0), 0);
    const inCollection = album.status === 'collection';
    const hasNote = Boolean((album.comment || '').trim());
    const useTwoCols = tracks.length >= 6;

    detailRoot.className = 'detail-view';
    detailRoot.innerHTML = `
      <div class="detail-backdrop-blur" style="background-image:url('${escapeHtml(album.coverUrl)}')" aria-hidden="true"></div>
      <div class="detail-backdrop" aria-hidden="true"></div>

      <div class="detail-inner">
        <div class="detail-topbar">
          <button class="btn detail-back" id="detail-close-btn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
            Retour
          </button>
          <div class="detail-actions">
            <button class="btn detail-back" id="detail-move-btn">
              ${inCollection ? 'Mettre en wishlist' : 'Ajouter à ma collection'}
            </button>
            <button class="btn btn-danger" id="detail-delete-btn" title="Supprimer">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>
            </button>
          </div>
        </div>

        <!-- Balanced Hero Band: Turntable Showcase + Album Meta side-by-side -->
        <section class="detail-hero">
          <div class="player-showcase">
            <div class="deck-stage" id="deck-stage">
              <div class="turntable-plinth" aria-hidden="true">
                <div class="turntable-platter"></div>
                <div class="turntable-badge">
                  <span class="turntable-led"></span>
                  <span>33⅓ RPM</span>
                </div>
              </div>

              <div class="vinyl-disc-carrier" id="vinyl-carrier" title="Cliquer pour mettre en pause / relancer">
                <div class="vinyl-disc">
                  <div class="vinyl-label">
                    <img src="${escapeHtml(album.coverUrl)}" alt="" />
                  </div>
                </div>
              </div>

              <div class="tonearm-assembly" aria-hidden="true">
                <div class="tonearm-base"></div>
                <div class="tonearm-rod">
                  <div class="tonearm-headshell"></div>
                </div>
              </div>

              <button type="button" class="detail-sleeve" id="detail-sleeve-inspect" aria-label="Incliner et inspecter la pochette">
                <img src="${escapeHtml(album.coverUrl)}" alt="Pochette de ${escapeHtml(album.title)}" />
                <span class="detail-sleeve-hint" aria-hidden="true">Incliner 3D</span>
              </button>
            </div>

            <div class="turntable-controls">
              <button class="spin-toggle" id="btn-toggle-spin">
                <svg id="spin-icon" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
                <span id="spin-label">Mettre en pause la platine</span>
              </button>
            </div>
          </div>

          <div class="detail-header-meta">
            <div class="detail-badges">
              <span class="detail-pill detail-pill-status">${inCollection ? 'Dans ma collection' : 'Wishlist'}</span>
              <span id="genre-pill-slot">
                <button class="detail-pill detail-pill-genre" id="btn-edit-genre" title="Cliquer pour modifier le genre">
                  ${escapeHtml(album.genre || 'Autre')}
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                </button>
              </span>
            </div>
            <h1 class="detail-title">${escapeHtml(album.title)}</h1>
            <p class="detail-artist">${escapeHtml(album.artist)}</p>
            <div class="detail-facts">
              <span>${formatReleaseDate(album.releaseDate, album.year)}</span>
              ${tracks.length ? `<span>· ${tracks.length} morceaux</span>` : ''}
              ${totalSec ? `<span>· ${formatTotalDuration(totalSec)}</span>` : ''}
            </div>
            <div class="detail-hero-actions" id="note-trigger-slot">
              ${
                hasNote
                  ? ''
                  : `
                <button class="btn-note-trigger" id="btn-open-note">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                  Ajouter une note
                </button>
              `
              }
            </div>
          </div>
        </section>

        <!-- Below-Hero Content: Optional Note + Balanced 2-Column Tracklist -->
        <div class="detail-body">
          <div id="note-section"></div>

          <div class="detail-card">
            <div class="detail-card-head">
              <h3>Tracklist</h3>
              <span style="font-family:var(--font-mono);font-size:0.75rem;color:rgba(244,239,232,0.58);">${tracks.length} titres</span>
            </div>
            ${
              tracks.length > 0
                ? `
              <ol class="tracklist ${useTwoCols ? 'is-two-col' : ''}">
                ${tracks
                  .map(
                    (t, i) => `
                  <li class="track-row">
                    <span class="track-num">${String(t.number || i + 1).padStart(2, '0')}</span>
                    <span class="track-title">${escapeHtml(t.title)}</span>
                    <span class="track-dur">${formatTrackDuration(t.durationSec)}</span>
                  </li>
                `
                  )
                  .join('')}
              </ol>
            `
                : `<p style="margin:0;color:rgba(244,239,232,0.62);font-size:0.88rem;">Tracklist non disponible pour cet album.</p>`
            }
            ${
              album.label || album.releaseDate || totalSec
                ? `
              <div class="detail-footer-meta">
                ${album.label ? `<span>Label : ${escapeHtml(album.label)}</span>` : ''}
                <span>Sortie : ${formatReleaseDate(album.releaseDate, album.year)}</span>
                ${totalSec ? `<span>Durée : ${formatTotalDuration(totalSec)}</span>` : ''}
              </div>
            `
                : ''
            }
          </div>
        </div>
      </div>
    `;

    // Extract dominant colors from cover and theme the detail background richly!
    const palette = await window.ColorExtractor.getPalette(album.coverUrl);
    if (state.activeAlbumId !== albumId) return; // user already closed
    detailRoot.style.setProperty('--dyn-1', palette.c1);
    detailRoot.style.setProperty('--dyn-2', palette.c2);
    detailRoot.style.setProperty('--dyn-3', palette.c3);
    detailRoot.style.setProperty('--dyn-bg', palette.bg);

    // Trigger sliding vinyl -> turntable -> tonearm drop animation
    const deckStage = detailRoot.querySelector('#deck-stage');
    let isPlaying = true;

    const updateSpinUi = () => {
      deckStage.classList.toggle('is-playing', isPlaying);
      const label = detailRoot.querySelector('#spin-label');
      const icon = detailRoot.querySelector('#spin-icon');
      if (label) label.textContent = isPlaying ? 'Mettre en pause la platine' : 'Relancer la platine';
      if (icon) {
        icon.innerHTML = isPlaying
          ? '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>'
          : '<polygon points="6,4 20,12 6,20"/>';
      }
    };

    requestAnimationFrame(() => {
      setTimeout(() => deckStage?.classList.add('is-out'), 120);
      setTimeout(() => {
        if (deckStage && isPlaying) updateSpinUi();
      }, 920);
    });

    const toggleSpin = () => {
      isPlaying = !isPlaying;
      updateSpinUi();
    };
    detailRoot.querySelector('#btn-toggle-spin')?.addEventListener('click', toggleSpin);
    detailRoot.querySelector('#vinyl-carrier')?.addEventListener('click', toggleSpin);

    // Open fullscreen interactive 3D tilt inspector on cover click/tap
    detailRoot.querySelector('#detail-sleeve-inspect')?.addEventListener('click', () => {
      openCoverInspector(album);
    });

    // Back / Escape
    detailRoot.querySelector('#detail-close-btn')?.addEventListener('click', () => {
      navigate(state.view);
    });

    // Move between Collection & Wishlist
    detailRoot.querySelector('#detail-move-btn')?.addEventListener('click', async () => {
      album.status = album.status === 'collection' ? 'wishlist' : 'collection';
      if (album.status === 'wishlist') {
        ensureWishOrder('wishlist');
        album.wishOrder = -1;
        state.albums
          .filter((a) => a.status === 'wishlist')
          .sort((a, b) => (a.wishOrder ?? 0) - (b.wishOrder ?? 0))
          .forEach((a, i) => {
            a.wishOrder = i;
          });
      }
      await persist();
      toast(album.status === 'collection' ? `« ${album.title} » ajouté à ta collection !` : `« ${album.title} » déplacé dans la wishlist.`);
      openDetailView(album.id, false);
      renderMain();
    });

    // Delete
    detailRoot.querySelector('#detail-delete-btn')?.addEventListener('click', async () => {
      if (!confirm(`Retirer « ${album.title} » de ${inCollection ? 'ta collection' : 'ta wishlist'} ?`)) return;
      state.albums = state.albums.filter((a) => a.id !== album.id);
      await persist();
      toast(`« ${album.title} » supprimé.`);
      navigate(state.view);
    });

    // Editable genre inline
    const bindGenreEdit = () => {
      const btn = detailRoot.querySelector('#btn-edit-genre');
      if (!btn) return;
      btn.addEventListener('click', () => {
        const slot = detailRoot.querySelector('#genre-pill-slot');
        slot.innerHTML = `
          <form class="genre-inline-editor" id="genre-form">
            <input class="input" id="genre-input" value="${escapeHtml(album.genre || '')}" placeholder="Ex: Post-punk" />
            <button type="submit" class="btn btn-primary" style="padding:4px 10px;font-size:0.76rem;border-radius:999px;">OK</button>
          </form>
        `;
        const inp = slot.querySelector('#genre-input');
        inp.focus();
        inp.select();
        slot.querySelector('#genre-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          album.genre = inp.value.trim() || 'Autre';
          await persist();
          slot.innerHTML = `
            <button class="detail-pill detail-pill-genre" id="btn-edit-genre" title="Cliquer pour modifier le genre">
              ${escapeHtml(album.genre)}
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </button>
          `;
          bindGenreEdit();
          toast(`Genre mis à jour : ${album.genre}`);
        });
      });
    };
    bindGenreEdit();

    // Discreet personal note (button when empty, compact quote when saved, editor on demand)
    const noteSection = detailRoot.querySelector('#note-section');
    const noteTriggerSlot = detailRoot.querySelector('#note-trigger-slot');

    function renderNoteTrigger() {
      const current = (album.comment || '').trim();
      noteTriggerSlot.innerHTML = current
        ? ''
        : `
          <button class="btn-note-trigger" id="btn-open-note">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            Ajouter une note
          </button>
        `;
      noteTriggerSlot.querySelector('#btn-open-note')?.addEventListener('click', () => renderNoteEditor());
    }

    function renderNoteDisplay() {
      const current = (album.comment || '').trim();
      renderNoteTrigger();
      if (!current) {
        noteSection.innerHTML = '';
        return;
      }
      noteSection.innerHTML = `
        <div class="detail-card" style="padding:18px 22px;">
          <div class="note-display">
            <div style="min-width:0;flex:1;">
              <h3 style="margin-bottom:10px;">Note personnelle</h3>
              <p class="note-quote">${escapeHtml(current)}</p>
            </div>
            <button type="button" class="note-edit-btn" id="btn-edit-note">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
              Modifier
            </button>
          </div>
        </div>
      `;
      noteSection.querySelector('#btn-edit-note')?.addEventListener('click', () => renderNoteEditor());
    }

    function renderNoteEditor() {
      const current = album.comment || '';
      const existed = current.trim().length > 0;
      noteTriggerSlot.innerHTML = '';
      noteSection.innerHTML = `
        <div class="detail-card">
          <div class="detail-card-head">
            <h3>Note personnelle</h3>
          </div>
          <textarea
            class="comment-box"
            id="detail-comment"
            placeholder="Un souvenir, un morceau préféré, ce qui te fait vibrer dans cet album…"
          >${escapeHtml(current)}</textarea>
          <div class="note-editor-actions">
            ${existed ? `<button type="button" class="btn btn-danger" id="btn-delete-note" style="padding:6px 12px;font-size:0.8rem;">Supprimer</button>` : '<span></span>'}
            <div class="note-editor-right">
              <button type="button" class="btn btn-ghost" id="btn-cancel-note" style="padding:6px 12px;font-size:0.8rem;">Annuler</button>
              <button type="button" class="btn btn-primary" id="btn-save-note" style="padding:6px 14px;font-size:0.8rem;">Enregistrer</button>
            </div>
          </div>
        </div>
      `;
      const textarea = noteSection.querySelector('#detail-comment');
      textarea.focus();
      textarea.setSelectionRange(textarea.value.length, textarea.value.length);

      const saveNote = async () => {
        album.comment = textarea.value.trim();
        await persist();
        renderNoteDisplay();
        toast(album.comment ? 'Note enregistrée !' : 'Note supprimée.');
      };

      noteSection.querySelector('#btn-save-note')?.addEventListener('click', saveNote);
      noteSection.querySelector('#btn-cancel-note')?.addEventListener('click', renderNoteDisplay);
      noteSection.querySelector('#btn-delete-note')?.addEventListener('click', async () => {
        album.comment = '';
        await persist();
        renderNoteDisplay();
        toast('Note supprimée.');
      });
      textarea.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          saveNote();
        }
      });
      noteSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    renderNoteDisplay();
  }

  function closeDetailView(updateHash = false) {
    closeCoverInspector();
    if (!state.activeAlbumId && detailRoot.classList.contains('hidden')) return;
    state.activeAlbumId = null;
    detailRoot.classList.add('hidden');
    detailRoot.innerHTML = '';
    document.body.style.overflow = '';
    if (updateHash) navigate(state.view);
  }

  // ---------- Fullscreen Interactive Sleeve Tilt Inspector ----------
  function openCoverInspector(album) {
    inspectorRoot.className = 'inspector-view';
    inspectorRoot.innerHTML = `
      <button type="button" class="btn btn-icon detail-back inspector-close" id="inspector-close-btn" aria-label="Fermer l’inspecteur">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
      <div class="inspector-stage">
        <div class="sleeve">
          <img src="${escapeHtml(album.coverUrl)}" alt="Pochette de ${escapeHtml(album.title)}" />
          <div class="sleeve-spine" aria-hidden="true"></div>
          <div class="sleeve-sheen" aria-hidden="true"></div>
          <div class="sleeve-gloss" aria-hidden="true"></div>
        </div>
      </div>
      <div class="inspector-meta">
        <h3>${escapeHtml(album.title)}</h3>
        <p>${escapeHtml(album.artist)}${album.year ? ` · ${album.year}` : ''}</p>
        <div class="inspector-tip">Glisse ton doigt ou la souris sur la pochette pour l’incliner</div>
      </div>
    `;

    const sleeve = inspectorRoot.querySelector('.sleeve');
    if (sleeve) {
      window.SleeveTilt.bindSleeve(sleeve, { allowTouch: true, maxRot: 14, liftPx: -4, scale: 1.03 });
    }
    inspectorRoot.querySelector('#inspector-close-btn')?.addEventListener('click', closeCoverInspector);
  }

  function closeCoverInspector() {
    if (!inspectorRoot || inspectorRoot.classList.contains('hidden')) return;
    inspectorRoot.classList.add('hidden');
    inspectorRoot.innerHTML = '';
  }

  // ---------- Modal Helpers ----------
  let modalCleanup = null;

  function closeModal() {
    if (typeof modalCleanup === 'function') {
      modalCleanup();
      modalCleanup = null;
    }
    modalRoot.classList.add('hidden');
    modalRoot.innerHTML = '';
  }

  function showModal(html) {
    modalRoot.className = 'modal-backdrop';
    modalRoot.innerHTML = html;
    modalRoot.querySelectorAll('[data-close-modal]').forEach((btn) => btn.addEventListener('click', closeModal));
  }

  // ---------- Add Album Search Modal ----------
  function openAddModal(defaultStatus = 'collection') {
    let targetStatus = defaultStatus === 'wishlist' ? 'wishlist' : 'collection';
    let lastResults = [];

    showModal(`
      <div class="modal" role="dialog" aria-modal="true" aria-label="Ajouter un vinyle">
        <div class="modal-header">
          <h2>Ajouter un vinyle</h2>
          <button class="btn btn-icon btn-ghost" data-close-modal aria-label="Fermer">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <div class="modal-body">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
            <span style="font-size:0.82rem;color:var(--text-secondary);">Ajouter dans :</span>
            <div class="status-toggle">
              <button type="button" data-status="collection" class="${targetStatus === 'collection' ? 'is-active' : ''}">Collection</button>
              <button type="button" data-status="wishlist" class="${targetStatus === 'wishlist' ? 'is-active' : ''}">Wishlist</button>
            </div>
          </div>

          <form class="add-search-row" id="api-search-form">
            <input class="input" id="api-search-input" type="search" placeholder="Ex : OK Computer, Daft Punk, Kendrick…" autocomplete="off" />
            <button type="submit" class="btn btn-primary" id="api-search-submit">Chercher</button>
          </form>

          <div class="search-results" id="api-search-results">
            <div class="search-hint">Tape le nom d’un album ou d’un artiste pour le retrouver instantanément.</div>
          </div>
        </div>
      </div>
    `);

    const input = modalRoot.querySelector('#api-search-input');
    const resultsEl = modalRoot.querySelector('#api-search-results');
    const submitBtn = modalRoot.querySelector('#api-search-submit');
    input.focus();

    modalRoot.querySelectorAll('.status-toggle button').forEach((btn) => {
      btn.addEventListener('click', () => {
        targetStatus = btn.dataset.status;
        modalRoot.querySelectorAll('.status-toggle button').forEach((b) => b.classList.toggle('is-active', b === btn));
      });
    });

    function alreadyAdded(item) {
      return state.albums.some(
        (a) =>
          (item.source === 'deezer' && String(a.deezerId) === item.externalId) ||
          (a.title.toLowerCase() === item.title.toLowerCase() && a.artist.toLowerCase() === item.artist.toLowerCase())
      );
    }

    function renderResults(items) {
      if (!items.length) {
        resultsEl.innerHTML = `<div class="search-hint">Aucun album trouvé. Essaie juste le titre ou le nom de l’artiste.</div>`;
        return;
      }
      resultsEl.innerHTML = items
        .map((item, idx) => {
          const exists = alreadyAdded(item);
          return `
            <div class="search-result-item">
              <img class="search-result-cover" src="${escapeHtml(item.coverThumb || item.coverUrl)}" alt="" loading="lazy" />
              <div class="search-result-info">
                <div class="search-result-title">${escapeHtml(item.title)}</div>
                <div class="search-result-sub">${escapeHtml(item.artist)}${item.year ? ` · ${item.year}` : ''}${item.trackCount ? ` · ${item.trackCount} titres` : ''}</div>
              </div>
              ${
                exists
                  ? `<span class="search-badge-exists">Déjà ajouté</span>`
                  : `<button type="button" class="btn btn-primary" data-pick-idx="${idx}" style="padding:7px 12px;font-size:0.8rem;">+ Ajouter</button>`
              }
            </div>
          `;
        })
        .join('');

      resultsEl.querySelectorAll('[data-pick-idx]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const candidate = lastResults[Number(btn.dataset.pickIdx)];
          if (!candidate) return;
          btn.disabled = true;
          btn.textContent = 'Ajout…';
          try {
            const full = await window.AlbumAPI.fetchFullAlbum(candidate);
            const record = {
              ...full,
              status: targetStatus,
              comment: '',
              addedAt: new Date().toISOString(),
            };
            if (targetStatus === 'wishlist') {
              ensureWishOrder('wishlist');
              record.wishOrder = -1;
              state.albums.unshift(record);
              state.albums
                .filter((a) => a.status === 'wishlist')
                .sort((a, b) => (a.wishOrder ?? 0) - (b.wishOrder ?? 0))
                .forEach((a, i) => {
                  a.wishOrder = i;
                });
            } else {
              state.albums.unshift(record);
            }
            await persist();
            toast(`« ${record.title} » ajouté ${targetStatus === 'collection' ? 'à ta collection' : 'à ta wishlist'} !`);
            renderResults(lastResults);
            if (state.view === targetStatus || state.view === 'stats') renderMain();
          } catch {
            btn.disabled = false;
            btn.textContent = '+ Ajouter';
            toast('Impossible de récupérer les détails de cet album.');
          }
        });
      });
    }

    let debounceTimer = null;
    async function runSearch(query) {
      const q = query.trim();
      if (q.length < 2) return;
      submitBtn.disabled = true;
      resultsEl.innerHTML = `<div class="search-hint">Recherche en cours…</div>`;
      try {
        lastResults = await window.AlbumAPI.searchAlbums(q);
        renderResults(lastResults);
      } catch {
        resultsEl.innerHTML = `<div class="search-hint">Erreur réseau pendant la recherche. Vérifie ta connexion internet.</div>`;
      } finally {
        submitBtn.disabled = false;
      }
    }

    input.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (input.value.trim().length >= 3) runSearch(input.value);
      }, 450);
    });

    modalRoot.querySelector('#api-search-form').addEventListener('submit', (e) => {
      e.preventDefault();
      clearTimeout(debounceTimer);
      runSearch(input.value);
    });
  }

  // ---------- Random Time-of-Day Picker with Crate-Digging Animation ----------
  function openRandomPicker() {
    const pool = state.albums.filter((a) => a.status === 'collection');
    if (pool.length === 0) return;

    const phrase = getTimeOfDayPhrase();
    let timer = null;

    showModal(`
      <div class="modal modal-picker" role="dialog" aria-modal="true" aria-label="Tirage aléatoire">
        <div class="modal-header">
          <h2>Sélection ${phrase}</h2>
          <button class="btn btn-icon btn-ghost" data-close-modal aria-label="Fermer">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <div class="modal-body">
          <div class="picker-stage">
            <div class="picker-label" id="picker-status">On fouille dans le bac…</div>
            <div class="picker-cover-frame is-spinning" id="picker-frame">
              <img id="picker-img" src="${escapeHtml(pool[0].coverUrl)}" alt="" />
            </div>
            <div>
              <h3 class="picker-result-title" id="picker-title">${escapeHtml(pool[0].title)}</h3>
              <p class="picker-result-artist" id="picker-artist">${escapeHtml(pool[0].artist)}</p>
            </div>
            <div class="picker-actions" id="picker-actions" style="opacity:0;pointer-events:none;transition:opacity 0.25s ease;">
              <button class="btn" id="picker-retry">Relancer</button>
              <button class="btn btn-primary" id="picker-open">Ouvrir ce vinyle</button>
            </div>
          </div>
        </div>
      </div>
    `);

    const frame = modalRoot.querySelector('#picker-frame');
    const img = modalRoot.querySelector('#picker-img');
    const titleEl = modalRoot.querySelector('#picker-title');
    const artistEl = modalRoot.querySelector('#picker-artist');
    const statusEl = modalRoot.querySelector('#picker-status');
    const actionsEl = modalRoot.querySelector('#picker-actions');
    let chosen = null;

    function runRoulette() {
      clearTimeout(timer);
      actionsEl.style.opacity = '0';
      actionsEl.style.pointerEvents = 'none';
      frame.classList.remove('is-winner');
      frame.classList.add('is-spinning');
      statusEl.textContent = 'On fouille dans le bac…';

      const winner = pool[Math.floor(Math.random() * pool.length)];
      const steps = pool.length > 1 ? 16 : 4;
      let i = 0;

      function tick() {
        const isLast = i >= steps;
        const shown = isLast ? winner : pool[(i + Math.floor(Math.random() * pool.length)) % pool.length];
        img.src = shown.coverUrl;
        titleEl.textContent = shown.title;
        artistEl.textContent = shown.artist;

        if (isLast) {
          chosen = winner;
          frame.classList.remove('is-spinning');
          frame.classList.add('is-winner');
          statusEl.textContent = `Ton vinyle pour ${phrase} :`;
          actionsEl.style.opacity = '1';
          actionsEl.style.pointerEvents = 'auto';
          return;
        }
        i += 1;
        // Progressive slowdown like a crate flip / roulette wheel
        const delay = 55 + Math.pow(i / steps, 2.2) * 260;
        timer = setTimeout(tick, delay);
      }

      tick();
    }

    modalCleanup = () => clearTimeout(timer);
    modalRoot.querySelector('#picker-retry').addEventListener('click', runRoulette);
    modalRoot.querySelector('#picker-open').addEventListener('click', () => {
      if (!chosen) return;
      closeModal();
      openDetailView(chosen.id);
    });

    runRoulette();
  }

  // ---------- Settings & Free JSON Cloud Sync Modal ----------
  function openSettingsModal() {
    const cfg = window.VinylStorage.loadSyncConfig();
    const lastLabel = cfg.lastSync
      ? `Dernière synchro : ${new Date(cfg.lastSync).toLocaleString('fr-FR')}`
      : 'Pas encore synchronisé.';

    showModal(`
      <div class="modal" role="dialog" aria-modal="true" aria-label="Apparence, performance et sauvegarde">
        <div class="modal-header">
          <h2>Apparence & Synchro</h2>
          <button class="btn btn-icon btn-ghost" data-close-modal aria-label="Fermer">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <div class="modal-body">
          <!-- Background Theme Picker -->
          <div class="settings-section">
            <h3>Arrière-plan</h3>
            <p>Choisis l’ambiance du site (studio ou autre). C’est retenu automatiquement sur ce navigateur.</p>
            <div class="bg-picker-grid" id="bg-picker-grid">
              ${BACKGROUNDS.map(
                (bg) => `
                  <button type="button" class="bg-swatch ${state.prefs.background === bg.id ? 'is-active' : ''}" data-bg-choice="${bg.id}">
                    <span class="bg-swatch-preview" data-preview="${bg.id}" aria-hidden="true"></span>
                    <span>${escapeHtml(bg.label)}</span>
                  </button>
                `
              ).join('')}
            </div>
          </div>

          <!-- Mobile / Performance Mode -->
          <div class="settings-section">
            <h3>Mode performance</h3>
            <p>Allège les flous, le grain et le tilt 3D de la grille pour un scroll fluide. En mode <strong>Auto</strong>, ça s’active tout seul sur téléphone.</p>
            <div class="perf-toggle-group" id="perf-toggle-group">
              <button type="button" class="perf-toggle-btn ${state.prefs.perfMode === 'auto' ? 'is-active' : ''}" data-perf-choice="auto">Auto</button>
              <button type="button" class="perf-toggle-btn ${state.prefs.perfMode === 'on' ? 'is-active' : ''}" data-perf-choice="on">Léger</button>
              <button type="button" class="perf-toggle-btn ${state.prefs.perfMode === 'off' ? 'is-active' : ''}" data-perf-choice="off">Complet</button>
            </div>
          </div>

          <!-- Local JSON Backup -->
          <div class="settings-section">
            <h3>Sauvegarde fichier JSON (local)</h3>
            <p>Tes vinyles sont sauvegardés automatiquement sur cet appareil. Tu peux exporter ou importer le fichier JSON pour le transférer facilement.</p>
            <div class="settings-row">
              <button type="button" class="btn" id="btn-export-json">Exporter JSON</button>
              <label class="btn" style="cursor:pointer;">
                Importer JSON
                <input type="file" id="input-import-json" accept="application/json" class="hidden" />
              </label>
            </div>
          </div>

          <!-- Optional Free Cloud JSON Sync via GitHub Gist -->
          <div class="settings-section">
            <h3>Synchro PC ↔ Téléphone gratuite (GitHub Gist)</h3>
            <p>Héberge gratuitement ton petit fichier JSON sur un <strong>Gist privé GitHub</strong>. Crée un token GitHub (droit <code>gist</code>), colle-le ici sur PC et sur tél, et les deux partagent exactement la même collection !</p>
            <div class="field-group">
              <label for="sync-token">Token GitHub (scope gist)</label>
              <input class="input" id="sync-token" type="password" placeholder="ghp_..." value="${escapeHtml(cfg.token || '')}" />
            </div>
            <div class="field-group">
              <label for="sync-gist-id">ID du Gist (laisse vide pour le créer automatiquement)</label>
              <input class="input" id="sync-gist-id" type="text" placeholder="ex: a1b2c3d4e5f6..." value="${escapeHtml(cfg.gistId || '')}" />
            </div>
            <label style="display:flex;align-items:center;gap:8px;font-size:0.84rem;color:var(--text-secondary);cursor:pointer;">
              <input type="checkbox" id="sync-auto" ${cfg.autoSync ? 'checked' : ''} />
              Envoyer automatiquement vers le cloud à chaque modification
            </label>
            <div class="settings-row">
              <button type="button" class="btn btn-primary" id="btn-gist-push">Envoyer (Push)</button>
              <button type="button" class="btn" id="btn-gist-pull">Récupérer (Pull)</button>
            </div>
            <div class="sync-status" id="sync-status">${escapeHtml(lastLabel)}</div>
          </div>

          <!-- Reset Seed -->
          <div class="settings-section">
            <h3>Zone de réinitialisation</h3>
            <p>Remet la collection aux 5 albums de départ (Absolution, Clancy, Romance, Royal Blood, Swimming).</p>
            <div>
              <button type="button" class="btn btn-danger" id="btn-reset-seed">Réinitialiser</button>
            </div>
          </div>
        </div>
      </div>
    `);

    const statusEl = modalRoot.querySelector('#sync-status');
    const setStatus = (msg, cls = '') => {
      statusEl.textContent = msg;
      statusEl.className = `sync-status ${cls}`;
    };

    const readFormCfg = () => ({
      token: modalRoot.querySelector('#sync-token').value.trim(),
      gistId: modalRoot.querySelector('#sync-gist-id').value.trim(),
      autoSync: modalRoot.querySelector('#sync-auto').checked,
      lastSync: window.VinylStorage.loadSyncConfig().lastSync || null,
    });

    modalRoot.querySelectorAll('[data-bg-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bgId = btn.dataset.bgChoice;
        state.prefs.background = bgId;
        savePrefs();
        applyBackground(bgId);
        modalRoot.querySelectorAll('[data-bg-choice]').forEach((b) => b.classList.toggle('is-active', b === btn));
      });
    });

    modalRoot.querySelectorAll('[data-perf-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.perfChoice;
        state.prefs.perfMode = mode;
        savePrefs();
        applyPerfMode(mode);
        modalRoot.querySelectorAll('[data-perf-choice]').forEach((b) => b.classList.toggle('is-active', b === btn));
        toast(mode === 'on' ? 'Mode léger activé.' : mode === 'off' ? 'Effets complets activés.' : 'Mode performance auto.');
      });
    });

    modalRoot.querySelector('#sync-auto').addEventListener('change', () => {
      window.VinylStorage.saveSyncConfig(readFormCfg());
    });

    modalRoot.querySelector('#btn-export-json').addEventListener('click', () => {
      window.VinylStorage.exportJsonFile(state.albums);
      toast('Fichier JSON exporté !');
    });

    modalRoot.querySelector('#input-import-json').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        state.albums = window.VinylStorage.parseImportedJson(text);
        await persist(false);
        renderMain();
        toast(`${state.albums.length} vinyles importés !`);
        closeModal();
      } catch (err) {
        setStatus(err.message, 'is-err');
      }
    });

    modalRoot.querySelector('#btn-gist-push').addEventListener('click', async () => {
      const formCfg = readFormCfg();
      window.VinylStorage.saveSyncConfig(formCfg);
      setStatus('Envoi en cours…');
      try {
        const updated = await window.VinylStorage.pushToGist(state.albums, formCfg);
        modalRoot.querySelector('#sync-gist-id').value = updated.gistId;
        setStatus(`Envoyé ! Gist ID : ${updated.gistId}`, 'is-ok');
        toast('Collection sauvegardée sur GitHub Gist !');
      } catch (err) {
        setStatus(err.message, 'is-err');
      }
    });

    modalRoot.querySelector('#btn-gist-pull').addEventListener('click', async () => {
      const formCfg = readFormCfg();
      window.VinylStorage.saveSyncConfig(formCfg);
      setStatus('Récupération en cours…');
      try {
        const { albums } = await window.VinylStorage.pullFromGist(formCfg);
        state.albums = albums;
        renderMain();
        setStatus(`Synchro réussie (${albums.length} albums récupérés).`, 'is-ok');
        toast('Collection mise à jour depuis le cloud !');
      } catch (err) {
        setStatus(err.message, 'is-err');
      }
    });

    modalRoot.querySelector('#btn-reset-seed').addEventListener('click', () => {
      if (!confirm('Réinitialiser la collection avec les 5 albums de départ ?')) return;
      state.albums = window.VinylStorage.resetToSeed();
      renderMain();
      closeModal();
      toast('Collection réinitialisée avec les 5 albums.');
    });
  }

  // ---------- Global Events ----------
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.nav));
  });
  document.getElementById('btn-open-add').addEventListener('click', () => {
    openAddModal(state.view === 'wishlist' ? 'wishlist' : 'collection');
  });
  document.getElementById('btn-open-settings').addEventListener('click', openSettingsModal);
  modalRoot.addEventListener('click', (e) => {
    if (e.target === modalRoot) closeModal();
  });
  inspectorRoot.addEventListener('click', (e) => {
    if (e.target === inspectorRoot) closeCoverInspector();
  });

  window.addEventListener('hashchange', syncFromHash);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!inspectorRoot.classList.contains('hidden')) closeCoverInspector();
      else if (!modalRoot.classList.contains('hidden')) closeModal();
      else if (state.activeAlbumId) navigate(state.view);
    }
  });

  // Boot
  syncFromHash();
})();
