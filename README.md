# FinSlayy 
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


