const message = document.getElementById('message');

// タブ切り替え
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === tab));
    document.querySelectorAll('.panel').forEach(p =>
      p.classList.toggle('active', p.id === tab.dataset.panel));
    showMessage('');
  });
});

function showMessage(text, kind = 'error') {
  message.textContent = text;
  message.className = `message ${kind}`;
}

async function submit(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'エラーが発生しました');
}

document.getElementById('login').addEventListener('submit', async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  try {
    await submit('/api/login', { email: f.get('email'), password: f.get('password') });
    location.href = '/mypage.html';
  } catch (err) {
    showMessage(err.message);
  }
});

document.getElementById('signup').addEventListener('submit', async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  try {
    await submit('/api/signup', {
      email: f.get('email'),
      password: f.get('password'),
      displayName: f.get('displayName'),
    });
    location.href = '/mypage.html';
  } catch (err) {
    showMessage(err.message);
  }
});

// ログイン済みならマイページへ
fetch('/api/me').then(res => {
  if (res.ok) location.href = '/mypage.html';
});
