import fs from 'node:fs/promises';
import path from 'node:path';
import { getPrismaClient, isDbConnected, verifyDatabaseConnection } from '../db.js';
import { config } from '../config.js';

export class AppRepository {
  constructor() {
    this.memoryState = {
      settings: {
        aiProvider: config.ai.provider,
        aiModel: config.ai.model,
        digestTime: config.digest.scheduledTime,
        timeZone: config.digest.timeZone,
        userTone: 'Professional and concise',
        userSignature: '\n\nBest regards,\nInboxPilot User',
        autoArchiveOnDraft: false
      },
      cachedEmails: [],
      tasks: {},
      reviews: {},
      preferences: { senderOverrides: {}, categoryOverrides: {} },
      digests: []
    };
    this.initialized = false;
  }

  async init() {
    if (this.initialized) return;
    
    // Check PostgreSQL connection
    const dbStatus = await verifyDatabaseConnection();
    if (dbStatus.connected) {
      console.log('🐘 PostgreSQL connected successfully. Using database repository.');
      // Ensure default user settings row exists
      const prisma = getPrismaClient();
      await prisma.userSetting.upsert({
        where: { id: 'default_user' },
        update: {},
        create: {
          id: 'default_user',
          aiProvider: config.ai.provider,
          aiModel: config.ai.model,
          digestTime: config.digest.scheduledTime,
          timeZone: config.digest.timeZone
        }
      });
    } else {
      console.warn(`⚠️ PostgreSQL not available (${dbStatus.error || 'No connection'}). Running in fallback mode.`);
      // Load fallback backup state if present
      try {
        const backupPath = path.resolve(process.cwd(), config.storage.backupJsonPath);
        const data = await fs.readFile(backupPath, 'utf8');
        const parsed = JSON.parse(data);
        this.memoryState = { ...this.memoryState, ...parsed };
      } catch {
        // use default memory state
      }
    }
    this.initialized = true;
  }

  // --- Settings ---
  async getSettings() {
    await this.init();
    if (isDbConnected()) {
      const prisma = getPrismaClient();
      const row = await prisma.userSetting.findUnique({ where: { id: 'default_user' } });
      if (row) {
        return {
          aiProvider: row.aiProvider,
          aiModel: row.aiModel,
          digestTime: row.digestTime,
          timeZone: row.timeZone,
          userTone: row.userTone,
          userSignature: row.userSignature,
          autoArchiveOnDraft: row.autoArchiveOnDraft
        };
      }
    }
    return { ...this.memoryState.settings };
  }

  async updateSettings(updates) {
    await this.init();
    if (isDbConnected()) {
      const prisma = getPrismaClient();
      const updated = await prisma.userSetting.upsert({
        where: { id: 'default_user' },
        update: updates,
        create: { id: 'default_user', ...updates }
      });
      return {
        aiProvider: updated.aiProvider,
        aiModel: updated.aiModel,
        digestTime: updated.digestTime,
        timeZone: updated.timeZone,
        userTone: updated.userTone,
        userSignature: updated.userSignature,
        autoArchiveOnDraft: updated.autoArchiveOnDraft
      };
    }
    this.memoryState.settings = { ...this.memoryState.settings, ...updates };
    return this.memoryState.settings;
  }

  // --- Cached Processed Emails ---
  async setCachedEmails(emails) {
    await this.init();
    if (isDbConnected()) {
      const prisma = getPrismaClient();
      for (const e of emails) {
        await prisma.processedEmail.upsert({
          where: { id: e.id },
          update: {
            threadId: e.threadId,
            sender: e.sender,
            email: e.email,
            toAddress: e.to,
            subject: e.subject,
            snippet: e.preview,
            bodyText: (e.body || '').slice(0, 5000),
            timeString: e.time,
            timestamp: BigInt(e.timestamp || Date.now()),
            isUnread: Boolean(e.unread),
            labels: e.labels || [],
            category: e.category || 'Routine',
            urgency: e.urgency || 'normal',
            intent: e.intent,
            recommendedAction: e.recommendedAction,
            confidence: typeof e.confidence === 'number' ? e.confidence : 0.85,
            explanation: e.explanation,
            deadline: e.deadline,
            needsHumanReview: Boolean(e.needsHumanReview),
            humanReviewReason: e.humanReviewReason,
            priorityScore: e.priorityScore || 50,
            priorityLevel: e.priorityLevel || 'Normal',
            priorityExplanation: e.priorityExplanation,
            suggestedReply: e.suggestedReply,
            preferenceApplied: e.preferenceApplied,
            isDemo: Boolean(e.isDemo)
          },
          create: {
            id: e.id,
            threadId: e.threadId,
            sender: e.sender,
            email: e.email,
            toAddress: e.to,
            subject: e.subject,
            snippet: e.preview,
            bodyText: (e.body || '').slice(0, 5000),
            timeString: e.time,
            timestamp: BigInt(e.timestamp || Date.now()),
            isUnread: Boolean(e.unread),
            labels: e.labels || [],
            category: e.category || 'Routine',
            urgency: e.urgency || 'normal',
            intent: e.intent,
            recommendedAction: e.recommendedAction,
            confidence: typeof e.confidence === 'number' ? e.confidence : 0.85,
            explanation: e.explanation,
            deadline: e.deadline,
            needsHumanReview: Boolean(e.needsHumanReview),
            humanReviewReason: e.humanReviewReason,
            priorityScore: e.priorityScore || 50,
            priorityLevel: e.priorityLevel || 'Normal',
            priorityExplanation: e.priorityExplanation,
            suggestedReply: e.suggestedReply,
            preferenceApplied: e.preferenceApplied,
            isDemo: Boolean(e.isDemo)
          }
        });
      }
    }
    this.memoryState.cachedEmails = emails;
  }

