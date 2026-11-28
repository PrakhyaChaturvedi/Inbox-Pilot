import express from 'express';
import cors from 'cors';
import { config } from './server/config.js';
import { authRouter } from './server/routes/auth.js';
import { apiRouter } from './server/routes/api.js';
import { digestService } from './server/services/digest.js';
import { store } from './server/services/store.js';

const app = express();

// Initialize JSON store
await store.init();

// Security: Restrict CORS to configured origins
const allowedOrigins = [
  config.clientUrl,
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000'
];

app.use(cors({
  origin: (origin, callback) => {
    // allow requests with no origin (like mobile apps, curl, postman)
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    callback(new Error(`Origin ${origin} not permitted by CORS policy`));
  },
  credentials: true
}));

app.use(express.json({ limit: '2mb' }));

// Request logging (sanitized, no sensitive bodies or tokens logged)
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    console.log(`${req.method} ${req.path} -> ${res.statusCode} (${Date.now() - start}ms)`);
  });
  next();
});

// Mount Routes
app.use('/auth', authRouter);
app.use('/api', apiRouter);

// Root healthcheck
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    app: 'InboxPilot',
    timestamp: new Date().toISOString()
  });
});

// Global Error Handler
app.use((err, _req, res, _next) => {
  console.error('Unhandled Application Error:', err);
  res.status(500).json({
    error: err.message || 'Internal Server Error'
  });
});

// Start background digest scheduler
digestService.initScheduler();

// Start Server
app.listen(config.port, () => {
  console.log(`===============================================`);
  console.log(`🚀 InboxPilot API server running at http://localhost:${config.port}`);
  console.log(`⚙️ AI Provider: ${config.ai.provider.toUpperCase()}`);
  console.log(`📬 Digest Scheduler: Active (Daily at ${config.digest.scheduledTime} ${config.digest.timeZone})`);
  console.log(`===============================================`);
});
