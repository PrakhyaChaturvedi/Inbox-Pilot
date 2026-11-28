import { config } from '../config.js';
import { store } from './store.js';
import { gmailService } from './gmail.js';

export class DigestService {
  constructor() {
    this.timer = null;
    this.lastRunDate = null;
  }

  // Pure logic: build structured 5-section daily briefing from emails
  buildDigest({ emails = [], dateStr = new Date().toLocaleDateString(), timeZone = 'UTC' }) {
    // 1. Deduplicate by message ID
    const uniqueMap = new Map();
    for (const e of emails) {
      if (!uniqueMap.has(e.id)) {
        uniqueMap.set(e.id, e);
      }
    }
    const cleanList = Array.from(uniqueMap.values());

    // 2. Feature 3: Partition into 5 distinct cognitive categories
    // 1. Requires Action Today (Urgent or Critical Human Review)
    const requiresActionToday = cleanList.filter(e =>
      e.urgency === 'critical' ||
      e.category === 'Urgent' ||
      (e.deadline && /today|2:00|immediately|asap|eod/i.test(e.deadline))
    );

    // 2. Replies to Prepare (Recommended action 'reply', excluding what's already in Action Today)
    const repliesToPrepare = cleanList.filter(e =>
      e.recommendedAction === 'reply' && !requiresActionToday.some(r => r.id === e.id)
    );

    // 3. Upcoming Deadlines (Has explicit deadline, regardless of category)
    const upcomingDeadlines = cleanList.filter(e => Boolean(e.deadline));

    // 4. Waiting for a Response (Outbound inquiry context or pending status)
    const waitingForResponse = cleanList.filter(e =>
      /followup|waiting|status update|confirmation|sent/i.test(e.subject + ' ' + (e.body || '')) &&
      !requiresActionToday.some(r => r.id === e.id)
    );

    // 5. Informational & Routine Emails
    const informationalEmails = cleanList.filter(e =>
      e.category === 'Routine' || e.category === 'Promotional' || e.recommendedAction === 'archive suggestion'
    );

    // 3. Construct human-readable Markdown digest
    const lines = [
      `# 📬 InboxPilot Executive Daily Briefing — ${dateStr}`,
      `*Generated at ${new Date().toLocaleTimeString()} (${timeZone})*`,
      '',
      `### 📊 Digest Overview`,
      `- Total Emails Processed: **${cleanList.length}**`,
      `- Requires Action Today: **${requiresActionToday.length}**`,
      `- Replies to Prepare: **${repliesToPrepare.length}**`,
      `- Upcoming Deadlines: **${upcomingDeadlines.length}**`,
      `- Informational / Archive Candidates: **${informationalEmails.length}**`,
      ''
    ];

    // Section 1: Requires action today
    lines.push('### 1. 🚨 Requires Action Today');
    if (requiresActionToday.length > 0) {
      requiresActionToday.forEach((e, idx) => {
        lines.push(`${idx + 1}. **${e.sender}**: *${e.subject}* [Priority: ${e.priorityScore || 85}/100]`);
        lines.push(`   - **Reason for Urgency**: ${e.explanation}`);
        lines.push(`   - **Next Action**: ${e.recommendedAction || 'Review immediately'}`);
        if (e.deadline) lines.push(`   - **Deadline**: ${e.deadline}`);
        lines.push(`   - [Open in Gmail](https://mail.google.com/mail/u/0/#inbox/${e.id})`);
      });
    } else {
      lines.push('*(No critical emergencies or same-day blockers detected today.)*');
    }
    lines.push('');

    // Section 2: Replies to prepare
    lines.push('### 2. ✍️ Replies to Prepare');
    if (repliesToPrepare.length > 0) {
      repliesToPrepare.forEach((e, idx) => {
        lines.push(`${idx + 1}. **${e.sender}**: *${e.subject}*`);
        lines.push(`   - **Topic/Intent**: ${e.intent || e.explanation}`);
        lines.push(`   - **Recommended Action**: Review suggested draft in InboxPilot before sending.`);
      });
    } else {
      lines.push('*(No pending routine replies waiting in the queue.)*');
    }
    lines.push('');

    // Section 3: Upcoming deadlines
    lines.push('### 3. ⏰ Upcoming Deadlines');
    if (upcomingDeadlines.length > 0) {
      upcomingDeadlines.forEach((e, idx) => {
        lines.push(`- **${e.deadline}**: ${e.subject} *(Sender: ${e.sender})*`);
      });
    } else {
      lines.push('*(No explicit upcoming dates or deadlines detected.)*');
    }
    lines.push('');

    // Section 4: Waiting for a response
    lines.push('### 4. ⏳ Waiting for a Response / Coordination');
    if (waitingForResponse.length > 0) {
      waitingForResponse.forEach((e, idx) => {
        lines.push(`- **${e.sender}**: *${e.subject}* (${e.intent || 'Status sync'})`);
      });
    } else {
      lines.push('*(No pending outbound responses flagged for follow-up.)*');
    }
    lines.push('');

    // Section 5: Informational emails
    lines.push('### 5. 📰 Informational & Routine Emails');
    if (informationalEmails.length > 0) {
      lines.push(`*${informationalEmails.length} messages categorized as routine or promotional newsletters.*`);
      const sampleSenders = Array.from(new Set(informationalEmails.map(e => e.sender))).slice(0, 5);
      lines.push(`*Key senders:* ${sampleSenders.join(', ')}`);
    } else {
      lines.push('*(No routine or informational emails received.)*');
    }
    lines.push('');

    lines.push('---');
    lines.push('*Notice: InboxPilot generates briefings and drafts for review. Replies are never dispatched without explicit user confirmation.*');

    const markdown = lines.join('\n');

    return {
      id: `digest_${Date.now()}`,
      createdAt: new Date().toISOString(),
      dateStr,
      timeZone,
      counts: {
        total: cleanList.length,
        requiresActionToday: requiresActionToday.length,
        repliesToPrepare: repliesToPrepare.length,
        upcomingDeadlines: upcomingDeadlines.length,
        waitingForResponse: waitingForResponse.length,
        informational: informationalEmails.length
      },
      contentMarkdown: markdown,
      delivered: false,
      deliveryChannel: config.digest.deliveryChannel
    };
  }

