import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { replayClips } from './worker/replay.js';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(rootDir, 'public');
const demoFixture = JSON.parse(fs.readFileSync(path.join(rootDir, 'demo/match.json'), 'utf8'));
const { participants, frames, events, ...match } = demoFixture;
const clips = replayClips({ participants, frames, events });

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
};

function send(res, status, contentType, body) {
  res.writeHead(status, { 'Content-Type': contentType });
  res.end(body);
}

function sendFile(res, baseDir, relativePath) {
  const filePath = path.resolve(baseDir, relativePath);
  if (filePath !== baseDir && !filePath.startsWith(baseDir + path.sep)) {
    send(res, 404, 'text/plain; charset=utf-8', 'Not found');
    return;
  }
  const mime = mimeTypes[path.extname(filePath)];
  if (!mime || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    send(res, 404, 'text/plain; charset=utf-8', 'Not found');
    return;
  }
  send(res, 200, mime, fs.readFileSync(filePath));
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1:4173');
  const { pathname, searchParams } = url;
  if (pathname === '/') {
    res.writeHead(302, { Location: '/match?id=901121026061' });
    res.end();
    return;
  }
  if (pathname === '/home') {
    sendFile(res, publicDir, 'index.html');
    return;
  }
  if (pathname === '/match') {
    sendFile(res, publicDir, 'records.html');
    return;
  }
  if (pathname === '/api/recent') {
    send(res, 200, 'application/json; charset=utf-8', JSON.stringify({ scope: 'shared', matches: [match] }));
    return;
  }
  if (pathname === '/api/highlights') {
    send(res, 200, 'application/json; charset=utf-8', JSON.stringify({
      startedAt: match.started_at,
      sample: true,
      matches: [{ ...match, clip: clips[0].id, reason: clips[0].reason }],
    }));
    return;
  }
  if (pathname === '/api/match') {
    const absent = searchParams.get('viewer') === 'absent';
    const body = {
      ...match,
      replay: {
        participants: participants.map(p => ({ ...p, isViewer: !absent && p.id === 6 })),
        frames,
        events,
        main: clips[0].id,
        clips: clips.toSorted((a, b) => a.anchor - b.anchor)
          .map(({ score, participantIds, ...clip }) => ({ ...clip, note: null })),
        canAnnotate: false,
      },
    };
    send(res, 200, 'application/json; charset=utf-8', JSON.stringify(body));
    return;
  }
  sendFile(res, publicDir, pathname.replace(/^\/+/, ''));
});

server.listen(4173, '127.0.0.1', () => {
  console.log('Preview server listening on http://127.0.0.1:4173');
});
