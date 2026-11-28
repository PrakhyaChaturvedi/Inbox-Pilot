import fs from 'node:fs/promises';
import path from 'node:path';
import { google } from 'googleapis';
import { config } from '../config.js';

const TOKEN_PATH = path.resolve(process.cwd(), config.storage.tokensPath);

export class GmailService {
  constructor() {
    this.tokenPath = TOKEN_PATH;
  }

  getOAuthClient() {
    const { clientId, clientSecret, redirectUri } = config.google;
    if (!clientId || !clientSecret || !redirectUri) {
      throw new Error('Google OAuth credentials missing. Check your .env configuration.');
    }
    return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  }

  async loadTokens() {
    try {
      const data = await fs.readFile(this.tokenPath, 'utf8');
      return JSON.parse(data);
    } catch {
      return null;
    }
  }

  async saveTokens(tokens) {
    await fs.writeFile(this.tokenPath, JSON.stringify(tokens, null, 2), { mode: 0o600 });
  }

  async disconnect() {
    try {
      await fs.unlink(this.tokenPath);
    } catch {
      // already removed
    }
  }

  async getClient() {
    const tokens = await this.loadTokens();
    if (!tokens) return null;
    const auth = this.getOAuthClient();
    auth.setCredentials(tokens);
    auth.on('tokens', async (updated) => {
      const merged = { ...tokens, ...updated };
      await this.saveTokens(merged);
    });
    return google.gmail({ version: 'v1', auth });
  }

  decodeBase64(data = '') {
    try {
      return Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    } catch {
      return '';
    }
  }

