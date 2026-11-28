import { getPrismaClient, verifyDatabaseConnection, disconnectDatabase } from './db.js';
import { sampleEmails } from './data/sampleEmails.js';

async function seed() {
  console.log('🌱 Starting InboxPilot database seed...');

  const dbStatus = await verifyDatabaseConnection();
  if (!dbStatus.connected) {
    console.error(`Cannot seed database: ${dbStatus.error}`);
    console.log('Please ensure PostgreSQL is running and DATABASE_URL is set in your .env file.');
    process.exit(1);
  }

  const prisma = getPrismaClient();

  // 1. Seed User Settings
  console.log('Seeding default user settings...');
  await prisma.userSetting.upsert({
    where: { id: 'default_user' },
    update: {},
    create: {
      id: 'default_user',
      aiProvider: 'rules',
      aiModel: 'gemini-1.5-flash',
      digestTime: '17:00',
      timeZone: 'UTC',
      userTone: 'Professional and concise',
      userSignature: '\n\nBest regards,\nInboxPilot User'
    }
  });

  // 2. Seed Synthetic Processed Emails (No personal emails)
  console.log(`Seeding ${sampleEmails.length} synthetic demo emails...`);
  for (const email of sampleEmails) {
    await prisma.processedEmail.upsert({
      where: { id: email.id },
      update: {
        subject: email.subject,
        category: email.category,
        priorityScore: email.priorityScore || 50,
        priorityLevel: email.priorityLevel || 'Normal'
      },
      create: {
        id: email.id,
        threadId: email.threadId,
        sender: email.sender,
        email: email.email,
        subject: email.subject,
        snippet: email.preview,
        bodyText: email.body,
        timeString: email.time,
        timestamp: BigInt(email.timestamp),
        isUnread: Boolean(email.unread),
        labels: email.labels,
        category: email.category,
        urgency: email.urgency,
        intent: email.intent,
        recommendedAction: email.recommendedAction,
        confidence: email.confidence,
        explanation: email.explanation,
        deadline: email.deadline,
        needsHumanReview: Boolean(email.needsHumanReview),
        humanReviewReason: email.humanReviewReason,
        priorityScore: email.priorityScore || 50,
        priorityLevel: email.priorityLevel || 'Normal',
        priorityExplanation: email.priorityExplanation,
        suggestedReply: email.suggestedReply,
        isDemo: true
      }
    });

    // Seed task for actionable emails
    if (email.category === 'Urgent' || email.recommendedAction === 'reply' || email.deadline) {
      const taskId = `task_${email.id}`;
      await prisma.actionTask.upsert({
        where: { id: taskId },
        update: {},
        create: {
          id: taskId,
          emailId: email.id,
          subject: email.subject,
          sender: email.sender,
          description: email.intent || email.explanation,
          deadline: email.deadline || 'No deadline detected',
          suggestedStep: email.category === 'Human review'
            ? 'Verify sender identity via independent channel'
            : (email.category === 'Urgent' ? 'Immediate sign-off' : 'Prepare and review draft reply'),
          status: 'Open'
        }
      });
    }

    // Seed human review record for sensitive emails
    if (email.needsHumanReview) {
      await prisma.humanReviewRecord.upsert({
        where: { emailId: email.id },
        update: {},
        create: {
          emailId: email.id,
          status: 'pending',
          resolution: email.humanReviewReason
        }
      });
    }
  }

  // 3. Seed sample sender preference rule
  console.log('Seeding sample sender preference rule...');
  await prisma.senderPreference.upsert({
    where: { senderEmail: 'sjenkins@google.com' },
    update: {},
    create: {
      senderEmail: 'sjenkins@google.com',
      category: 'Important',
      priorityBoost: 15,
      reason: 'Recruiter communication priority boost'
    }
  });

  console.log('✅ Seed completed successfully! Synthetic demo data loaded into PostgreSQL.');
  await disconnectDatabase();
}

seed().catch(err => {
  console.error('Seed script failed:', err);
  process.exit(1);
});
