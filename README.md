# FinSlayy — MongoDB Atlas + Gemini backend

The existing five-screen frontend and its styling are preserved. The root `package.json` declares backend dependencies for Vercel and local installs; `server/package.json` keeps the API independently runnable. The backend now provides authenticated MongoDB persistence, user-scoped financial APIs, dashboard calculations and Gemini requests using server-retrieved financial records. There is no Investments screen or investment feature.

## Project structure

```text
finslayy/
├── api/index.js                 # Vercel serverless API entry point
├── vercel.json                  # Build settings and API rewrite
├── public/                      # Frontend (everything the browser loads)
│   ├── index.html, login.html   # Dashboard and Login/Signup screens
│   ├── pages/                   # Expenses & Budget, Goals, AI Assistant
│   └── js/, assets/             # Shared services, auth, charts, UI
└── server/
    ├── package.json
    ├── .env.example
    ├── src/
    │   ├── app.js, server.js
    │   ├── config/database.js, config/env.js
    │   ├── middleware/           # DB, auth, validation, errors
    │   ├── models/               # User, Expense, Transaction, Budget, Bill, Goal, ChatHistory
    │   ├── routes/               # Auth, finance, AI
    │   └── services/             # Financial calculations, Mongo context, Gemini
    └── test/
```

## MongoDB collections

| Collection | Main fields | Important indexes |
|---|---|---|
| `users` | name, email, passwordHash | unique email |
| `expenses` | userId, title, amount, category, date, description | user/date; user/category/date |
| `transactions` | userId, type, title, amount, category, date, month | unique user/type/month for income; user/date |
| `budgets` | userId, month, year, totalBudget, categoryBudgets | unique user/year/month |
| `bills` | userId, billName, amount, category, dueDate, status, recurring | user/status/dueDate |
| `goals` | userId, goalName, targetAmount, currentSavedAmount, targetDate, status | user/targetDate |
| `chatHistory` | userId, conversationId, title, messages | unique user/conversationId |

Expense transactions are derived from `expenses` in `GET /api/transactions`; they are not copied into `transactions`. The `transactions` collection stores income records.

## API endpoints

All endpoints except `/api/health`, signup, login and logout require the httpOnly session cookie.

### Authentication
- `POST /api/auth/signup` — `{ name, email, password, monthlyIncome? }`
- `POST /api/auth/login` — `{ email, password }`
- `POST /api/auth/logout`
- `GET /api/auth/me`

### Expenses and transactions
- `GET /api/expenses?category=&from=YYYY-MM-DD&to=YYYY-MM-DD`
- `POST /api/expenses` — `{ title, amount, category, date, description? }`
- `PUT|PATCH /api/expenses/:id`
- `DELETE /api/expenses/:id`
- `GET /api/transactions`

### Budgets and settings
- `GET /api/budgets?month=YYYY-MM`
- `POST /api/budgets` — `{ monthKey, totalBudget, categoryBudgets }`
- `PUT /api/budgets/:id`
- `GET /api/settings`
- `PATCH /api/settings` — `{ monthlyBudget?, categoryBudgets? }` (current frontend contract)
- `PUT /api/income` — `{ month: 'YYYY-MM', amount }`

### Bills
- `GET|POST /api/bills`
- `PUT|PATCH|DELETE /api/bills/:id`
- `POST /api/bills/:id/pay` — `{ paid: boolean }`
- `GET /api/bills/upcoming`

### Goals
- `GET|POST /api/goals`
- `PUT|PATCH|DELETE /api/goals/:id`

### Dashboard and analytics
- `GET /api/dashboard/summary?month=YYYY-MM`
- `GET /api/summary?month=YYYY-MM`
- `GET /api/analytics?month=YYYY-MM&months=6`

### AI
- `POST /api/ai/chat` — `{ conversationId, message }` -> `{ reply }`
- `POST /api/ai/recommendations` — returns generated recommendations

The Gemini endpoints ignore any financial context supplied by the browser. They load expenses, budgets, income, bills and goals from MongoDB using the authenticated session's user ID.

## Environment variables

Copy `server/.env.example` to `server/.env` and set:

