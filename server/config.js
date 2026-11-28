import dotenv from 'dotenv';
dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3001', 10),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  database: {
    url: process.env.DATABASE_URL || ''
  },
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    redirectUri: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3001/auth/google/callback',
    scopes: [
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/gmail.modify',
      'https://www.googleapis.com/auth/gmail.compose'
    ]
  },
  ai: {
    provider: (process.env.AI_PROVIDER || 'rules').toLowerCase(),
    apiKey: process.env.AI_API_KEY || process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY || '',
    model: process.env.AI_MODEL || (process.env.AI_PROVIDER === 'openai' ? 'gpt-4o-mini' : 'gemini-1.5-flash'),
  },
  digest: {
    enabled: process.env.DIGEST_AUTO_SCHEDULE === 'true',
    scheduledTime: process.env.DIGEST_TIME || '17:00',
    timeZone: process.env.DIGEST_TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    deliveryChannel: process.env.DIGEST_CHANNEL || 'draft',
  },
  storage: {
    tokensPath: process.env.TOKENS_PATH || './tokens.json',
    backupJsonPath: process.env.BACKUP_JSON_PATH || './server/backup/store.json.bak'
  }
};
