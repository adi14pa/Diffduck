# DiffDuck
AI code-review bot: **React (Vite) UI → Express API (LangChain + LangGraph review agent) → LLM Gateway → providers**, with **PostgreSQL** for history, cache and gateway logs. No Redis, no message queue.

## Run locally (only PostgreSQL needed)
    createdb -U postgres diffduck
    cp gateway/.env.example gateway/.env && cp api/.env.example api/.env   # set DB password
    cd mock && node gateway.js              # :3100 fake provider (optional if you use real keys)
    cd gateway && npm i && npm run dev      # :3000
    cd api && npm i && npm run dev          # :4000
    cd web && npm i && npm run dev          # http://localhost:5173

Real models: add GROQ_API_KEY (etc.) to gateway/.env and set REVIEW_ROUTE=smart, EXPLAIN_ROUTE=smart in api/.env.

## Test
    (cd gateway && npm test)    # fallback, circuit breaker, rate limit, auth (needs gateway + mock running)
    (cd api && npm test && npm run smoke)

Optional Docker: `docker compose up --build` (postgres, mock, gateway, api).
