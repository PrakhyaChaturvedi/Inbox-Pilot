import { Router } from 'express';
import crypto from 'node:crypto';
import { gmailService } from '../services/gmail.js';
import { config } from '../config.js';

export const authRouter = Router();

// Store temporary OAuth states in memory with 10-minute expiry
const oauthStates = new Map();

authRouter.get('/google', (_req, res) => {
  try {
    const auth = gmailService.getOAuthClient();
    const state = crypto.randomBytes(24).toString('hex');
    oauthStates.set(state, Date.now() + 10 * 60 * 1000);

    // Clean up expired states
    const now = Date.now();
    for (const [k, exp] of oauthStates.entries()) {
      if (exp < now) oauthStates.delete(k);
    }

    const authUrl = auth.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      scope: config.google.scopes,
      state
    });

    res.redirect(authUrl);
  } catch (error) {
    res.status(500).send(`OAuth initialization failed: ${error.message}`);
  }
});

authRouter.get('/google/callback', async (req, res) => {
  try {
    if (req.query.error) {
      return res.status(400).send(`Google sign-in was cancelled or denied: ${req.query.error}`);
    }

    const state = String(req.query.state || '');
    if (!state || !oauthStates.has(state)) {
      return res.status(403).send('Invalid or expired OAuth state parameter. Please try logging in again.');
    }
    oauthStates.delete(state);

    const auth = gmailService.getOAuthClient();
    const code = String(req.query.code || '');
    const { tokens } = await auth.getToken(code);

    await gmailService.saveTokens(tokens);

    res.redirect(`${config.clientUrl}/?connected=1`);
  } catch (error) {
    res.status(500).send(`Could not connect Gmail: ${error.message}`);
  }
});
