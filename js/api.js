/* ==========================================================================
   Vinyl Studio — Live Album Search & Details (Deezer JSONP + iTunes fallback)
   ========================================================================== */

window.AlbumAPI = (() => {
  let jsonpCounter = 0;

  function jsonp(url, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      const cbName = `__vinylJsonp_${Date.now()}_${++jsonpCounter}`;
      const script = document.createElement('script');
      const sep = url.includes('?') ? '&' : '?';
      let done = false;

      const cleanup = () => {
        if (script.parentNode) script.parentNode.removeChild(script);
        try { delete window[cbName]; } catch { window[cbName] = undefined; }
      };

      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        cleanup();
        reject(new Error('Délai dépassé'));
      }, timeoutMs);

      window[cbName] = (data) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        cleanup();
        resolve(data);
      };

      script.onerror = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        cleanup();
        reject(new Error('Erreur réseau'));
      };

      script.src = `${url}${sep}output=jsonp&callback=${cbName}`;
      document.head.appendChild(script);
    });
  }

  function cleanGenre(raw) {
    if (!raw) return 'Autre';
    const map = {
      'rap/hip hop': 'Hip-Hop',
      'hip-hop/rap': 'Hip-Hop',
      'alternative': 'Alternatif',
      'rock': 'Rock',
      'indie rock': 'Rock indé',
      'metal': 'Metal',
      'electro': 'Électro',
      'electronic': 'Électro',
      'dance': 'Électro',
      'pop': 'Pop',
      'r&b': 'R&B',
      'soul & funk': 'Soul / Funk',
      'jazz': 'Jazz',
      'classical': 'Classique',
      'chanson française': 'Chanson française',
      'french pop': 'Pop française',
      'reggae': 'Reggae',
      'folk': 'Folk',
      'films/games': 'Bandes originales',
    };
    const key = raw.trim().toLowerCase();
    return map[key] || raw.trim();
  }

  function normalizeArtistName(name) {
    if (!name) return 'Artiste inconnu';
    if (name.toLowerCase() === 'twenty one pilots') return 'Twenty One Pilots';
    return name;
  }

  // Filter out singles/compilations/weird editions cleanly while keeping standard studio albums
  function scoreResult(item, query) {
    const q = query.toLowerCase().trim();
    const title = (item.title || '').toLowerCase();
    const artist = (item.artist || '').toLowerCase();
    let score = 0;

    if (item.recordType === 'album') score += 30;
    if (item.recordType === 'single') score -= 45;
    if (item.recordType === 'ep') score -= 25;
    if (item.trackCount >= 8) score += 16;
    if (item.trackCount <= 2) score -= 40;

    if (title === q) score += 40;
    if (q.includes(title) && title.length > 2) score += 18;
    if (`${artist} ${title}`.includes(q) || `${title} ${artist}`.includes(q)) score += 15;

    for (const noise of ['deluxe', 'anniversary', 'live at', 'instrumental', 'remaster', 'karaoke', 'tribute', 'commentary', 'edition', 'sped up', 'slowed']) {
      if (title.includes(noise)) score -= 22;
    }

    return score;
  }

  async function searchDeezer(query) {
    const data = await jsonp(`https://api.deezer.com/search/album?q=${encodeURIComponent(query)}&limit=24`);
    const raw = (data && Array.isArray(data.data)) ? data.data : [];

    const mapped = raw.map((a) => ({
      source: 'deezer',
      externalId: String(a.id),
      title: a.title || '',
      artist: normalizeArtistName(a.artist?.name || ''),
      coverUrl: a.cover_big || a.cover_medium || a.cover || '',
      coverThumb: a.cover_medium || a.cover_big || '',
      recordType: a.record_type || 'album',
      trackCount: a.nb_tracks || 0,
      year: null,
    }));

    return mapped
      .filter((item) => item.recordType !== 'single' && item.trackCount !== 1)
      .sort((a, b) => scoreResult(b, query) - scoreResult(a, query))
      .slice(0, 12);
  }

  async function searchItunes(query) {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=album&limit=20&country=FR`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('iTunes indisponible');
    const data = await res.json();
    const raw = Array.isArray(data.results) ? data.results : [];

    return raw
      .map((a) => {
        const title = a.collectionName || '';
        const releaseDate = (a.releaseDate || '').slice(0, 10);
        const year = releaseDate.length >= 4 ? Number(releaseDate.slice(0, 4)) : null;
        return {
          source: 'itunes',
          externalId: String(a.collectionId),
          title,
          artist: normalizeArtistName(a.artistName || ''),
          coverUrl: (a.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
          coverThumb: (a.artworkUrl100 || '').replace('100x100bb', '200x200bb'),
          recordType: title.toLowerCase().includes('- single') ? 'single' : 'album',
          trackCount: a.trackCount || 0,
          year,
          releaseDate,
          genre: cleanGenre(a.primaryGenreName),
        };
      })
      .filter((item) => item.recordType !== 'single' && item.trackCount > 1)
      .sort((a, b) => scoreResult(b, query) - scoreResult(a, query))
      .slice(0, 12);
  }

  async function searchAlbums(query) {
    const clean = query.trim();
    if (!clean) return [];
    try {
      const results = await searchDeezer(clean);
      if (results.length > 0) return results;
    } catch {
      // Fallback to iTunes silently
    }
    return searchItunes(clean);
  }

  async function fetchFullAlbum(candidate) {
    if (candidate.source === 'deezer') {
      const d = await jsonp(`https://api.deezer.com/album/${candidate.externalId}`);
      const tracks = (d.tracks?.data || []).map((t, idx) => ({
        number: idx + 1,
        title: t.title || '',
        durationSec: t.duration || 0,
      }));
      const releaseDate = d.release_date || '';
      const year = releaseDate.length >= 4 ? Number(releaseDate.slice(0, 4)) : null;
      const rawGenre = d.genres?.data?.[0]?.name || '';
      const cover = d.cover_big || candidate.coverUrl || '';

      return {
        id: `dz-${d.id}`,
        deezerId: d.id,
        title: d.title || candidate.title,
        artist: normalizeArtistName(d.artist?.name || candidate.artist),
        releaseDate,
        year,
        genre: cleanGenre(rawGenre),
        rawGenre,
        label: d.label || '',
        durationSec: d.duration || tracks.reduce((sum, t) => sum + (t.durationSec || 0), 0),
        coverUrl: cover,
        remoteCoverUrl: d.cover_xl || cover,
        trackCount: tracks.length || d.nb_tracks || 0,
        tracks,
      };
    }

    // iTunes fallback lookup
    const res = await fetch(`https://itunes.apple.com/lookup?id=${candidate.externalId}&entity=song&country=FR`);
    const data = await res.json();
    const tracks = (data.results || [])
      .filter((r) => r.wrapperType === 'track' && r.kind === 'song')
      .map((t, idx) => ({
        number: t.trackNumber || idx + 1,
        title: t.trackName || '',
        durationSec: Math.round((t.trackTimeMillis || 0) / 1000),
      }))
      .sort((a, b) => a.number - b.number);

    return {
      id: `it-${candidate.externalId}`,
      itunesId: Number(candidate.externalId),
      title: candidate.title,
      artist: candidate.artist,
      releaseDate: candidate.releaseDate || '',
      year: candidate.year || null,
      genre: candidate.genre || 'Autre',
      rawGenre: candidate.genre || '',
      label: '',
      durationSec: tracks.reduce((sum, t) => sum + (t.durationSec || 0), 0),
      coverUrl: candidate.coverUrl,
      remoteCoverUrl: candidate.coverUrl,
      trackCount: tracks.length || candidate.trackCount || 0,
      tracks,
    };
  }

  return { searchAlbums, fetchFullAlbum };
})();
