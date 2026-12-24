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

