const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { Server } = require('socket.io');

const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const MATCHES_FILE = path.join(DATA_DIR, 'matches.json');
const QUESTIONS_FILE = path.join(DATA_DIR, 'questions.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
for (const f of [USERS_FILE, MATCHES_FILE, QUESTIONS_FILE]) {
  if (!fs.existsSync(f)) fs.writeFileSync(f, '[]');
}

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

const rooms = new Map();
const waitingQueue = [];
const onlineUsers = new Map();

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}
function sanitizeUser(user) {
  const { passwordHash, ...safe } = user;
  return safe;
}
function getUsers() { return readJson(USERS_FILE); }
function saveUsers(users) { writeJson(USERS_FILE, users); }
function getMatches() { return readJson(MATCHES_FILE); }
function saveMatches(matches) { writeJson(MATCHES_FILE, matches); }
function getQuestions() { return readJson(QUESTIONS_FILE); }
function currentUserFromReq(req) {
  try {
    const token = req.cookies.quiz_token;
    if (!token) return null;
    const payload = jwt.verify(token, JWT_SECRET);
    const users = getUsers();
    return users.find((u) => u.id === payload.userId) || null;
  } catch {
    return null;
  }
}
function auth(req, res, next) {
  const user = currentUserFromReq(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  req.user = user;
  next();
}
function issueToken(res, user) {
  const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '30d' });
  res.cookie('quiz_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: false,
    maxAge: 1000 * 60 * 60 * 24 * 30
  });
}
function computeTier(elo) {
  if (elo >= 1600) return 'Diamond';
  if (elo >= 1450) return 'Platinum';
  if (elo >= 1300) return 'Gold';
  if (elo >= 1150) return 'Silver';
  return 'Bronze';
}
function updateElo(a, b, scoreA) {
  const k = 24;
  const expectedA = 1 / (1 + Math.pow(10, (b.elo - a.elo) / 400));
  const expectedB = 1 / (1 + Math.pow(10, (a.elo - b.elo) / 400));
  a.elo = Math.round(a.elo + k * (scoreA - expectedA));
  b.elo = Math.round(b.elo + k * ((1 - scoreA) - expectedB));
  a.tier = computeTier(a.elo);
  b.tier = computeTier(b.elo);
}
function buildQuestionSet(count = 10) {
  const questions = getQuestions();
  return questions.sort(() => Math.random() - 0.5).slice(0, count);
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, mode: process.env.DATABASE_URL ? 'cloud-configured' : 'starter-mode', port: PORT });
});

app.post('/api/auth/register', (req, res) => {
  const { email, password, name } = req.body || {};
  if (!email || !password || !name) return res.status(400).json({ error: 'Missing fields' });
  const users = getUsers();
  if (users.find((u) => u.email.toLowerCase() === email.toLowerCase())) {
    return res.status(400).json({ error: 'Account already exists' });
  }
  const user = {
    id: uuidv4(),
    email,
    name,
    passwordHash: bcrypt.hashSync(password, 10),
    elo: 1000,
    xp: 0,
    tier: 'Bronze',
    wins: 0,
    losses: 0,
    friends: [],
    requests: []
  };
  users.push(user);
  saveUsers(users);
  issueToken(res, user);
  res.json({ user: sanitizeUser(user) });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const users = getUsers();
  const user = users.find((u) => u.email.toLowerCase() === String(email || '').toLowerCase());
  if (!user || !bcrypt.compareSync(password || '', user.passwordHash)) {
    return res.status(400).json({ error: 'Invalid credentials' });
  }
  issueToken(res, user);
  res.json({ user: sanitizeUser(user) });
});

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie('quiz_token');
  res.json({ ok: true });
});

app.get('/api/me', (req, res) => {
  const user = currentUserFromReq(req);
  res.json({ user: user ? sanitizeUser(user) : null });
});

app.get('/api/questions', auth, (_req, res) => {
  res.json({ questions: buildQuestionSet(20) });
});

app.get('/api/leaderboard', auth, (_req, res) => {
  const users = getUsers()
    .map(sanitizeUser)
    .sort((a, b) => b.elo - a.elo)
    .slice(0, 20);
  res.json({ players: users });
});

app.get('/api/friends', auth, (req, res) => {
  const users = getUsers();
  const me = users.find((u) => u.id === req.user.id);
  const friends = me.friends.map((id) => sanitizeUser(users.find((u) => u.id === id))).filter(Boolean);
  const requests = me.requests.map((id) => sanitizeUser(users.find((u) => u.id === id))).filter(Boolean);
  res.json({ friends, requests });
});

app.post('/api/friends/request', auth, (req, res) => {
  const { email } = req.body || {};
  const users = getUsers();
  const me = users.find((u) => u.id === req.user.id);
  const target = users.find((u) => u.email.toLowerCase() === String(email || '').toLowerCase());
  if (!target || target.id === me.id) return res.status(400).json({ error: 'Invalid target' });
  if (!target.requests.includes(me.id) && !target.friends.includes(me.id)) target.requests.push(me.id);
  saveUsers(users);
  res.json({ ok: true });
});

app.post('/api/friends/accept', auth, (req, res) => {
  const { requesterId } = req.body || {};
  const users = getUsers();
  const me = users.find((u) => u.id === req.user.id);
  const requester = users.find((u) => u.id === requesterId);
  if (!requester || !me.requests.includes(requesterId)) return res.status(400).json({ error: 'No such request' });
  me.requests = me.requests.filter((id) => id !== requesterId);
  if (!me.friends.includes(requesterId)) me.friends.push(requesterId);
  if (!requester.friends.includes(me.id)) requester.friends.push(me.id);
  saveUsers(users);
  res.json({ ok: true });
});