  // Generate and optionally persist/deliver
  async generateAndDeliver({ emails, userEmail, forceDelivery = false }) {
    const settings = await store.getSettings();
    const today = new Date().toISOString().slice(0, 10);

    // Idempotency check: if already generated and delivered today, avoid duplicate unless forced
    const history = await store.getDigests();
    const existingToday = history.find(d => d.dateStr === today && d.delivered);
    if (existingToday && !forceDelivery) {
      return {
        digest: existingToday,
        status: 'already_delivered',
        message: 'A digest has already been delivered for today.'
      };
    }

    const digest = this.buildDigest({
      emails,
      dateStr: today,
      timeZone: settings.timeZone || config.digest.timeZone
    });

    // Save to store
    await store.saveDigest(digest);

    // Delivery channel check
    if (userEmail && (forceDelivery || config.digest.deliveryChannel === 'draft')) {
      try {
        const subject = `[InboxPilot Daily Briefing] ${today} Summary`;
        const res = await gmailService.createDraft({
          to: userEmail,
          subject,
          body: digest.contentMarkdown
        });

        digest.delivered = true;
        digest.deliveredAt = new Date().toISOString();
        digest.draftId = res.draftId;
        await store.saveDigest(digest);

        return {
          digest,
          status: 'delivered_draft',
          message: `Digest saved as Gmail draft (${res.draftId}) for ${userEmail}. Not sent automatically.`
        };
      } catch (err) {
        console.error('Failed to deliver digest to Gmail draft:', err.message);
        return {
          digest,
          status: 'delivery_failed',
          error: err.message
        };
      }
    }

    return {
      digest,
      status: 'generated',
      message: 'Digest generated and stored as preview.'
    };
  }

  // Durable scheduler loop (runs every minute in-process, checks against configured HH:mm in user timeZone)
  initScheduler() {
    if (this.timer) clearInterval(this.timer);

    this.timer = setInterval(async () => {
      try {
        const settings = await store.getSettings();
        const targetTime = settings.digestTime || '17:00'; // "17:00"
        const tz = settings.timeZone || 'UTC';

        // Check current time in target timeZone
        const now = new Date();
        const formatter = new Intl.DateTimeFormat('en-GB', {
          timeZone: tz,
          hour: '2-digit',
          minute: '2-digit',
          hour12: false
        });
        const currentTime = formatter.format(now);
        const dateStr = now.toISOString().slice(0, 10);

        // Check persisted store for restart durability: if today's digest was already delivered, skip
        const history = await store.getDigests();
        const alreadyDeliveredToday = history.some(d => d.dateStr === dateStr && d.delivered);

        if (currentTime === targetTime && this.lastRunDate !== dateStr && !alreadyDeliveredToday) {
          console.log(`[Digest Scheduler] Triggering daily digest for ${dateStr} at ${currentTime} (${tz})`);
          this.lastRunDate = dateStr;

          // Check if Gmail is connected
          const profile = await gmailService.getProfile();
          if (profile.connected) {
            const { messages } = await gmailService.fetchMessages({ maxResults: 50 });
            await this.generateAndDeliver({
              emails: messages,
              userEmail: profile.email
            });
          }
        }
      } catch (err) {
        console.error('[Digest Scheduler] Error during scheduled check:', err.message);
      }
    }, 60000); // Check once per minute

    console.log('[Digest Scheduler] Service initialized and polling scheduled check.');
  }
}

export const digestService = new DigestService();
