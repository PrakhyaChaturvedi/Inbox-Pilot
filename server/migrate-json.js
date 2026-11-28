import fs from 'node:fs/promises';
import path from 'node:path';
import { getPrismaClient, verifyDatabaseConnection, disconnectDatabase } from './db.js';
import { config } from './config.js';

async function migrateJsonToPostgres() {
  console.log('📦 Starting JSON to PostgreSQL migration...');

  const dbStatus = await verifyDatabaseConnection();
  if (!dbStatus.connected) {
    console.error(`Database not connected: ${dbStatus.error}`);
    console.log('Please check your DATABASE_URL in .env before running migration.');
    process.exit(1);
  }

  const backupPath = path.resolve(process.cwd(), config.storage.backupJsonPath);
  let jsonData = null;
  try {
    const raw = await fs.readFile(backupPath, 'utf8');
    jsonData = JSON.parse(raw);
  } catch (err) {
    console.log(`No backup JSON file found at ${backupPath}. Nothing to migrate.`);
    process.exit(0);
  }

  const prisma = getPrismaClient();

  // 1. Migrate settings
  if (jsonData.settings) {
    console.log('Migrating user settings...');
    await prisma.userSetting.upsert({
      where: { id: 'default_user' },
      update: jsonData.settings,
      create: { id: 'default_user', ...jsonData.settings }
    });
  }

  // 2. Migrate cached emails
  if (Array.isArray(jsonData.cachedEmails)) {
    console.log(`Migrating ${jsonData.cachedEmails.length} cached emails...`);
    for (const e of jsonData.cachedEmails) {
      await prisma.processedEmail.upsert({
        where: { id: e.id },
        update: {},
        create: {
          id: e.id,
          threadId: e.threadId,
          sender: e.sender || 'Unknown',
          email: e.email || 'unknown@example.com',
          subject: e.subject || '(No subject)',
          snippet: e.preview,
          bodyText: e.body,
          timestamp: BigInt(e.timestamp || Date.now()),
          isUnread: Boolean(e.unread),
          category: e.category || 'Routine',
          urgency: e.urgency || 'normal',
          intent: e.intent,
          recommendedAction: e.recommendedAction,
          confidence: e.confidence || 0.85,
          explanation: e.explanation,
          deadline: e.deadline,
          needsHumanReview: Boolean(e.needsHumanReview),
          humanReviewReason: e.humanReviewReason,
          priorityScore: e.priorityScore || 50,
          priorityLevel: e.priorityLevel || 'Normal',
          priorityExplanation: e.priorityExplanation,
          suggestedReply: e.suggestedReply,
          isDemo: Boolean(e.isDemo)
        }
      });
    }
  }

  // 3. Migrate tasks
  if (jsonData.tasks) {
    const tasks = Object.values(jsonData.tasks);
    console.log(`Migrating ${tasks.length} action tasks...`);
    for (const t of tasks) {
      // Ensure email exists first
      await prisma.processedEmail.upsert({
        where: { id: t.emailId },
        update: {},
        create: {
          id: t.emailId,
          sender: t.sender || 'Unknown',
          email: 'unknown@example.com',
          subject: t.subject || 'Task Subject',
          timestamp: BigInt(Date.now()),
          category: 'Important',
          urgency: 'normal'
        }
      });

      await prisma.actionTask.upsert({
        where: { id: t.id },
        update: { status: t.status },
        create: {
          id: t.id,
          emailId: t.emailId,
          subject: t.subject,
          sender: t.sender,
          description: t.description,
          deadline: t.deadline || 'No deadline detected',
          suggestedStep: t.suggestedStep || 'Followup',
          status: t.status || 'Open'
        }
      });
    }
  }

  // 4. Migrate preferences
  if (jsonData.preferences) {
    if (jsonData.preferences.senderOverrides) {
      for (const [senderEmail, pref] of Object.entries(jsonData.preferences.senderOverrides)) {
        await prisma.senderPreference.upsert({
          where: { senderEmail },
          update: pref,
          create: { senderEmail, ...pref }
        });
      }
    }
  }

  // 5. Migrate digests
  if (Array.isArray(jsonData.digests)) {
    console.log(`Migrating ${jsonData.digests.length} digest records...`);
    for (const d of jsonData.digests) {
      await prisma.digestRecord.upsert({
        where: { id: d.id },
        update: {},
        create: {
          id: d.id,
          dateStr: d.dateStr,
          timeZone: d.timeZone || 'UTC',
          contentMarkdown: d.contentMarkdown || '',
          delivered: Boolean(d.delivered),
          draftId: d.draftId || null
        }
      });
    }
  }

  console.log('✅ JSON migration to PostgreSQL completed successfully!');
  await disconnectDatabase();
}

migrateJsonToPostgres().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
