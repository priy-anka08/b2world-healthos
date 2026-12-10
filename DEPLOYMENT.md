# B2World HealthOS - Deployment Guide

## Current Cloud Deployment

| Component | Provider | Status |
|---|---|---|
| Frontend | Vercel | Live |
| Backend | Render | Live |
| PostgreSQL | Neon | Configured |
| Redis | Upstash | Configured |
| AI Service | Local Docker | Health verified |
| Ollama | Local Docker | Models available |

## Backend Configuration

Root directory: backend

Build command:

    npm install && npx prisma generate && npm run build

Start command:

    node dist/src/main.js

Environment variables:

- DATABASE_URL
- JWT_SECRET
- NODE_ENV=production
- CORS_ORIGIN
- REDIS_URL
- AI_SERVICE_URL (pending private AI hosting)

Health endpoint: /health
API documentation: /api/docs

## Frontend Configuration

Root directory: frontend
Framework: Vite

Environment variable:

    VITE_API_BASE_URL=https://b2world-healthos-backend.onrender.com/api/v1

Production URL:

    https://b2world-healthos.vercel.app

## Database Migrations

From the backend directory, configure DATABASE_URL securely
using the direct Neon connection string.

    npx prisma migrate deploy
    npx prisma migrate status

All four migrations were applied successfully.
Do not reset the cloud database or rerun the initial seed.

## Local AI Service

Start Docker Desktop and run:

    docker compose up -d --no-build ollama ai-service

Check available models:

    docker compose exec -T ollama ollama list

Check service health:

    curl.exe http://127.0.0.1:8000/health

Available local models include llama3.1:8b and llama3.2:3b.

RAG additionally requires compatible embedding and generation
models. Full AI inference requires further verification.

Stop local services when finished:

    docker compose stop ai-service ollama postgres

## Remaining Work

- Private cloud hosting for AI service and Ollama
- End-to-end AI inference verification
- Secure email-based password recovery
- Final post-deployment acceptance testing
- Comprehensive security and clinical readiness review

Do not expose unauthenticated AI service ports publicly.
Do not commit credentials or environment secrets.
Use synthetic patient data for demonstration.