app.get('/api/matches/recent', auth, (req, res) => {
  const matches = getMatches().filter((m) => m.players.some((p) => p.id === req.user.id)).slice(-10).reverse();
  res.json({ matches });
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

io.use((socket, next) => {
  try {
    const cookies = socket.handshake.headers.cookie || '';
    const tokenCookie = cookies.split(';').map((s) => s.trim()).find((s) => s.startsWith('quiz_token='));
    if (!tokenCookie) return next(new Error('Unauthorized'));
    const token = decodeURIComponent(tokenCookie.split('=')[1]);
    const payload = jwt.verify(token, JWT_SECRET);
    const user = getUsers().find((u) => u.id === payload.userId);
    if (!user) return next(new Error('Unauthorized'));
    socket.user = user;
    next();
  } catch (e) {
    next(new Error('Unauthorized'));
  }
});

function createMatch(playerA, playerB) {
  const roomId = uuidv4();
  const questions = buildQuestionSet(5).map((q, idx) => ({
    id: q.id,
    prompt: q.prompt,
    options: q.options,
    answer: q.answer,
    order: idx + 1
  }));
  const room = {
    id: roomId,
    players: [
      { id: playerA.id, name: playerA.name, score: 0, socketId: onlineUsers.get(playerA.id) },
      { id: playerB.id, name: playerB.name, score: 0, socketId: onlineUsers.get(playerB.id) }
    ],
    index: 0,
    questions,
    answers: []
  };
  rooms.set(roomId, room);
  return room;
}

function emitToPlayers(room, event, payload) {
  room.players.forEach((player) => {
    if (player.socketId) {
      io.to(player.socketId).emit(event, payload);
    }
  });
}

function sendQuestion(room) {
  const current = room.questions[room.index];
  emitToPlayers(room, 'battle:question', {
    roomId: room.id,
    questionNumber: room.index + 1,
    totalQuestions: room.questions.length,
    question: { id: current.id, prompt: current.prompt, options: current.options }
  });
}

function finishMatch(room) {
  const users = getUsers();
  const [aResult, bResult] = room.players;
  const a = users.find((u) => u.id === aResult.id);
  const b = users.find((u) => u.id === bResult.id);
  const scoreA = aResult.score === bResult.score ? 0.5 : (aResult.score > bResult.score ? 1 : 0);
  updateElo(a, b, scoreA);
  a.xp += aResult.score * 10 + (scoreA === 1 ? 50 : 10);
  b.xp += bResult.score * 10 + (scoreA === 0 ? 50 : 10);
  if (scoreA === 1) { a.wins++; b.losses++; } else if (scoreA === 0) { b.wins++; a.losses++; }
  saveUsers(users);
  const matches = getMatches();
  matches.push({
    id: room.id,
    playedAt: new Date().toISOString(),
    players: [
      { id: a.id, name: a.name, score: aResult.score, elo: a.elo },
      { id: b.id, name: b.name, score: bResult.score, elo: b.elo }
    ],
    suspiciousAnswers: room.answers.filter((x) => x.responseMs < 700).length
  });
  saveMatches(matches);
  emitToPlayers(room, 'battle:finished', {
    roomId: room.id,
    players: [sanitizeUser(a), sanitizeUser(b)],
    score: room.players.map((p) => ({ id: p.id, name: p.name, score: p.score }))
  });
  rooms.delete(room.id);
}

io.on('connection', (socket) => {
  onlineUsers.set(socket.user.id, socket.id);
  socket.emit('session', { user: sanitizeUser(socket.user) });

  socket.on('queue:join', () => {
    if (waitingQueue.includes(socket.user.id)) return;
    waitingQueue.push(socket.user.id);

    if (waitingQueue.length < 2) {
      socket.emit('queue:status', { status: 'waiting' });
      return;
    }

    const idA = waitingQueue.shift();
    const idB = waitingQueue.shift();
    const users = getUsers();
    const a = users.find((u) => u.id === idA);
    const b = users.find((u) => u.id === idB);

    if (!a || !b) {
      if (a) waitingQueue.unshift(idA);
      if (b) waitingQueue.unshift(idB);
      return;
    }

    const room = createMatch(a, b);
    emitToPlayers(room, 'battle:started', {
      roomId: room.id,
      players: room.players.map(({ id, name, score }) => ({ id, name, score }))
    });
    sendQuestion(room);
  });

  socket.on('battle:answer', ({ roomId, answerIndex, responseMs }) => {
    const room = rooms.get(roomId);
    if (!room) return;
    const current = room.questions[room.index];
    const player = room.players.find((p) => p.id === socket.user.id);
    if (!player) return;
    const alreadyAnswered = room.answers.find((a) => a.roomQuestion === room.index && a.playerId === player.id);
    if (alreadyAnswered) return;
    const correct = current.answer === answerIndex;
    if (correct) player.score += 1;
    room.answers.push({ roomQuestion: room.index, playerId: player.id, answerIndex, correct, responseMs: Number(responseMs || 0) });
    emitToPlayers(room, 'battle:answerResult', { playerId: player.id, correct, score: player.score });

    const answeredThisRound = room.answers.filter((a) => a.roomQuestion === room.index).length;
    if (answeredThisRound >= room.players.length) {
      room.index += 1;
      if (room.index >= room.questions.length) finishMatch(room);
      else sendQuestion(room);
    }
  });

  socket.on('disconnect', () => {
    onlineUsers.delete(socket.user.id);
    const idx = waitingQueue.indexOf(socket.user.id);
    if (idx !== -1) waitingQueue.splice(idx, 1);
  });
});

server.listen(PORT, () => {
  console.log(`Quiz Arena V10.5 running on http://localhost:${PORT}`);
});
