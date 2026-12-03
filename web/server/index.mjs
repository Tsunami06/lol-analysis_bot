import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import pg from 'pg';
import worker, { hashPassword, parseRiotId } from '../dist/server/index.js';
import { postgresStore } from './db.mjs';

const { DATABASE_URL, ADMIN_PASSWORD, AUTH_SECRET, RIFT_ADMIN_RIOT_ID, MATCH_SYNC_TOKEN, RIFT_DEMO_KEY } = process.env;
const origin = process.env.PUBLIC_ORIGIN ||
  (process.env.RAILWAY_PUBLIC_DOMAIN ? 'https://' + process.env.RAILWAY_PUBLIC_DOMAIN : '');
const publicUrl = URL.parse(origin);
const settings = {
  DATABASE_URL: Boolean(DATABASE_URL),
  ADMIN_PASSWORD: (ADMIN_PASSWORD?.length ?? 0) >= 16,
  AUTH_SECRET: (AUTH_SECRET?.length ?? 0) >= 32,
  RIFT_ADMIN_RIOT_ID: Boolean(parseRiotId(RIFT_ADMIN_RIOT_ID)),
  PUBLIC_ORIGIN: publicUrl?.origin === origin &&
    (process.env.NODE_ENV !== 'production' || publicUrl.protocol === 'https:'),
};
const invalidSettings = Object.keys(settings).filter(name => !settings[name]);
if (invalidSettings.length) {
  throw new Error('Missing or invalid Railway app configuration: ' + invalidSettings.join(', '));
}

pg.types.setTypeParser(20, Number);
const pool = new pg.Pool({
  connectionString: DATABASE_URL, max: 8, connectionTimeoutMillis: 5_000,
  options: '-c search_path=rift_ledger',
});
const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
await pool.query('CREATE SCHEMA IF NOT EXISTS rift_ledger;\n' + schema);
const env = {
  DB: postgresStore(pool),
  ADMIN_HASH: await hashPassword(ADMIN_PASSWORD),
  RIFT_SESSION_KEY: createHash('sha256').update(AUTH_SECRET + ':' + ADMIN_PASSWORD).digest('hex'),
  RIFT_ADMIN_RIOT_ID,
  MATCH_SYNC_TOKEN,
  RIFT_DEMO_KEY,
  PUBLIC_ORIGIN: origin,
};

const server = createServer(async (incoming, outgoing) => {
  try {
    const url = new URL(incoming.url, origin);
    if (url.origin !== origin) {
      outgoing.writeHead(400).end();
      return;
    }
    if (url.pathname === '/health' && incoming.method === 'GET') {
      await pool.query('SELECT 1');
      outgoing.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }).end('ok');
      return;
    }
    const requestHeaders = new Headers();
    for (const [name, value] of Object.entries(incoming.headers)) {
      if (Array.isArray(value)) value.forEach(item => requestHeaders.append(name, item));
      else if (value !== undefined) requestHeaders.set(name, value);
    }
    const request = { method: incoming.method, headers: requestHeaders };
    if (incoming.method !== 'GET' && incoming.method !== 'HEAD') {
      request.body = Readable.toWeb(incoming);
      request.duplex = 'half';
    }
    const response = await worker.fetch(new Request(url, request), env);
    for (const [name, value] of response.headers) {
      if (name !== 'set-cookie') outgoing.setHeader(name, value);
    }
    const cookies = response.headers.getSetCookie();
    if (cookies.length) outgoing.setHeader('Set-Cookie', cookies);
    outgoing.writeHead(response.status);
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    if (!outgoing.headersSent) outgoing.writeHead(503);
    outgoing.end('Service unavailable.');
  }
});

server.listen(Number(process.env.PORT || 3001), '0.0.0.0');
