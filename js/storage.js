/* ==========================================================================
   Vinyl Studio — Storage (localStorage + JSON Export/Import + Optional Gist Sync)
   ========================================================================== */

window.VinylStorage = (() => {
  const DATA_KEY = 'vinyl_studio_albums_v1';
  const SYNC_KEY = 'vinyl_studio_sync_v1';
  const GIST_FILENAME = 'ma-collection-vinyles.json';

  function cloneSeed() {
    return JSON.parse(JSON.stringify(window.SEED_ALBUMS || []));
  }

  function loadAlbums() {
    try {
      const raw = localStorage.getItem(DATA_KEY);
      if (!raw) {
        const seeded = cloneSeed();
        saveAlbums(seeded);
        return seeded;
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : cloneSeed();
    } catch {
      return cloneSeed();
    }
  }

  function saveAlbums(albums) {
    try {
      localStorage.setItem(DATA_KEY, JSON.stringify(albums));
    } catch (err) {
      console.error('Impossible de sauvegarder en local :', err);
    }
  }

  function resetToSeed() {
    const seeded = cloneSeed();
    saveAlbums(seeded);
    return seeded;
  }

  function exportJsonFile(albums) {
    const payload = {
      app: 'Vinyle Studio',
      version: 1,
      exportedAt: new Date().toISOString(),
      albums,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = GIST_FILENAME;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function parseImportedJson(text) {
    const parsed = JSON.parse(text);
    const list = Array.isArray(parsed) ? parsed : parsed?.albums;
    if (!Array.isArray(list)) {
      throw new Error('Format JSON invalide (liste d’albums introuvable).');
    }
    return list;
  }

  // Optional Free Cloud JSON Sync via a private GitHub Gist
  function loadSyncConfig() {
    try {
      const raw = localStorage.getItem(SYNC_KEY);
      return raw ? JSON.parse(raw) : { gistId: '', token: '', autoSync: false, lastSync: null };
    } catch {
      return { gistId: '', token: '', autoSync: false, lastSync: null };
    }
  }

  function saveSyncConfig(cfg) {
    localStorage.setItem(SYNC_KEY, JSON.stringify(cfg));
  }

  async function pushToGist(albums, cfg = loadSyncConfig()) {
    const token = (cfg.token || '').trim();
    if (!token) throw new Error('Token GitHub manquant.');

    const payload = JSON.stringify(
      {
        app: 'Vinyle Studio',
        version: 1,
        updatedAt: new Date().toISOString(),
        albums,
      },
      null,
      2
    );

    const hasGist = Boolean((cfg.gistId || '').trim());
    const url = hasGist
      ? `https://api.github.com/gists/${cfg.gistId.trim()}`
      : 'https://api.github.com/gists';

    const res = await fetch(url, {
      method: hasGist ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        description: 'Vinyle Studio — Sauvegarde cloud JSON',
        public: false,
        files: {
          [GIST_FILENAME]: { content: payload },
        },
      }),
    });

    if (!res.ok) {
      throw new Error(`Erreur GitHub (${res.status}). Vérifie ton token et ton Gist ID.`);
    }

    const data = await res.json();
    const updatedCfg = {
      ...cfg,
      gistId: data.id,
      lastSync: new Date().toISOString(),
    };
    saveSyncConfig(updatedCfg);
    return updatedCfg;
  }

  async function pullFromGist(cfg = loadSyncConfig()) {
    const gistId = (cfg.gistId || '').trim();
    if (!gistId) throw new Error('Gist ID manquant.');

    const headers = { Accept: 'application/vnd.github+json' };
    if ((cfg.token || '').trim()) {
      headers.Authorization = `Bearer ${cfg.token.trim()}`;
    }

    const res = await fetch(`https://api.github.com/gists/${gistId}`, { headers });
    if (!res.ok) {
      throw new Error(`Erreur GitHub (${res.status}). Impossible de lire le Gist.`);
    }

    const data = await res.json();
    const file = data.files?.[GIST_FILENAME] || Object.values(data.files || {})[0];
    if (!file || !file.content) {
      throw new Error('Fichier JSON introuvable dans ce Gist.');
    }

    const albums = parseImportedJson(file.content);
    saveAlbums(albums);
    const updatedCfg = { ...cfg, lastSync: new Date().toISOString() };
    saveSyncConfig(updatedCfg);
    return { albums, cfg: updatedCfg };
  }

  return {
    loadAlbums,
    saveAlbums,
    resetToSeed,
    exportJsonFile,
    parseImportedJson,
    loadSyncConfig,
    saveSyncConfig,
    pushToGist,
    pullFromGist,
  };
})();
