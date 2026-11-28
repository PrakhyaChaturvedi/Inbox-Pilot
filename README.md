# InboxPilot — Intelligent Email Triage & Action Agent (PostgreSQL + Prisma)

InboxPilot is an intelligent email-triage agent that connects to Gmail, classifies every incoming email by semantic intent and urgency, calculates explainable priority scores (0–100), extracts and tracks actionable tasks in an Action Center, drafts context-aware replies for routine emails, flags security- or financially-sensitive emails for human judgment, adapts to user feedback and preferences, and delivers a consolidated 5-section executive daily briefing.

> **Privacy & Safety First**: InboxPilot **never automatically dispatches emails**. All generated replies and daily briefings are saved exclusively as Gmail Drafts, ensuring complete human-in-the-loop oversight.

---

## 🏗 Architecture & Key Features

```
                   ┌──────────────────────────────────────────────────┐
                   │                  React + Vite                    │
                   │  - Explainable Priority Intelligence (0–100)     │
                   │  - Action Center (Open, Completed, Snoozed)      │
                   │  - 5-Section Executive Daily Briefing            │
                   │  - Feedback & Personalization Preferences        │
                   │  - Human-in-the-Loop Review Controls             │
                   │  - Context-Aware Reply Draft Editor              │
                   │  - Demo Dataset Mode Toggle                      │
                   └────────────────────────┬─────────────────────────┘
                                            │  REST API (CORS-guarded)
                                            ▼
                   ┌──────────────────────────────────────────────────┐
                   │                 Express Backend                  │
                   │  - Google OAuth 2.0 (CSRF State-Protected)       │
                   │  - Multipart MIME Parser & HTML Sanitizer        │
                   │  - Hybrid Classifier + Explainable Priority      │
                   │  - Feedback & Rule Personalization Store         │
                   │  - Context-Aware Reply Generator                 │
                   │  - Action Task Extractor & Deduplicator          │
                   │  - PostgreSQL Database Layer (Prisma ORM)        │
                   │  - 5-Section Briefing Scheduler (Time-zone aware)│
                   └───────────────┬──────────────────┬───────────────┘
                                   │                  │
                                   ▼                  ▼
                    ┌──────────────────────┐  ┌───────────────────────┐
                    │  PostgreSQL Database │  │       Gmail API       │
                    │  - processed_emails  │  │  - Incremental Sync   │
                    │  - action_tasks      │  │  - Thread Context     │
                    │  - user_settings     │  │  - Drafts & Archival  │
                    │  - human_review      │  └───────────────────────┘
                    │  - digest_records    │
                    │  - sender_prefs      │
                    └──────────────────────┘
```

---

## 🐘 PostgreSQL Schema & Relational Models

The relational schema is defined in [prisma/schema.prisma](file:///c:/Users/Prakhya/Downloads/InboxPilot-Gmail/prisma/schema.prisma) with initial SQL migration at [prisma/migrations/0_init/migration.sql](file:///c:/Users/Prakhya/Downloads/InboxPilot-Gmail/prisma/migrations/0_init/migration.sql):

1. **`user_settings`**: Stores user tone, custom signatures, digest execution time (`HH:mm`), and time-zone configuration.
2. **`processed_emails`**: Stores incoming email metadata (subject, sender, timestamp, priority score, intent, category, recommended action, and extracted deadline). Indexed by `email`, `category`, and `priority_score`.
3. **`action_tasks`**: Tasks extracted from actionable emails with description, deadline, suggested step, and status (`Open`, `Completed`, `Snoozed`). Tied to `processed_emails` via foreign key cascade.
4. **`human_review_records`**: Quarantined security alerts, password resets, financial transactions, and prompt injection attempts with user resolution audit log.
5. **`sender_preferences`**: User-defined rules for specific senders (category override and priority boost).
6. **`email_feedback`**: Explicit email-level corrections made by the user.
7. **`digest_records`**: Tracks generated and delivered daily briefings. Enforces a compound unique constraint `(date_str, delivered)` to prevent duplicate deliveries.

---

## 🚀 Quickstart & Setup Instructions

### 1. Prerequisites
- **Node.js**: v20 or higher (v25 tested)
- **npm**
- **PostgreSQL**: v14+ instance (local or hosted e.g. Neon, Supabase, AWS RDS)

### 2. Configure Environment Variables
Copy `.env.example` to `.env`:
```powershell
cp .env.example .env
```
Update your credentials:
```env
# Primary PostgreSQL Connection
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/inboxpilot?schema=public

# Server & Client Ports
PORT=3001
CLIENT_URL=http://localhost:5173

# Google OAuth Credentials (Required only for live Gmail connection)
GOOGLE_CLIENT_ID=your-google-oauth-client-id
GOOGLE_CLIENT_SECRET=your-google-oauth-client-secret
GOOGLE_REDIRECT_URI=http://localhost:3001/auth/google/callback

# AI Provider ('rules' | 'gemini' | 'openai')
AI_PROVIDER=rules
AI_API_KEY=
AI_MODEL=

# Digest Scheduling
DIGEST_AUTO_SCHEDULE=true
DIGEST_TIME=17:00
DIGEST_TIMEZONE=UTC
DIGEST_CHANNEL=draft
```

### 3. Initialize Database & Run Migrations
Run the Prisma migration to deploy tables and indexes to PostgreSQL:
```powershell
npm run prisma:migrate
```
*(Or run `npx prisma db push` to synchronize directly with your database).*

### 4. Seed Synthetic Demo Data
Populate the database with synthetic demo emails, action tasks, and rules:
```powershell
npm run db:seed
```

*(Optional) Migrate existing JSON data to PostgreSQL:*
```powershell
npm run db:migrate-json
```

---

### 5. Running the Application

Open two terminal windows:

#### Terminal 1 — Backend API & Briefing Scheduler:
```powershell
npm run server
```

#### Terminal 2 — Frontend UI:
```powershell
npm run dev
```
Open `http://localhost:5173` in your browser.

---

## 🧪 Testing & Production Build

### Automated Test Suite:
Run the comprehensive test suite:
```powershell
npm test
```
The suite verifies:
1. Header parsing & sender extraction.
2. MIME multipart email body handling & HTML tag stripping.
3. Explainable priority intelligence & heuristic scoring (0–100).
4. Deadline extraction & missing deadline handling.
5. Action Center task persistence & duplicate prevention.
6. 5-section daily briefing grouping & formatting.
7. Feedback-based personalization & sender preference application.
8. Classification: critical security/financial triggers human review safeguards.
9. Classification: adversarial prompt injection neutralization.
10. AI provider failure & missing configuration graceful fallbacks.
11. Scheduler duplicate delivery prevention (idempotency).
12. Database connection management & resilient verification.

### Building for Production:
```powershell
npm run build
```
Generates clean, optimized client assets in `./dist`.
# Inbox-Pilot
Email Triage Agent
