const message = document.getElementById('message');
const form = document.getElementById('profileForm');

function showMessage(text, kind = 'error') {
  message.textContent = text;
  message.className = `message ${kind}`;
}

async function load() {
  const res = await fetch('/api/me');
  if (!res.ok) {
    location.href = '/';
    return;
  }
  const me = await res.json();
  document.getElementById('email').textContent = me.email;
  document.getElementById('createdAt').textContent =
    new Date(me.createdAt + 'Z').toLocaleDateString('ja-JP');
  form.displayName.value = me.displayName;
  form.bio.value = me.bio;
}

form.addEventListener('submit', async e => {
  e.preventDefault();
  const res = await fetch('/api/me', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName: form.displayName.value, bio: form.bio.value }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) {
    showMessage('保存しました', 'ok');
  } else {
    showMessage(data.error || 'エラーが発生しました');
  }
});

document.getElementById('logout').addEventListener('click', async () => {
  await fetch('/api/logout', { method: 'POST' });
  location.href = '/';
});

load();
