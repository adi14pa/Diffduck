# DiffDuck — AI code review bot
React-free single-page UI + Express/TypeScript API + BullMQ (Redis) workers + OpenAI-compatible LLM gateway.

## Quick start (no API keys needed)
    docker compose up --build        # redis + mock gateway + api + 2 workers
    open http://localhost:4000
    BASE=http://localhost:4000 npm run smoke   # end-to-end checks

## Local dev
    npm i && cp .env.example .env
    redis-server &  npm run mock &  npm run dev
    npm test      # unit tests
    npm run smoke # e2e tests

Real gateway: set GATEWAY_URL / GATEWAY_KEY. Inputs: PR URL, file URL, or pasted diff.
