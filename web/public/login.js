const form = document.getElementById('login-form');
const status = document.getElementById('login-status');
const button = form.querySelector('button');
const next = new URLSearchParams(location.search).get('next') ?? '/';

form.addEventListener('submit', async event => {
  event.preventDefault();
  status.textContent = '';
  button.disabled = true;
  try {
    const response = await fetch(form.action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), next }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error ?? '暂时无法登录，请重试。');
    location.assign(data.next);
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
