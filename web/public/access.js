import { getJson } from '/match-format.js';

const endpoint = '/api/visitors';
const form = document.getElementById('visitor-form');
const status = document.getElementById('visitor-status');
const table = document.getElementById('visitors');
const tbody = table.querySelector('tbody');
const password = document.getElementById('visitor-password');
let saving = false;

async function showVisitors() {
  const { visitors } = await getJson(endpoint);
  tbody.replaceChildren();
  for (const visitor of visitors) {
    const row = tbody.insertRow();
    row.insertCell().textContent = visitor.riotId;
    const remove = document.createElement('button');
    remove.className = 'access-remove';
    remove.type = 'button';
    remove.textContent = '移除';
    remove.setAttribute('aria-label', '移除 ' + visitor.riotId);
    remove.addEventListener('click', () => changeVisitors('DELETE', visitor, remove));
    row.insertCell().append(remove);
  }
  table.hidden = !visitors.length;
  status.textContent = visitors.length ? '' : '还没有添加访客。';
}

async function changeVisitors(method, visitor, button) {
  if (saving) return;
  saving = true;
  password.hidden = true;
  password.textContent = '';
  button.disabled = true;
  try {
    const response = await fetch(endpoint, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(visitor),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error ?? '暂时无法更新访客名单。');
    if (method === 'POST') {
      form.reset();
      password.textContent = '访客登录密码 ' + data.password;
      password.hidden = false;
    }
    await showVisitors();
    status.textContent = method === 'POST' ? '已添加访客。' : '已移除访客。';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    saving = false;
    button.disabled = false;
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  const visitor = Object.fromEntries(new FormData(form));
  changeVisitors('POST', visitor, form.querySelector('button'));
});

try { await showVisitors(); }
catch (error) { status.textContent = error.message; }
