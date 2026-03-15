const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const dataDir = path.join(__dirname, '..', 'data');
const usersFile = path.join(dataDir, 'users.json');
const matchesFile = path.join(dataDir, 'matches.json');
const questionsFile = path.join(dataDir, 'questions.json');

if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
const mkUser = (name, email, role='player', elo=1000) => ({
  id: crypto.randomUUID(),
  name,
  email,
  role,
  passwordHash: bcrypt.hashSync('demo1234', 10),
  elo,
  xp: 0,
  tier: elo >= 1300 ? 'Gold' : 'Bronze',
  wins: 0,
  losses: 0,
  friends: [],
  requests: []
});
const crypto = require('crypto');
const users = [
  mkUser('Admin', 'admin@quizarena.local', 'admin', 1400),
  mkUser('Demo', 'demo@quizarena.local', 'player', 1100),
  mkUser('Rival', 'rival@quizarena.local', 'player', 1150),
  mkUser('Teacher', 'teacher@quizarena.local', 'teacher', 1200)
];
fs.writeFileSync(usersFile, JSON.stringify(users, null, 2));
if (!fs.existsSync(matchesFile)) fs.writeFileSync(matchesFile, '[]');
console.log('Seed complete. Demo accounts created.');
console.log('Questions loaded:', JSON.parse(fs.readFileSync(questionsFile, 'utf8')).length);