  cleanHtml(html = '') {
    return html
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<br\s*[\/]?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/[ \t]+/g, ' ')
      .replace(/ +\n/g, '\n')
      .replace(/\n\s*\n\s*\n/g, '\n\n')
      .trim();
  }

  findBody(payload) {
    if (!payload) return '';
    
    // Check direct body text/plain
    if (payload.mimeType === 'text/plain' && payload.body?.data) {
      return this.decodeBase64(payload.body.data).trim();
    }
    
    // Search multipart for text/plain first
    if (payload.parts && payload.parts.length > 0) {
      for (const part of payload.parts) {
        if (part.mimeType === 'text/plain' && part.body?.data) {
          return this.decodeBase64(part.body.data).trim();
        }
        if (part.parts) {
          const nested = this.findBody(part);
          if (nested) return nested;
        }
      }

      // If no plain text, look for text/html
      for (const part of payload.parts) {
        if (part.mimeType === 'text/html' && part.body?.data) {
          const rawHtml = this.decodeBase64(part.body.data);
          return this.cleanHtml(rawHtml);
        }
      }
    }

    // Direct text/html fallback
    if (payload.mimeType === 'text/html' && payload.body?.data) {
      return this.cleanHtml(this.decodeBase64(payload.body.data));
    }

    return '';
  }

  header(headers = [], name) {
    const target = name.toLowerCase();
    return headers.find(h => h.name?.toLowerCase() === target)?.value || '';
  }

  parseAddress(raw = '') {
    const match = raw.match(/^(.*?)\s*<([^>]+)>$/);
    return match
      ? { name: match[1].replace(/^"|"$/g, '').trim() || match[2], email: match[2].trim() }
      : { name: raw.trim() || 'Unknown sender', email: raw.trim() };
  }

  async getProfile() {
    const gmail = await this.getClient();
    if (!gmail) return { connected: false, email: '' };
    const profile = await gmail.users.getProfile({ userId: 'me' });
    return { connected: true, email: profile.data.emailAddress };
  }

  async fetchMessages({ maxResults = 30, pageToken = null, query = 'in:inbox -in:trash' } = {}) {
    const gmail = await this.getClient();
    if (!gmail) throw new Error('Gmail is not connected. Please connect with Google first.');

    const listRes = await gmail.users.messages.list({
      userId: 'me',
      maxResults: Math.min(Math.max(Number(maxResults) || 30, 1), 100),
      pageToken: pageToken || undefined,
      q: query
    });

    const messageList = listRes.data.messages || [];
    const nextPageToken = listRes.data.nextPageToken || null;
    const resultSizeEstimate = listRes.data.resultSizeEstimate || 0;

    // Fetch message details in controlled batches
    const details = await Promise.all(messageList.map(async (item) => {
      try {
        const res = await gmail.users.messages.get({
          userId: 'me',
          id: item.id,
          format: 'full'
        });
        const m = res.data;
        const headers = m.payload?.headers || [];
        const from = this.parseAddress(this.header(headers, 'From'));
        const to = this.header(headers, 'To');
        const subject = this.header(headers, 'Subject') || '(No Subject)';
        const dateRaw = this.header(headers, 'Date');
        const internalDate = Number(m.internalDate || Date.now());
        const body = this.findBody(m.payload) || m.snippet || '';

        return {
          id: m.id,
          threadId: m.threadId,
          sender: from.name,
          email: from.email,
          to,
          subject,
          body,
          preview: m.snippet || body.slice(0, 140),
          time: new Date(internalDate).toLocaleString(),
          timestamp: internalDate,
          dateRaw,
          unread: (m.labelIds || []).includes('UNREAD'),
          labels: m.labelIds || []
        };
      } catch (err) {
        console.error(`Failed to fetch message details for ${item.id}:`, err.message);
        return null;
      }
    }));

    return {
      messages: details.filter(Boolean),
      nextPageToken,
      resultSizeEstimate
    };
  }

  async fetchThreadContext(threadId) {
    if (!threadId) return [];
    const gmail = await this.getClient();
    if (!gmail) return [];
    try {
      const res = await gmail.users.threads.get({ userId: 'me', id: threadId, format: 'metadata', metadataHeaders: ['From', 'Subject', 'Date'] });
      const threadMsgs = res.data.messages || [];
      return threadMsgs.map(m => {
        const headers = m.payload?.headers || [];
        return {
          id: m.id,
          from: this.header(headers, 'From'),
          snippet: m.snippet || '',
          date: this.header(headers, 'Date')
        };
      });
    } catch {
      return [];
    }
  }

  async markAsRead(id) {
    const gmail = await this.getClient();
    if (!gmail) throw new Error('Gmail is not connected.');
    await gmail.users.messages.modify({
      userId: 'me',
      id,
      requestBody: { removeLabelIds: ['UNREAD'] }
    });
    return { ok: true };
  }

  async archive(id) {
    const gmail = await this.getClient();
    if (!gmail) throw new Error('Gmail is not connected.');
    await gmail.users.messages.modify({
      userId: 'me',
      id,
      requestBody: { removeLabelIds: ['INBOX'] }
    });
    return { ok: true };
  }

  async createDraft({ to, subject, body, threadId }) {
    const gmail = await this.getClient();
    if (!gmail) throw new Error('Gmail is not connected.');
    if (!to || !subject || !body) {
      throw new Error('Recipient, subject, and body are required to create a draft.');
    }

    const cleanSubject = subject.startsWith('Re:') ? subject : `Re: ${subject}`;
    const cleanHeaderSubject = cleanSubject.replace(/[\r\n]/g, ' ');
    const mimeLines = [
      `To: ${to}`,
      `Subject: ${cleanHeaderSubject}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: 8bit',
      '',
      body
    ];

    const raw = Buffer.from(mimeLines.join('\r\n')).toString('base64url');
    const draft = await gmail.users.drafts.create({
      userId: 'me',
      requestBody: {
        message: {
          raw,
          ...(threadId ? { threadId } : {})
        }
      }
    });

    return {
      ok: true,
      draftId: draft.data.id,
      message: 'Draft saved securely in your Gmail Drafts. It was not sent.'
    };
  }
}

export const gmailService = new GmailService();
