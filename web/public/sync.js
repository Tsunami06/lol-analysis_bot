const button = document.getElementById('start-sync');
const status = document.getElementById('sync-status');
const results = document.getElementById('sync-results');
const rows = results.querySelector('tbody');
let pendingSnapshot;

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
  } else if (event.type === 'snapshot') {
    return event.snapshot;
  }
}

async function readLocalSnapshot() {
  status.textContent = '正在连接本机同步助手…';
  let response;
  try {
    response = await fetch('http://127.0.0.1:17184/snapshot', {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      headers: { 'X-Rift-Sync': '1' },
      targetAddressSpace: 'loopback',
      signal: AbortSignal.timeout(180_000),
    });
  } catch {
    throw new Error('连接不到同步助手。请确认助手窗口已启动，并在 Chrome 中允许本站访问本机。');
  }
  if (response.status === 409) throw new Error('同步助手正在采集，请稍后重试。');
  if (!response.ok || !response.body) throw new Error('同步助手未能开始采集，请重新启动助手。');

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let snapshot;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      if (buffer.length > 2_000_000) throw new Error('本次采集数据过大。');
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const event = JSON.parse(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        snapshot = handleEvent(event) ?? snapshot;
      }
    }
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      throw new Error('采集超时。请检查客户端连接后重试。');
    }
    throw error;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  if (!snapshot) throw new Error('同步助手提前断开，请重试。');
  return snapshot;
}

button.addEventListener('click', async () => {
  button.disabled = true;
  status.textContent = '';
  try {
    if (!pendingSnapshot) {
      rows.replaceChildren();
      results.hidden = true;
      const snapshot = await readLocalSnapshot();
      if (!snapshot.players.some(player => player.matches.length)) {
        status.textContent = '本次没有读到可上传的对局。请查看各玩家的读取结果。';
        return;
      }
      pendingSnapshot = snapshot;
    }
    status.textContent = '正在上传战绩…';
    const response = await fetch('/api/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pendingSnapshot),
      signal: AbortSignal.timeout(60_000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) throw new Error(data.error || '上传未完成，请登录后重试。');
    pendingSnapshot = null;
    status.textContent = '上传完成。可前往玩家战绩查看。';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.textContent = pendingSnapshot ? '重试上传' : '开始上传';
    button.disabled = false;
  }
});
