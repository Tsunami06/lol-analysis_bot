import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { collectSnapshot, normalizeReplay } from '../web/public/rift-sync.mjs';
import { replayClips } from '../web/worker/replay.js';

const fixture = name => JSON.parse(readFileSync(new URL(
  '../data/pull/ranked-440/' + name + '-901121026061.json', import.meta.url,
)));
const game = fixture('game');
const timeline = fixture('timeline');
const members = new Map([[6, 'one#qa'], [7, 'two#qa']]);

test('真实灵活组排样本保留大龙团的实际坐标、参与者和采样经济', () => {
  const replay = normalizeReplay(game, timeline, members);
  const [clip] = replayClips(replay);
  assert.equal(clip.reason, '红方拿到大龙后连收 3 人，随后拆掉双门牙');
  assert.deepEqual(replay.events[clip.anchor], {
    time: 2539249, kind: 'baron', team: 200, killer: 7, victim: null,
    assists: [6, 9, 10], position: { x: 5007, y: 10471 },
  });
  const before = replay.frames.find(frame => frame.time === clip.before);
  const after = replay.frames.find(frame => frame.time === clip.after);
  assert.deepEqual([before.time, before.gold, before.positions.length], [2520726, 827, 10]);
  assert.deepEqual([after.time, after.gold], [2580744, -1235]);
  assert.deepEqual(clip.primary.slice(1).map(i => replay.events[i].time), [2561290, 2563905, 2571019]);
  assert.deepEqual(clip.followUp.map(i => replay.events[i]).filter(e => e.kind === 'nexusTower')
    .map(e => [e.time, e.team]), [[2598457, 200], [2599593, 200]]);
});

test('时间线缺少站位时仍保留事件落点和真实采样经济', () => {
  const missing = structuredClone(timeline);
  for (const frame of missing.frames) {
    for (const player of Object.values(frame.participantFrames)) delete player.position;
  }
  const replay = normalizeReplay(game, missing, members);
  assert.ok(replay.frames.every(frame => frame.positions.length === 0));
  const [clip] = replayClips(replay);
  assert.deepEqual(replay.events[clip.anchor].position, { x: 5007, y: 10471 });
  assert.equal(replay.frames.find(frame => frame.time === clip.after)?.gold, -1235);
  assert.equal(normalizeReplay(game, null, members), null);
});

test('本机同步只补采一次共同对局的时间线，时间线失败后仍保留战绩', async () => {
  const roster = ['One', 'Two'].map(name => ({ nickname: name, summoner: name + '#QA' }));
  const reads = [];
  const api = {
    async connect() { return { get: async path => { reads.push(path); throw new Error('unavailable'); } }; },
    async findSummoner(_, name) {
      const index = name.startsWith('One') ? 5 : 6;
      return { puuid: game.participantIdentities[index].player.puuid, displayName: name };
    },
    async fetchMatches() { return [game]; },
    async fetchGame() { return game; },
  };
  const progress = [];
  const result = await collectSnapshot(api, {}, roster, 'cn-zaun', value => progress.push(value), () => false);
  assert.deepEqual(reads, ['/lol-match-history/v1/game-timelines/901121026061']);
  assert.deepEqual(result, { unavailable: 1 });
  assert.equal(progress.find(event => event.type === 'snapshot').snapshot.players
    .filter(player => player.matches[0]?.id === '901121026061').length, 2);
});