  async getCachedEmails() {
    await this.init();
    if (isDbConnected()) {
      const prisma = getPrismaClient();
      const rows = await prisma.processedEmail.findMany({
        orderBy: { timestamp: 'desc' },
        take: 100
      });
      if (rows && rows.length > 0) {
        return rows.map(r => ({
          id: r.id,
          threadId: r.threadId,
          sender: r.sender,
          email: r.email,
          to: r.toAddress,
          subject: r.subject,
          preview: r.snippet,
          body: r.bodyText,
          time: r.timeString,
          timestamp: Number(r.timestamp),
          unread: r.isUnread,
          labels: r.labels,
          category: r.category,
          urgency: r.urgency,
          intent: r.intent,
          recommendedAction: r.recommendedAction,
          confidence: r.confidence,
          explanation: r.explanation,
          deadline: r.deadline,
          needsHumanReview: r.needsHumanReview,
          humanReviewReason: r.humanReviewReason,
          priorityScore: r.priorityScore,
          priorityLevel: r.priorityLevel,
          priorityExplanation: r.priorityExplanation,
          suggestedReply: r.suggestedReply,
          preferenceApplied: r.preferenceApplied,
          isDemo: r.isDemo
        }));
      }
    }
    return this.memoryState.cachedEmails || [];
  }

  // --- Action Center Tasks ---
  async getTasks() {
    await this.init();
    if (isDbConnected()) {
      const prisma = getPrismaClient();
      const rows = await prisma.actionTask.findMany({
        orderBy: { createdAt: 'desc' }
      });
      return rows.map(t => ({
        id: t.id,
        emailId: t.emailId,
        subject: t.subject,
        sender: t.sender,
        description: t.description,
        deadline: t.deadline,
        suggestedStep: t.suggestedStep,
        status: t.status,
        updatedAt: t.updatedAt.toISOString()
      }));
    }
    return Object.values(this.memoryState.tasks || {});
  }

  async upsertTask(task) {
    await this.init();
    if (isDbConnected()) {
      const prisma = getPrismaClient();
      // Ensure email exists in processed_emails before referencing foreign key
      await prisma.processedEmail.upsert({
        where: { id: task.emailId },
        update: {},
        create: {
          id: task.emailId,
          sender: task.sender,
          email: `${task.sender.toLowerCase().replace(/\s+/g, '')}@example.com`,
          subject: task.subject,
          timestamp: BigInt(Date.now()),
          category: 'Important',
          urgency: 'normal'
        }
      });

      const existing = await prisma.actionTask.findUnique({ where: { id: task.id } });
      const statusToSave = existing ? existing.status : (task.status || 'Open');

      const saved = await prisma.actionTask.upsert({
        where: { id: task.id },
        update: {
          subject: task.subject,
          sender: task.sender,
          description: task.description,
          deadline: task.deadline || 'No deadline detected',
          suggestedStep: task.suggestedStep,
          status: statusToSave
        },
        create: {
          id: task.id,
          emailId: task.emailId,
          subject: task.subject,
          sender: task.sender,
          description: task.description,
          deadline: task.deadline || 'No deadline detected',
          suggestedStep: task.suggestedStep,
          status: statusToSave
        }
      });

      return {
        id: saved.id,
        emailId: saved.emailId,
        subject: saved.subject,
        sender: saved.sender,
        description: saved.description,
        deadline: saved.deadline,
        suggestedStep: saved.suggestedStep,
        status: saved.status,
        updatedAt: saved.updatedAt.toISOString()
      };
    }

    if (!this.memoryState.tasks) this.memoryState.tasks = {};
    const existing = this.memoryState.tasks[task.id];
    const status = existing ? existing.status : (task.status || 'Open');
    this.memoryState.tasks[task.id] = {
      ...task,
      status,
      updatedAt: new Date().toISOString()
    };
    return this.memoryState.tasks[task.id];
  }

