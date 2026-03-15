let mode = 'login';
let me = null;
let socket = null;
let activeRoom = null;
let questionStartedAt = 0;
let soloState = null;

const authPanel = document.getElementById('authPanel');
const statusPill = document.getElementById('statusPill');
const meBox = document.getElementById('meBox');
const battleBox = document.getElementById('battleBox');

function renderAuth() {
  authPanel.innerHTML = `
    <h3>${mode === 'login' ? 'Login' : 'Register'}</h3>
    ${mode === 'register' ? '<input id="name" class="input" placeholder="name" />' : ''}
    <input id="email" class="input" placeholder="email" />
    <input id="password" class="input" placeholder="password" type="password" />
    <button id="submitAuth" class="btn primary">${mode === 'login' ? 'Sign in' : 'Create account'}</button>
    <p class="muted">Demo: demo@quizarena.local / demo1234</p>
    <p id="authError" class="bad"></p>
  `;
  document.getElementById('submitAuth').onclick = submitAuth;
}
async function api(url, options = {}) {
  const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, credentials: 'include', ...options });
  return res.json();
}
async function submitAuth() {
  const email = document.getElementById('email').value;
  const password = document.getElementById('password').value;
  const name = document.getElementById('name')?.value;
  const url = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
  const body = JSON.stringify(mode === 'login' ? { email, password } : { email, password, name });
  const data = await api(url, { method: 'POST', body });
  if (data.error) return document.getElementById('authError').textContent = data.error;
  me = data.user;
  afterAuth();
}
function updateControls() {
  const enabled = !!me;
  for (const id of ['queueBtn','loadQuestionsBtn','logoutBtn','leaderboardBtn','friendsBtn','matchesBtn','requestBtn']) {
    document.getElementById(id).disabled = !enabled;
  }
  statusPill.textContent = enabled ? `Logged in as ${me.name}` : 'Not logged in';
}
function renderMe() {
  if (!me) { meBox.innerHTML = ''; return; }
  meBox.innerHTML = [
    ['Rank', me.tier], ['ELO', me.elo], ['XP', me.xp], ['Record', `${me.wins}-${me.losses}`]
  ].map(([k,v]) => `<div class="stat"><div class="muted">${k}</div><strong>${v}</strong></div>`).join('');
}
async function loadLeaderboard() {
  const data = await api('/api/leaderboard');
  document.getElementById('leaderboard').innerHTML = (data.players || []).map((p, i) => `<div class="list-item">#${i+1} <strong>${p.name}</strong> — ${p.elo} ELO — ${p.tier}</div>`).join('');
}
async function loadFriends() {
  const data = await api('/api/friends');
  const requests = (data.requests || []).map((r) => `<div class="list-item">${r.name} (${r.email}) <button class="btn ghost" onclick="acceptRequest('${r.id}')">Accept</button></div>`).join('');
  const friends = (data.friends || []).map((f) => `<div class="list-item">${f.name} — ${f.email}</div>`).join('');
  document.getElementById('friendsBox').innerHTML = `<h4>Requests</h4>${requests || '<p class="muted">No pending requests.</p>'}<h4>Friends</h4>${friends || '<p class="muted">No friends yet.</p>'}`;
}
async function acceptRequest(requesterId) {
  await api('/api/friends/accept', { method: 'POST', body: JSON.stringify({ requesterId }) });
  loadFriends();
}
window.acceptRequest = acceptRequest;
async function loadMatches() {
  const data = await api('/api/matches/recent');
  document.getElementById('matchesBox').innerHTML = (data.matches || []).map((m) => `<div class="list-item"><strong>${new Date(m.playedAt).toLocaleString()}</strong><br>${m.players.map(p => `${p.name}: ${p.score}`).join(' vs ')}<br><span class="muted">Suspiciously fast answers flagged: ${m.suspiciousAnswers}</span></div>`).join('') || '<p class="muted">No matches yet.</p>';
}
async function loadQuestions() {
  const data = await api('/api/questions');
  const questions = data.questions || [];
  if (!questions.length) {
    battleBox.classList.remove('hidden');
    battleBox.innerHTML = '<h3>Solo practice</h3><p class="bad">No questions loaded.</p>';
    return;
  }
  soloState = {
    questions: questions.slice(0, 10),
    index: 0,
    score: 0,
    selected: false
  };
  renderSoloQuestion();
}

function renderSoloQuestion() {
  if (!soloState) return;
  const q = soloState.questions[soloState.index];
  if (!q) {
    battleBox.classList.remove('hidden');
    battleBox.innerHTML = `
      <h3>Solo run complete</h3>
      <div class="list-item"><strong>Score:</strong> ${soloState.score}/${soloState.questions.length}</div>
      <button class="btn primary" id="soloRestartBtn">Play another solo run</button>
    `;
    document.getElementById('soloRestartBtn').onclick = loadQuestions;
    return;
  }

  battleBox.classList.remove('hidden');
  battleBox.innerHTML = `
    <h3>Solo practice</h3>
    <p class="muted">Question ${soloState.index + 1}/${soloState.questions.length} — Score ${soloState.score}</p>
    <div class="list-item"><strong>${q.prompt}</strong></div>
    <div class="options-wrap">${q.options.map((opt, i) => `<button class="btn ghost option" onclick="submitSoloAnswer(${i})">${opt}</button>`).join('')}</div>
    <div id="soloFeedback" class="muted"></div>
  `;
}

