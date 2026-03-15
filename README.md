# Quiz Arena V10.5 Cloud Merge

This is the merged version you actually want to use as the base for going online:
- V10-style polished game UI
- Railway-ready deployment files
- cookie auth
- leaderboard
- friends + friend requests
- Socket.IO live ranked queue
- persistent seed data files for easy local setup

## What changed from V10
V10 was the polished local/gameplay build. V10.5 keeps that more polished frontend feel, but adds the deployment structure and setup flow you should use when you move online.

## Local setup

1. Extract the ZIP.
2. Open a terminal in the project folder.
3. Run:

```bash
npm install
cp .env.example .env
npm run seed
npm start
```

4. Open http://localhost:3000

### Demo accounts
- admin@quizarena.local / demo1234
- demo@quizarena.local / demo1234
- rival@quizarena.local / demo1234
- teacher@quizarena.local / demo1234

## Railway recommendation
Use Railway for this app because it supports GitHub-based deployments, public networking, and managed PostgreSQL and Redis services in the same project. citeturn301310search1turn301310search23turn301310search7turn301310search3

## Exact steps to put it online

1. Create a new GitHub repository.
2. Upload this project to GitHub.
3. Create a Railway account and create a new project.
4. In Railway, choose **Connect Repo** and select your GitHub repository. Railway documents GitHub repo deployments and automatic redeploys when you push new commits. citeturn301310search1turn301310search5turn301310search11
5. Add a PostgreSQL service and a Redis service to the same Railway project. Railway provides both as managed database templates. citeturn301310search7turn301310search3
6. In the app service variables, set:

```bash
PORT=3000
JWT_SECRET=replace-with-a-long-random-secret
DATABASE_URL=${{Postgres.DATABASE_URL}}
REDIS_URL=${{Redis.REDIS_URL}}
```

Railway variables are exposed to both the build and runtime environment, and Railway supports variable references across services. citeturn301310search10turn301310search21

7. In Railway, enable public networking and generate a Railway domain for the app service. Railway provides HTTPS and Railway-generated domains for public services. citeturn301310search23
8. Deploy the app. Future pushes to the connected branch will redeploy automatically. citeturn301310search1turn301310search11
9. After the first deploy, open the app URL and test `/api/health`.
10. Log in with the seeded demo account or create a real account.

## Should this version go smoothly online?
More smoothly than raw V10, yes, because this is structured around the online deployment path. But it is still a starter build. For a truly robust production rollout, I would still replace file-based persistence with PostgreSQL for users/matches and Redis for multiplayer state before relying on it heavily.

## Best hosting choice
Railway is the best fit here. It is simpler than splitting frontend, app server, Redis, and Postgres across separate providers, and it matches your persistent Node + WebSocket multiplayer architecture. citeturn301310search23turn301310search7turn301310search3turn301310search16