  async updateTaskStatus(taskId, status) {
    await this.init();
    if (isDbConnected()) {
      const prisma = getPrismaClient();
      const updated = await prisma.actionTask.update({
        where: { id: taskId },
        data: { status }
      });
      return {
        id: updated.id,
        emailId: updated.emailId,
        subject: updated.subject,
        sender: updated.sender,
        description: updated.description,
        deadline: updated.deadline,
        suggestedStep: updated.suggestedStep,
        status: updated.status,
        updatedAt: updated.updatedAt.toISOString()
      };
    }

    if (this.memoryState.tasks && this.memoryState.tasks[taskId]) {
      this.memoryState.tasks[taskId].status = status;
      this.memoryState.tasks[taskId].updatedAt = new Date().toISOString();
      return this.memoryState.tasks[taskId];
    }
    return null;
  }

  // --- Human Review Records ---
  async getReviews() {
    await this.init();
    if (isDbConnected()) {
      const prisma = getPrismaClient();
      const rows = await prisma.humanReviewRecord.findMany();
      const map = {};
      for (const r of rows) {
        map[r.emailId] = {
          status: r.status,
          resolution: r.resolution,
          newCategory: r.newCategory,
          updatedAt: r.updatedAt.toISOString()
        };
      }
      return map;
    }
    return this.memoryState.reviews || {};
  }

  async updateReview(emailId, reviewData) {
    await this.init();
    if (isDbConnected()) {
      const prisma = getPrismaClient();
      // Ensure email exists in DB
      await prisma.processedEmail.upsert({
        where: { id: emailId },
        update: {},
        create: {
          id: emailId,
          sender: 'Review Item',
          email: 'review@inboxpilot.local',
          subject: 'Human Review Target',
          timestamp: BigInt(Date.now()),
          category: 'Human review',
          urgency: 'critical'
        }
      });

      const saved = await prisma.humanReviewRecord.upsert({
        where: { emailId },
        update: {
          status: reviewData.status,
          resolution: reviewData.resolution,
          newCategory: reviewData.newCategory,
          reviewedAt: new Date()
        },
        create: {
          emailId,
          status: reviewData.status,
          resolution: reviewData.resolution,
          newCategory: reviewData.newCategory,
          reviewedAt: new Date()
        }
      });

      return {
        status: saved.status,
        resolution: saved.resolution,
        newCategory: saved.newCategory,
        updatedAt: saved.updatedAt.toISOString()
      };
    }

    this.memoryState.reviews[emailId] = {
      ...(this.memoryState.reviews[emailId] || {}),
      ...reviewData,
      updatedAt: new Date().toISOString()
    };
    return this.memoryState.reviews[emailId];
  }

  // --- Feedback & Personalization Preferences ---
  async getPreferences() {
    await this.init();
    if (isDbConnected()) {
      const prisma = getPrismaClient();
      const senderRows = await prisma.senderPreference.findMany();
      const feedbackRows = await prisma.emailFeedback.findMany();

      const senderOverrides = {};
      senderRows.forEach(r => {
        senderOverrides[r.senderEmail] = {
          category: r.category,
          priorityBoost: r.priorityBoost,
          reason: r.reason,
          updatedAt: r.updatedAt.toISOString()
        };
      });

      const categoryOverrides = {};
      feedbackRows.forEach(r => {
        categoryOverrides[r.emailId] = {
          category: r.category,
          priorityScore: r.priorityScore,
          reason: r.reason,
          updatedAt: r.updatedAt.toISOString()
        };
      });

      return { senderOverrides, categoryOverrides };
    }
    return this.memoryState.preferences || { senderOverrides: {}, categoryOverrides: {} };
  }

  async saveSenderPreference(senderEmail, { category, priorityBoost = 0, reason = '' }) {
    await this.init();
    const key = senderEmail.toLowerCase().trim();
    if (isDbConnected()) {
      const prisma = getPrismaClient();
      const saved = await prisma.senderPreference.upsert({
        where: { senderEmail: key },
        update: { category, priorityBoost, reason },
        create: { senderEmail: key, category, priorityBoost, reason }
      });
      return {
        category: saved.category,
        priorityBoost: saved.priorityBoost,
        reason: saved.reason,
        updatedAt: saved.updatedAt.toISOString()
      };
    }

    if (!this.memoryState.preferences) this.memoryState.preferences = { senderOverrides: {}, categoryOverrides: {} };
    this.memoryState.preferences.senderOverrides[key] = {
      category,
      priorityBoost,
      reason,
      updatedAt: new Date().toISOString()
    };
    return this.memoryState.preferences.senderOverrides[key];
  }