function submitSoloAnswer(answerIndex) {
  if (!soloState || soloState.selected) return;
  soloState.selected = true;
  const q = soloState.questions[soloState.index];
  const correct = q.answer === answerIndex;
  if (correct) soloState.score += 1;
  const feedback = document.getElementById('soloFeedback');
  feedback.className = correct ? 'good' : 'bad';
  feedback.textContent = correct
    ? 'Correct.'
    : `Incorrect. Correct answer: ${q.options[q.answer]}`;

  const buttons = [...battleBox.querySelectorAll('.option')];
  buttons.forEach((btn, i) => {
    btn.disabled = true;
    if (i === q.answer) btn.classList.add('correct');
    if (i === answerIndex && i !== q.answer) btn.classList.add('incorrect');
  });

  const nextBtn = document.createElement('button');
  nextBtn.className = 'btn primary';
  nextBtn.textContent = soloState.index + 1 >= soloState.questions.length ? 'Finish Solo Run' : 'Next Question';
  nextBtn.onclick = () => {
    soloState.index += 1;
    soloState.selected = false;
    renderSoloQuestion();
  };
  battleBox.appendChild(nextBtn);
}
window.submitSoloAnswer = submitSoloAnswer;

function initSocket() {
  if (socket) socket.disconnect();
  socket = io();
  socket.on('queue:status', (data) => {
    battleBox.classList.remove('hidden');
    battleBox.innerHTML = `<h3>Ranked Queue</h3><p class="muted">${data.status === 'waiting' ? 'Waiting for an opponent…' : data.status}</p>`;
  });
  socket.on('battle:started', ({ roomId, players }) => {
    activeRoom = roomId;
    battleBox.classList.remove('hidden');
    battleBox.innerHTML = `<h3>Battle started</h3><p>${players.map(p => p.name).join(' vs ')}</p>`;
  });
  socket.on('battle:question', ({ questionNumber, totalQuestions, question }) => {
    questionStartedAt = performance.now();
    battleBox.innerHTML = `<h3>Question ${questionNumber}/${totalQuestions}</h3><p>${question.prompt}</p>${question.options.map((opt, i) => `<button class="btn ghost option" onclick="submitAnswer(${i})">${opt}</button>`).join('')}`;
  });
  socket.on('battle:answerResult', ({ playerId, correct, score }) => {
    const note = document.createElement('p');
    note.className = correct ? 'good' : 'bad';
    note.textContent = `${playerId === me.id ? 'You' : 'Opponent'} ${correct ? 'got it right' : 'missed'} — score ${score}`;
    battleBox.appendChild(note);
  });
  socket.on('battle:finished', async ({ players, score }) => {
    battleBox.innerHTML = `<h3>Match finished</h3>${score.map(s => `<div class="list-item">${s.name}: ${s.score}</div>`).join('')}`;
    const meData = await api('/api/me');
    me = meData.user;
    renderMe();
    loadLeaderboard();
    loadMatches();
  });
}
function submitAnswer(answerIndex) {
  const responseMs = Math.round(performance.now() - questionStartedAt);
  socket.emit('battle:answer', { roomId: activeRoom, answerIndex, responseMs });
}
window.submitAnswer = submitAnswer;
async function afterAuth() {
  updateControls();
  renderMe();
  await loadLeaderboard();
  await loadFriends();
  await loadMatches();
  initSocket();
}

document.getElementById('showLogin').onclick = () => { mode = 'login'; renderAuth(); };
document.getElementById('showRegister').onclick = () => { mode = 'register'; renderAuth(); };
document.getElementById('queueBtn').onclick = () => socket.emit('queue:join');
document.getElementById('loadQuestionsBtn').onclick = loadQuestions;
document.getElementById('leaderboardBtn').onclick = loadLeaderboard;
document.getElementById('friendsBtn').onclick = loadFriends;
document.getElementById('matchesBtn').onclick = loadMatches;
document.getElementById('requestBtn').onclick = async () => {
  const email = document.getElementById('friendEmail').value;
  await api('/api/friends/request', { method: 'POST', body: JSON.stringify({ email }) });
  document.getElementById('friendEmail').value = '';
  loadFriends();
};
document.getElementById('logoutBtn').onclick = async () => {
  await api('/api/auth/logout', { method: 'POST' });
  me = null;
  updateControls();
  renderMe();
  battleBox.classList.add('hidden');
  if (socket) socket.disconnect();
};

(async () => {
  renderAuth();
  const data = await api('/api/me');
  me = data.user;
  updateControls();
  renderMe();
  if (me) afterAuth();
})();
