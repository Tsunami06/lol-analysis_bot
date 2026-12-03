const button = document.getElementById('start-sync');
const status = document.getElementById('sync-status');
const results = document.getElementById('sync-results');
const rows = results.querySelector('tbody');
let pending;

function showResult(event) {
  const row = rows.insertRow();
  row.insertCell().textContent = event.name;
  row.insertCell().textContent = event.count + ' 局';
  row.insertCell().textContent = event.issue || '读取完成';
  results.hidden = false;
}

function handleEvent(event) {
  if (event.type === 'player') {
    status.textContent = '正在读取 ' + event.name + '（' + event.index + '/' + event.total + '）…';
  } else if (event.type === 'result') {
    showResult(event);
  } else if (event.type === 'error') {
    throw new Error(event.message);
  } else if (event.type === 'timeline') {
    status.textContent = '正在读取共同对局时间线…';
  }
}

async function readLocalSnapshot() {
  status.textContent = '正在连接本机同步助手…';
  const connection = new AbortController();
  let timer = setTimeout(() => connection.abort(), 60_000);
  let response;
  try {
    response = await fetch('http://127.0.0.1:17184/snapshot', {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      headers: { 'X-Rift-Sync': '1' },
      targetAddressSpace: 'loopback',
      signal: connection.signal,
    });
  } catch {
    throw new Error('连接不到同步助手。请确认助手窗口已启动，并在 Chrome 中允许本站访问本机。');
  } finally {
    clearTimeout(timer);
  }
  if (response.status === 409) throw new Error('同步助手正在采集，请稍后重试。');
  if (!response.ok || !response.body) throw new Error('同步助手未能开始采集，请重新启动助手。');

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  const capture = { snapshot: null, replays: [], unavailable: null };
  try {
    while (true) {
      timer = setTimeout(() => connection.abort(), 60_000);
      const { value, done } = await reader.read();
      clearTimeout(timer);
      if (done) break;
      buffer += value;
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const event = JSON.parse(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        if (event.type === 'snapshot') capture.snapshot = event.snapshot;
        else if (event.type === 'replay') capture.replays.push(event.replay);
        else if (event.type === 'complete') capture.unavailable = event.unavailable;
        else handleEvent(event);
      }
      if (buffer.length > 2_000_000) throw new Error('本次采集数据过大。');
    }
  } catch (error) {
    if (capture.snapshot) {
      capture.interrupted = true;
      return capture;
    }
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      throw new Error('采集超时。请检查客户端连接后重试。');
    }
    throw error;
  } finally {
    clearTimeout(timer);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  if (!capture.snapshot) throw new Error('同步助手提前断开，请重试。');
  return capture;
}

async function upload(path, payload) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(60_000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) throw new Error(data.error || '上传未完成，请登录后重试。');
}

button.addEventListener('click', async () => {
  button.disabled = true;
  status.textContent = '';
  try {
    if (!pending) {
      rows.replaceChildren();
      results.hidden = true;
      const capture = await readLocalSnapshot();
      if (!capture.snapshot.players.some(player => player.matches.length)) {
        status.textContent = '本次没有读到可上传的对局。请查看各玩家的读取结果。';
        return;
      }
      pending = { ...capture, saved: 0, uploadedSummary: false };
    }
    if (!pending.uploadedSummary) {
      status.textContent = '正在上传战绩…';
      await upload('/api/import', pending.snapshot);
      pending.uploadedSummary = true;
    }
    const failed = [];
    const total = pending.saved + pending.replays.length;
    for (const [index, replay] of pending.replays.entries()) {
      status.textContent = '正在上传时间线（' + (index + 1) + '/' + pending.replays.length + '）…';
      try {
        await upload('/api/import/replay', { shard: pending.snapshot.shard, ...replay });
        pending.saved++;
      } catch (error) {
        failed.push(replay);
        if (failed.length === 1) pending.error = error.message;
      }
    }
    pending.replays = failed;
    const messages = ['战绩已上传。'];
    if (total) messages.push('已上传 ' + pending.saved + ' 条时间线。');
    if (pending.unavailable) messages.push(pending.unavailable + ' 场对局的时间线暂不可用。');
    if (pending.interrupted) messages.push('时间线采集中断，可重新采集。');
    else if (pending.unavailable === null) messages.push('请重新下载并启动同步助手以采集时间线。');
    if (failed.length) messages.push(failed.length + ' 条时间线上传失败。' + pending.error);
    else pending = null;
    status.textContent = messages.join(' ');
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.textContent = pending ? '重试上传' : '开始上传';
    button.disabled = false;
  }
});