  async saveEmailFeedback(emailId, { category, priorityScore, reason = '' }) {
    await this.init();
    if (isDbConnected()) {
      const prisma = getPrismaClient();
      await prisma.processedEmail.upsert({
        where: { id: emailId },
        update: {},
        create: {
          id: emailId,
          sender: 'Feedback Target',
          email: 'feedback@inboxpilot.local',
          subject: 'Feedback Email',
          timestamp: BigInt(Date.now()),
          category,
          urgency: 'normal'
        }
      });

      const saved = await prisma.emailFeedback.upsert({
        where: { emailId },
        update: { category, priorityScore, reason },
        create: { emailId, category, priorityScore, reason }
      });
      return {
        category: saved.category,
        priorityScore: saved.priorityScore,
        reason: saved.reason,
        updatedAt: saved.updatedAt.toISOString()
      };
    }

    if (!this.memoryState.preferences) this.memoryState.preferences = { senderOverrides: {}, categoryOverrides: {} };
    this.memoryState.preferences.categoryOverrides[emailId] = {
      category,
      priorityScore,
      reason,
      updatedAt: new Date().toISOString()
    };
    return this.memoryState.preferences.categoryOverrides[emailId];
  }

  // --- Executive Daily Briefing Records ---
  async getDigests() {
    await this.init();
    if (isDbConnected()) {
      const prisma = getPrismaClient();
      const rows = await prisma.digestRecord.findMany({
        orderBy: { createdAt: 'desc' },
        take: 50
      });
      return rows.map(r => ({
        id: r.id,
        dateStr: r.dateStr,
        timeZone: r.timeZone,
        counts: {
          total: r.totalProcessed,
          requiresActionToday: r.actionToday,
          repliesToPrepare: r.repliesToPrepare,
          upcomingDeadlines: r.deadlinesCount,
          waitingForResponse: r.waitingCount,
          informational: r.routineCount
        },
        contentMarkdown: r.contentMarkdown,
        delivered: r.delivered,
        deliveredAt: r.deliveredAt ? r.deliveredAt.toISOString() : null,
        deliveryChannel: r.deliveryChannel,
        draftId: r.draftId,
        createdAt: r.createdAt.toISOString()
      }));
    }
    return this.memoryState.digests || [];
  }

  async saveDigest(digest) {
    await this.init();
    if (isDbConnected()) {
      const prisma = getPrismaClient();
      const counts = digest.counts || {};
      const saved = await prisma.digestRecord.upsert({
        where: { id: digest.id },
        update: {
          delivered: Boolean(digest.delivered),
          deliveredAt: digest.deliveredAt ? new Date(digest.deliveredAt) : null,
          draftId: digest.draftId || null
        },
        create: {
          id: digest.id,
          dateStr: digest.dateStr,
          timeZone: digest.timeZone || 'UTC',
          totalProcessed: counts.total || 0,
          actionToday: counts.requiresActionToday || counts.urgent || 0,
          repliesToPrepare: counts.repliesToPrepare || counts.routine || 0,
          deadlinesCount: counts.upcomingDeadlines || 0,
          waitingCount: counts.waitingForResponse || 0,
          routineCount: counts.informational || counts.promotional || 0,
          contentMarkdown: digest.contentMarkdown || '',
          delivered: Boolean(digest.delivered),
          deliveredAt: digest.deliveredAt ? new Date(digest.deliveredAt) : null,
          deliveryChannel: digest.deliveryChannel || 'draft',
          draftId: digest.draftId || null
        }
      });
      return digest;
    }

    this.memoryState.digests = [digest, ...(this.memoryState.digests || [])].slice(0, 50);
    return digest;
  }

  async clearAll() {
    await this.init();
    if (isDbConnected()) {
      const prisma = getPrismaClient();
      await prisma.actionTask.deleteMany();
      await prisma.humanReviewRecord.deleteMany();
      await prisma.emailFeedback.deleteMany();
      await prisma.senderPreference.deleteMany();
      await prisma.digestRecord.deleteMany();
      await prisma.processedEmail.deleteMany();
    }
    this.memoryState.tasks = {};
    this.memoryState.reviews = {};
    this.memoryState.preferences = { senderOverrides: {}, categoryOverrides: {} };
    this.memoryState.digests = [];
    this.memoryState.cachedEmails = [];
  }
}

export const store = new AppRepository();
