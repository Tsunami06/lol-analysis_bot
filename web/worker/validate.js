export function validateSnapshot(snapshot) {
  const int = x => Number.isSafeInteger(x) && x >= 0;
  if (!/^[a-z0-9-]{1,32}$/.test(snapshot?.shard ?? '') ||
      typeof snapshot.shard !== 'string' || !Array.isArray(snapshot.players) ||
      !snapshot.players.length || snapshot.players.length > 50) return false;
  const seen = new Set();
  return snapshot.players.every(p => {
    if (typeof p?.summoner !== 'string' || !/^[^#]{1,40}#[^#]{1,20}$/.test(p.summoner) ||
        typeof p.nickname !== 'string' || !p.nickname || p.nickname.length > 60 ||
        !['ok', 'partial', 'error'].includes(p.status) || !int(p.skipped) ||
        !Array.isArray(p.matches) || p.matches.length > 100 ||
        (p.status === 'error' && p.matches.length) || seen.has(p.summoner.toLowerCase())) return false;
    seen.add(p.summoner.toLowerCase());
    return p.matches.every(m => m && typeof m.id === 'string' && /^[1-9][0-9]{0,15}$/.test(m.id) &&
      typeof m.win === 'boolean' && m.startedAt > 0 && m.startedAt <= 8.64e15 && m.queue > 0 &&
      ['startedAt', 'duration', 'queue', 'champion', 'kills', 'deaths', 'assists'].every(key => int(m[key])));
  });
}

