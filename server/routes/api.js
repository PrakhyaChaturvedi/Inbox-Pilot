import { Router } from 'express';
import { gmailService } from '../services/gmail.js';
import { classifierService } from '../services/classifier.js';
import { replyService } from '../services/reply.js';
import { digestService } from '../services/digest.js';
import { store } from '../services/store.js';
import { sampleEmails } from '../data/sampleEmails.js';
import { config } from '../config.js';

export const apiRouter = Router();

// 1. Connection & Profile status
apiRouter.get('/status', async (_req, res) => {
  try {
    const profile = await gmailService.getProfile();
    const settings = await store.getSettings();
    const tasks = await store.getTasks();
    const preferences = await store.getPreferences();

    res.json({
      ...profile,
      aiProvider: config.ai.provider,
      hasAiKey: Boolean(config.ai.apiKey),
      settings,
      taskCount: {
        open: tasks.filter(t => t.status === 'Open').length,
        completed: tasks.filter(t => t.status === 'Completed').length,
        snoozed: tasks.filter(t => t.status === 'Snoozed').length
      },
      preferences
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 2. Disconnect
apiRouter.post('/disconnect', async (_req, res) => {
  try {
    await gmailService.disconnect();
    await store.clearAll();
    res.json({ ok: true, message: 'Disconnected and session cleared.' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Helper: sync tasks from actionable emails (Feature 2)
async function syncTasksFromEmails(emails) {
  for (const e of emails) {
    if (e.category === 'Urgent' || e.recommendedAction === 'reply' || e.deadline) {
      const taskId = `task_${e.id}`;
      let suggestedStep = 'Prepare reply';
      if (e.category === 'Human review') suggestedStep = 'Verify sender identity via independent channel';
      else if (e.category === 'Urgent') suggestedStep = 'Immediate sign-off or action required';
      else if (e.category === 'Important') suggestedStep = 'Check calendar availability and respond';

      await store.upsertTask({
        id: taskId,
        emailId: e.id,
        subject: e.subject,
        sender: e.sender,
        description: e.intent || e.explanation,
        deadline: e.deadline || 'No deadline detected',
        suggestedStep
      });
    }
  }
}

// 3. Email retrieval with pagination & smart classification
apiRouter.get('/emails', async (req, res) => {
  try {
    const isDemo = req.query.demo === 'true';
    let rawEmails = [];
    let nextPageToken = null;
    let resultSizeEstimate = 0;

    if (isDemo) {
      rawEmails = sampleEmails;
      resultSizeEstimate = sampleEmails.length;
    } else {
      const gmail = await gmailService.getClient();
      if (!gmail) {
        return res.status(401).json({
          error: 'Gmail is not connected. Connect your Google account or switch to Demo Mode.',
          connected: false
        });
      }

      const fetchRes = await gmailService.fetchMessages({
        maxResults: req.query.limit || 30,
        pageToken: req.query.pageToken || null,
        query: req.query.q || 'in:inbox -in:trash'
      });

      rawEmails = fetchRes.messages;
      nextPageToken = fetchRes.nextPageToken;
      resultSizeEstimate = fetchRes.resultSizeEstimate;
    }

    // Load reviews from store
    const reviews = await store.getReviews();

    // Enrich each email with classification, priority scoring, reply recommendation, and review metadata
    const enriched = await Promise.all(rawEmails.map(async (email) => {
      let classification = await classifierService.classify(email);

      // Check human review queue resolution
      const reviewRecord = reviews[email.id];
      if (reviewRecord) {
        classification.reviewStatus = reviewRecord.status;
        classification.reviewResolution = reviewRecord.resolution;
      } else if (classification.needsHumanReview) {
        classification.reviewStatus = 'pending';
      }

      // Generate suggested reply
      const reply = await replyService.generateDraft({ ...email, ...classification });

      return {
        ...email,
        ...classification,
        suggestedReply: reply
      };
    }));

    // Cache the enriched list
    await store.setCachedEmails(enriched);

    // Sync tasks for Feature 2
    await syncTasksFromEmails(enriched);

    res.json({
      emails: enriched,
      nextPageToken,
      resultSizeEstimate,
      isDemo
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 4. Mark read
apiRouter.post('/mark-read', async (req, res) => {
  try {
    const { id, isDemo } = req.body;
    if (!id) return res.status(400).json({ error: 'Email id is required' });
    if (!isDemo) {
      await gmailService.markAsRead(id);
    }
    res.json({ ok: true, id });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 5. Archive
apiRouter.post('/archive', async (req, res) => {
  try {
    const { id, isDemo } = req.body;
    if (!id) return res.status(400).json({ error: 'Email id is required' });
    if (!isDemo) {
      await gmailService.archive(id);
    }
    res.json({ ok: true, id });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 6. Save Draft
apiRouter.post('/drafts', async (req, res) => {
  try {
    const { to, subject, body, threadId, isDemo } = req.body;
    if (!to || !subject || !body) {
      return res.status(400).json({ error: 'Recipient, subject, and body are required.' });
    }

    if (isDemo) {
      return res.json({
        ok: true,
        draftId: `demo_draft_${Date.now()}`,
        message: 'Saved in Demo Mode (Simulated Gmail Draft. Not sent).'
      });
    }

    const result = await gmailService.createDraft({ to, subject, body, threadId });
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 7. Contextual Reply Regeneration
apiRouter.post('/generate-reply', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email object is required.' });

    let threadContext = [];
    if (email.threadId && !req.body.isDemo) {
      threadContext = await gmailService.fetchThreadContext(email.threadId);
    }

    const reply = await replyService.generateDraft(email, threadContext);
    res.json({ reply });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 8. Human Review Queue Actions
apiRouter.post('/review-action', async (req, res) => {
  try {
    const { emailId, action, newCategory, notes } = req.body;
    if (!emailId || !action) {
      return res.status(400).json({ error: 'emailId and action are required.' });
    }

    const reviewData = {
      status: action === 'approve' ? 'approved' : (action === 'dismiss' ? 'dismissed' : 'reclassified'),
      resolution: notes || `Marked ${action} by user`,
      newCategory: newCategory || null
    };

    const saved = await store.updateReview(emailId, reviewData);
    res.json({ ok: true, review: saved });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 9. Feature 2: Action Center Tasks endpoints
apiRouter.get('/tasks', async (_req, res) => {
  try {
    const tasks = await store.getTasks();
    res.json({ tasks });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

apiRouter.post('/tasks/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body; // 'Open' | 'Completed' | 'Snoozed'
    if (!['Open', 'Completed', 'Snoozed'].includes(status)) {
      return res.status(400).json({ error: 'Status must be Open, Completed, or Snoozed' });
    }
    const updated = await store.updateTaskStatus(id, status);
    if (!updated) return res.status(404).json({ error: 'Task not found' });
    res.json({ ok: true, task: updated });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 10. Feature 4: Feedback & Personalization Preferences
apiRouter.get('/preferences', async (_req, res) => {
  try {
    const preferences = await store.getPreferences();
    res.json({ preferences });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

apiRouter.post('/preferences/sender', async (req, res) => {
  try {
    const { senderEmail, category, priorityBoost, reason } = req.body;
    if (!senderEmail || !category) {
      return res.status(400).json({ error: 'senderEmail and category are required' });
    }
    const saved = await store.saveSenderPreference(senderEmail, { category, priorityBoost, reason });
    res.json({ ok: true, rule: saved });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

apiRouter.post('/feedback', async (req, res) => {
  try {
    const { emailId, category, priorityScore, reason, applyToSender, senderEmail } = req.body;
    if (!emailId || !category) {
      return res.status(400).json({ error: 'emailId and category are required' });
    }

    const saved = await store.saveEmailFeedback(emailId, { category, priorityScore, reason });
    if (applyToSender && senderEmail) {
      await store.saveSenderPreference(senderEmail, {
        category,
        priorityBoost: category === 'Urgent' ? 20 : (category === 'Important' ? 10 : 0),
        reason: `Auto-rule created from feedback on ${emailId}`
      });
    }

    res.json({ ok: true, feedback: saved });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 11. Daily Digest: Manual trigger & Preview (Feature 3)
apiRouter.post('/digest/generate', async (req, res) => {
  try {
    const { emails, isDemo, deliver } = req.body;
    const profile = await gmailService.getProfile();
    const emailList = emails && emails.length > 0 ? emails : await store.getCachedEmails();

    if (!emailList || emailList.length === 0) {
      return res.status(400).json({ error: 'No emails available to compile digest. Sync your inbox or sample emails first.' });
    }

    const result = await digestService.generateAndDeliver({
      emails: emailList,
      userEmail: profile.email || 'user@example.com',
      forceDelivery: Boolean(deliver && !isDemo)
    });

    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 12. Digest history
apiRouter.get('/digest/history', async (_req, res) => {
  try {
    const digests = await store.getDigests();
    res.json({ digests });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 13. User Settings (get and update)
apiRouter.get('/settings', async (_req, res) => {
  try {
    const settings = await store.getSettings();
    res.json({ settings });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

apiRouter.post('/settings', async (req, res) => {
  try {
    const updated = await store.updateSettings(req.body);
    res.json({ ok: true, settings: updated });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});
