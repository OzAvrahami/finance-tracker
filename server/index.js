const express = require('express');
const cors = require('cors');
const transactionRoutes = require('./routes/transactionRoutes');
const legoRoutes = require('./routes/legoRoutes');
const importRoutes = require('./routes/importRoutes');
const categoryRoutes = require('./routes/categoriesRoutes');
const loanRoutes = require('./routes/loanRoutes');
const budgetRoutes = require('./modules/budget').router;
const shoppingRoutes = require('./routes/shoppingRoutes');
const taskRoutes = require('./routes/taskRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const { requireAuth } = require('./middleware/auth');
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const slowDown = require("express-slow-down");
const morgan = require("morgan");
const compression = require("compression");
const hpp = require("hpp");


require('dotenv').config();
const requiredEnv = [
    "SUPABASE_URL",
    "SUPABASE_KEY",
    "EXTERNAL_API_KEY",
    "LOAN_JOB_SECRET"
];

for (const key of requiredEnv) {
    if (!process.env[key]) {
        console.error(`Missing ENV: ${key}`);
        process.exit(1);
    }
};


const app = express();

// Backend hosting is externally configured; honor the first reverse proxy.
app.set("trust proxy", 1);

// Security headers
app.use(helmet());

// Gzip compression
app.use(compression());

// Prevent HTTP parameter pollution
app.use(hpp());

// Dedicated Shortcut boundary owns authentication, small-body parsing, throttling
// and sanitized logging before the general logger/parser/JWT middleware.
const { PATH: applePayPath, createApplePayRouter } = require('./routes/applePayRoutes');
app.use(applePayPath, createApplePayRouter({ db: require('./config/supabase') }));

// Device enrollment has its own owner/capability/device authority and safe logger.
// No binding or native Wallet-ingestion routes are mounted by FLI-02.
const { PATH: flowlinkPath, createFlowlinkRouter } = require('./routes/flowlinkRoutes');
app.use(flowlinkPath, createFlowlinkRouter({ db: require('./config/supabase') }));

// Logging
app.use(morgan("combined"));

// Body limits
app.use(express.json({ limit: "2mb", verify: (req, res, buffer) => {
    // Retain only byte count, never raw data; route casing cannot bypass the general envelope limit.
    req.transactionBodyBytes = buffer.length;
} }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));

const allowedOrigins = [
    "http://localhost:5173",
    "https://finance-tracker-sigma-ten-19.vercel.app"
];

app.use(cors({
    origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        if (allowedOrigins.includes(origin)) return cb(null, true);
        return cb(new Error(`Not allowed by CORS: ${origin}`));
    },

    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "If-Match", "Idempotency-Key", "X-Shopping-Contract"],
    exposedHeaders: ["ETag", "X-Shopping-Catalog-Revision", "X-Shopping-Contract", "Retry-After"]
}));

// Hard limit:
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 דקות
    max: 600,                 // 600 בקשות לכל IP
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests, please try again later." }
});

// Soft limit:
const speedLimiter = slowDown({
    windowMs: 15 * 60 * 1000,
    delayAfter: 300,        // אחרי 300 בקשות מתחילים להאט
    delayMs: () => 200      // מוסיף 200ms לכל בקשה מעל הסף
});

app.use("/api", limiter, speedLimiter);

app.get("/health", (req, res) => res.status(200).send("OK"));

// External API v1 — API key auth, mounted before requireAuth so it is not subject to Supabase JWT
const { apiKeyAuth } = require('./middleware/apiKeyAuth');
const v1TransactionRoutes = require('./routes/v1/transactionRoutes');
app.use('/api/v1/transactions', apiKeyAuth, v1TransactionRoutes);

// Scheduler-only endpoint. It has its own dedicated secret and is deliberately
// mounted before end-user Supabase authentication.
const internalJobRoutes = require('./routes/internalJobRoutes');
app.use('/api/internal/jobs', internalJobRoutes);

// Auth middleware - protect all /api/* routes
app.use('/api', requireAuth);

if (process.env.SHOPPING_PRODUCTION_MODE) {
    app.use('/api', require('./modules/shopping/http/productionRouter').createProductionRouter({ supabase: require('./config/supabase') }));
}

app.use('/api/import', importRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/reconciliation', require('./routes/reconciliationRoutes').createReconciliationRouter({ db: require('./config/supabase') }));
app.use('/api/lego', legoRoutes);
app.use('/api/loans', loanRoutes);
app.use('/api/savings', require('./routes/savingsRoutes'));
app.use('/api/budgets', budgetRoutes);
if (!process.env.SHOPPING_PRODUCTION_MODE) app.use('/api/shopping', shoppingRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/dashboard', dashboardRoutes);

const PORT = process.env.PORT || 5050;
if (require.main === module) {
    const server = app.listen(PORT, () => console.log(`Architecture is solid on port ${PORT}`));
    const worker = require('./modules/budget').startWorker(require('./config/supabase'));
    if (worker) {
      const drain = () => {
        server.close();
        void worker.stop();
      };
      process.once('SIGTERM', drain);
      process.once('SIGINT', drain);
      server.once('close', () => void worker.stop());
    }
    // The disposable poller never serves as production authorization.
    if (process.env.BUDGET_LOCAL_RECONCILIATION === '1' &&
        process.env.NODE_ENV !== 'production' && ['localhost','127.0.0.1','[::1]'].includes(new URL(process.env.SUPABASE_URL).hostname)) {
      const {scan} = require('./modules/budget');
      const db = require('./config/supabase');
      let active = false;
      const poll = async () => {
        if (active) return;
        active = true;
        try {
          const failed = await scan(db);
          if (failed.length) console.error('Income reconciliation needs retry', failed);
        } catch (error) { console.error('Income reconciliation scan unavailable', error.code || 'retry_required'); }
        finally { active = false; }
      };
      const timer = setInterval(poll, 30000);
      timer.unref();
      server.once('close', () => clearInterval(timer));
      void poll();
    }
}

// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: "Not found" });
});

// Central error handler
app.use((err, req, res, next) => {
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'request_too_large' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid_json' });
    console.error("Unhandled error:", err);
    if (String(err.message || "").includes("Not allowed by CORS")) {
        return res.status(403).json({ error: "CORS blocked" });
    }
    res.status(500).json({ error: "Internal server error" });
});

module.exports = app;
