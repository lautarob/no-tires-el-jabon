// Canciones completas desde la API pública de Audius: no pide clave y permite CORS.
// Términos: https://audius.co/legal/api-terms y http://audius.org/open-music-license.pdf
// El audio queda solo en memoria, porque los términos no permiten guardarlo entre sesiones.
const API = 'https://api.audius.co/v1';
const APP = 'NoTiresElJabon';
const MIN_SECONDS = 45;
const MAX_SECONDS = 6 * 60; // más largo no entra cómodo en la memoria de un celular

const UNAVAILABLE = 'Audius no responde en este momento. Probá de nuevo o elegí una de estas.';

/** Temas CC BY incluidos en el juego: siempre hay algo para tocar si Audius se cae. */
export const LOCAL_TRACKS = [
  ['urbana-metronica', 'Urbana-Metronica (wooh-yeah mix)', 'spinningmerkaba', 'https://ccmixter.org/files/jlbrock44/33345'],
  ['toronto-is-my-beat', 'Toronto Is My Beat', 'Whitewolf', 'https://ccmixter.org/files/Whitewolf225/60181'],
  ['admiral-funk', 'Admiral funk', 'sparky', 'https://ccmixter.org/files/sparky/64447'],
].map(([file, title, artist, page]) => ({ id: `cc:${file}`, title, artist, cover: '', source: 'ccMixter, CC BY 3.0', page, audio: `music/${file}.mp3` }));

async function get(path, params) {
  const url = `${API}${path}?${new URLSearchParams({ ...params, app_name: APP })}`;
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
      if (res.ok) return (await res.json()).data || [];
    } catch {
      // Sin red o sin respuesta a tiempo: se reintenta igual que un error del servidor.
    }
    if (attempt) throw new Error(UNAVAILABLE);
    await new Promise((r) => setTimeout(r, 700));
  }
}

const https = (u) => (typeof u === 'string' && u.startsWith('https://') ? u : '');

// Se respetan las restricciones de cada artista: nada pago, privado ni borrado.
export const isPlayable = (t) =>
  Boolean(t.is_streamable && t.access?.stream && !t.is_stream_gated && !t.is_unlisted && !t.is_delete) &&
  !t.allowed_api_keys?.length &&
  t.duration >= MIN_SECONDS &&
  t.duration <= MAX_SECONDS;

const toTrack = (t) => ({
  id: `au:${t.id}`,
  title: String(t.title),
  artist: String(t.user?.name || ''),
  cover: https(t.artwork?.['150x150']),
  source: 'Audius',
  page: `https://audius.co${t.permalink}`,
  audio: `${API}/tracks/${encodeURIComponent(t.id)}/stream?app_name=${APP}`,
});

export async function searchTracks(query) {
  const data = query
    ? await get('/tracks/search', { query, limit: '50' })
    : await get('/tracks/trending', { time: 'month', limit: '60' });
  return data.filter(isPlayable).map(toTrack);
}

/** Baja la canción entera avisando el avance (0 a 1). Corta si la descarga se traba. */
export async function downloadTrack(track, onProgress = () => {}, signal) {
  const stall = new AbortController();
  const abort = () => stall.abort();
  signal?.addEventListener('abort', abort);
  let timer = setTimeout(abort, 20000);
  try {
    const res = await fetch(track.audio, { signal: stall.signal });
    if (!res.ok) throw new Error('No pude bajar esa canción. Probá con otra.');
    const total = Number(res.headers.get('content-length'));
    const chunks = [];
    let size = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      clearTimeout(timer);
      timer = setTimeout(abort, 20000);
      chunks.push(value);
      size += value.length;
      if (total) onProgress(Math.min(1, size / total));
    }
    return await new Blob(chunks).arrayBuffer();
  } catch (error) {
    if (stall.signal.aborted) throw new Error('La descarga se trabó. Probá de nuevo o con otra canción.');
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
