-- CreateTable user_settings
CREATE TABLE IF NOT EXISTS "user_settings" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default_user',
    "aiProvider" TEXT NOT NULL DEFAULT 'rules',
    "aiModel" TEXT NOT NULL DEFAULT 'gemini-1.5-flash',
    "digestTime" TEXT NOT NULL DEFAULT '17:00',
    "timeZone" TEXT NOT NULL DEFAULT 'UTC',
    "userTone" TEXT NOT NULL DEFAULT 'Professional and concise',
    "userSignature" TEXT NOT NULL DEFAULT E'\n\nBest regards,\nInboxPilot User',
    "autoArchiveOnDraft" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable processed_emails
CREATE TABLE IF NOT EXISTS "processed_emails" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "threadId" TEXT,
    "sender" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "to_address" TEXT,
    "subject" TEXT NOT NULL,
    "snippet" TEXT,
    "body_text" TEXT,
    "time_string" TEXT,
    "timestamp" BIGINT NOT NULL,
    "is_unread" BOOLEAN NOT NULL DEFAULT false,
    "labels" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "category" TEXT NOT NULL DEFAULT 'Routine',
    "urgency" TEXT NOT NULL DEFAULT 'normal',
    "intent" TEXT,
    "recommended_action" TEXT,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0.85,
    "explanation" TEXT,
    "deadline" TEXT,
    "needs_human_review" BOOLEAN NOT NULL DEFAULT false,
    "human_review_reason" TEXT,
    "priority_score" INTEGER NOT NULL DEFAULT 50,
    "priority_level" TEXT NOT NULL DEFAULT 'Normal',
    "priority_explanation" TEXT,
    "suggested_reply" TEXT,
    "preference_applied" TEXT,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL
);

-- CreateTable action_tasks
CREATE TABLE IF NOT EXISTS "action_tasks" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email_id" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "sender" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "deadline" TEXT NOT NULL DEFAULT 'No deadline detected',
    "suggested_step" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Open',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "action_tasks_email_id_fkey" FOREIGN KEY ("email_id") REFERENCES "processed_emails" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable human_review_records
CREATE TABLE IF NOT EXISTS "human_review_records" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email_id" TEXT NOT NULL UNIQUE,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "resolution" TEXT,
    "new_category" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "human_review_records_email_id_fkey" FOREIGN KEY ("email_id") REFERENCES "processed_emails" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable sender_preferences
CREATE TABLE IF NOT EXISTS "sender_preferences" (
    "sender_email" TEXT NOT NULL PRIMARY KEY,
    "category" TEXT NOT NULL,
    "priority_boost" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL
);

-- CreateTable email_feedback
CREATE TABLE IF NOT EXISTS "email_feedback" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email_id" TEXT NOT NULL UNIQUE,
    "category" TEXT NOT NULL,
    "priority_score" INTEGER,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "email_feedback_email_id_fkey" FOREIGN KEY ("email_id") REFERENCES "processed_emails" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable digest_records
CREATE TABLE IF NOT EXISTS "digest_records" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date_str" TEXT NOT NULL,
    "time_zone" TEXT NOT NULL,
    "total_processed" INTEGER NOT NULL DEFAULT 0,
    "action_today" INTEGER NOT NULL DEFAULT 0,
    "replies_to_prepare" INTEGER NOT NULL DEFAULT 0,
    "deadlines_count" INTEGER NOT NULL DEFAULT 0,
    "waiting_count" INTEGER NOT NULL DEFAULT 0,
    "routine_count" INTEGER NOT NULL DEFAULT 0,
    "content_markdown" TEXT NOT NULL,
    "delivered" BOOLEAN NOT NULL DEFAULT false,
    "delivered_at" TIMESTAMP(3),
    "delivery_channel" TEXT NOT NULL DEFAULT 'draft',
    "draft_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "unique_delivered_per_day" UNIQUE ("date_str", "delivered")
);

-- Indexes
CREATE INDEX IF NOT EXISTS "processed_emails_email_idx" ON "processed_emails"("email");
CREATE INDEX IF NOT EXISTS "processed_emails_category_idx" ON "processed_emails"("category");
CREATE INDEX IF NOT EXISTS "processed_emails_priority_score_idx" ON "processed_emails"("priority_score");
CREATE INDEX IF NOT EXISTS "processed_emails_needs_human_review_idx" ON "processed_emails"("needs_human_review");
CREATE INDEX IF NOT EXISTS "action_tasks_status_idx" ON "action_tasks"("status");
CREATE INDEX IF NOT EXISTS "action_tasks_email_id_idx" ON "action_tasks"("email_id");
CREATE INDEX IF NOT EXISTS "human_review_records_status_idx" ON "human_review_records"("status");
CREATE INDEX IF NOT EXISTS "digest_records_date_str_idx" ON "digest_records"("date_str");