- `MONGODB_URI` — MongoDB Atlas connection string. The application selects database `finslayy`.
- `JWT_SECRET` — long random secret (32+ characters).
- `GEMINI_API_KEY` — Google AI Studio API key; backend only.
- `GEMINI_MODEL` — model name supported by the installed Google GenAI SDK.
- `CLIENT_ORIGIN` — comma-separated frontend origin(s), e.g. `http://localhost:8000` and your deployed domain.
- `NODE_ENV`, `PORT`, `COOKIE_NAME`, `COOKIE_DAYS` — runtime/session configuration.

Never commit `.env`. `.gitignore` excludes it.

## Local setup

1. Install Node.js 20 or newer.
2. Create an Atlas cluster and database user; add your development IP to Atlas Network Access.
3. Copy `server/.env.example` to `server/.env`; replace the Atlas URI, JWT secret and Gemini key. Generate a JWT secret with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
4. In a terminal from the project root:

```bash
npm install
npm test
npm run dev
```

5. In a second terminal from the project root:

```bash
python -m http.server 8000 --directory public
```

6. Visit `http://localhost:8000/login.html`, create an account, and test the screens. The local frontend automatically targets `http://localhost:3000` for its API.

## MongoDB Atlas configuration

1. In Atlas, create a project and an M0 or higher cluster.
2. Create a database user with a strong password (do not use your Atlas account password).
3. Under Network Access, allow your development IP. For hosted Vercel deployment, use an appropriate Atlas network policy; avoid broad `0.0.0.0/0` access unless required and understood.
4. Choose Connect → Drivers → Node.js and copy the URI.
5. Replace `<db_username>` and `<db_password>`; URL-encode special characters in credentials. The app selects the `finslayy` database through Mongoose `dbName`.
6. Collections and indexes are created by Mongoose when the corresponding models are first used. In production, use a controlled index deployment/migration rather than relying on automatic index creation.

## Vercel deployment

1. Push this folder (the one containing `vercel.json`) to GitHub and import it into Vercel. If it sits in a subfolder of the repository, set that subfolder as the Root Directory.
2. Leave the build and output settings alone; `vercel.json` sets them.
3. Add the environment variables `MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY` and `GEMINI_MODEL`. Do not add `NODE_ENV` or `PORT`. `CLIENT_ORIGIN` is only needed if the frontend is hosted on a different domain.
4. In MongoDB Atlas, Network Access must allow Vercel's changing IP addresses (`0.0.0.0/0`), so use a strong database password.
5. Deploy, then open `/api/health` and test signup and login.

## Testing and limitations

Run `npm test` from the project root. The included automated tests cover request validators and financial-context sanitization. They do not replace live integration tests against a real Atlas cluster, browser end-to-end tests, or Gemini API tests. Those require your Atlas URI, Gemini key and deployment environment. Do not mark those checks complete until performed.

The app keeps its existing local browser profile cache only as a display convenience. Actual authorization is exclusively the signed, httpOnly server cookie; all financial queries use the authenticated `req.user.id`, never a client-supplied userId.

## Verification status in this build environment

- `npm test`: 5/5 automated unit tests passed (validation and financial-context sanitization).
- All project JavaScript files: syntax checks passed.
- HTML local script/CSS references: checked; no missing local references.
- Dependency installation: attempted but timed out in this environment; `node_modules` is not included in the ZIP.
- Not yet verified: live MongoDB Atlas connection, real signup/login against Atlas, two-user isolation against a running database, browser CRUD flows, Vercel deployment, and live Gemini requests. These require your Atlas URI, JWT secret, Gemini key, and a successful `npm install`.

### Manual two-account isolation test

1. Sign up as Account A and add an expense, budget, bill and goal.
2. Log out, sign up as Account B and verify that all four lists and dashboard values are empty for B.
3. Log out and back in as A; verify A's records remain.
4. While authenticated as B, try requesting or modifying a record ID copied from A. The scoped lookup should return `404` and must not expose or modify A's record.
5. Repeat for conversations and AI requests. Gemini context is loaded only through the authenticated user's `userId`.
