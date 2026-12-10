# B2World HealthOS

AI-enabled multi-tenant hospital management and workforce operations platform developed for B2World (BTOW Pvt. Ltd.).

## Live Demo

- Frontend: https://b2world-healthos.vercel.app
- Backend: https://b2world-healthos-backend.onrender.com
- API Documentation: https://b2world-healthos-backend.onrender.com/api/docs
- Health Check: https://b2world-healthos-backend.onrender.com/health

## Technology Stack

- Frontend: React, TypeScript, Vite, Tailwind CSS
- Backend: Node.js, Express, TypeScript, Prisma
- Database: PostgreSQL, Neon, pgvector
- Redis: Upstash
- AI Service: Python, FastAPI, Ollama
- OCR: PaddleOCR
- Speech Recognition: faster-whisper
- Authentication: JWT, RBAC, TOTP MFA
- Deployment: Render, Vercel
- Testing: Vitest
- Containerization: Docker Compose

## Implemented Modules

- Multi-tenant hospital and organization management
- Super Admin and Hospital Admin dashboards
- Role-based access control
- Patient registration and management
- Practitioner and staff management
- Appointment scheduling and waitlists
- Clinical encounters and documentation
- Prescriptions and pharmacy
- Inventory and supplier management
- Laboratory management
- Bed, ward and room management
- Billing, payments and refunds
- Asset management
- Notifications and audit logs
- Analytics and reporting
- Patient self-service portal
- FHIR-lite integration
- MFA and session revocation

## AI Components

Source implementations are available for:

- HealthOS AI Copilot
- Clinical summarization
- Documentation assistant
- RAG assistant
- OCR pipeline
- Voice assistant
- Multi-agent orchestration
- Predictive analytics

The local FastAPI service health endpoint has been verified.
Ollama models are available locally, but current model inference
and end-to-end AI workflows require further verification.
Cloud AI deployment remains pending.

## Security

- Hospital-scoped authentication
- Database-backed session validation
- Role-based permissions
- Session revocation
- MFA login challenges
- Appointment tenant validation
- Restricted patient portal access
- Audit logging

Production self-service password recovery is disabled
until secure email delivery is configured.

## Testing and Deployment Status

- Backend build: Passed
- Automated backend tests: 38/38 passed
- Database migrations: 4 applied
- Backend cloud deployment: Live
- Frontend cloud deployment: Live
- Local AI service health: Verified
- AI cloud deployment: Pending
- Final post-deployment verification: Pending

This deployment is intended for demonstration using synthetic
data only. It is not certified for production clinical use.

## Local Development

Refer to DEPLOYMENT.md and docs/ARCHITECTURE.md.

## Developer

Priyanka Gupta
AI/ML Engineer Intern
B2World (BTOW Pvt. Ltd.)

## Final Submission Status

- Core hospital management platform deployed.
- Backend hosted on Render.
- Frontend hosted on Vercel.
- PostgreSQL database hosted on Neon.
- Redis integration configured.
- Backend and frontend production builds passed.
- Automated tests: 38/38 passed.
- JWT authentication, RBAC, MFA and session revocation implemented.
- Brevo email password recovery integrated.
- Live email delivery and password reset verification pending.
- AI modules implemented; cloud deployment deferred due to infrastructure constraints.
- Comprehensive final acceptance testing and dependency security remediation pending.
- Intended for demonstration using synthetic data only.

