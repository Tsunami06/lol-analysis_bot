const { participants: demoParticipants, frames: demoFrames, events: demoEvents, ...demoMatch } = demoFixture;
const demoReplay = { participants: demoParticipants, frames: demoFrames, events: demoEvents };
const demoClips = replayClips(demoReplay);
const demoHeaders = { ...headers, 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' };

function demoResponse(req, env, { pathname, searchParams }) {
  const route = /^\/demo\/([A-Za-z0-9_-]{43})(\/.*)?$/.exec(pathname);
  const configuredKey = env.RIFT_DEMO_KEY ?? '';
  if (!route || !/^[A-Za-z0-9_-]{43}$/.test(configuredKey) ||
      !timingSafeEqual(Buffer.from(route[1]), Buffer.from(configuredKey))) {
    return json({ error: '演示链接无效' }, 404);
  }
  if (req.method !== 'GET') return json({ error: '演示仅支持查看' }, 405);

  const [, key, subpath = '/'] = route;
  const absent = searchParams.get('viewer') === 'absent';
  const base = '/demo/' + key;
  function sampleJson(body) {
    return Response.json(body, { headers: demoHeaders });
  }
  if (subpath === '/api/recent') return sampleJson({ scope: 'shared', matches: [demoMatch] });
  if (subpath === '/api/highlights') return sampleJson({
    startedAt: demoMatch.started_at,
    sample: true,
    matches: [{ ...demoMatch, clip: demoClips[0].id, reason: demoClips[0].reason }],
  });
  if (subpath === '/api/match') {
    const id = searchParams.get('id');
    if (id && id !== demoMatch.id) return json({ error: '未找到这场演示对局' }, 404);
    return sampleJson({
      ...demoMatch, replay: {
        ...demoReplay,
        participants: demoReplay.participants.map(p => ({ ...p, isViewer: !absent && p.id === 6 })),
        main: demoClips[0].id,
        clips: demoClips.toSorted((a, b) => a.anchor - b.anchor)
          .map(({ score, participantIds, ...clip }) => ({ ...clip, note: null })),
        canAnnotate: false,
      },
    });
  }
  if (subpath !== '/' && subpath !== '/match') return json({ error: '演示页面不存在' }, 404);

  const nav = new URLSearchParams();
  const clip = searchParams.get('clip');
  if (demoClips.some(item => item.id === clip)) nav.set('clip', clip);
  const selfView = nav.size ? '?' + nav : '';
  nav.set('viewer', 'absent');
  const awayView = '?' + nav.toString().replaceAll('&', '&amp;');
  const page = base + (subpath === '/match' ? subpath : '');
  const home = base + (absent ? '?viewer=absent' : '');
  const [template, mime] = assets[subpath];
  const body = template.replace(/<nav aria-label="主导航">[\s\S]*?<\/nav>/,
    '<nav aria-label="演示导航">' +
      '<a href="' + home + '">样本首页</a>' +
      '<a data-demo-view href="' + page + selfView + '"' + (absent ? '' : ' aria-current="true"') + '>参赛视角</a>' +
      '<a data-demo-view href="' + page + awayView + '"' + (absent ? ' aria-current="true"' : '') + '>队友视角</a>' +
    '</nav>',
  ).replace('href="/" aria-label="Rift Ledger 首页"', 'href="' + home + '" aria-label="演示首页"')
    .replace('id="open-history" href="/history"', 'id="open-history" href="' + home + '"');
  return new Response(body, { headers: { ...demoHeaders, 'Content-Type': mime + '; charset=utf-8' } });
}
