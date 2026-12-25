const { setupOptimizations, mongoOptions } = require('./serverConfig');
require('dotenv').config();
const Groq = require('groq-sdk');
const groqClient = process.env.GROQ_API_KEY ? new Groq({ apiKey: process.env.GROQ_API_KEY }) : null;
const AiBotSession = require('./models/AiBotSession');
const express = require('express');
const http = require('http');
const mongoose = require('mongoose');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const socketIo = require('socket.io');

const { registerRoomsHub } = require('./sockets/roomsHub');
const { OAuth2Client } = require('google-auth-library');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const os = require('os');
const webpush = require('web-push');
const cloudinary = require('cloudinary').v2;
const { nudityCheck } = require('./middleware/nudityCheck');
const { encrypt: encryptMsg, decrypt: decryptMsg } = require('./utils/encryption');
const helmet = require('helmet');
const mongoSanitize = require('express-mongo-sanitize');
const { authLimiter } = require('./utils/rateLimiter');

// ---- Required secrets: no hardcoded fallbacks. The server refuses to boot if any
// ---- of these are missing so a leaked default can never silently reappear in prod.
function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`[FATAL] Required environment variable ${name} is not set. Refusing to start.`);
    process.exit(1);
  }
  return value;
}
const JWT_SECRET = requireEnv('JWT_SECRET');
requireEnv('MONGO_URI');
requireEnv('ADMIN_PASSWORD');

// Web push (VAPID) keys — optional. When absent, push notifications are disabled
// rather than shipping a leaked key pair.
const pushEnabled = !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
if (pushEnabled) {
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:admin@twelo.com',
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
} else {
  console.warn('[Warn] VAPID keys not configured — web push notifications are disabled.');
}

// Firebase Admin (FCM) — OPTIONAL native push. It initialises only when a Firebase
// service-account JSON is supplied via the FIREBASE_SERVICE_ACCOUNT env var AND the
// firebase-admin package is installed. If either is missing, adminMessaging stays null
// and native push is silently skipped, so web push keeps working and the server never
// crashes. This is the FCM-ready seam: add google-services.json (client) + this env
// (backend) and closed-app notifications go live with no further code changes.
let adminMessaging = null;
try {
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    const admin = require('firebase-admin');
    const creds = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(creds) });
    adminMessaging = admin.messaging();
    console.log('[FCM] Firebase Admin initialized — native push enabled.');
  } else {
    console.warn('[FCM] FIREBASE_SERVICE_ACCOUNT not set — native push disabled (web push unaffected).');
  }
} catch (e) {
  console.warn('[FCM] not initialized (install firebase-admin + set FIREBASE_SERVICE_ACCOUNT):', e.message);
  adminMessaging = null;
}

// Deliver an offline notification to every device channel a user has registered:
// FCM for the packaged native app and/or web-push for PWA browser clients.
// Ring buffer of the last push decisions (successes AND failures) so the admin
// /api/admin/push-diagnostics endpoint can show exactly why a notification did
// or did not reach a device — without this, FCM failures are only visible in
// Render logs which nobody can check while debugging a phone.
const pushAuditLog = [];
function auditPush(evt) {
  try {
    pushAuditLog.push({ at: new Date().toISOString(), ...evt });
    if (pushAuditLog.length > 40) pushAuditLog.shift();
    console.log('[push-audit]', JSON.stringify(evt));
  } catch (e) {}
}
async function sendToUserDevices(userDoc, { title, body, url = '/', avatar = '', sender = '' } = {}) {
  if (!userDoc) return;
  const t = title || 'Twelo';
  const b = body || '';
  // 1) Native app via FCM (works even when VAPID/web-push is disabled).
  if (adminMessaging && userDoc.fcmToken) {
    try {
      // HYBRID message: a 'notification' payload PLUS our 'data'. This is the key to
      // reliable closed-app delivery. Many OEM ROMs (Xiaomi/Huawei/Oppo) and killed apps
      // do NOT wake on data-only messages, so the previous pure-data switch silently
      // stopped notifications from ever reaching the shade — FCM lets the SYSTEM render
      // the 'notification' portion itself (guaranteed delivery) even when our process is
      // dead. When the app IS in the foreground FCM suppresses the system copy and calls
      // our TweloMessagingService, which renders the rich Instagram-style card from the
      // 'data' fields — so there is never a duplicate.
      await adminMessaging.send({
        token: userDoc.fcmToken,
        // SYSTEM-rendered copy (background/killed): sender username as title, message as body.
        // No 'image' field — android.notification.image renders as BigPictureStyle (large
        // rectangular banner) which looks out-of-place; the sender name as title is enough.
        // The avatar URL is still passed via 'data' so TweloMessagingService can render a
        // proper circular large-icon when the app is in the foreground.
        notification: { title: String(sender || t), body: String(b) },
        data: { title: String(t), body: String(b), url: String(url), avatar: String(avatar || ''), sender: String(sender || '') },
        android: {
          priority: 'high',
          collapseKey: String(url || 'twelo'),
          ttl: 86400000, // 24h: don't wake users with week-old messages
          notification: {
            channelId: 'twelo_default',
            icon: 'ic_stat_twelo',
            color: '#4f46e5',
            defaultSound: true,
            clickAction: 'com.twelo.app.NOTIFICATION'
          }
        }
      });
      auditPush({ evt: 'fcm-sent', user: userDoc.username || String(userDoc._id), title: String(t), url: String(url) });
    } catch (e) {
      const code = e && e.code;
      auditPush({ evt: 'fcm-error', user: userDoc.username || String(userDoc._id), code: String(code || ''), msg: String(e && e.message || e).slice(0, 160) });
      if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') {
        User.updateOne({ _id: userDoc._id }, { $unset: { fcmToken: 1 } }).catch(() => {});
      } else {
        console.log('[fcm] send error:', e && e.message);
      }
    }
  } else if (!adminMessaging && userDoc.fcmToken) {
    auditPush({ evt: 'fcm-skipped-no-server-config', user: userDoc.username || String(userDoc._id), msg: 'FIREBASE_SERVICE_ACCOUNT missing/invalid — adminMessaging is null, cannot send' });
  }
  // 2) PWA via web-push.
  if (!pushEnabled) return;
  const subs = userDoc.pushSubscriptions || [];
  if (!subs.length) return;
  const payload = JSON.stringify({ title: t, body: b, icon: '/icon-192.png', url });
  await Promise.allSettled(subs.map(async (sub) => {
    try {
      await webpush.sendNotification(sub, payload);
    } catch (e) {
      // 410/404 = endpoint gone; 400/401/403 = subscription was created with a stale or
      // mismatched VAPID key (e.g. before the sender keypair rotated) and can NEVER be
      // delivered to — drop it so the client's next visit re-subscribes cleanly.
      if ([400, 401, 403, 404, 410].includes(e.statusCode)) {
        User.updateOne({ _id: userDoc._id }, { $pull: { pushSubscriptions: { endpoint: sub.endpoint } } }).catch(() => {});
      } else {
        console.log('[push notify] send error:', e.message);
      }
    }
  }));
}

// Send a notification to a user who is currently OFFLINE (the in-app socket
// toast already covers the online case). Accepts an already-loaded user document
// that includes pushSubscriptions/fcmToken/ownedByAdmin so we avoid a redundant
// query. No-ops when the user is connected or is an admin bot.
async function pushToOfflineUser(userDoc, { title, body, url = '/', avatar = '', sender = '' } = {}) {
  try {
    if (!userDoc || userDoc.ownedByAdmin) return;
    if (!pushEnabled && !adminMessaging) return;
    const uid = String(userDoc._id || userDoc.id || '');
    // Online AND visibly focused -> the in-app toast covers it. Online-but-hidden,
    // stale-native, or fully offline -> send the push.
    if (!uid || receiverReachable(uid)) return;
    await sendToUserDevices(userDoc, { title, body, url, avatar, sender });
  } catch (e) {
    console.error('[push notify] failed:', e.message);
  }
}

// Google OAuth client ID is a public identifier (not a secret) but kept configurable.
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);

// Email-at-rest encryption key kept separate from the chat ENCRYPTION_KEY so that
// rotating one never silently breaks decryption of the other.
const ENCRYPTION_KEY = requireEnv('EMAIL_ENCRYPTION_KEY');
const IV_LENGTH = 16;

function encryptEmail(text) {
  if (!text) return text;
  let iv = crypto.randomBytes(IV_LENGTH);
  let cipher = crypto.createCipheriv('aes-256-cbc', Buffer.from(ENCRYPTION_KEY.slice(0, 32).padEnd(32, '0')), iv);
  let encrypted = cipher.update(text);
  encrypted = Buffer.concat([encrypted, cipher.final()]);
  return 'enc_' + iv.toString('hex') + ':' + encrypted.toString('hex');
}

function decryptEmail(text) {
  if (!text || !text.startsWith('enc_')) return text;
  try {
    let textParts = text.replace('enc_', '').split(':');
    let iv = Buffer.from(textParts.shift(), 'hex');
    let encryptedText = Buffer.from(textParts.join(':'), 'hex');
    let decipher = crypto.createDecipheriv('aes-256-cbc', Buffer.from(ENCRYPTION_KEY.slice(0, 32).padEnd(32, '0')), iv);
    let decrypted = decipher.update(encryptedText);
    decrypted = Buffer.concat([decrypted, decipher.final()]);
    return decrypted.toString();
  } catch (e) {
    return text;
  }
}

// Deterministic, non-reversible search key for an email. HMAC-SHA256 (not plain SHA)
// so a leaked DB dump can't be brute-forced/rainbow-tabled back to emails. Same email
// always hashes to the same value → enables exact-match admin search on encrypted data.
function hashEmail(text) {
  if (!text || typeof text !== 'string') return undefined;
  const normalized = text.trim().toLowerCase();
  if (!normalized) return undefined;
  return crypto.createHmac('sha256', ENCRYPTION_KEY).update('email-search:' + normalized).digest('hex');
}

// Redact an email for display (e.g. s*****@gmail.com) so plaintext never leaves the
// server to the admin frontend, while still being recognizable to an operator.
function maskEmail(email) {
  if (!email || typeof email !== 'string') return email;
  const at = email.indexOf('@');
  if (at <= 0) return '•••';
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const stars = '*'.repeat(Math.min(Math.max(local.length - 1, 3), 12));
  return `${local.charAt(0)}${stars}@${domain}`;
}


function generateAvatarUrl(gender) {
  const g = (gender || 'male').toLowerCase();
  if (g === 'female') {
    const femaleSeeds = ['Anita', 'Sara', 'Jessica', 'Daisy', 'Lily', 'Bella'];
    const seed = femaleSeeds[Math.floor(Math.random() * femaleSeeds.length)];
    return `https://api.dicebear.com/9.x/avataaars/svg?seed=${seed}`;
  } else {
    const maleSeeds = ['Felix', 'Leo', 'Alex', 'Jack', 'Ryan', 'Oliver'];
    const seed = maleSeeds[Math.floor(Math.random() * maleSeeds.length)];
    return `https://api.dicebear.com/9.x/avataaars/svg?seed=${seed}`;
  }
}

// A transparent fallback for the random-chat queue.  The client labels this
// participant as an AI companion; it must never be presented as a real user.
const AI_COMPANION_FALLBACK_DELAY_MS = 2200;
const pickOne = (items) => items[Math.floor(Math.random() * items.length)];

const FEMALE_BOT_NAMES = ['Riya', 'Ananya', 'Priya', 'Neha', 'Pooja', 'Sanya', 'Diya', 'Nisha', 'Mehak', 'Tanya', 'Simran', 'Aisha'];
const MALE_BOT_NAMES = ['Aryan', 'Rohan', 'Kabir', 'Virat', 'Aarav', 'Karan', 'Sahil', 'Dev', 'Nikhil', 'Rahul', 'Aman', 'Siddharth'];

function createAiCompanion(userGender, userCountry = 'Earth', userCountryCode = 'UN', genderFilter = 'any') {
  // If user has set a gender filter, bot matches that filter gender
  // If no filter (any), bot is opposite gender by default
  let gender;
  if (genderFilter && genderFilter !== 'any') {
    gender = genderFilter; // bot = what user wanted to chat with
  } else {
    gender = userGender === 'female' ? 'male' : 'female'; // opposite by default
  }
  const namePool = gender === 'female' ? FEMALE_BOT_NAMES : MALE_BOT_NAMES;
  const botName = pickOne(namePool);
  return {
    id: `ai-companion-${crypto.randomUUID()}`,
    name: botName,
    gender,
    avatarUrl: generateAvatarUrl(gender),
    country: userCountry,
    countryCode: userCountryCode
  };
}

async function generateBotRuleFallback(chat, messageText) {
  const text = (messageText || '').trim().toLowerCase();
  const cleanText = text.replace(/[.,!?]/g, '');
  const textWords = cleanText.split(/\s+/).filter(Boolean);
  const textWordCount = Math.max(1, textWords.length);

  try {
    const BotRule = require('./models/BotRule');
    const rules = await BotRule.find({ isActive: true }).lean();
    let matchedRule = null;
    let maxMatchScore = 0;

    for (const rule of rules) {
      if (rule.botGender !== 'both' && rule.botGender !== chat.companion.gender) continue;
      rule.userMessageTriggers.forEach((trigger, idx) => {
        const t = trigger.toLowerCase().trim();
        if (!t) return;
        let isMatch = false;
        try {
          const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          isMatch = new RegExp(`\\b${escaped}\\b`, 'i').test(text);
        } catch(e) { isMatch = text.includes(t); }
        if (isMatch) {
          const tWords = t.split(/\s+/).filter(Boolean);
          const ratio = tWords.filter(w => textWords.includes(w)).length / textWordCount;
          if (ratio > 0.25 || cleanText === t) {
            const score = ratio + (1 - (cleanText.indexOf(t) / Math.max(1, cleanText.length))) * 0.001;
            if (score > maxMatchScore) { matchedRule = rule; maxMatchScore = score; matchedRule.matchedTriggerIndex = idx; }
          }
        }
      });
    }

    if (!matchedRule) {
      return { reply: pickOne(['hmm', 'achha', 'nice', 'sahi hai', 'aur batao 😊', 'haan bolo']), action: 'continue' };
    }

    const response = (matchedRule.botResponses && matchedRule.botResponses.length > 0) ? pickOne(matchedRule.botResponses) : 'hmm';
    const followUp = (matchedRule.botFollowUps && matchedRule.botFollowUps.length > 0) ? pickOne(matchedRule.botFollowUps) : '';
    return { reply: response, followUp, action: matchedRule.action || 'continue', followUpResponses: matchedRule.botFollowUpResponses || [] };
  } catch(e) {
    return { reply: 'haan bolo 😊', followUp: '', action: 'continue' };
  }
}

async function generateAiCompanionReply(chat, messageText, roomId) {
  // User requested to completely disable generative AI (Groq/Gemini) 
  // and only use the bot rules trained by the admin.
  return await generateBotRuleFallback(chat, messageText);
}


const User = require('./models/User');
const DeletedUser = require('./models/DeletedUser');
const Message = require('./models/Message');
const Report = require('./models/Report');
const Story = require('./models/Story');
const Highlight = require('./models/Highlight');
const Comment = require('./models/Comment');
const redisService = require('./services/redisService');
const AdminData = require('./models/AdminData');
const BotRule = require('./models/BotRule');
const UserSession = require('./models/UserSession');
const CountryFact = require('./models/CountryFact');

const app = express();

// Security headers. COOP/CSP defaults are relaxed here because the SPA relies on
// cross-origin socket/polling connections and inline styles set elsewhere.
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginOpenerPolicy: false,
  crossOriginResourcePolicy: false,
}));

// Strip $/. operators from user input to block NoSQL injection.
app.use(mongoSanitize());

// CORS: set FRONTEND_URL (comma-separated) to LOCK the API to specific origins
// (recommended for production). If it is left unset we reflect the caller's origin
// instead of falling back to a localhost default — this keeps the live web app and
// the mobile/Capacitor app working out of the box rather than silently breaking them.
const configuredOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const corsStrict = configuredOrigins.length > 0;
// Always allow the packaged native/Capacitor app origins. A Capacitor WebView sends
// http(s)://localhost (or capacitor://localhost) as its Origin, which would otherwise
// be rejected the moment FRONTEND_URL locks CORS down. Random browser origins still
// have to match FRONTEND_URL in strict mode.
const NATIVE_ORIGINS = ['http://localhost', 'https://localhost', 'capacitor://localhost', 'local://localhost', 'null'];
const corsOriginFn = (origin, callback) => {
  if (!origin) return callback(null, true);                 // same-origin / non-browser (curl, native)
  if (NATIVE_ORIGINS.includes(origin)) return callback(null, true);
  if (!corsStrict) return callback(null, true);             // reflecting mode
  return callback(null, configuredOrigins.includes(origin));
};
if (!corsStrict) {
  console.warn('[CORS] FRONTEND_URL is not set — reflecting any origin. Set FRONTEND_URL to lock CORS down for production.');
}
app.use(cors({
  origin: corsOriginFn,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-admin-pass', 'Cache-Control']
}));

// Body size limits to blunt JSON payload DoS.
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok', time: new Date().toISOString() });
});

const countryFactIndexes = {};

async function getRandomCountryFact(countryCode) {
  try {
    if (countryCode && countryCode !== 'UN') {
      const cf = await CountryFact.findOne({ countryCode: countryCode.toUpperCase() });
      if (cf && cf.facts && cf.facts.length > 0) {
        if (countryFactIndexes[cf.countryCode] === undefined) countryFactIndexes[cf.countryCode] = 0;
        const index = countryFactIndexes[cf.countryCode];
        countryFactIndexes[cf.countryCode] = (index + 1) % cf.facts.length;
        return { fact: cf.facts[index], countryCode: cf.countryCode, countryName: cf.countryName };
      }
    }
    
    // If no countryCode provided, or it's 'UN', or no facts found for it, pick a random country that has facts
    const allFacts = await CountryFact.find({});
    if (allFacts.length > 0) {
      const randomCf = pickOne(allFacts);
      if (randomCf.facts && randomCf.facts.length > 0) {
        if (countryFactIndexes[randomCf.countryCode] === undefined) countryFactIndexes[randomCf.countryCode] = 0;
        const index = countryFactIndexes[randomCf.countryCode];
        countryFactIndexes[randomCf.countryCode] = (index + 1) % randomCf.facts.length;
        return { fact: randomCf.facts[index], countryCode: randomCf.countryCode, countryName: randomCf.countryName };
      }
    }
  } catch(e) {}
  return { fact: "A beautiful country with rich culture.", countryCode: 'UN', countryName: 'Earth' };
}

// ── Partner country display for random chat ────────────────────────
// A user's REAL country must always win over the random icebreaker country. The old
// inline logic keyed only on countryCode, so a user whose country NAME was known
// (e.g. "Türkiye") but whose code was still 'UN' got shown a RANDOM country + flag
// (e.g. Indonesia). Resolve the code from the name when it is missing, and only invent
// a random country when the user's country is genuinely unknown ('Earth' / empty).
const NAME_TO_CC = {
  'turkey': 'TR', 'türkiye': 'TR', 'turkiye': 'TR',
  'india': 'IN', 'pakistan': 'PK', 'bangladesh': 'BD', 'nepal': 'NP', 'sri lanka': 'LK',
  'united states': 'US', 'usa': 'US', 'united kingdom': 'GB', 'uk': 'GB', 'england': 'GB',
  'canada': 'CA', 'australia': 'AU', 'germany': 'DE', 'france': 'FR', 'japan': 'JP',
  'brazil': 'BR', 'indonesia': 'ID', 'russia': 'RU', 'china': 'CN', 'south korea': 'KR',
  'spain': 'ES', 'italy': 'IT', 'portugal': 'PT', 'netherlands': 'NL', 'poland': 'PL',
  'ukraine': 'UA', 'turkmenistan': 'TM', 'uzbekistan': 'UZ', 'kazakhstan': 'KZ',
  'south africa': 'ZA', 'nigeria': 'NG', 'egypt': 'EG', 'kenya': 'KE', 'morocco': 'MA',
  'mexico': 'MX', 'argentina': 'AR', 'colombia': 'CO', 'chile': 'CL', 'peru': 'PE',
  'vietnam': 'VN', 'thailand': 'TH', 'malaysia': 'MY', 'philippines': 'PH', 'singapore': 'SG',
  'saudi arabia': 'SA', 'united arab emirates': 'AE', 'uae': 'AE', 'iran': 'IR', 'iraq': 'IQ',
  'israel': 'IL', 'greece': 'GR', 'romania': 'RO', 'sweden': 'SE', 'norway': 'NO',
};
function resolveCountryCode(rec) {
  const cc = rec && rec.countryCode;
  if (cc && cc !== 'UN') return String(cc).toUpperCase();
  const nm = ((rec && rec.country) || '').trim().toLowerCase();
  return NAME_TO_CC[nm] || '';
}
// Returns { partnerCountry, partnerCountryCode, partnerFact } for one participant.
async function buildPartnerCountryMeta(rec) {
  const name = ((rec && rec.country) || '').trim();
  const known = !!name && name.toLowerCase() !== 'earth';
  if (known) {
    const code = resolveCountryCode(rec);
    let partnerFact = 'A beautiful country with rich culture.';
    if (code) { const f = await getRandomCountryFact(code); if (f && f.fact) partnerFact = f.fact; }
    return { partnerCountry: name, partnerCountryCode: code || 'UN', partnerFact };
  }
  // Genuinely unknown country: keep the old behaviour of inventing a random one.
  const fact = await getRandomCountryFact(((rec && rec.countryCode) || 'UN'));
  return { partnerCountry: fact.countryName, partnerCountryCode: fact.countryCode, partnerFact: fact.fact };
}
const server = http.createServer(app);
setupOptimizations(app, server);

// One-time backfill: (1) any legacy plaintext email → encrypted, and (2) populate the
// deterministic emailHash for every user so admin exact-match email search works on
// already-existing accounts. Off by default so it doesn't iterate the whole collection
// on every boot; run it explicitly with RUN_EMAIL_MIGRATION=true after key setup.
mongoose.connection.once('open', async () => {
  if (process.env.RUN_EMAIL_MIGRATION === 'true') {
    try {
      const users = await User.find({ email: { $exists: true, $nin: [null, ''] } });
      let updated = 0;
      for (let u of users) {
        let changed = false;
        const alreadyEncrypted = u.email.startsWith('enc_') || u.email.startsWith('hash_');
        // Recover the plaintext once: decrypt stored ciphertext, or use legacy plaintext.
        const plain = alreadyEncrypted ? decryptEmail(u.email) : u.email;
        if (!alreadyEncrypted) { u.email = encryptEmail(u.email); changed = true; }
        const desiredHash = hashEmail(plain);
        if (desiredHash && u.emailHash !== desiredHash) { u.emailHash = desiredHash; changed = true; }
        if (changed) { await u.save(); updated++; }
      }
      console.log(`Email migration completed: ${users.length} scanned, ${updated} updated.`);
    } catch(e) {
      console.error('Error in email migration:', e);
    }
  }

  try {
    await mongoose.connection.db.collection('stories').dropIndex('createdAt_1');
    console.log('Dropped old TTL index on stories.createdAt');
  } catch(e) {
    // Ignore if index doesn't exist
  }

  try {
    const comments = await Comment.find({});
    let fixedCount = 0;
    for (let c of comments) {
      if (!c.liked_by) c.liked_by = [];
      const uniqueLikes = [...new Set(c.liked_by.map(id => id.toString()))];
      c.liked_by = uniqueLikes.map(id => new mongoose.Types.ObjectId(id));
      c.likes_count = uniqueLikes.length;
      await c.save();
      fixedCount++;
    }
    if (fixedCount > 0) {
      console.log(`Fixed likes_count for ${fixedCount} comments.`);
      const redisUrl = process.env.REDIS_URL;
      if (redisUrl) {
        const tempRedis = new (require('ioredis'))(redisUrl, {
          tls: redisUrl.startsWith('rediss://') ? { rejectUnauthorized: false } : undefined
        });
        const keys = await tempRedis.keys('story:*:top_comments');
        if (keys.length > 0) await tempRedis.del(...keys);
        tempRedis.quit();
      }
    }
  } catch(e) {
    console.error('Error fixing comment likes:', e);
  }

  // Backfill Story.comment_count from the real Comment collection so the visible comment
  // badge is accurate even for comments created before the denormalized counter existed.
  // Counts all comments (root + replies) to match the $inc behavior on the create route.
  try {
    const countRows = await Comment.aggregate([{ $group: { _id: '$story_id', n: { $sum: 1 } } }]);
    const bulk = countRows
      .filter(r => r._id)
      .map(r => ({ updateOne: { filter: { _id: r._id }, update: { $set: { comment_count: r.n } } } }));
    if (bulk.length) await Story.bulkWrite(bulk);
  } catch (e) {
    console.error('Error backfilling comment counts:', e);
  }

  // Flatten any pre-existing reply chains so the comment tree is at most one level deep:
  // every reply is re-pointed to its top-level root comment, and each root's reply_count
  // is recomputed from the flattened set. Idempotent and cheap at current scale.
  try {
    const allComments = await Comment.find({}).select('_id parent_id').lean();
    const byId = new Map(allComments.map(c => [String(c._id), c]));
    const rootOf = (startId) => {
      let cur = byId.get(String(startId));
      const seen = new Set();
      while (cur && cur.parent_id && byId.has(String(cur.parent_id))) {
        if (seen.has(String(cur._id))) break; // cycle guard
        seen.add(String(cur._id));
        cur = byId.get(String(cur.parent_id));
      }
      return cur ? String(cur._id) : null;
    };
    const reparentBulk = [];
    const replyTotals = new Map();
    for (const c of allComments) {
      if (!c.parent_id) continue;
      const root = rootOf(c.parent_id);
      if (!root) continue;
      replyTotals.set(root, (replyTotals.get(root) || 0) + 1);
      if (String(root) !== String(c.parent_id)) {
        reparentBulk.push({ updateOne: { filter: { _id: c._id }, update: { $set: { parent_id: root } } } });
      }
    }
    if (reparentBulk.length) await Comment.bulkWrite(reparentBulk);
    const rcBulk = [];
    for (const [rootId, n] of replyTotals) {
      rcBulk.push({ updateOne: { filter: { _id: rootId }, update: { $set: { reply_count: n } } } });
    }
    // Reset reply_count to 0 for comments that ended up with no replies.
    for (const c of allComments) {
      if (c.parent_id) continue;
      if (!replyTotals.has(String(c._id))) {
        rcBulk.push({ updateOne: { filter: { _id: c._id }, update: { $set: { reply_count: 0 } } } });
      }
    }
    if (rcBulk.length) await Comment.bulkWrite(rcBulk);
  } catch (e) {
    console.error('Error flattening comment replies:', e);
  }
});

const io = socketIo(server, {
  cors: {
    origin: corsOriginFn,
    methods: ['GET', 'POST'],
    credentials: corsStrict
  },
  // Connection tuning for many concurrent mobile sockets on a small instance:
  perMessageDeflate: false,   // chat payloads are tiny; skip per-message gzip CPU
  pingInterval: 25000,
  pingTimeout: 60000,         // tolerate mobile network pauses before dropping the socket
  maxHttpBufferSize: 1e6      // cap a single packet at 1MB to bound memory/abuse
});

// Authenticate the socket handshake when a JWT is supplied. We do not reject
// connections without a token (admin dashboards connect anonymously), but a valid
// token binds the socket to a trusted identity used to prevent impersonation below.
io.use((socket, next) => {
  try {
    const raw = socket.handshake.auth && socket.handshake.auth.token
      ? socket.handshake.auth.token
      : (socket.handshake.headers.authorization || '').split(' ')[1];
    if (raw) {
      const decoded = jwt.verify(raw, JWT_SECRET);
      if (decoded && decoded.userId) {
        socket.data.userId = decoded.userId.toString();
        socket.data.authenticated = true;
      }
    }
    // Capacitor WebView UAs contain "; wv;" — used to apply the stricter background-
    // freshness rule only to native app sockets (see lastVisibleAt in the push gate).
    const ua = (socket.handshake.headers['user-agent'] || '').toLowerCase();
    socket.data.nativeSocket = ua.includes('; wv;') || ua.includes('twelo');
  } catch (e) {
    // Invalid/expired token -> treated as unauthenticated, connection still allowed.
  }
  next();
});

const onlineUsers = new Map();
// Users whose connected socket reported document.hidden (tab/PWA in background).
// They still count as "reachable in-app", but the screen is not visible, so message
// pushes must still go out — otherwise an open-but-hidden tab silently swallows
// every notification (the top complaint from web users).
const hiddenUsers = new Set();
// userId -> ms timestamp of the last moment the socket claimed to be VISIBLE.
// The Android WebView freezes JS timers as soon as the app leaves the foreground,
// so its socket can linger 'online' (before the heartbeat times out) while nothing
// can actually be rendered in-app. Treating a stale-visible native socket as
// reachable was the reason APK pushes stopped when the app was backgrounded or
// swiped from recents. Web tabs are driven by real visibilitychange events, so the
// freshness rule is only applied to native sockets (socket.data.nativeSocket).
const lastVisibleAt = new Map();
const VISIBLE_STALE_MS = 60 * 1000;
// True when the user's live socket cannot actually show an in-app toast right now.
function receiverReachable(receiverId) {
  const uid = String(receiverId);
  const sid = onlineUsers.get(uid);
  if (!sid) return false;
  if (hiddenUsers.has(uid)) return false;
  const socket = io.sockets.sockets.get(sid);
  if (socket) {
    // A native client stuck on long-polling (never upgraded to websocket) has a flaky
    // connection that dies the moment the app is backgrounded, so in-app delivery
    // can't be trusted — send the FCM push as well.
    if (socket.transport && socket.transport.name && socket.transport.name !== 'websocket') return false;
    if (socket.data && socket.data.nativeSocket) {
      const ts = lastVisibleAt.get(uid) || 0;
      // No visibility stamp at all = an older APK build that never reports it; the
      // socket lingering 'online' is then meaningless for a backgrounded app, so
      // treat it as unreachable (push) instead of silently swallowing notifications.
      if (!ts || Date.now() - ts > VISIBLE_STALE_MS) return false;
    }
  }
  return true;
}
const activeSessions = new Map(); // socket.id -> { userId, startTime, messagesSent, matchesMade }

const { createAdapter } = require('@socket.io/redis-adapter');

const Redis = require('ioredis');

// =========================================================================
// OPTIMIZED REDIS-BASED MATCHMAKING SYSTEM (O(log N) ZSET QUEUE)
// Upstash Redis Connection with TLS & Socket.io Redis Adapter
// =========================================================================
const redisUrl = process.env.REDIS_URL;
let pubClient = null;
let subClient = null;

if (redisUrl) {
  pubClient = new Redis(redisUrl, {
    tls: redisUrl.startsWith('rediss://') ? {} : undefined,
    maxRetriesPerRequest: null
  });
  subClient = pubClient.duplicate();

  pubClient.on('error', (err) => console.log('Redis Pub Error:', err.message));
  subClient.on('error', (err) => console.log('Redis Sub Error:', err.message));

  io.adapter(createAdapter(pubClient, subClient));
  console.log('Redis Adapter initialized for Horizontal Scaling!');
} else {
  console.log('No REDIS_URL found. Running without Redis Adapter.');
}

// CORS, helmet, mongo-sanitize and body parsers are configured once above.

app.use((req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'unsafe-none');
  next();
});

// Prevent browser caching for API routes
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

// Setup Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Configure multer to use memory storage (no disk write)
const upload = multer({ 
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

// Upload Endpoint - uploads to Cloudinary via unsigned HTTP request
app.post('/api/upload', upload.single('file'), nudityCheck, async (req, res) => {
  console.log('Upload request received, file:', req.file?.originalname, 'size:', req.file?.size);
  if (!req.file) {
    return res.status(400).json({ message: 'No file uploaded' });
  }
  try {
    // Use Cloudinary SDK (Moderation is already handled by Sightengine middleware)
    cloudinary.uploader.upload_stream(
      {
        resource_type: 'auto'
      },
      (error, result) => {
        if (error) {
          console.error('Cloudinary upload error:', error);
          return res.status(500).json({ message: 'Upload failed', errorMsg: error.message, stack: error.stack });
        }
        
        console.log('Cloudinary upload success, URL:', result.secure_url, 'Moderation Status:', result.moderation ? result.moderation[0].status : 'N/A');
        res.json({ url: result.secure_url });
      }
    ).end(req.file.buffer);
  } catch (err) {
    console.error('Upload setup error:', err.message);
    res.status(500).json({ message: 'Upload setup failed', errorMsg: err.message, stack: err.stack });
  }
});

// AI Safety Check Endpoint (For preview tags, does NOT save to Cloudinary)
app.post('/api/check', upload.single('file'), nudityCheck, (req, res) => {
  res.json({ success: true, message: 'Image is safe', debug: req.sightengineResponse });
});


// Database Connection
// ---- Globe (Random Chat) control : single source of truth ----
// cachedGlobeStatus is ALWAYS a plain JS object (never a Mongoose document) so it
// serializes cleanly over Socket.IO and behaves predictably across restarts.
const GLOBE_DEFAULT = { isEnabled: true, customMessage: 'Globe is currently offline.', enableAt: null };
let cachedGlobeStatus = { ...GLOBE_DEFAULT };

function normalizeGlobe(raw) {
  return {
    isEnabled: raw && raw.isEnabled !== undefined ? !!raw.isEnabled : true,
    customMessage: (raw && raw.customMessage) || GLOBE_DEFAULT.customMessage,
    enableAt: raw && raw.enableAt ? new Date(raw.enableAt).toISOString() : null
  };
}

async function persistGlobeStatus() {
  try {
    let adminData = await AdminData.findOne();
    if (!adminData) adminData = new AdminData();
    adminData.globeStatus = { isEnabled: cachedGlobeStatus.isEnabled, customMessage: cachedGlobeStatus.customMessage, enableAt: cachedGlobeStatus.enableAt };
    await adminData.save();
  } catch (e) { console.error('[globe] persist failed:', e.message); }
}

// If the globe is offline but its scheduled re-enable time has passed, flip it back
// online, persist and broadcast. Idempotent and called from the timer, on every read
// and on every match attempt, so the auto-reset never depends on a single interval
// surviving a Render restart / instance sleep (the previous bug).
async function evaluateGlobeStatus() {
  if (!cachedGlobeStatus.isEnabled && cachedGlobeStatus.enableAt && Date.now() >= new Date(cachedGlobeStatus.enableAt).getTime()) {
    cachedGlobeStatus = { ...cachedGlobeStatus, isEnabled: true, enableAt: null };
    io.emit('globe_status_update', cachedGlobeStatus);
    await persistGlobeStatus();
    console.log('[globe] auto re-enabled (scheduled time elapsed)');
  }
  return cachedGlobeStatus;
}

function globeWithRemaining() {
  const remainingMs = (!cachedGlobeStatus.isEnabled && cachedGlobeStatus.enableAt)
    ? Math.max(0, new Date(cachedGlobeStatus.enableAt).getTime() - Date.now())
    : 0;
  return { ...cachedGlobeStatus, remainingMs };
}

mongoose.connect(process.env.MONGO_URI, mongoOptions)
  .then(() => {
    console.log('MongoDB Connected');
    AdminData.findOne().then(data => { if (data?.globeStatus) cachedGlobeStatus = normalizeGlobe(data.globeStatus); evaluateGlobeStatus().catch(() => {}); }).catch(e => {});
  })
  .catch(err => console.error('MongoDB Connection Error:', err));
// Safety-net timer for the auto re-enable (also handled on read / match).
setInterval(() => { evaluateGlobeStatus().catch(e => console.error('Globe timer update error', e)); }, 5000);

// Generate custom unique ID for User (8 chars alphanumeric)
const generateUniqueId = () => {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  for (let i = 0; i < 8; i++) {
    result += chars.charAt(crypto.randomInt(chars.length));
  }
  return result;
};

// Collision-checked display-ID generator. Real accounts use a 10-digit numeric
// ID; admin bot personas previously used a raw random number WITHOUT checking
// for collisions, and a bot sharing a real user's ID made search hide the real
// account. Always verify uniqueness before assigning.
const generateUniqueUniqueId = async () => {
  let uniqueId = Math.floor(Math.random() * 1000000000).toString();
  while (await User.findOne({ uniqueId })) uniqueId = Math.floor(Math.random() * 1000000000).toString();
  return uniqueId;
};

// ── Guest account helpers ─────────────────────────────────────────
// A guest's recovery/claim code is high-entropy and random, so a fast SHA-256
// (not a password hash) is appropriate and lets us look the code up directly.
const sha256Hex = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const genGuestClaimCode = () => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // exclude ambiguous 0/O/1/I
  const block = (n) => Array.from({ length: n }, () => alphabet[crypto.randomInt(alphabet.length)]).join('');
  return `TWG-${block(4)}-${block(4)}`;
};

// ── Client IP + geolocation helpers ───────────────────────────────
// Behind a proxy (Render, Cloudflare) the real client IP is the FIRST entry of
// X-Forwarded-For; Node may also prefix IPv4 with the IPv4-mapped ::ffff: form.
// Loopback/private addresses can't be geolocated, so we return null for them.
const cleanClientIp = (raw) => {
  if (!raw) return null;
  let ip = String(raw).split(',')[0].trim();
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip === '::1' || ip === 'localhost' || ip.startsWith('127.') || ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('::')) return null;
  return ip;
};
const getClientIp = (req) => cleanClientIp(
  req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || req.socket?.remoteAddress || req.ip
);
// Free ip-api.com endpoint (HTTP, no key). Returns country, region/city and lat/lon on success.
const geoFromIp = async (ip) => {
  if (!ip) return null;
  try {
    const response = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}`);
    const g = await response.json();
    if (g && g.status === 'success') {
      return {
        country: g.country, countryCode: g.countryCode,
        region: g.regionName || g.region || null,
        city: g.city || null,
        district: g.district || null,
        lat: typeof g.lat === 'number' ? g.lat : null,
        lon: typeof g.lon === 'number' ? g.lon : null,
      };
    }
  } catch (geoErr) { console.error('IP geolocation failed:', geoErr.message); }
  return null;
};
// Apply an ALREADY-resolved geo object onto a user doc (no save). This centralises the three
// behaviours the admin User Map relies on: (1) freeze the SIGNUP location the first time we ever
// geolocate this account so it never changes; (2) update the CURRENT/last-login fields the map dot
// uses; and (3) append the place to a capped login HISTORY (skipping consecutive duplicates).
// Returns true if anything changed. Fail-soft: with no geo we still record the IP when present.
const stampGeoOnUser = (user, geo, ip) => {
  let changed = false;
  // Every stamped login also feeds the usage counters kept for abuse/legal review.
  user.lastLoginAt = new Date();
  user.loginCount = (user.loginCount || 0) + 1;
  changed = true;
  if (ip) { user.lastIp = ip; user.lastIpAt = new Date(); changed = true; }
  if (!geo) return changed;
  // (1) Freeze signup location on the first coordinate we ever capture for this account.
  if (typeof user.signupLat !== 'number' && typeof geo.lat === 'number') {
    user.signupLat = geo.lat;
    user.signupLon = geo.lon;
    user.signupRegion = geo.region;
    user.signupCity = geo.city;
    user.signupDistrict = geo.district;
    user.signupCountry = geo.country;
    user.signupAt = new Date();
  }
  // (2) Current / last-login location (this is what the world-map dot + drill-down use).
  user.country = geo.country;
  user.countryCode = geo.countryCode;
  user.lastRegion = geo.region;
  user.lastCity = geo.city;
  user.lastDistrict = geo.district;
  user.lastLat = geo.lat;
  user.lastLon = geo.lon;
  // (3) Login history — one entry per distinct place, newest last, capped to keep docs small.
  if (typeof geo.lat === 'number') {
    if (!Array.isArray(user.locationHistory)) user.locationHistory = [];
    const last = user.locationHistory[user.locationHistory.length - 1];
    if (last && last.lat === geo.lat && last.lon === geo.lon) {
      last.at = new Date(); // same place revisited — just bump its timestamp
    } else {
      user.locationHistory.push({
        lat: geo.lat, lon: geo.lon,
        city: geo.city, region: geo.region, district: geo.district, country: geo.country,
        at: new Date(),
      });
      if (user.locationHistory.length > 20) user.locationHistory = user.locationHistory.slice(-20);
    }
  }
  return true;
};
// Fetch IP + geo for the request and stamp the user doc (see stampGeoOnUser). Callers save.
const applyGeoToUser = async (user, req) => {
  const ip = getClientIp(req);
  if (!ip) return false;
  const geo = await geoFromIp(ip);
  return stampGeoOnUser(user, geo, ip);
};

// Middleware to authenticate JWT token
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.status(401).json({ message: 'Access token missing' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ message: 'Invalid or expired token' });
    req.user = user;
    next();
  });
};

// Auth Routes
app.post('/api/auth/google', authLimiter, async (req, res) => {
  try {
    const { token, access_token } = req.body;
    let googleId, email;

    if (token) {
      try {
        const ticket = await googleClient.verifyIdToken({
          idToken: token,
          audience: GOOGLE_CLIENT_ID,
        });
        const payload = ticket.getPayload();
        googleId = payload.sub;
        email = payload.email;
      } catch (tokenErr) {
        console.log('ID Token verification failed, checking access_token fallback...', tokenErr.message);
      }
    }

    if (!googleId && access_token) {
      try {
        const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${access_token}` }
        });
        if (userInfoRes.ok) {
          const payload = await userInfoRes.json();
          googleId = payload.sub;
          email = payload.email;
        }
      } catch (accessErr) {
        console.error('Access token userinfo verification error:', accessErr.message);
      }
    }

    if (!googleId || !email) {
      return res.status(400).json({ message: 'Invalid or malformed Google authentication credential.' });
    }

    // Optional guest session: if this request carries a valid guest token and the Google
    // account is brand-new, PROMOTE the existing guest document (same _id) instead of
    // creating a fresh user, so all chats/friends/coins carry over seamlessly.
    const guestAuthHeader = req.headers['authorization'];
    const guestToken = guestAuthHeader && guestAuthHeader.split(' ')[1];
    let guestDoc = null;
    if (guestToken) {
      try {
        const decodedGuest = jwt.verify(guestToken, JWT_SECRET);
        if (decodedGuest && decodedGuest.userId) {
          const candidate = await User.findById(decodedGuest.userId);
          if (candidate && candidate.isGuest) guestDoc = candidate;
        }
      } catch (e) { /* not a valid guest token; ignore and continue normal flow */ }
    }

    const user = await User.findOne({ googleId });
    if (!user) {
      if (guestDoc) {
        // Upgrade the guest in place — link the Google identity onto the SAME account.
        guestDoc.googleId = googleId;
        guestDoc.email = encryptEmail(email);
        guestDoc.emailHash = hashEmail(email);
        guestDoc.isGuest = false;
        guestDoc.guestClaimCodeHash = undefined; // claim code no longer needed
        try {
          await guestDoc.save();
        } catch (saveErr) {
          console.error('Guest upgrade failed:', saveErr.message);
          return res.status(500).json({ message: 'Could not link your guest account. Please try again.' });
        }
        const upgradedToken = jwt.sign(
          { userId: guestDoc._id, username: guestDoc.username, uniqueId: guestDoc.uniqueId },
          JWT_SECRET,
          { expiresIn: '7d' }
        );
        return res.json({
          token: upgradedToken,
          upgraded: true,
          user: {
            id: guestDoc._id,
            username: guestDoc.username,
            uniqueId: guestDoc.uniqueId,
            avatarUrl: guestDoc.avatarUrl,
            country: guestDoc.country,
            age: guestDoc.age,
            gender: guestDoc.gender,
            isGuest: false
          }
        });
      }
      return res.json({ isNewUser: true, email, googleId });
    }
    // A registered account already exists for this Google id. If the visitor arrived as a
    // guest, they are now logged into their existing account (guest data is not merged here).

    if (user.isBlocked) {
      return res.status(403).json({ message: 'Your account has been blocked by the admin.' });
    }

    const now = Date.now();
    const ONE_DAY = 24 * 60 * 60 * 1000;
    if (!user.lastDailyReward || now - new Date(user.lastDailyReward).getTime() > ONE_DAY) {
      user.coins = (user.coins || 0) + 3;
      user.lastDailyReward = new Date();
      await user.save();
    }

    // Refresh IP + approximate geolocation on each login so returning users appear on the admin map.
    if (await applyGeoToUser(user, req)) await user.save();

    const jwtToken = jwt.sign(
      { userId: user._id, username: user.username, uniqueId: user.uniqueId },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      token: jwtToken,
      user: {
        id: user._id,
        username: user.username,
        uniqueId: user.uniqueId,
        avatarUrl: user.avatarUrl,
        country: user.country,
        age: user.age,
        gender: user.gender
      }
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error during Google login', error: error.message });
  }
});


  // Live availability probe used by the sign-up form (auto-suggest + red/green feedback).
  // Username permanence: a username stays reserved even after its account is deleted
  // (archive lives in DeletedUser), so identities can never be recycled — like the
  // big platforms. Every creation/change path checks this, not just the live collection.
  const isUsernameReserved = async (username) => {
    if (!username) return false;
    const live = await User.findOne({ username }).select('_id').lean();
    if (live) return true;
    return !!(await DeletedUser.findOne({ username }).select('_id').lean());
  };

  app.get('/api/auth/check_username', async (req, res) => {
    try {
      const raw = String(req.query.username || '').trim().toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(raw)) return res.json({ available: false, reason: 'invalid' });
      const taken = await isUsernameReserved(raw);
      res.json({ available: !taken, reason: taken ? 'taken' : undefined });
    } catch (e) {
      res.json({ available: false, reason: 'error' });
    }
  });

  app.post('/api/auth/complete_profile', authLimiter, async (req, res) => {
  try {
    const { name, email, googleId, age, country, gender, referredBy } = req.body;
    if (!name || !email || !googleId || !age || !country || !gender) return res.status(400).json({ message: 'All fields required' });

    const existingUser = await User.findOne({ googleId });
    if (existingUser) return res.status(400).json({ message: 'User already exists' });

    const finalEmail = encryptEmail(email);
    const finalEmailHash = hashEmail(email);

    let uniqueId = generateUniqueId();
    let idExists = await User.findOne({ uniqueId });
    while (idExists) {
      uniqueId = generateUniqueId();
      idExists = await User.findOne({ uniqueId });
    }

    // Honor the username the user picked (validated + uniqueness re-checked here to
    // close the race window); fall back to the old name+random scheme if it's missing.
    let username = typeof req.body.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    if (!/^[a-z0-9_]{3,20}$/.test(username)) username = '';
    if (username && await isUsernameReserved(username)) {
      return res.status(409).json({ message: 'That username is already taken. Pick another one.' });
    }
    if (!username) {
      const randomNum = Math.floor(1000 + Math.random() * 9000);
      username = name.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() + randomNum;
      while (await isUsernameReserved(username)) {
        username = name.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() + Math.floor(1000 + Math.random() * 9000);
      }
    }

    let avatarUrl = generateAvatarUrl(gender);

    // Stamp the client IP + derived geolocation (country wins over the entered one, plus
    // approximate city/region coordinates) so this user appears on the admin world map.
    const newUser = new User({ 
      username, 
      name, 
      email: finalEmail, 
      emailHash: finalEmailHash, 
      googleId, 
      uniqueId, 
      age: Number(age), 
      country, 
      gender: gender.toLowerCase(), 
      avatarUrl,
      coins: 3,
      lastDailyReward: new Date()
    });
    await applyGeoToUser(newUser, req);
    await newUser.save();

    if (referredBy) {
      try {
        const referrer = await User.findOne({ uniqueId: referredBy });
        if (referrer) {
          referrer.coins = (referrer.coins || 0) + 20; // Reward 20 coins for referral
          referrer.notifications.push({
            type: 'system_alert',
            user: referrer._id,
            message: `Someone joined using your referral link! You earned 20 Coins.`,
            createdAt: new Date()
          });
          await referrer.save();
        }
      } catch(err) {
        console.error("Referral Error:", err);
      }
    }

    const jwtToken = jwt.sign(
      { userId: newUser._id, username: newUser.username, uniqueId: newUser.uniqueId },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.status(201).json({
      token: jwtToken,
      user: {
        id: newUser._id,
        username: newUser.username,
        name: newUser.name,
        uniqueId: newUser.uniqueId,
        avatarUrl: newUser.avatarUrl,
        country: newUser.country,
        countryCode: newUser.countryCode || 'UN',
        age: newUser.age,
        gender: newUser.gender
      }
    });
  } catch (error) {
    res.status(500).json({ message: 'Error completing profile', error: error.message });
  }
});

// ── Guest (anonymous) sign-in ────────────────────────────────────
// Creates a real, limited user account with NO Google/email identity so hesitant
// visitors can use the app instantly. It can later be UPGRADED to a Google login
// (see the guest-promotion in /api/auth/google — same _id, all data preserved) or
// recovered on another device with the one-time claim code returned here.
app.post('/api/auth/guest', authLimiter, async (req, res) => {
  try {
    const body = req.body || {};
    let uniqueId = generateUniqueId();
    while (await User.findOne({ uniqueId })) uniqueId = generateUniqueId();

    // Guests now fill the same sign-up form as Google users, so honor their
    // chosen name/age/country/gender (with safe defaults if missing).
    const gender = ['male', 'female'].includes(body.gender) ? body.gender : (Math.random() < 0.5 ? 'male' : 'female');
    const guestName = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 50) : 'Guest';
    let guestAge = parseInt(body.age, 10);
    if (!Number.isFinite(guestAge) || guestAge < 13 || guestAge > 100) guestAge = 18;
    // Use the username chosen on the form (re-validated here); only fall back to
    // the random guest#### scheme when nothing usable was sent.
    let username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    if (!/^[a-z0-9_]{3,20}$/.test(username)) username = '';
    if (username && await isUsernameReserved(username)) {
      return res.status(409).json({ message: 'That username is already taken. Pick another one.' });
    }
    if (!username) {
      username = `guest${Math.floor(1000 + Math.random() * 9000)}`;
      while (await isUsernameReserved(username)) username = `guest${Math.floor(1000 + Math.random() * 9000)}`;
    }

    const avatarUrl = generateAvatarUrl(gender);

    let finalCountry = 'Earth';
    let countryCode = 'UN';
    const clientIp = getClientIp(req);
    const geo = await geoFromIp(clientIp);
    // IP-derived country is authoritative (anti-fake-country): the client-sent
    // country is only a fallback for when geolocation fails (e.g. VPN/private IP).
    if (geo) {
      finalCountry = geo.country;
      countryCode = geo.countryCode;
    } else if (typeof body.country === 'string' && body.country.trim()) {
      finalCountry = body.country.trim().slice(0, 60);
      countryCode = (typeof body.countryCode === 'string' && /^[A-Za-z]{2}$/.test(body.countryCode.trim()))
        ? body.countryCode.trim().toUpperCase()
        : 'UN';
    }

    const claimCode = genGuestClaimCode();
    const guest = new User({
      username,
      name: guestName,
      uniqueId,
      age: guestAge,
      country: finalCountry,
      countryCode,
      gender,
      avatarUrl,
      coins: 3,
      lastDailyReward: new Date(),
      isGuest: true,
      guestClaimCodeHash: sha256Hex(claimCode),
    });
    // Stamp this first-ever geolocation the same way logins are: it freezes the SIGNUP location,
    // sets the CURRENT location the map dot uses, and seeds the login HISTORY.
    stampGeoOnUser(guest, geo, clientIp);
    await guest.save();

    const jwtToken = jwt.sign(
      { userId: guest._id, username: guest.username, uniqueId: guest.uniqueId },
      JWT_SECRET,
      { expiresIn: '7d' }
    );
    res.status(201).json({
      token: jwtToken,
      claimCode,
      user: {
        id: guest._id,
        username: guest.username,
        name: guest.name,
        uniqueId: guest.uniqueId,
        avatarUrl: guest.avatarUrl,
        country: guest.country,
        countryCode: guest.countryCode,
        age: guest.age,
        gender: guest.gender,
        isGuest: true
      }
    });
  } catch (error) {
    res.status(500).json({ message: 'Could not create guest account', error: error.message });
  }
});

// Public IP→country lookup used by the login/onboarding form to pre-select the
// user's country automatically (same geo source we already stamp accounts with).
// Small per-IP cache so the free ip-api quota isn't burned by repeated page loads.
const geoLookupCache = new Map(); // ip -> { at, data }
app.get('/api/geo', async (req, res) => {
  try {
    const ip = getClientIp(req);
    if (!ip) return res.json({ country: null, countryCode: null });
    const hit = geoLookupCache.get(ip);
    if (hit && Date.now() - hit.at < 10 * 60 * 1000) return res.json(hit.data);
    const geo = await geoFromIp(ip);
    const data = geo ? { country: geo.country, countryCode: geo.countryCode } : { country: null, countryCode: null };
    if (geoLookupCache.size > 5000) geoLookupCache.clear();
    geoLookupCache.set(ip, { at: Date.now(), data });
    res.json(data);
  } catch (e) {
    res.json({ country: null, countryCode: null });
  }
});

// Recover an existing guest account on a new device using its one-time claim code.
app.post('/api/auth/guest/recover', authLimiter, async (req, res) => {
  try {
    const { claimCode } = req.body || {};
    if (!claimCode || typeof claimCode !== 'string') return res.status(400).json({ message: 'Enter your recovery code' });
    const guest = await User.findOne({ guestClaimCodeHash: sha256Hex(claimCode.trim().toUpperCase()), isGuest: true });
    if (!guest) return res.status(404).json({ message: 'Invalid or already-used recovery code' });
    // Refresh IP + country + approximate coordinates on every guest login (device/network may change).
    if (await applyGeoToUser(guest, req)) await guest.save();
    const jwtToken = jwt.sign(
      { userId: guest._id, username: guest.username, uniqueId: guest.uniqueId },
      JWT_SECRET,
      { expiresIn: '7d' }
    );
    res.json({
      token: jwtToken,
      user: {
        id: guest._id,
        username: guest.username,
        uniqueId: guest.uniqueId,
        avatarUrl: guest.avatarUrl,
        country: guest.country,
        age: guest.age,
        gender: guest.gender,
        isGuest: true
      }
    });
  } catch (error) {
    res.status(500).json({ message: 'Recovery failed', error: error.message });
  }
});

app.get('/api/users/search', authenticateToken, async (req, res) => {
  try {
    const query = req.query.q;
    const cursor = req.query.cursor;
    const limit = parseInt(req.query.limit) || 20;
    const currentUserId = new mongoose.Types.ObjectId(req.user.userId);

    // 1. FAST ATLAS SEARCH (Jab user kuch type kare)
    if (query && String(query).trim() !== '') {
      const cleanedQuery = String(query).trim().replace(/^@+/, '');

      if (!cleanedQuery) {
        return res.json({ users: [], nextCursor: null });
      }

      const users = await User.aggregate([
        {
          $search: {
            index: 'default',
            compound: {
              should: [
                {
                  autocomplete: {
                    query: cleanedQuery,
                    path: 'username',
                    fuzzy: { maxEdits: 1 }
                  }
                },
                {
                  autocomplete: {
                    query: cleanedQuery,
                    path: 'name',
                    fuzzy: { maxEdits: 1 }
                  }
                }
              ],
              minimumShouldMatch: 1
            }
          }
        },
        {
          $match: {
            _id: { $ne: currentUserId },
            isBlocked: { $ne: true }
          }
        },
        {
          $limit: limit
        },
        {
          $project: {
            _id: 1,
            username: 1,
            uniqueId: 1,
            avatarUrl: 1,
            friendRequests: 1,
            followers: 1
          }
        }
      ]);

      return res.json({ users, nextCursor: null });
    }

    // 2. DISCOVER PEOPLE FEED (Jab search box khali ho)
    const discoverCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const filter = {
      _id: cursor
        ? { $lt: new mongoose.Types.ObjectId(cursor), $ne: currentUserId }
        : { $ne: currentUserId },
      isGuest: { $ne: true },
      createdAt: { $lt: discoverCutoff }
    };

    const users = await User.find(filter)
      .sort({ _id: -1 })
      .limit(limit + 1)
      .select('username uniqueId avatarUrl friendRequests followers')
      .lean();

    const hasMore = users.length > limit;
    if (hasMore) users.pop();

    const nextCursor = hasMore ? users[users.length - 1]._id : null;

    res.json({ users, nextCursor });
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({ message: 'Search error' });
  }
});
// Search History
app.post('/api/users/search-history/:id', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    const targetId = req.params.id;
    if (targetId === req.user.userId) return res.json({ message: 'Self ignored' });
    
    // Remove if already exists so we can move it to top
    user.searchHistory = user.searchHistory.filter(id => id.toString() !== targetId);
    user.searchHistory.unshift(targetId); // Add to beginning
    // Keep only last 100 (the client paginates through them 10 at a time)
    if (user.searchHistory.length > 100) user.searchHistory = user.searchHistory.slice(0, 100);
    
    await user.save();
    res.json({ message: 'Added to search history' });
  } catch (error) {
    res.status(500).json({ message: 'Error saving search history' });
  }
});

app.get('/api/users/search-history', authenticateToken, async (req, res) => {
  try {
    // Index-cursor pagination: searchHistory is stored newest-first (unshift),
    // so skip/limit walks it top-down without needing an _id sort.
    const skip = Math.max(0, parseInt(req.query.cursor) || 0);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit) || 10));

    const user = await User.findById(req.user.userId)
      .select('searchHistory')
      .populate('searchHistory', 'username uniqueId avatarUrl gender friendRequests followers')
      .lean();

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Drop nulls (deleted accounts) and, defensively, the searcher themself.
    const history = (user.searchHistory || []).filter(u => u != null && String(u._id) !== String(req.user.userId));
    const page = history.slice(skip, skip + limit);
    const hasMore = skip + limit < history.length;

    res.json({ users: page, nextCursor: hasMore ? String(skip + limit) : null });
  } catch (error) {
    console.error('Error fetching search history:', error);
    res.status(500).json({ message: 'Error fetching search history' });
  }
});

app.delete('/api/users/search-history/:id', authenticateToken, async (req, res) => {
  try {
    const result = await User.updateOne(
      { _id: req.user.userId },
      { $pull: { searchHistory: req.params.id } }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json({ message: 'Removed from search history' });
  } catch (error) {
    console.error('Error removing from search history:', error);
    res.status(500).json({ message: 'Error removing from search history' });
  }
});
app.delete('/api/users/notifications/:id', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    user.notifications = user.notifications.filter(n => n._id && n._id.toString() !== req.params.id);
    await user.save();
    res.json({ message: 'Notification removed' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error removing notification' });
  }
});

// Get My Profile (with stats and coin logic)
app.get('/api/users/profile', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select('-password').lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    if (!user.avatarUrl || user.avatarUrl.includes('randomuser.me') || user.avatarUrl.includes('iran.liara.run') || user.avatarUrl.includes('top=')) {
      user.avatarUrl = generateAvatarUrl(user.gender);
      User.updateOne({ _id: user._id }, { $set: { avatarUrl: user.avatarUrl } }).catch(console.error);
    }

    // Daily Coin Replenishment Logic
    const now = new Date();
    const lastRefill = new Date(user.lastCoinReplenishDate || Date.now());
    const hoursSinceRefill = Math.abs(now - lastRefill) / 36e5;

    if (hoursSinceRefill >= 24) {
      if (user.coins < 10) {
        user.coins = 10;
        await User.updateOne({ _id: user._id }, { $set: { coins: 10, lastCoinReplenishDate: now } });
      } else {
        await User.updateOne({ _id: user._id }, { $set: { lastCoinReplenishDate: now } });
      }
    }

    const globalStories = await Story.find({ user: user._id, visibility: { $in: ['global', 'everyone'] } })
      .populate('viewedBy', 'username avatarUrl')
      .populate('likedBy', 'username avatarUrl')
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();
    user.globalStories = globalStories;
    const highlights = await Highlight.find({ user: user._id }).sort({ createdAt: -1 }).lean();
    user.highlights = highlights;

    // Mutual Followers Logic
    if (req.user && req.user.userId && req.user.userId !== user._id.toString()) {
      try {
        const currentUser = req.user?.userId
      ? await User.findById(req.user.userId).select('following isGuest').lean().catch(() => null)
      : null;
        const myFollowingIds = (currentUser.following || []).map(id => id.toString());
        const targetFollowersIds = (user.followers || []).map(id => id.toString());
        const mutualIds = targetFollowersIds.filter(id => myFollowingIds.includes(id));
        
        // Interaction Scoring (Prioritization)
        if (mutualIds.length > 0) {
          try {
            const Message = require('./models/Message');
            const mongoose = require('mongoose');
            const validMutualIds = mutualIds.filter(id => id && id.length === 24).map(id => new mongoose.Types.ObjectId(id));
            if (validMutualIds.length > 0 && req.user.userId && req.user.userId.length === 24) {
              const currentUserIdObj = new mongoose.Types.ObjectId(req.user.userId);
              const recentInteractions = await Message.aggregate([
                {
                  $match: {
                    $or: [
                      { sender: currentUserIdObj, receiver: { $in: validMutualIds } },
                      { receiver: currentUserIdObj, sender: { $in: validMutualIds } }
                    ]
                  }
                },
                {
                  $group: {
                    _id: {
                      $cond: [
                        { $eq: ["$sender", currentUserIdObj] },
                        "$receiver",
                        "$sender"
                      ]
                    },
                    score: { $sum: 1 }
                  }
                }
              ]);

              const scoreMap = {};
              recentInteractions.forEach(item => {
                if(item._id) scoreMap[item._id.toString()] = item.score;
              });

              // Sort mutuals by interaction score descending
              mutualIds.sort((a, b) => (scoreMap[b] || 0) - (scoreMap[a] || 0));
            }
          } catch(e) {
            console.error("Interaction sorting error:", e);
          }
        }
        
        const previewUsers = await User.find({ _id: { $in: mutualIds.slice(0, 3) } })
          .select('username avatarUrl')
          .lean();
          
        user.mutualConnections = {
          totalCount: mutualIds.length,
          previewUsers: previewUsers
        };
      } catch (err) {
        console.error("Error fetching mutuals:", err);
      }
    }

    // This is the owner's own profile (authenticateToken + userId), so it is safe to
    // return the decrypted email; the Account Info panel shows it read-only.
    user.email = decryptEmail(user.email);

    res.json(user);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching profile' });
  }
});

// Update Profile Details
app.put('/api/users/profile', authenticateToken, async (req, res) => {
  try {
    const { name, bio, gender, country, countryCode } = req.body;
    
    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (bio !== undefined) updateData.bio = bio;
    if (gender !== undefined) updateData.gender = gender;
    if (country !== undefined) updateData.country = country;
    if (countryCode !== undefined) updateData.countryCode = countryCode;

    const updatedUser = await User.findByIdAndUpdate(
      req.user.userId,
      { $set: updateData },
      { new: true, runValidators: true }
    ).select('-password');

    if (!updatedUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json(updatedUser);
  } catch (error) {
    console.error('Error updating profile:', error);
    res.status(500).json({ message: 'Server error updating profile' });
  }
});

// Toggle Account Privacy
app.put('/api/users/privacy', authenticateToken, async (req, res) => {
  try {
    const { isPrivate } = req.body;
    
    // Update user
    const updatedUser = await User.findByIdAndUpdate(
      req.user.userId,
      { $set: { isPrivate: Boolean(isPrivate) } },
      { new: true }
    ).select('-password');

    if (!updatedUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Update all active stories belonging to this user
    await Story.updateMany(
      { user: req.user.userId },
      { $set: { isPrivate: Boolean(isPrivate) } }
    );

    res.json(updatedUser);
  } catch (error) {
    console.error('Error updating privacy:', error);
    res.status(500).json({ message: 'Server error updating privacy' });
  }
});

// Get User Connections (Followers & Following populated)
app.get('/api/users/connections', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId)
      .populate('followers', 'username avatarUrl')
      .populate('following', 'username avatarUrl')
      .lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    // Combine unique users from both
    const connectionsMap = new Map();
    const addUsers = (arr) => {
      if (arr) arr.forEach(u => connectionsMap.set(u._id.toString(), u));
    };
    addUsers(user.followers);
    addUsers(user.following);
    
    res.json(Array.from(connectionsMap.values()));
  } catch (error) {
    res.status(500).json({ message: 'Error fetching connections' });
  }
});

// Check Username Availability
app.get('/api/users/check-username', authenticateToken, async (req, res) => {
  try {
    const { username } = req.query;
    if (!username || username.trim().length < 3) {
      return res.status(400).json({ message: 'Username must be at least 3 characters' });
    }
    const trimmedUsername = username.trim().toLowerCase();
    const existingUser = await User.findOne({ username: trimmedUsername });
    if (existingUser && existingUser._id.toString() !== req.user.userId) {
      return res.json({ available: false });
    }
    // Deleted accounts keep their username reserved forever.
    if (!existingUser && await DeletedUser.findOne({ username: trimmedUsername }).select('_id').lean()) {
      return res.json({ available: false });
    }
    res.json({ available: true });
  } catch (error) {
    res.status(500).json({ message: 'Error checking username' });
  }
});

// Change Username
app.post('/api/users/change_username', authenticateToken, async (req, res) => {
  try {
    const { newUsername } = req.body;
    if (!newUsername || newUsername.trim().length < 3) {
      return res.status(400).json({ message: 'Username must be at least 3 characters' });

    }

    const trimmedUsername = newUsername.trim().toLowerCase();
    const existingUser = await User.findOne({ username: trimmedUsername });
    
    if (existingUser && existingUser._id.toString() !== req.user.userId) {
      return res.status(400).json({ message: 'Username already taken' });
    }
    // Usernames of deleted accounts can never be claimed again.
    if ((!existingUser || existingUser._id.toString() === req.user.userId) && await DeletedUser.findOne({ username: trimmedUsername }).select('_id').lean()) {
      return res.status(400).json({ message: 'This username belongs to a deleted account and can no longer be used' });
    }

    const user = await User.findById(req.user.userId);
    if (!user.pastUsernames) user.pastUsernames = [];
    if (!user.pastUsernames.includes(user.username) && user.username !== trimmedUsername) {
      user.pastUsernames.push(user.username);
    }
    user.username = trimmedUsername;
    await user.save();

    // Generate new token with updated username
    const jwtToken = jwt.sign(
      { userId: user._id, username: user.username, uniqueId: user.uniqueId },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({ message: 'Username updated successfully', token: jwtToken, username: user.username, pastUsernames: user.pastUsernames });
  } catch (error) {
    res.status(500).json({ message: 'Error updating username' });
  }
});

// Get Public Profile
app.get('/api/users/public_profile/:id', authenticateToken, async (req, res) => {
  try {
    let user = await User.findById(req.params.id).select('username uniqueId followers following friendRequests avatarUrl country countryCode age gender lastActive bio blockedUsers').lean();
    if (!user) {
      return res.json({
        _id: req.params.id,
        username: "Deleted Account",
        uniqueId: "none",
        followers: [],
        following: [],
        friendRequests: [],
        avatarUrl: '',
        isDeleted: true
      });
    }
    // Blocked -> locked: if this profile's owner has blocked the viewer, hide everything
    // behind a minimal "locked" payload (applies to admin bots and normal users alike).
    if (req.user && req.user.userId && req.user.userId !== user._id.toString()) {
      if ((user.blockedUsers || []).some(id => id.toString() === req.user.userId)) {
        return res.json({ _id: user._id, username: user.username, uniqueId: user.uniqueId, avatarUrl: user.avatarUrl, locked: true });
      }
    }
    delete user.blockedUsers;
    if (!user.avatarUrl || user.avatarUrl.includes('randomuser.me') || user.avatarUrl.includes('iran.liara.run') || user.avatarUrl.includes('top=')) {
      user.avatarUrl = generateAvatarUrl(user.gender);
      User.updateOne({ _id: user._id }, { $set: { avatarUrl: user.avatarUrl } }).catch(console.error);
    }

    const globalStories = await Story.find({ user: user._id, visibility: { $in: ['global', 'everyone'] } })
      .populate('viewedBy', 'username avatarUrl')
      .populate('likedBy', 'username avatarUrl')
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();
    user.globalStories = globalStories;
    const highlights = await Highlight.find({ user: user._id }).sort({ createdAt: -1 }).lean();
    user.highlights = highlights;

    // Mutual Followers Logic
    if (req.user && req.user.userId && req.user.userId !== user._id.toString()) {
      try {
        const currentUser = await User.findById(req.user.userId).select('following').lean();
        const myFollowingIds = (currentUser.following || []).map(id => id.toString());
        const targetFollowersIds = (user.followers || []).map(id => id.toString());
        const mutualIds = targetFollowersIds.filter(id => myFollowingIds.includes(id));
        
        // Interaction Scoring (Prioritization)
        if (mutualIds.length > 0) {
          try {
            const Message = require('./models/Message');
            const mongoose = require('mongoose');
            const validMutualIds = mutualIds.filter(id => id && id.length === 24).map(id => new mongoose.Types.ObjectId(id));
            if (validMutualIds.length > 0 && req.user.userId && req.user.userId.length === 24) {
              const currentUserIdObj = new mongoose.Types.ObjectId(req.user.userId);
              const recentInteractions = await Message.aggregate([
                {
                  $match: {
                    $or: [
                      { sender: currentUserIdObj, receiver: { $in: validMutualIds } },
                      { receiver: currentUserIdObj, sender: { $in: validMutualIds } }
                    ]
                  }
                },
                {
                  $group: {
                    _id: {
                      $cond: [
                        { $eq: ["$sender", currentUserIdObj] },
                        "$receiver",
                        "$sender"
                      ]
                    },
                    score: { $sum: 1 }
                  }
                }
              ]);

              const scoreMap = {};
              recentInteractions.forEach(item => {
                if(item._id) scoreMap[item._id.toString()] = item.score;
              });

              // Sort mutuals by interaction score descending
              mutualIds.sort((a, b) => (scoreMap[b] || 0) - (scoreMap[a] || 0));
            }
          } catch(e) {
            console.error("Interaction sorting error:", e);
          }
        }
        
        const previewUsers = await User.find({ _id: { $in: mutualIds.slice(0, 3) } })
          .select('username avatarUrl')
          .lean();
          
        user.mutualConnections = {
          totalCount: mutualIds.length,
          previewUsers: previewUsers
        };
      } catch (err) {
        console.error("Error fetching mutuals:", err);
      }
    }

    res.json(user);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching public profile' });
  }
});

// Get Public Profile by Unique ID
app.get('/api/users/public_profile_by_uid/:uniqueId', authenticateToken, async (req, res) => {
  try {
    let user = await User.findOne({ uniqueId: req.params.uniqueId }).select('username uniqueId followers following friendRequests avatarUrl country countryCode age gender lastActive bio blockedUsers').lean();
    if (!user) return res.status(404).json({ message: "User not found" });
    if (req.user && req.user.userId && req.user.userId !== user._id.toString()) {
      if ((user.blockedUsers || []).some(id => id.toString() === req.user.userId)) {
        return res.json({ _id: user._id, username: user.username, uniqueId: user.uniqueId, avatarUrl: user.avatarUrl, locked: true });
      }
    }
    delete user.blockedUsers;
    if (!user.avatarUrl || user.avatarUrl.includes('randomuser.me') || user.avatarUrl.includes('iran.liara.run') || user.avatarUrl.includes('top=')) {
      user.avatarUrl = generateAvatarUrl(user.gender);
      await User.updateOne({ _id: user._id }, { $set: { avatarUrl: user.avatarUrl } });
    }

    const globalStories = await Story.find({ user: user._id, visibility: { $in: ['global', 'everyone'] } })
      .populate('viewedBy', 'username avatarUrl')
      .populate('likedBy', 'username avatarUrl')
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();
    user.globalStories = globalStories;
    const highlights = await Highlight.find({ user: user._id }).sort({ createdAt: -1 }).lean();
    user.highlights = highlights;

    // Mutual Followers Logic
    if (req.user && req.user.userId && req.user.userId !== user._id.toString()) {
      try {
        const currentUser = await User.findById(req.user.userId).select('following').lean();
        const myFollowingIds = (currentUser.following || []).map(id => id.toString());
        const targetFollowersIds = (user.followers || []).map(id => id.toString());
        const mutualIds = targetFollowersIds.filter(id => myFollowingIds.includes(id));
        
        // Interaction Scoring (Prioritization)
        if (mutualIds.length > 0) {
          try {
            const Message = require('./models/Message');
            const mongoose = require('mongoose');
            const validMutualIds = mutualIds.filter(id => id && id.length === 24).map(id => new mongoose.Types.ObjectId(id));
            if (validMutualIds.length > 0 && req.user.userId && req.user.userId.length === 24) {
              const currentUserIdObj = new mongoose.Types.ObjectId(req.user.userId);
              const recentInteractions = await Message.aggregate([
                {
                  $match: {
                    $or: [
                      { sender: currentUserIdObj, receiver: { $in: validMutualIds } },
                      { receiver: currentUserIdObj, sender: { $in: validMutualIds } }
                    ]
                  }
                },
                {
                  $group: {
                    _id: {
                      $cond: [
                        { $eq: ["$sender", currentUserIdObj] },
                        "$receiver",
                        "$sender"
                      ]
                    },
                    score: { $sum: 1 }
                  }
                }
              ]);

              const scoreMap = {};
              recentInteractions.forEach(item => {
                if(item._id) scoreMap[item._id.toString()] = item.score;
              });

              // Sort mutuals by interaction score descending
              mutualIds.sort((a, b) => (scoreMap[b] || 0) - (scoreMap[a] || 0));
            }
          } catch(e) {
            console.error("Interaction sorting error:", e);
          }
        }
        
        const previewUsers = await User.find({ _id: { $in: mutualIds.slice(0, 3) } })
          .select('username avatarUrl')
          .lean();
          
        user.mutualConnections = {
          totalCount: mutualIds.length,
          previewUsers: previewUsers
        };
      } catch (err) {
        console.error("Error fetching mutuals:", err);
      }
    }

    res.json(user);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching public profile' });
  }
});

// Get Paginated Global Stories for User
app.get('/api/users/:id/global_stories', authenticateToken, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 12;
    const skip = (page - 1) * limit;

    const globalStories = await Story.find({ user: req.params.id, visibility: { $in: ['global', 'everyone'] } })
      .populate('viewedBy', 'username avatarUrl')
      .populate('likedBy', 'username avatarUrl')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const total = await Story.countDocuments({ user: req.params.id, visibility: { $in: ['global', 'everyone'] } });

    res.json({
      stories: globalStories,
      page,
      pages: Math.ceil(total / limit),
      total
    });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching global stories' });
  }
});

// Get Notifications (auto-migrates old friendRequests)
app.get('/api/users/notifications', authenticateToken, async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 20;
    const cursor = req.query.cursor || null; // _id of last notification

    const formatNotifications = (notifications) => notifications.map(notification => {
      const item = notification.toObject ? notification.toObject() : notification;
      const requestUser = item.user;
      const followBackRequested = Boolean(
        requestUser?.friendRequests?.some(id => id.toString() === req.user.userId)
      );

      if (requestUser) delete requestUser.friendRequests;
      return { ...item, followBackRequested };
    });

    const user = await User.findById(req.user.userId).populate('notifications.user', 'username uniqueId avatarUrl friendRequests');
    
    // Auto-migrate old friendRequests to notifications
    let migrated = false;
    for (let reqId of (user.friendRequests || [])) {
      const exists = user.notifications.some(n => n.user && n.user._id && n.user._id.toString() === reqId.toString());
      if (!exists) {
        user.notifications.push({ type: 'follow_request', user: reqId, createdAt: new Date(Date.now() - 10000) });
        migrated = true;
      }
    }

    const notifTime = (n) => {
      if (n.createdAt) { const t = new Date(n.createdAt).getTime(); if (!isNaN(t)) return t; }
      // Fall back to the ObjectId timestamp so legacy notifications pushed without
      // createdAt (raw $push skips Mongoose defaults) still sort newest-first.
      const id = String(n._id || '');
      if (id.length >= 8) { const t = parseInt(id.slice(0, 8), 16) * 1000; if (!isNaN(t)) return t; }
      return 0;
    };
    if (migrated) {
      await user.save();
      const populatedUser = await User.findById(req.user.userId).populate('notifications.user', 'username uniqueId avatarUrl friendRequests');
      var sorted = populatedUser.notifications.sort((a, b) => notifTime(b) - notifTime(a));
    } else {
      var sorted = user.notifications.sort((a, b) => notifTime(b) - notifTime(a));
    }
    
    const total = sorted.length;
    const totalUnread = sorted.filter(n => !n.read).length;

    // Find cursor position
    let startIndex = 0;
    if (cursor) {
      const cursorIndex = sorted.findIndex(n => n._id.toString() === cursor);
      if (cursorIndex !== -1) {
        startIndex = cursorIndex + 1;
      }
    }

    const pageNotifs = sorted.slice(startIndex, startIndex + limit);
    const hasMore = startIndex + limit < total;
    const nextCursor = pageNotifs.length > 0 ? pageNotifs[pageNotifs.length - 1]._id : null;

    res.json({
      notifications: formatNotifications(pageNotifs),
      total,
      totalUnread,
      hasMore,
      nextCursor
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error fetching notifications' });
  }
});

// Mark all notifications as read
app.post('/api/users/notifications/read', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    let modified = false;
    user.notifications.forEach(n => {
      if (!n.read) {
        n.read = true;
        modified = true;
      }
    });
    if (modified) await user.save();
    res.json({ message: 'Marked as read' });
  } catch (error) {
    res.status(500).json({ message: 'Error marking notifications as read' });
  }
});

// Send Follow/Friend Request
app.post('/api/users/follow/:id', authenticateToken, async (req, res) => {
  try {
    const targetUserId = req.params.id;
    if (targetUserId === req.user.userId) return res.status(400).json({ message: "Cannot follow yourself" });

    const targetUser = await User.findById(targetUserId);
    if (!targetUser) return res.status(404).json({ message: "User not found" });

    // Check if already following or request already sent (make it idempotent so it doesn't throw 400 on double clicks)
    if (targetUser.followers.some(id => id && id.toString() === req.user.userId)) return res.json({ message: "Already following" });
    if (targetUser.friendRequests.some(id => id && id.toString() === req.user.userId)) return res.json({ message: "Request already sent" });

    const currentUser = await User.findById(req.user.userId);
    const isFollowBack = (currentUser.followers || []).some(id => id && id.toString() === targetUserId);
    const notifType = isFollowBack ? 'follow_back_request' : 'follow_request';

    // Clean up old notifications to prevent spam
    targetUser.notifications = (targetUser.notifications || []).filter(n => !(n.type === notifType && n.user && n.user.toString() === req.user.userId));
    
    targetUser.friendRequests = targetUser.friendRequests || [];
    targetUser.friendRequests.push(req.user.userId);
    targetUser.notifications.push({ type: notifType, user: req.user.userId });
    await targetUser.save();

    if (targetUser.ownedByAdmin) {
      io.to('admin_room').emit('admin_new_bot_request', {
        bot: { _id: targetUser._id, username: targetUser.username },
        requester: await User.findById(req.user.userId).select('username uniqueId avatarUrl')
      });
    }

    const targetSocketId = onlineUsers.get(targetUserId?.toString());
    if (targetSocketId) {
      io.to(targetSocketId).emit('new_notification');
    }
    // Offline -> push so the owner sees it on the phone even with the app closed.
    pushToOfflineUser(targetUser, {
      title: 'New follower request',
      body: `@${currentUser.username} ${notifType === 'follow_back_request' ? 'also wants to follow you' : 'wants to follow you'}`
    });

    res.json({ message: "Request sent successfully" });
  } catch (error) {
    res.status(500).json({ message: 'Error sending request' });
  }
});

// Send Anonymous Follow Request (costs 5 coins)
app.post('/api/users/anonymous_follow/:id', authenticateToken, async (req, res) => {
  try {
    const targetUserId = req.params.id;
    if (targetUserId === req.user.userId) return res.status(400).json({ message: "Cannot follow yourself" });

    const currentUser = await User.findById(req.user.userId);
    if (!currentUser || currentUser.coins < 5) {
      return res.status(400).json({ message: "Not enough coins. You need 5 coins to send a request." });
    }

    if (targetUserId.startsWith('ai-companion-')) {
      currentUser.coins -= 5;
      await currentUser.save();
      return res.json({ success: true, coinsLeft: currentUser.coins });
    }

    const targetUser = await User.findById(targetUserId);
    if (!targetUser) return res.status(404).json({ message: "User not found" });

    if ((targetUser.followers || []).some(id => id && id.toString() === req.user.userId)) return res.status(400).json({ message: "Already following" });
    if ((targetUser.friendRequests || []).some(id => id && id.toString() === req.user.userId)) return res.status(400).json({ message: "Request already sent" });

    // Deduct 5 coins
    currentUser.coins -= 5;
    await currentUser.save();

    // Clean up old notifications to prevent spam
    targetUser.notifications = (targetUser.notifications || []).filter(n => !(n.type === 'anonymous_follow_request' && n.user && n.user.toString() === req.user.userId));

    targetUser.friendRequests = targetUser.friendRequests || [];
    targetUser.friendRequests.push(req.user.userId);
    targetUser.notifications.push({ type: 'anonymous_follow_request', user: req.user.userId });
    await targetUser.save();

    if (targetUser.ownedByAdmin) {
      io.to('admin_room').emit('admin_new_bot_request', {
        bot: { _id: targetUser._id, username: targetUser.username },
        requester: currentUser
      });
    }

    const targetSocketId = onlineUsers.get(targetUserId?.toString());
    if (targetSocketId) {
      io.to(targetSocketId).emit('new_notification');
    }
    // Anonymous -> do not reveal the actor in the push body either.
    pushToOfflineUser(targetUser, {
      title: 'New follow request',
      body: 'Someone sent you a follow request'
    });

    res.json({ message: "Request sent successfully", coinsLeft: currentUser.coins });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: error.message || 'Error sending anonymous request' });
  }
});

// Accept Friend Request
app.post('/api/users/accept/:id', authenticateToken, async (req, res) => {
  try {
    const requesterId = req.params.id;
    const currentUser = await User.findById(req.user.userId);
    
    // Remove from friendRequests so it doesn't stay pending forever
    currentUser.friendRequests = currentUser.friendRequests.filter(id => id.toString() !== requesterId);
    
    // Change old request notifications to "started_following_you" so the user can follow back from the same notification
    if (currentUser.notifications) {
      currentUser.notifications.forEach(n => {
        if (['follow_request', 'anonymous_follow_request', 'follow_back_request'].includes(n.type) && n.user && n.user.toString() === requesterId) {
          n.type = 'started_following_you';
        }
      });
      currentUser.markModified('notifications');
    }

    // Add to followers
    if (!currentUser.followers.includes(requesterId)) {
      currentUser.followers.push(requesterId);
    }
    await currentUser.save();

    // Add current user to requester's following
    const requester = await User.findById(requesterId);
    if (requester) {
      if (!requester.following.includes(req.user.userId)) {
        requester.following.push(req.user.userId);
      }
      const hadAnonymousRequest = (currentUser.notifications || []).some(n => n.type === 'anonymous_follow_request' && n.user && n.user.toString() === requesterId);
      const acceptType = hadAnonymousRequest ? 'anonymous_request_accepted' : 'request_accepted';
      
      requester.notifications = (requester.notifications || []).filter(n => !(n.type === acceptType && n.user && n.user.toString() === req.user.userId));
      requester.notifications.push({ type: acceptType, user: req.user.userId });
      await requester.save();
    }

    const reqSocketId = onlineUsers.get(requesterId?.toString());
    if (reqSocketId) {
      io.to(reqSocketId).emit('new_notification');
    }
    // If the requester was an admin bot (no socket), tell the admin panel to refresh so
    // the newly-accepted friend shows up without a manual reload.
    if (requester && requester.ownedByAdmin) {
      try { io.to('admin_room').emit('admin_bots_updated', { userId: req.user.userId }); } catch (e) {}
    }
    if (requester) {
      pushToOfflineUser(requester, {
        title: 'Request accepted',
        body: `@${currentUser.username} accepted your follow request`
      });
    }

    res.json({ message: "Request accepted" });
  } catch (error) {
    res.status(500).json({ message: 'Error accepting request' });
  }
});

// Reject Friend Request
app.post('/api/users/reject/:id', authenticateToken, async (req, res) => {
  try {
    const requesterId = req.params.id;
    const currentUser = await User.findById(req.user.userId);
    
    currentUser.friendRequests = currentUser.friendRequests.filter(id => id.toString() !== requesterId);
    
    // Clean up old request notifications from current user
    currentUser.notifications = (currentUser.notifications || []).filter(n => 
      !(
        ['follow_request', 'anonymous_follow_request', 'follow_back_request'].includes(n.type) &&
        n.user && n.user.toString() === requesterId
      )
    );
    await currentUser.save();

    // Notify the requester that they were rejected
    const requester = await User.findById(requesterId);
    if (requester) {
      requester.notifications = (requester.notifications || []).filter(n => !(n.type === 'request_rejected' && n.user && n.user.toString() === req.user.userId));
      requester.notifications.push({ type: 'request_rejected', user: req.user.userId });
      await requester.save();
      
      const reqSocketId = onlineUsers.get(requesterId?.toString());
      if (reqSocketId) {
        io.to(reqSocketId).emit('request_rejected_alert');
        io.to(reqSocketId).emit('new_notification');
      }
      pushToOfflineUser(requester, {
        title: 'Follow request',
        body: `@${currentUser.username} declined your follow request`
      });
    }

    res.json({ message: "Request rejected" });
  } catch (error) {
    res.status(500).json({ message: 'Error rejecting request' });
  }
});

// Earn Coins Endpoints
app.post('/api/users/earn/ad', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ message: "User not found" });
    
    user.coins += 5; // Reward 5 coins for watching ad
    await user.save();
    
    res.json({ message: "Earned 5 coins for watching ad!", balance: user.coins });
  } catch(e) {
    res.status(500).json({ message: 'Error rewarding coins' });
  }
});

app.post('/api/users/earn/app', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ message: "User not found" });
    
    user.coins += 50; // Reward 50 coins for downloading app
    await user.save();
    
    res.json({ message: "Earned 50 coins for playing a game!", balance: user.coins });
  } catch(e) {
    res.status(500).json({ message: 'Error rewarding coins' });
  }
});


// Daily Reward Endpoint
app.post('/api/users/claim-daily', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ message: "User not found" });

    const now = new Date();
    if (user.lastDailyReward) {
      const hoursSinceLastClaim = Math.abs(now - user.lastDailyReward) / 36e5;
      if (hoursSinceLastClaim < 24) {
        return res.status(200).json({ success: false, message: "You can only claim daily rewards once every 24 hours.", nextClaimInHours: 24 - hoursSinceLastClaim });
      }
    }

    user.coins += 3;
    user.lastDailyReward = now;
    await user.save();

    res.json({ message: "Claimed 3 daily coins!", balance: user.coins });
  } catch(e) {
    console.error(e);
    res.status(500).json({ message: 'Error claiming daily reward' });
  }
});

// Deduct Coins Endpoint
app.post('/api/users/deduct-coins', authenticateToken, async (req, res) => {
  try {
    const { amount, reason } = req.body;
    if (!amount || amount <= 0) return res.status(400).json({ message: "Invalid amount" });

    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ message: "User not found" });

    if (user.coins < amount) {
      return res.status(400).json({ message: "Insufficient coins", balance: user.coins });
    }

    user.coins -= amount;
    await user.save();

    res.json({ message: `Successfully deducted ${amount} coins for ${reason || 'service'}`, balance: user.coins });
  } catch(e) {
    console.error(e);
    res.status(500).json({ message: 'Error deducting coins' });
  }
});


// Unfollow User
app.post('/api/users/unfollow/:id', authenticateToken, async (req, res) => {
  try {
    const targetUserId = req.params.id;
    const currentUserId = req.user.userId;

    const currentUser = await User.findById(currentUserId);
    const targetUser = await User.findById(targetUserId);

    if (currentUser && targetUser) {
      currentUser.following = currentUser.following.filter(id => id.toString() !== targetUserId);
      targetUser.followers = targetUser.followers.filter(id => id.toString() !== currentUserId);
      targetUser.friendRequests = targetUser.friendRequests.filter(id => id.toString() !== currentUserId);
      // Also remove follow requests and 'started_following_you' notifications to avoid dead notifications
      targetUser.notifications = targetUser.notifications.filter(n => !(
        ['follow_request', 'anonymous_follow_request', 'follow_back_request', 'started_following_you'].includes(n.type) && 
        n.user && n.user.toString() === currentUserId
      ));
      
      await currentUser.save();
      await targetUser.save();
      
      const targetSocketId = onlineUsers.get(targetUserId?.toString());
      if (targetSocketId) {
        io.to(targetSocketId).emit('new_notification');
      }
    }

    res.json({ message: "Unfollowed successfully" });
  } catch (error) {
    res.status(500).json({ message: 'Error unfollowing user' });
  }
});

// Delete Account
app.post('/api/users/delete_account', authenticateToken, async (req, res) => {
  try {
    const { username } = req.body;
    const currentUserId = req.user.userId;

    const user = await User.findById(currentUserId);
    if (!user) return res.status(404).json({ message: 'User not found' });

    if (user.username !== username) {
      return res.status(400).json({ message: 'Username does not match. Deletion failed.' });
    }

    // Move to DeletedUser
    const deletedUserData = user.toObject();
    deletedUserData.originalUserId = String(deletedUserData._id); // archive gets a new _id — keep the live one for reference
    delete deletedUserData._id; // Let mongoose generate a new ID or keep it? We can keep it or not. We'll drop it so it creates a new one.
    
    // Archiving must never block the deletion itself — legacy/guest documents can miss
    // fields the archive schema wants, and then the account could never be closed.
    try {
      const archivedUser = new DeletedUser(deletedUserData);
      await archivedUser.save();
    } catch (archiveErr) {
      console.error('Failed to archive deleted user (continuing with deletion):', archiveErr.message);
    }

    // Clean up references in other users
    await User.updateMany(
      { $or: [{ followers: currentUserId }, { following: currentUserId }, { friendRequests: currentUserId }] },
      { $pull: { followers: currentUserId, following: currentUserId, friendRequests: currentUserId } }
    );

    // Delete actual user
    await User.findByIdAndDelete(currentUserId);

    res.json({ message: 'Account permanently deleted' });
  } catch (error) {
    console.error("Error deleting account:", error);
    res.status(500).json({ message: 'Error deleting account' });
  }
});

// Get User Connections (Followers & Following)
// Web Push Subscription Endpoint for Users
app.post('/api/users/subscribe', authenticateToken, async (req, res) => {
  try {
    const subscription = req.body;
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    // Upsert by endpoint. Browsers occasionally rotate a subscription's p256dh/auth
    // keys while keeping the same endpoint; a plain "skip if endpoint exists" left the
    // OLD keys stored, so every webpush.sendNotification failed with 400/410 and the
    // subscription got pruned -> offline message pushes silently stopped. Refresh in
    // place so the freshest keys are always saved.
    const idx = user.pushSubscriptions.findIndex(sub => sub && sub.endpoint === subscription.endpoint);
    if (idx >= 0) {
      user.pushSubscriptions[idx] = subscription;
    } else {
      user.pushSubscriptions.push(subscription);
    }
    await user.save();
    res.status(201).json({ message: 'Subscription saved' });
  } catch (error) {
    console.error('Error saving subscription:', error);
    res.status(500).json({ message: 'Error saving subscription' });
  }
});

// Public (no auth): the browser needs this to subscribe for web push. Served from the
// SAME env var the sender uses, so client and server can never drift apart the way a
// hardcoded key in the bundle could.
app.get('/api/push/vapid_public_key', (req, res) => {
  res.json({ publicKey: process.env.VAPID_PUBLIC_KEY || null });
});

// Inline reply from a web-push notification: the service worker posts here with the
// session token it cached from the app. Mirrors the core of socket send_message
// (block guard + encrypt + save + live emit) so the sender's chat stays in sync.
app.post('/api/push/reply', authenticateToken, async (req, res) => {
  try {
    const to = String((req.body && req.body.to) || '').trim();
    const text = String((req.body && req.body.text) || '').trim().slice(0, 2000);
    const senderId = req.user.userId;
    if (!to || !text || to === String(senderId)) return res.status(400).json({ message: 'invalid reply' });
    const docs = await User.find({ _id: { $in: [senderId, to] } })
      .select('_id blockedUsers username avatarUrl').lean();
    const senderDoc = docs.find(d => String(d._id) === String(senderId));
    const receiverDoc = docs.find(d => String(d._id) === String(to));
    if (!senderDoc || !receiverDoc) return res.status(404).json({ message: 'user not found' });
    const blocked = (senderDoc.blockedUsers || []).some(id => String(id) === to) ||
                    (receiverDoc.blockedUsers || []).some(id => String(id) === String(senderId));
    if (blocked) return res.status(403).json({ message: 'cannot message this user' });
    const message = new Message({ sender: senderId, receiver: to, message: encryptMsg(text), messageType: 'text' });
    await message.save();
    const receiverSocketId = onlineUsers.get(to);
    const payload = {
      _id: message._id.toString(), sender: String(senderId), receiver: to,
      message: text, messageType: 'text', fileUrl: null, isViewOnce: false,
      isDelivered: !!receiverSocketId, isViewed: false, reactions: [], createdAt: message.createdAt,
      senderUsername: senderDoc.username, senderAvatarUrl: senderDoc.avatarUrl
    };
    if (receiverSocketId) io.to(receiverSocketId).emit('receive_message', payload);
    res.json({ success: true });
  } catch (e) {
    console.error('push reply error:', e);
    res.status(500).json({ message: 'reply failed' });
  }
});

// Store the FCM device token reported by the packaged native (Capacitor) app so the
// server can deliver closed-app push to it. Empty/omitted token clears it (e.g. logout).
app.post('/api/users/fcm-token', authenticateToken, async (req, res) => {
  try {
    const token = (req.body && req.body.token || '').trim();
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    user.fcmToken = token || null;
    await user.save();
    res.status(201).json({ message: token ? 'FCM token saved' : 'FCM token cleared' });
  } catch (error) {
    console.error('Error saving FCM token:', error);
    res.status(500).json({ message: 'Error saving FCM token' });
  }
});

// Passive device fingerprint: the client posts whatever the browser/WebView exposes for
// free (device model, OS, screen, timezone, network type, UA, a stable per-install device
// id) once per app open. Everything is sanitized here before it touches the DB, and the
// server adds the request IP + timestamp. Stored for abuse defence / legal evidence.
app.post('/api/users/device_data', authenticateToken, async (req, res) => {
  try {
    const b = req.body || {};
    const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : null);
    const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
    const info = {
      deviceId: str(b.deviceId, 60),
      platform: str(b.platform, 30),
      os: str(b.os, 60),
      model: str(b.model, 80),
      brand: str(b.brand, 40),
      app: str(b.app, 40),
      appVersion: str(b.appVersion, 20),
      browser: str(b.browser, 60),
      ua: str(b.ua, 300),
      screen: str(b.screen, 30),
      dpr: num(b.dpr),
      timezone: str(b.timezone, 60),
      locale: str(b.locale, 30),
      language: str(b.language, 20),
      networkType: str(b.networkType, 30),
      memoryGB: typeof b.memoryGB === 'number' ? Math.min(b.memoryGB, 256) : null,
      cores: typeof b.cores === 'number' ? Math.min(b.cores, 128) : null,
    };
    if (!info.deviceId && !info.ua && !info.model) return res.status(400).json({ message: 'No device data provided' });

    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (!user.ownedByAdmin) { // never pollute bot personas
      const ip = getClientIp(req);
      const now = new Date();
      if (info.deviceId && !user.deviceId) user.deviceId = info.deviceId;
      user.deviceInfo = { ...info, ip, country: user.country || null, at: now };
      if (!Array.isArray(user.deviceHistory)) user.deviceHistory = [];
      const existing = user.deviceHistory.find(d =>
        (info.deviceId && d.deviceId === info.deviceId) ||
        (!info.deviceId && d.ua && info.ua && d.ua === info.ua)
      );
      if (existing) {
        existing.lastSeen = now;
        Object.assign(existing, Object.fromEntries(Object.entries(info).filter(([, v]) => v != null)));
        existing.ip = ip; existing.country = user.country || null;
      } else {
        user.deviceHistory.push({ ...info, ip, country: user.country || null, firstSeen: now, lastSeen: now });
        if (user.deviceHistory.length > 10) user.deviceHistory = user.deviceHistory.slice(-10);
      }
      await user.save();
    }
    res.status(201).json({ ok: true });
  } catch (error) {
    console.error('Error saving device data:', error);
    res.status(500).json({ message: 'Error saving device data' });
  }
});

app.get('/api/users/connections/:id', authenticateToken, async (req, res) => {
  try {
    const type = req.query.type || 'followers'; // 'followers', 'following', or 'mutual'
    const cursor = req.query.cursor || null;
    const limit = parseInt(req.query.limit) || 20;

    const user = await User.findById(req.params.id).select('followers following isPrivate');
    if (!user) return res.status(404).json({ message: "User not found" });

    // Privacy check: only allow viewing if public, mutually connected, or viewing own profile
    const isOwnProfile = req.params.id === req.user.userId;
    const isFollowing = (user.followers || []).some(f => f && f.toString() === req.user.userId);

    if (user.isPrivate && !isOwnProfile && !isFollowing) {
      return res.status(403).json({ message: "This account is private" });
    }

    const search = req.query.search || '';

    // Get the full array of IDs for the requested type
    let allIds = [];
    if (type === 'mutual') {
      const currentUser = await User.findById(req.user.userId).select('following').lean();
      const myFollowingIds = (currentUser.following || []).map(id => id.toString());
      const targetFollowersIds = (user.followers || []).map(id => id.toString());
      allIds = targetFollowersIds.filter(id => myFollowingIds.includes(id));
    } else {
      allIds = (user[type] || []).filter(id => id != null);
    }

    // Newest connections first (follows are appended to the end of the array via push)
    const orderedIds = allIds.slice().reverse().map(id => id.toString());

    // Optional search across ALL connections (server-side, preserving newest-first order)
    let filteredIds = orderedIds;
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const searchRegex = new RegExp(escaped, 'i');
      const matched = await User.find({
        _id: { $in: allIds },
        $or: [
          { username: searchRegex },
          { uniqueId: searchRegex }
        ]
      }).select('_id').lean();
      const matchedSet = new Set(matched.map(u => u._id.toString()));
      filteredIds = orderedIds.filter(id => matchedSet.has(id));
    }

    const total = filteredIds.length;

    // Cursor is the last id of the previous page; take the next slice after it
    let startIndex = 0;
    if (cursor && cursor !== 'null') {
      const cursorIndex = filteredIds.findIndex(id => id === String(cursor));
      if (cursorIndex !== -1) startIndex = cursorIndex + 1;
    }
    const pageIds = filteredIds.slice(startIndex, startIndex + limit);

    // Populate only the sliced IDs
    const populatedUsers = await User.find({ _id: { $in: pageIds } })
      .select('username uniqueId avatarUrl gender')
      .lean();
    const idMap = {};
    populatedUsers.forEach(u => { idMap[u._id.toString()] = u; });
    const orderedUsers = pageIds.map(id => idMap[id]).filter(Boolean);

    const hasMore = startIndex + limit < total;
    const nextCursor = pageIds.length > 0 ? pageIds[pageIds.length - 1] : null;

    res.json({
      users: orderedUsers,
      total,
      hasMore,
      nextCursor
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error fetching connections' });
  }
});


// Add Comment
app.post('/api/stories/:id/comments', authenticateToken, async (req, res) => {
  try {
    const { text, parent_id } = req.body;
    if (!text || text.trim().length === 0) return res.status(400).json({ message: 'Comment cannot be empty' });
    const story = await Story.findById(req.params.id);
    if (!story) return res.status(404).json({ message: 'Story not found' });

    // Keep the reply tree FLAT (Instagram-style, max one level). If someone replies to a
    // reply, attach the new comment to the top-level ROOT of that thread instead of nesting
    // one level deeper (deep nesting squeezes the text and drifts the meta row). The
    // @mention and the direct replyee notification still use the original parent_id.
    let rootParentId = parent_id || null;
    if (rootParentId) {
      let ancestor = await Comment.findById(rootParentId).select('parent_id').lean();
      const guard = new Set();
      while (ancestor && ancestor.parent_id && !guard.has(String(ancestor._id))) {
        guard.add(String(ancestor._id));
        ancestor = await Comment.findById(ancestor.parent_id).select('parent_id').lean();
      }
      if (ancestor) rootParentId = String(ancestor._id);
    }

    const newComment = new Comment({
      story_id: story._id,
      user_id: req.user.userId,
      text: text.trim(),
      parent_id: rootParentId
    });
    await newComment.save();
    await Story.updateOne({ _id: story._id }, { $inc: { comment_count: 1 } });
    if (rootParentId) {
      await Comment.updateOne({ _id: rootParentId }, { $inc: { reply_count: 1 } });
      await redisService.updateCommentScore(story._id.toString(), rootParentId, 2);
    } else {
      await redisService.addCommentToCache(story._id.toString(), newComment);
    }
    const commentUser = await User.findById(req.user.userId).select('username avatarUrl').lean();
    const populatedComment = newComment.toObject();
    populatedComment.user = commentUser;
    populatedComment.user_id = commentUser;
    
    // Broadcast to room
    io.to(`story_${story._id}`).emit('new_comment', populatedComment);

    // Notify the right people about this comment (best-effort: never fail the request).
    //  - Root comment  -> ONE AGGREGATED 'story_comment' notification for the story owner:
    //    every new root comment updates the SAME notification (per story) so the newest
    //    commenter's username + avatar bubble to the top and the text reads
    //    "<latest comment> · <N> others commented on your story". Global/admin stories have
    //    no owner -> skipped; a user is never notified about their own comment.
    //  - Reply         -> the author of the comment being replied to (per-actor dedup, as before).
    try {
      const commenterId = req.user.userId;
      const actorName = commentUser?.username || 'Someone';
      const commentText = (text || '').trim();

      if (!parent_id) {
        // Root comment -> aggregate into a single story_comment notification for the owner
        if (story.user && !story.isAdminStory && String(story.user) !== String(commenterId)) {
          const ownerId = String(story.user);
          const owner = await User.findById(ownerId);
          if (owner) {
            const updatedStory = await Story.findById(story._id).select('comment_count').lean();
            const totalComments = (updatedStory?.comment_count || 1);
            const others = Math.max(0, totalComments - 1);
            const snippet = commentText.length > 80 ? commentText.slice(0, 80) + '…' : commentText;
            const actionText = others > 0
              ? `“${snippet}” · ${formatCompactCount(others)} others commented on your story`
              : `“${snippet}” · commented on your story`;
            const existing = (owner.notifications || []).find(n =>
              n.type === 'story_comment' && n.storyId && String(n.storyId) === String(story._id)
            );
            if (existing) {
              existing.user = commenterId;   // newest commenter -> client shows their username + avatar
              existing.commentId = newComment._id;
              existing.message = actionText;
              existing.read = false;
              existing.createdAt = new Date(); // resurface to the top
            } else {
              owner.notifications.push({
                type: 'story_comment', user: commenterId, storyId: story._id,
                commentId: newComment._id, message: actionText, createdAt: new Date(), read: false
              });
            }
            await owner.save();
            const ownerSocketId = onlineUsers.get(ownerId);
            if (ownerSocketId) io.to(ownerSocketId).emit('new_notification', { type: 'story_comment' });
            else pushToOfflineUser(owner, { title: 'New comment on your story', body: `@${actorName}: “${snippet}”` });
          }
        }
      } else {
        // Reply -> notify the comment author being replied to (unchanged per-actor dedup)
        const parent = await Comment.findById(parent_id).select('user_id').lean();
        if (parent && parent.user_id && String(parent.user_id) !== String(commenterId)) {
          const targetUser = await User.findById(parent.user_id);
          if (targetUser) {
            const message = `@${actorName} replied to your comment on a story`;
            const existing = (targetUser.notifications || []).find(n =>
              !n.read &&
              n.type === 'comment_reply' &&
              n.user && String(n.user) === String(commenterId) &&
              n.storyId && String(n.storyId) === String(story._id)
            );
            if (existing) {
              existing.commentId = newComment._id;
              existing.message = message;
              existing.createdAt = new Date();
            } else {
              targetUser.notifications.push({
                type: 'comment_reply', user: commenterId, storyId: story._id,
                commentId: newComment._id, message, createdAt: new Date()
              });
            }
            await targetUser.save();
            const targetSocketId = onlineUsers.get(String(parent.user_id));
            if (targetSocketId) io.to(targetSocketId).emit('new_notification');
            else {
              const rSnip = commentText.length > 80 ? commentText.slice(0, 80) + '…' : commentText;
              pushToOfflineUser(targetUser, { title: 'New reply to your comment', body: `@${actorName} replied: “${rSnip}”` });
            }
          }
        }
      }
    } catch (notifErr) {
      console.error('[comment notify] failed:', notifErr.message);
    }

    res.json({ comment: populatedComment });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error', errorMsg: error.message, stack: error.stack });
  }
});

// Like/Unlike Comment
app.post('/api/stories/:id/comments/:commentId/like', authenticateToken, async (req, res) => {
  try {
    const comment = await Comment.findById(req.params.commentId);
    if (!comment) return res.status(404).json({ message: 'Comment not found' });

    const userId = req.user.userId;
    const userObjId = new mongoose.Types.ObjectId(userId);

    const hasLiked = comment.liked_by && comment.liked_by.some(id => id.toString() === userId.toString());

    if (hasLiked) {
      comment.liked_by = comment.liked_by.filter(id => id.toString() !== userId.toString());
    } else {
      if (!comment.liked_by) comment.liked_by = [];
      comment.liked_by.push(userObjId);
    }
    
    // Ensure all existing strings are ObjectIds
    comment.liked_by = [...new Set(comment.liked_by.map(id => id.toString()))].map(id => new mongoose.Types.ObjectId(id));
    comment.likes_count = comment.liked_by.length;

    await comment.save();

    const newLikesCount = comment.likes_count;
    const isLiked = !hasLiked;

    // Write-Through to Redis
    await redisService.updateCommentScore(req.params.id, comment._id.toString(), isLiked ? 1 : -1);

    // Broadcast to room
    io.to(`story_${req.params.id}`).emit('update_comment_like', {
      commentId: comment._id,
      likesCount: newLikesCount,
      senderId: userId,
      isLiked: isLiked,
      parentId: comment.parent_id
    });

    res.json({ success: true, likes_count: newLikesCount, isLiked: isLiked });

  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error', errorMsg: error.message, stack: error.stack });
  }
});

// Delete Comment
app.delete('/api/stories/:id/comments/:commentId', authenticateToken, async (req, res) => {
  try {
    const story = await Story.findById(req.params.id);
    if (!story) return res.status(404).json({ message: 'Story not found' });
    const comment = await Comment.findById(req.params.commentId);
    if (!comment) return res.status(404).json({ message: 'Comment not found' });
    if (comment.user_id.toString() !== req.user.userId && story.user.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Not authorized to delete this comment' });
    }
    await Comment.deleteOne({ _id: comment._id });
    await Story.updateOne({ _id: story._id }, { $inc: { comment_count: -1 } });
    if (comment.parent_id) {
      await Comment.updateOne({ _id: comment.parent_id }, { $inc: { reply_count: -1 } });
    }
    // Evict the deleted comment from the Redis top-comments ZSET so it can't linger
    // as a ghost id and skew subsequent cache-hit reads.
    try { await redisService.redis.zrem(`story:${story._id}:top_comments`, comment._id.toString()); } catch (e) {}
    res.json({ success: true, message: 'Comment deleted' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get Comments (Cache-First Read-Through with Cursor Pagination)
app.get('/api/stories/:id/comments', authenticateToken, async (req, res) => {
  try {
    const { cursor, parent_id, limit = 20 } = req.query;
    const storyId = req.params.id;
    let comments = [];
    let has_more = false;
    let next_cursor = null;

    // We only use Redis ZSET for root comments (parent_id is null) without a cursor (first page)
    // Cursor pagination still relies on MongoDB for older comments.
    if (!parent_id && !cursor) {
      // MongoDB is the source of truth for the first page — real comments can never be
      // hidden behind a stale or partially-evicted Redis ZSET (ghost ids from deletions
      // that predate the eviction fix). The cache is used only to reorder the page by
      // engagement, and it rebuilds itself when cold.
      const rootQuery = { story_id: storyId, parent_id: null };
      comments = await Comment.find(rootQuery)
        .sort({ is_pinned: -1, created_at: -1 })
        .limit(parseInt(limit))
        .populate('user_id', 'username avatarUrl')
        .lean();

      try {
        let topCommentIds = await redisService.getTopComments(storyId, 500);
        if (!Array.isArray(topCommentIds) || topCommentIds.length === 0) {
          // Cache cold -> rebuild from this story's root comments, then read it back.
          const allRoot = await Comment.find(rootQuery).select('_id likes_count reply_count').lean();
          await redisService.warmupTopComments(storyId, allRoot);
          topCommentIds = await redisService.getTopComments(storyId, 500);
        }
        if (Array.isArray(topCommentIds) && topCommentIds.length) {
          const rank = new Map(topCommentIds.map((id, i) => [String(id), i]));
          comments.sort((a, b) => {
            const ra = rank.has(String(a._id)) ? rank.get(String(a._id)) : Number.MAX_SAFE_INTEGER;
            const rb = rank.has(String(b._id)) ? rank.get(String(b._id)) : Number.MAX_SAFE_INTEGER;
            return ra - rb;
          });
        }
      } catch (cacheErr) {
        // Engagement ordering is best-effort only; a cache failure must never block
        // serving comments, so we simply keep the fresh MongoDB (pinned/newest) order.
        console.error('[comments] cache reorder skipped:', cacheErr.message);
      }

      has_more = comments.length === parseInt(limit);
      next_cursor = has_more ? comments[comments.length - 1].created_at : null;
    } else {
      // Normal DB Cursor Pagination for replies or older pages
      const query = { story_id: storyId, parent_id: parent_id || null };
      if (cursor) query.created_at = { $lt: new Date(cursor) };
      
      comments = await Comment.find(query)
        .sort({ is_pinned: -1, created_at: -1 })
        .limit(parseInt(limit))
        .populate('user_id', 'username avatarUrl')
        .lean();
        
      has_more = comments.length === parseInt(limit);
      next_cursor = has_more ? comments[comments.length - 1].created_at : null;
    }

    const formattedComments = comments.map(c => ({
      ...c,
      user: c.user_id,
      _id: c._id,
      createdAt: c.created_at
    }));

    res.json({ comments: formattedComments, next_cursor, has_more });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get single story by ID
app.get('/api/stories/:id', authenticateToken, async (req, res, next) => {
  try {
    const storyId = req.params.id;
    if (storyId === 'everyone') return next(); // Let the /everyone route handle it
    const requestedStory = await Story.findById(storyId);
    if (!requestedStory) return res.status(404).json({ message: 'Story not found' });
    
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    let query = {};
    if (requestedStory.isAdminStory) {
      query = { isAdminStory: true, createdAt: { $gt: twentyFourHoursAgo } };
    } else {
      query = { user: requestedStory.user, createdAt: { $gt: twentyFourHoursAgo } };
    }

    let userStories = await Story.find(query)
      .populate('user', 'username avatarUrl avatar gender isOnline lastSeen uniqueId country countryCode')
      .populate('viewedBy', 'username avatarUrl')
      .populate('likedBy', 'username avatarUrl')
      .sort({ createdAt: 1 });

    let storyIndex = userStories.findIndex(s => s._id.toString() === storyId);
    
    // If the specific story isn't in the active list (e.g., > 24h old but still accessible via direct link)
    if (storyIndex === -1 && requestedStory) {
      const populatedReqStory = await Story.findById(storyId)
        .populate('user', 'username avatarUrl avatar gender isOnline lastSeen uniqueId country countryCode')
        .populate('viewedBy', 'username avatarUrl')
        .populate('likedBy', 'username avatarUrl');
      if (populatedReqStory) {
        userStories.push(populatedReqStory);
        userStories.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        storyIndex = userStories.findIndex(s => s._id.toString() === storyId);
      }
    }
    
    // Construct user object for admin if needed
    let groupUser = null;
    if (requestedStory.isAdminStory) {
      groupUser = {
        _id: 'admin_twelo',
        username: 'TWELO',
        name: 'TWELO',
        avatarUrl: '/twelo-admin-logo.jpg',
        uniqueId: 'twelo_admin'
      };
    } else if (userStories.length > 0 && userStories[0].user) {
      groupUser = userStories[0].user;
    }

    res.json({ stories: userStories, storyIndex: storyIndex >= 0 ? storyIndex : 0, user: groupUser });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching story' });
  }
});

// Mark story as viewed
app.post('/api/stories/:id/view', authenticateToken, async (req, res) => {
  try {
    const currentUserId = req.user.userId;
    const storyId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(storyId)) {
      return res.status(400).json({ message: 'Invalid story ID' });
    }
    const story = await Story.findById(storyId);
    if (!story) return res.status(404).json({ message: 'Story not found' });
    
    // Don't count owner's own views
    if (story.isAdminStory || (story.user && story.user.toString() !== currentUserId)) {
      const updated = await Story.findOneAndUpdate(
        { _id: storyId, viewedBy: { $ne: currentUserId } },
        { $addToSet: { viewedBy: currentUserId } },
        { new: true }
      );
      
      if (updated) {
        // Notify the story owner
        if (story.isAdminStory) {
          io.emit('admin_story_interaction');
        } else if (story.user) {
          const ownerId = story.user.toString();
          const ownerSocketId = onlineUsers.get(ownerId?.toString());
          if (ownerSocketId) {
            io.to(ownerSocketId).emit('story_interaction');
          }
        }
      }
    }
    
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ message: 'Error marking story viewed' });
  }
});


// Profile Avatar Update Endpoint
app.post('/api/users/update_avatar', authenticateToken, async (req, res) => {
  try {
    const { avatarUrl } = req.body;
    if (!avatarUrl) return res.status(400).json({ message: 'Avatar URL is required' });

    const updatedUser = await User.findByIdAndUpdate(
      req.user.userId,
      { avatarUrl },
      { new: true }
    );
    if (!updatedUser) return res.status(404).json({ message: 'User not found' });
    
    res.json({ message: 'Avatar updated successfully', avatarUrl: updatedUser.avatarUrl });
  } catch (error) {
    console.error('Update avatar error:', error);
    res.status(500).json({ message: 'Server error updating avatar' });
  }
});

// --- Status/Story Routes ---

app.get('/api/clean-duplicate-views', async (req, res) => {
  try {
    const stories = await Story.find({});
    let fixedCount = 0;

    for (let story of stories) {
      let needsSave = false;
      
      if (story.viewedBy && story.viewedBy.length > 0) {
        const uniqueViews = [...new Set(story.viewedBy.map(id => id.toString()))];
        if (uniqueViews.length !== story.viewedBy.length) {
          story.viewedBy = uniqueViews;
          needsSave = true;
        }
      }
      
      if (story.likedBy && story.likedBy.length > 0) {
        const uniqueLikes = [...new Set(story.likedBy.map(id => id.toString()))];
        if (uniqueLikes.length !== story.likedBy.length) {
          story.likedBy = uniqueLikes;
          needsSave = true;
        }
      }

      if (needsSave) {
        await story.save();
        fixedCount++;
      }
    }

    res.json({ message: `Cleanup complete. Fixed ${fixedCount} stories with duplicate views/likes.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/test-stories', async (req, res) => {
  try {
    const stories = await Story.find().sort({createdAt: -1}).limit(10).lean();
    res.json(stories);
  } catch(e) {
    res.status(500).json({error: e.message});
  }
});

// Create a new story
app.post('/api/stories', authenticateToken, async (req, res) => {
  try {
    const { mediaUrl, mediaType, visibility, allowedUsers, songUrl, song } = req.body;
    if (!mediaUrl) return res.status(400).json({ message: 'Media URL is required' });
    
    // Parse song if it's sent as stringified JSON
    const parsedSong = typeof song === 'string' ? JSON.parse(song) : (song || null);

    const creator = await User.findById(req.user.userId).select('isPrivate followers').lean();

    const newStory = new Story({
      user: req.user.userId,
      mediaUrl,
      mediaType: mediaType || 'image',
      visibility: visibility || 'everyone',
      allowedUsers: allowedUsers || [],
      // Freeze the audience for 'followers' stories at upload time — users who follow
      // the poster afterwards should not see this story (checked in GET /api/stories).
      followerSnapshot: visibility === 'followers' ? (creator?.followers || []) : [],
      songUrl: songUrl || parsedSong?.audioUrl || null,
      song: parsedSong,
      isPrivate: creator?.isPrivate || false
    });
    
    // Make all stories permanent in the DB (filter by 24h dynamically instead)
    newStory.expiresAt = new Date(Date.now() + 100 * 365 * 24 * 60 * 60 * 1000);
    
    await newStory.save();
    const storyUser = await User.findById(req.user.userId).select('username avatarUrl uniqueId').lean();
    const populatedStory = newStory.toObject();
    populatedStory.user = storyUser;
    
    // Emit socket event to notify all connected clients
    io.emit('new_story');
    
    res.status(201).json(populatedStory);
  } catch (error) {
    console.error('Error creating story:', error);
    res.status(500).json({ message: 'Error creating story' });
  }
});

// Get stories from followed users and self
app.get('/api/stories', authenticateToken, async (req, res) => {
  try {
    const currentUserId = req.user.userId;
    const currentUser = await User.findById(currentUserId).select('following');
    
    if (!currentUser) return res.status(404).json({ message: 'User not found' });
    
    // Get stories of current user + users they follow + custom visible
    const followingIds = currentUser.following || [];
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    
    const stories = await Story.find({
      createdAt: { $gt: twentyFourHoursAgo },
      $or: [
        { user: currentUserId }, // Self
        // Followers only — must have been a follower when the story was posted
        { visibility: 'followers', followerSnapshot: currentUserId },
        // Legacy stories (created before follower snapshots existed): old live-graph behaviour
        { visibility: 'followers', followerSnapshot: { $exists: false }, user: { $in: followingIds } },
        { visibility: 'custom', allowedUsers: currentUserId } // Close friends
      ]
    })
      .populate('user', 'username avatarUrl uniqueId')
      .populate('viewedBy', 'username avatarUrl')
      .populate('likedBy', 'username avatarUrl')
      .sort({ createdAt: 1 })
      .lean();
      
    // Group stories by user
    const groupedStoriesMap = new Map();
    
    stories.forEach(story => {
      if (!story.user) return; // ignore if user was deleted
      const uId = story.user._id.toString();

      if (!groupedStoriesMap.has(uId)) {
        groupedStoriesMap.set(uId, {
          user: story.user,
          stories: [],
          isAdminStory: false
        });
      }
      groupedStoriesMap.get(uId).stories.push(story);
    });
    
    // Convert to array
    let groupedStories = Array.from(groupedStoriesMap.values());
    
    // Determine the latest story timestamp for each group, and whether they have any unseen stories
    groupedStories.forEach(group => {
      group.latestStoryTime = new Date(group.stories[group.stories.length - 1].createdAt).getTime();
      group.hasUnseen = group.stories.some(s => !s.viewedBy || !s.viewedBy.some(v => (v._id || v).toString() === currentUserId));
    });

    // Sort grouped stories
    groupedStories.sort((a, b) => {
      // 1. Current user always first
      const isACurrentUser = a.user._id.toString() === currentUserId;
      const isBCurrentUser = b.user._id.toString() === currentUserId;
      if (isACurrentUser) return -1;
      if (isBCurrentUser) return 1;

      // 2. Unseen stories next
      if (a.hasUnseen && !b.hasUnseen) return -1;
      if (!a.hasUnseen && b.hasUnseen) return 1;

      // 3. Finally, sort by latest story time (most recent first)
      return b.latestStoryTime - a.latestStoryTime;
    });

    // Clean up temporary fields before sending
    groupedStories.forEach(group => {
      delete group.latestStoryTime;
      delete group.hasUnseen;
    });
    
    res.json(groupedStories);
  } catch (error) {
    console.error('Error fetching stories:', error);
    res.status(500).json({ message: 'Error fetching stories' });
  }
});

// Get everyone stories
app.get('/api/stories/everyone', authenticateToken, async (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  try {
    const { cursor } = req.query;
    const currentUser = await User.findById(req.user.userId).select('following').lean();
    const followingIds = currentUser?.following || [];

    const query = {
      $and: [
        {
          $or: [
            { visibility: { $in: ['everyone', 'global'] } },
            { isAdminStory: true }
          ]
        },
        {
          $or: [
            { visibility: { $in: ['everyone', 'global'] } },
            { isPrivate: { $ne: true } },
            { user: req.user.userId },
            { user: { $in: followingIds } },
            { isAdminStory: true }
          ]
        }
      ]
    };

    if (cursor) {
      query.createdAt = { $lt: new Date(cursor) };
    }

    // High cap on purpose: this is a per-STORY limit but the response is grouped per
    // user — a handful of heavy posters (admin stories) could otherwise eat the whole
    // page and leave guests seeing only a few story groups.
    // viewedBy/likedBy are deliberately NOT populated here: this feed can carry hundreds
    // of stories and expanding every viewer/liker into {username, avatarUrl} ballooned the
    // JSON to megabytes, which made the global feed slow to open and janky to swipe.
    // Raw ObjectId arrays serialize as hex strings and the client only needs membership
    // and counts (story.likedBy.some(u => u === myId) / .length) — both still work.
    let stories = await Story.find(query)
      .populate('user', 'username avatarUrl uniqueId country countryCode')
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();

    console.log('[everyone-stories] fetched:', stories.length, 'query:', JSON.stringify(query));
    const hasMore = stories.length === 500;
    const nextCursor = stories.length > 0 ? stories[stories.length - 1].createdAt : null;

    // Reverse to chronological order for grouping
    stories.reverse();

    // Group stories by user and 24-hour windows
    const groupedStoriesMap = new Map();
    const userGroupTracker = {};
    
    stories.forEach(story => {
      let uId;
      if (story.isAdminStory) {
        uId = 'admin_twelo';
        if (!story.user) {
          story.user = {
            _id: uId,
            username: 'TWELO',
            name: 'TWELO',
            avatarUrl: '/twelo-admin-logo.jpg',
            uniqueId: 'twelo_admin'
          };
        }
      } else {
        if (!story.user) return;
        uId = story.user._id.toString();
      }

      const storyTime = new Date(story.createdAt).getTime();

      if (!userGroupTracker[uId]) {
        userGroupTracker[uId] = { groupIndex: 0, groupStartTime: storyTime };
      } else {
        const timeDiff = storyTime - userGroupTracker[uId].groupStartTime;
        if (timeDiff > 24 * 60 * 60 * 1000) {
          // Exceeded 24 hours, start a new group
          userGroupTracker[uId].groupIndex++;
          userGroupTracker[uId].groupStartTime = storyTime;
        }
      }

      const mapKey = `${uId}_${userGroupTracker[uId].groupIndex}`;

      if (!groupedStoriesMap.has(mapKey)) {
        groupedStoriesMap.set(mapKey, {
          user: story.user,
          userId: uId,
          username: story.user.username,
          avatarUrl: story.user.avatarUrl,
          stories: [],
        });
      }
      groupedStoriesMap.get(mapKey).stories.push(story);
    });

    let groupedStoriesArray = Array.from(groupedStoriesMap.values());
    groupedStoriesArray.forEach(group => {
      group.latestStoryTime = new Date(group.stories[group.stories.length - 1].createdAt).getTime();
    });
    groupedStoriesArray.sort((a, b) => b.latestStoryTime - a.latestStoryTime);

    res.json({ data: groupedStoriesArray, nextCursor, hasMore });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error fetching everyone stories' });
  }
});

// Toggle like on a story
// Toggle Add to Highlights
app.post('/api/stories/:id/highlight', authenticateToken, async (req, res) => {
  try {
    const storyId = req.params.id;
    const userId = req.user.userId;

    const story = await Story.findOne({ _id: storyId, user: userId });
    if (!story) {
      return res.status(404).json({ message: 'Story not found or unauthorized' });
    }

    const existingHighlight = await Highlight.findOne({ originalStoryId: storyId, user: userId });
    
    if (existingHighlight) {
      await Highlight.deleteOne({ _id: existingHighlight._id });
      res.json({ message: 'Removed from highlights', isHighlighted: false });
    } else {
      const highlight = new Highlight({
        user: userId,
        originalStoryId: storyId,
        mediaUrl: story.mediaUrl,
        mediaType: story.mediaType,
        song: story.song
      });
      await highlight.save();
      res.json({ message: 'Added to highlights', isHighlighted: true });
    }
  } catch (error) {
    console.error('Highlight error:', error);
    res.status(500).json({ message: 'Error toggling highlight' });
  }
});

// Compact count formatter for notification text: 1->1, 1100->1.1k, 999000->999k,
// 1500000->1.5M, 2000000000->2B.
function formatCompactCount(n) {
  n = Number(n) || 0;
  if (n < 1000) return String(n);
  const fmt = (val, suffix) => {
    const s = val < 100 ? (Math.round(val * 10) / 10) : Math.floor(val);
    return String(s).replace(/\.0$/, '') + suffix;
  };
  if (n >= 1e9) return fmt(n / 1e9, 'B');
  if (n >= 1e6) return fmt(n / 1e6, 'M');
  return fmt(n / 1e3, 'k');
}

app.post('/api/stories/:id/like', authenticateToken, async (req, res) => {
  try {
    const storyId = req.params.id;
    const userId = req.user.userId;
    const story = await Story.findById(storyId);
    if (!story) return res.status(404).json({ message: 'Story not found' });
    
    const hasLiked = story.likedBy.some(id => id.toString() === userId.toString());
    let updated;
    if (hasLiked) {
      // Unlike
      updated = await Story.findByIdAndUpdate(storyId, { $pull: { likedBy: userId } }, { new: true });
    } else {
      // Like (Also ensure they are in viewedBy)
      updated = await Story.findByIdAndUpdate(storyId, { 
        $addToSet: { likedBy: userId, viewedBy: userId } 
      }, { new: true });
    }
    
    if (!hasLiked && updated) {
      // Notify the story owner only on like
      if (story.isAdminStory) {
        io.emit('admin_story_interaction');
      } else if (story.user) {
        const ownerId = story.user.toString();
        const ownerSocketId = onlineUsers.get(ownerId);
        if (ownerSocketId) {
          io.to(ownerSocketId).emit('story_interaction');
        }

        // Aggregated "liked your story" notification: one per story, updated in
        // place so the newest liker + total count bubble to the top (skip self-likes).
        if (ownerId !== userId.toString()) {
          try {
            const likeCount = (updated.likedBy || []).length;
            const actionText = likeCount <= 1
              ? 'liked your story'
              : `and ${formatCompactCount(likeCount - 1)} others liked your story`;
            const owner = await User.findById(ownerId);
            if (owner) {
              const existing = owner.notifications.find(n =>
                n.type === 'story_like' && n.storyId && n.storyId.toString() === storyId.toString()
              );
              if (existing) {
                existing.user = userId;
                existing.message = actionText;
                existing.read = false;
                existing.createdAt = new Date();
              } else {
                owner.notifications.push({ type: 'story_like', user: userId, storyId, message: actionText, createdAt: new Date(), read: false });
              }
              await owner.save();
              if (ownerSocketId) io.to(ownerSocketId).emit('new_notification', { type: 'story_like' });
              else {
                const actorUser = await User.findById(userId).select('username').lean();
                const likeName = actorUser?.username || 'Someone';
                pushToOfflineUser(owner, {
                  title: 'New like on your story',
                  body: likeCount <= 1 ? `${likeName} liked your story` : `${likeName} and ${formatCompactCount(likeCount - 1)} others liked your story`
                });
              }
            }
          } catch (notifErr) {
            console.error('[Story Like] notification error:', notifErr.message);
          }
        }
      }
    }
    
    res.json({ likedBy: story.likedBy });
  } catch (error) {
    console.error('Error toggling story like:', error);
    res.status(500).json({ message: 'Error toggling story like' });
  }
});

// Delete a story
app.delete('/api/stories/:id', authenticateToken, async (req, res) => {
  try {
    const story = await Story.findById(req.params.id);
    if (!story) return res.status(404).json({ message: 'Story not found' });
    
    // Ensure the user owns the story or is admin (if we had admin auth here)
    if (story.user.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Not authorized to delete this story' });
    }
    
    await Story.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting story' });
  }
});

// Get Messages Route (with Cursor Pagination)
app.get('/api/messages/:otherUserId', authenticateToken, async (req, res) => {
  try {
    const { otherUserId } = req.params;
    const currentUserId = req.user.userId;
    const cursor = req.query.cursor; // expects an ObjectId string or empty
    const limit = parseInt(req.query.limit) || 20;

    // Mark messages sent by the other user to current user as viewed (Async in background)
    // Only update if it's the first fetch (no cursor) to avoid redundant DB calls
    // IMPORTANT: Skip view-once messages — they must only be marked viewed when explicitly opened by user
    if (!cursor || cursor === 'null' || cursor === 'undefined') {
      Message.updateMany(
        { sender: otherUserId, receiver: currentUserId, isViewed: false, isViewOnce: { $ne: true } },
        { $set: { isViewed: true, viewedAt: new Date(), isDelivered: true, deliveredAt: new Date() } }
      ).catch(err => console.log('Error updating view status', err));
    }

    const query = {
      $and: [
        {
          $or: [
            { sender: currentUserId, receiver: otherUserId },
            { sender: otherUserId, receiver: currentUserId }
          ]
        },
        { deletedBy: { $ne: currentUserId } }
      ]
    };

    if (cursor && cursor !== 'null' && cursor !== 'undefined') {
      query._id = { $lt: cursor };
    }

    const messages = await Message.find(query)
      .select('-moderationSnapshot') // never leak delete-for-everyone originals to chat clients
      .sort({ _id: -1 }) // Get newest first
      .limit(limit);
      
    const hasMore = messages.length === limit;
    const nextCursor = messages.length > 0 ? messages[messages.length - 1]._id : null;

    // Decrypt messages before sending to client
    const decryptedMessages = messages.reverse().map(m => {
      const obj = m.toObject ? m.toObject() : Object.assign({}, m);
      obj.message = decryptMsg(obj.message);
      if (obj.replyTo && obj.replyTo.messageText) {
        obj.replyTo = Object.assign({}, obj.replyTo, { messageText: decryptMsg(obj.replyTo.messageText) });
      }
      return obj;
    });
    res.json({
      messages: decryptedMessages,
      hasMore,
      nextCursor
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error fetching messages', error: error.message });
  }
});

// Delete Entire Chat Route
app.delete('/api/messages/chat/:otherUserId', authenticateToken, async (req, res) => {
  try {
    const { otherUserId } = req.params;
    const currentUserId = req.user.userId;

    await Message.updateMany(
      {
        $or: [
          { sender: currentUserId, receiver: otherUserId },
          { sender: otherUserId, receiver: currentUserId }
        ],
        deletedBy: { $ne: currentUserId }
      },
      {
        $addToSet: { deletedBy: currentUserId } // Using $addToSet is safer than $push to avoid duplicates
      }
    );

    res.json({ message: 'Chat deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting chat', error: error.message });
  }
});

// Get all chats for current user (recent conversations list)
app.get('/api/chats/recent', authenticateToken, async (req, res) => {
  try {
    const currentUserId = new mongoose.Types.ObjectId(req.user.userId);
    const limit = parseInt(req.query.limit) || 20;
    const cursor = req.query.cursor || null; // ISO timestamp string of lastMessageAt
    
    // Fetch latest sent and received messages using index-friendly separate queries
    // Also grab last message text/type so client doesn't need extra round trips
    const [sentChats, receivedChats, unreadCounts] = await Promise.all([
      Message.aggregate([
        { $match: { sender: currentUserId, deletedBy: { $not: { $elemMatch: { $eq: currentUserId } } } } },
        { $sort: { createdAt: -1 } },
        { $group: { _id: '$receiver', lastMessageAt: { $first: '$createdAt' }, lastMessage: { $first: '$message' }, lastMessageType: { $first: '$messageType' } } }
      ]),
      Message.aggregate([
        { $match: { receiver: currentUserId, deletedBy: { $not: { $elemMatch: { $eq: currentUserId } } } } },
        { $sort: { createdAt: -1 } },
        { $group: { _id: '$sender', lastMessageAt: { $first: '$createdAt' }, lastMessage: { $first: '$message' }, lastMessageType: { $first: '$messageType' } } }
      ]),
      Message.aggregate([
        { $match: { receiver: currentUserId, isViewed: false, deletedBy: { $not: { $elemMatch: { $eq: currentUserId } } } } },
        { $group: { _id: '$sender', count: { $sum: 1 } } }
      ])
    ]);

    const chatMap = new Map();

    sentChats.forEach(chat => {
      chatMap.set(chat._id.toString(), {
        _id: chat._id,
        lastMessageAt: chat.lastMessageAt,
        lastMessage: chat.lastMessage || '',
        lastMessageType: chat.lastMessageType || 'text',
        unreadCount: 0
      });
    });

    receivedChats.forEach(chat => {
      const idStr = chat._id.toString();
      const existing = chatMap.get(idStr);
      if (existing) {
        if (chat.lastMessageAt > existing.lastMessageAt) {
          existing.lastMessageAt = chat.lastMessageAt;
          existing.lastMessage = chat.lastMessage || '';
          existing.lastMessageType = chat.lastMessageType || 'text';
        }
      } else {
        chatMap.set(idStr, {
          _id: chat._id,
          lastMessageAt: chat.lastMessageAt,
          lastMessage: chat.lastMessage || '',
          lastMessageType: chat.lastMessageType || 'text',
          unreadCount: 0
        });
      }
    });

    unreadCounts.forEach(chat => {
      const idStr = chat._id.toString();
      const existing = chatMap.get(idStr);
      if (existing) {
        existing.unreadCount = chat.count;
      }
    });

    const combinedChats = Array.from(chatMap.values()).sort((a, b) => b.lastMessageAt - a.lastMessageAt);
    const total = combinedChats.length;

    // Apply cursor-based pagination: find chats older than the cursor timestamp
    let startIndex = 0;
    if (cursor) {
      const cursorDate = new Date(cursor);
      startIndex = combinedChats.findIndex(c => c.lastMessageAt < cursorDate);
      if (startIndex === -1) startIndex = total; // cursor is older than all chats
    }

    const pageChats = combinedChats.slice(startIndex, startIndex + limit);
    const hasMore = startIndex + limit < total;

    const userIds = pageChats.map(c => c._id);
    const users = await User.find({ _id: { $in: userIds } }).select('username uniqueId avatarUrl gender').lean();
    const usersMap = new Map(users.map(u => [u._id.toString(), u]));

    const finalChats = pageChats.map(chat => {
      const u = usersMap.get(chat._id.toString());
      return {
        _id: chat._id,
        username: u ? u.username : 'Deleted Account',
        uniqueId: u && u.uniqueId ? u.uniqueId : 'none',
        avatarUrl: u && u.avatarUrl ? u.avatarUrl : '',
        gender: u ? u.gender : null,
        isDeleted: !u,
        lastMessageAt: chat.lastMessageAt,
        lastMessage: decryptMsg(chat.lastMessage),
        lastMessageType: chat.lastMessageType,
        unreadCount: chat.unreadCount
      };
    });

    finalChats.forEach(chat => {
      if (chat.avatarUrl && !chat.avatarUrl.includes('randomuser.me') && !chat.avatarUrl.includes('iran.liara.run') && !chat.avatarUrl.includes('top=')) return;
      if (!chat.gender) return;
      chat.avatarUrl = generateAvatarUrl(chat.gender);
      User.updateOne({ _id: chat._id }, { $set: { avatarUrl: chat.avatarUrl } }).catch(console.error);
    });

    const nextCursor = finalChats.length > 0 ? finalChats[finalChats.length - 1].lastMessageAt : null;

    res.json({
      chats: finalChats,
      total,
      hasMore,
      nextCursor
    });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching recent chats', error: error.message });
  }
});


// Socket.io Real-time Setup
// ==========================================
// REPORTS ROUTES (USER)
// ==========================================
app.post('/api/reports/create', authenticateToken, async (req, res) => {
  try {
    const { reportedUserId, reportedUsername, reason } = req.body;
    const reporterId = req.user.userId;
    const reporter = await User.findById(reporterId);

    // Auto-fetch last 20 messages between reporter and reported user from DB
    let chatContext = '[]';
    try {
      // Include deleted-for-everyone messages too: moderation must still see the
      // evidence. Original content is recovered from moderationSnapshot when present.
      const last20 = await Message.find({
        $or: [
          { sender: reporterId, receiver: reportedUserId },
          { sender: reportedUserId, receiver: reporterId }
        ]
      })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean();

      const formatted = last20.reverse().map(m => {
        const deleted = !!m.isDeletedForEveryone;
        const snap = m.moderationSnapshot || {};
        const hasSnapshot = deleted && !!snap.content;
        const rawContent = hasSnapshot ? snap.content : m.message;
        const rawType = deleted && snap.type ? snap.type : m.messageType;
        const rawFile = deleted ? (snap.fileUrl || null) : (m.fileUrl || null);
        return {
          from: m.sender.toString() === reporterId.toString() ? reporter.username : reportedUsername,
          message: rawContent ? decryptMsg(rawContent) : '',
          type: rawType,
          fileUrl: rawFile,
          time: m.createdAt,
          deletedForEveryone: deleted,
          recovered: hasSnapshot
        };
      });
      chatContext = JSON.stringify(formatted);
    } catch (fetchErr) {
      console.error('[Report] Could not fetch chat context:', fetchErr.message);
    }

    const newReport = new Report({
      reporterId,
      reporterUsername: reporter.username,
      reportedUserId,
      reportedUsername,
      reason,
      chatContext
    });

    await newReport.save();
    res.json({ success: true, message: 'Report submitted successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error submitting report' });
  }
});

// ==========================================
// USER BLOCK ROUTES (peer-to-peer blocking)
// ==========================================
// Block a user: stops them from delivering messages to you and hides your messages to them.
app.post('/api/users/block', authenticateToken, async (req, res) => {
  try {
    const { targetUserId } = req.body;
    const blockerId = req.user.userId;
    if (!targetUserId || String(targetUserId) === String(blockerId)) {
      return res.status(400).json({ message: 'Invalid target user' });
    }
    await User.findByIdAndUpdate(blockerId, { $addToSet: { blockedUsers: targetUserId } }, { new: true });
    res.json({ success: true, message: 'User blocked' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error blocking user' });
  }
});

// Unblock a previously blocked user.
app.post('/api/users/unblock', authenticateToken, async (req, res) => {
  try {
    const { targetUserId } = req.body;
    const blockerId = req.user.userId;
    if (!targetUserId) return res.status(400).json({ message: 'Invalid target user' });
    await User.findByIdAndUpdate(blockerId, { $pull: { blockedUsers: targetUserId } }, { new: true });
    res.json({ success: true, message: 'User unblocked' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error unblocking user' });
  }
});

// Return the current user's blocked user ids (for UI state).
app.get('/api/users/blocked', authenticateToken, async (req, res) => {
  try {
    const me = await User.findById(req.user.userId).select('blockedUsers').lean();
    res.json({ blocked: (me?.blockedUsers || []).map(id => id.toString()) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error fetching blocked users' });
  }
});

// Return the current user's blocked users as full profile cards (for the Blocked Users list).
app.get('/api/users/blocked_list', authenticateToken, async (req, res) => {
  try {
    const me = await User.findById(req.user.userId)
      .select('blockedUsers')
      .populate('blockedUsers', 'username name avatarUrl uniqueId')
      .lean();
    const list = (me?.blockedUsers || [])
      .filter(Boolean)
      .map(u => ({ _id: u._id, username: u.username, name: u.name, avatarUrl: u.avatarUrl, uniqueId: u.uniqueId }));
    res.json({ blockedUsers: list });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error fetching blocked users list' });
  }
});

// ==========================================
// ADMIN ROUTES
// ==========================================
const adminAuth = (req, res, next) => {
  const pass = req.headers['x-admin-pass'];
  const expected = process.env.ADMIN_PASSWORD; // guaranteed non-empty (validated at boot)
  // Constant-time comparison; never fall open when the header is missing.
  if (typeof pass === 'string' && pass.length === expected.length) {
    const a = Buffer.from(pass);
    const b = Buffer.from(expected);
    if (crypto.timingSafeEqual(a, b)) {
      return next();
    }
  }
  res.status(401).json({ message: 'Unauthorized Admin Access' });
};

app.get('/api/admin/stats', adminAuth, async (req, res) => {
  try {
    const allOnlineIds = Array.from(onlineUsers.keys());
    const validMongoIds = allOnlineIds.filter(id => /^[a-fA-F0-9]{24}$/.test(id));
    const realUsersCount = await User.countDocuments({ 
      _id: { $in: validMongoIds }, 
      ownedByAdmin: { $ne: true } 
    });
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const ramUsage = Math.round((usedMem / totalMem) * 100);
    const cpuLoad = Math.round((os.loadavg()[0] || 0) * 100) / 100;
    
    let dbStorageMB = 0;
    if (mongoose.connection.db) {
      const dbStats = await mongoose.connection.db.stats();
      dbStorageMB = Math.round((dbStats.dataSize || 0) / 1024 / 1024);
    }

    // Count total queued users across all Redis buckets
    let queuedRandom = _fallbackQueue.length;
    if (pubClient) {
      try {
        const buckets = ['rq:male_female','rq:male_male','rq:male_any','rq:female_male','rq:female_female','rq:female_any'];
        const counts = await Promise.all(buckets.map(b => pubClient.zcard(b)));
        queuedRandom = counts.reduce((a, b) => a + b, 0);
      } catch(e) {}
    }
    res.json({
      activeUsers: realUsersCount,
      randomRooms: activeRandomChats.size,
      queuedRandom,
      serverHealth: {
        ramUsage,
        cpuLoad,
        dbStorageMB
      }
    });
  } catch (err) {
    res.json({
      activeUsers: 0,
      randomRooms: activeRandomChats.size,
      queuedRandom: _fallbackQueue.length,
      serverHealth: { ramUsage: 0, cpuLoad: 0, dbStorageMB: 0 }
    });
  }
});

// Advanced Analytics Endpoint
app.get('/api/admin/analytics', adminAuth, async (req, res) => {
  try {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    // Run heavy distinct queries in parallel to significantly reduce loading time
    const [dauSessions, mauSessions] = await Promise.all([
      UserSession.distinct('user', { startTime: { $gte: startOfDay } }),
      UserSession.distinct('user', { startTime: { $gte: startOfMonth } })
    ]);
    
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const recentSessions = await UserSession.find({ startTime: { $gte: sevenDaysAgo } }).lean();
    
    let totalDuration = 0;
    let totalMessages = 0;
    let totalMatches = 0;
    let sessionCount = recentSessions.length;
    
    // Add completed sessions
    recentSessions.forEach(s => {
      totalDuration += (s.durationMs || 0);
      totalMessages += (s.messagesSent || 0);
      totalMatches += (s.matchesMade || 0);
    });
    
    // Add CURRENT live active sessions so averages update in real-time before disconnect
    activeSessions.forEach((session) => {
       totalDuration += (Date.now() - session.startTime);
       totalMessages += (session.messagesSent || 0);
       totalMatches += (session.matchesMade || 0);
       sessionCount++;
    });
    
    const avgSessionMs = sessionCount ? totalDuration / sessionCount : 0;
    const avgMessages = sessionCount ? totalMessages / sessionCount : 0;
    const avgMatches = sessionCount ? totalMatches / sessionCount : 0;
    
    // Format chart data (Last 7 Days DAU trend) with Promise.all for speed
    const chartData = { labels: [], dau: [] };
    const chartPromises = [];
    
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const dStart = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      const dEnd = new Date(dStart.getTime() + 24 * 60 * 60 * 1000);
      
      chartData.labels.push(`${d.getDate()}/${d.getMonth()+1}`);
      chartPromises.push(UserSession.distinct('user', { startTime: { $gte: dStart, $lt: dEnd } }));
    }
    
    const dailyDauResults = await Promise.all(chartPromises);
    dailyDauResults.forEach(res => chartData.dau.push(res.length));

    // Combine live active users into DAU/MAU to ensure it's up to second real-time
    const liveUserIds = Array.from(activeSessions.values()).map(s => s.userId?.toString()).filter(Boolean);
    const uniqueDau = new Set([...dauSessions.map(id => id.toString()), ...liveUserIds]);
    const uniqueMau = new Set([...mauSessions.map(id => id.toString()), ...liveUserIds]);

    const day1Retention = uniqueMau.size ? Math.round((uniqueDau.size / uniqueMau.size) * 100) : 0;

    // Fetch Growth Analytics (Last 30 days)
    const thirtyDaysAgo = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);
    const growthDataRaw = await User.aggregate([
      { $match: { createdAt: { $gte: thirtyDaysAgo } } },
      { 
        $group: { 
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, 
          count: { $sum: 1 } 
        } 
      },
      { $sort: { _id: 1 } }
    ]);
    
    const growthData = { labels: [], signups: [] };
    let todaySignups = 0;
    let monthSignups = 0;
    
    for (let i = 29; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const dateStr = d.toISOString().split('T')[0];
      growthData.labels.push(`${d.getDate()}/${d.getMonth()+1}`);
      const found = growthDataRaw.find(g => g._id === dateStr);
      const count = found ? found.count : 0;
      growthData.signups.push(count);
      
      monthSignups += count;
      if (i === 0) todaySignups = count;
    }

    // Fetch Yearly Growth Analytics (Last 12 months)
    const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);
    const yearlyGrowthDataRaw = await User.aggregate([
      { $match: { createdAt: { $gte: twelveMonthsAgo } } },
      { 
        $group: { 
          _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, 
          count: { $sum: 1 } 
        } 
      },
      { $sort: { _id: 1 } }
    ]);

    const yearlyGrowthData = { labels: [], signups: [] };
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    let yearSignups = 0;
    
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const m = d.getMonth() + 1;
      const monthStr = `${d.getFullYear()}-${m < 10 ? '0' + m : m}`;
      yearlyGrowthData.labels.push(`${monthNames[d.getMonth()]} '${d.getFullYear().toString().slice(2)}`);
      
      const found = yearlyGrowthDataRaw.find(g => g._id === monthStr);
      const count = found ? found.count : 0;
      yearlyGrowthData.signups.push(count);
      yearSignups += count;
    }

    // Fetch Demographics Data
    const genderDataRaw = await User.aggregate([
      { $group: { _id: "$gender", count: { $sum: 1 } } }
    ]);
    const genderData = { male: 0, female: 0 };
    genderDataRaw.forEach(g => {
      if (g._id === 'male') genderData.male = g.count;
      if (g._id === 'female') genderData.female = g.count;
    });

    const countryDataRaw = await User.aggregate([
      { $group: { _id: "$country", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 }
    ]);
    const countryData = { labels: [], counts: [] };
    countryDataRaw.forEach(c => {
      countryData.labels.push(c._id || 'Unknown');
      countryData.counts.push(c.count);
    });

    const demographics = { gender: genderData, country: countryData };

    // Fetch Peak Hours Heatmap (using Message collection)
    const peakHoursRaw = await Message.aggregate([
      {
        $group: {
          _id: { $hour: "$createdAt" },
          count: { $sum: 1 }
        }
      }
    ]);
    const peakHours = Array(24).fill(0);
    peakHoursRaw.forEach(hourData => {
      if (hourData._id != null) {
        // Adjust for IST (+5:30) approx + 5 hours for the chart to look accurate for India (since the user is Indian).
        let istHour = (hourData._id + 5) % 24;
        peakHours[istHour] += hourData.count;
      }
    });

    res.json({
      dau: uniqueDau.size,
      mau: uniqueMau.size,
      avgSessionMinutes: parseFloat((avgSessionMs / 60000).toFixed(2)),
      avgMessages: parseFloat(avgMessages.toFixed(2)),
      avgMatches: parseFloat(avgMatches.toFixed(2)),
      day1Retention: day1Retention,
      chartData,
      growthData,
      yearlyGrowthData,
      todaySignups,
      monthSignups,
      yearSignups,
      demographics,
      peakHours
    });

  } catch (err) {
    console.error("Analytics Error", err);
    res.status(500).json({ error: 'Failed to fetch analytics' });
  }
});

// World-map geolocation feed: returns one row per distinct (country, state/region, city, district)
// tuple that has IP-derived coordinates, with a user count and the tuple's centroid (average
// lat/lon). The client rolls these up to any coarser level (country / state / city / district)
// depending on the current map zoom, which gives the click-to-drill-down behaviour. Only
// forward-looking users (who logged in after capture shipped) have coordinates.
app.get('/api/admin/geo', adminAuth, async (req, res) => {
  try {
    const points = await User.aggregate([
      { $match: { lastLat: { $ne: null }, lastLon: { $ne: null } } },
      {
        $group: {
          _id: {
            country: { $ifNull: ['$country', ''] },
            countryCode: { $ifNull: ['$countryCode', ''] },
            region: { $ifNull: ['$lastRegion', ''] },
            city: { $ifNull: ['$lastCity', ''] },
            district: { $ifNull: ['$lastDistrict', ''] }
          },
          count: { $sum: 1 },
          lat: { $avg: '$lastLat' },
          lon: { $avg: '$lastLon' }
        }
      },
      {
        $project: {
          _id: 0,
          country: '$_id.country',
          countryCode: '$_id.countryCode',
          region: '$_id.region',
          city: '$_id.city',
          district: '$_id.district',
          count: 1,
          lat: 1,
          lon: 1
        }
      },
      { $sort: { count: -1 } },
      { $limit: 5000 }
    ]);
    const totalGeoUsers = points.reduce((s, p) => s + p.count, 0);
    res.json({ points, totalGeoUsers });
  } catch (err) {
    console.error('Geo Analytics Error', err);
    res.status(500).json({ error: 'Failed to fetch geolocation data' });
  }
});

// Look up a single user's captured location by username, unique ID, or Mongo _id (for the
// User Map page's search box). Returns the CURRENT/last-login divisions + coordinates (what the
// map dot uses), the frozen SIGNUP location, and the distinct login HISTORY (newest first).
app.get('/api/admin/user-location', adminAuth, async (req, res) => {
  try {
    const raw = (req.query.q || '').toString().trim().replace(/^@/, '');
    if (!raw) return res.status(400).json({ message: 'Enter a username or ID' });
    const escaped = raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const or = [
      { username: new RegExp('^' + escaped + '$', 'i') },
      { uniqueId: raw }
    ];
    if (/^[a-fA-F0-9]{24}$/.test(raw)) {
      try { or.push({ _id: new mongoose.Types.ObjectId(raw) }); } catch (e) { /* ignore bad id */ }
    }
    const u = await User.findOne({ $or: or }).select('name username uniqueId isGuest isBlocked country countryCode lastRegion lastCity lastDistrict lastLat lastLon lastIp lastIpAt signupLat signupLon signupRegion signupCity signupDistrict signupCountry signupAt locationHistory').lean();
    if (!u) return res.json({ found: false });
    res.json({
      found: true,
      user: {
        name: u.name || null,
        username: u.username || null,
        uniqueId: u.uniqueId || null,
        isGuest: !!u.isGuest,
        isBlocked: !!u.isBlocked,
        country: u.country || null,
        countryCode: u.countryCode || null,
        region: u.lastRegion || null,
        city: u.lastCity || null,
        district: u.lastDistrict || null,
        lat: typeof u.lastLat === 'number' ? u.lastLat : null,
        lon: typeof u.lastLon === 'number' ? u.lastLon : null,
        lastIp: u.lastIp || null,
        lastIpAt: u.lastIpAt || null,
        // Frozen signup location (where they first joined) — never overwritten by later logins.
        signup: typeof u.signupLat === 'number' ? {
          lat: u.signupLat,
          lon: u.signupLon,
          country: u.signupCountry || null,
          region: u.signupRegion || null,
          city: u.signupCity || null,
          district: u.signupDistrict || null,
          at: u.signupAt || null
        } : null,
        // Distinct places this account has logged in from, newest first, for the map history list.
        history: Array.isArray(u.locationHistory)
          ? u.locationHistory.slice().reverse().map((h) => ({
              lat: h.lat,
              lon: h.lon,
              country: h.country || null,
              region: h.region || null,
              city: h.city || null,
              district: h.district || null,
              at: h.at || null
            }))
          : []
      }
    });
  } catch (err) {
    console.error('User location lookup error', err);
    res.status(500).json({ error: 'Failed to look up user location' });
  }
});

// Live Users feed for the Analytics > Live Users panel: aggregate totals plus a
// real-time roster of the users who are connected (signed in) right now.
app.get('/api/admin/live-users', adminAuth, async (req, res) => {
  try {
    // Merge each user's sockets into one row (earliest login, summed activity).
    const byUser = new Map();
    activeSessions.forEach((s) => {
      const uid = s.userId ? s.userId.toString() : null;
      if (!uid) return;
      const cur = byUser.get(uid) || { userId: uid, since: s.startTime, messagesSent: 0, matchesMade: 0 };
      cur.since = Math.min(cur.since, s.startTime);
      cur.messagesSent += s.messagesSent || 0;
      cur.matchesMade += s.matchesMade || 0;
      byUser.set(uid, cur);
    });
    const onlineIds = Array.from(byUser.keys()).filter((id) => /^[a-fA-F0-9]{24}$/.test(id));
    const profiles = await User.find({ _id: { $in: onlineIds }, ownedByAdmin: { $ne: true } })
      .select('name username avatarUrl country gender isGuest').lean();
    const users = profiles
      .map((p) => ({
        userId: p._id.toString(),
        name: p.name,
        username: p.username,
        avatarUrl: p.avatarUrl,
        country: p.country,
        gender: p.gender,
        isGuest: !!p.isGuest,
        since: byUser.get(p._id.toString())?.since || Date.now(),
        messagesSent: byUser.get(p._id.toString())?.messagesSent || 0,
        matchesMade: byUser.get(p._id.toString())?.matchesMade || 0,
      }))
      .sort((a, b) => b.since - a.since); // newest login first

    // Queue depth mirrors /api/admin/stats so the two panels never disagree.
    let queuedRandom = _fallbackQueue.length;
    if (pubClient) {
      try {
        const buckets = ['rq:male_female', 'rq:male_male', 'rq:male_any', 'rq:female_male', 'rq:female_female', 'rq:female_any'];
        const counts = await Promise.all(buckets.map((b) => pubClient.zcard(b)));
        queuedRandom = counts.reduce((a, b) => a + b, 0);
      } catch (e) {}
    }

    const [distinctSessionUsers, totalUsers, guestUsers] = await Promise.all([
      UserSession.distinct('user'),
      User.countDocuments({ ownedByAdmin: { $ne: true } }),
      User.countDocuments({ isGuest: true }),
    ]);
    // "Total Logins" = distinct REAL users who have ever signed in (one per person),
    // NOT the raw session-row count. The old countDocuments({}) summed every socket
    // disconnect (incl. reconnects + null/admin sockets), inflating it into fake numbers.
    const loginIds = distinctSessionUsers
      .filter((u) => u && /^[a-fA-F0-9]{24}$/.test(u.toString()))
      .map((u) => u.toString());
    const totalLogins = await User.countDocuments({ _id: { $in: loginIds }, ownedByAdmin: { $ne: true } });

    res.json({
      totals: {
        totalLogins,
        totalUsers,
        guestUsers,
        onlineNow: users.length,
        activeRooms: activeRandomChats.size,
        inQueue: queuedRandom,
      },
      users,
    });
  } catch (err) {
    console.error('Live Users Error', err);
    res.status(500).json({ error: 'Failed to fetch live users' });
  }
});

app.post('/api/admin/subscribe', adminAuth, async (req, res) => {
  try {
    const subscription = req.body;
    let adminData = await AdminData.findOne();
    if (!adminData) {
      adminData = new AdminData();
    }
    // Check if sub already exists to prevent duplicates
    const exists = adminData.pushSubscriptions.find(s => s.endpoint === subscription.endpoint);
    if (!exists) {
      adminData.pushSubscriptions.push(subscription);
      await adminData.save();
    }
    res.status(201).json({ message: 'Subscribed' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Error subscribing' });
  }
});

// Globe Control APIs
app.post('/api/admin/globe', adminAuth, async (req, res) => {
  try {
    const { isEnabled, customMessage, durationMinutes, enableAt } = req.body;
    const next = { ...cachedGlobeStatus };
    if (isEnabled !== undefined) next.isEnabled = !!isEnabled;
    if (customMessage !== undefined) next.customMessage = String(customMessage).slice(0, 300);
    // Resolve the scheduled re-enable time server-side (avoids client clock skew).
    // Going online always clears any pending timer; going offline needs a target time
    // from either a duration (minutes) or an explicit enableAt.
    if (next.isEnabled) {
      next.enableAt = null;
    } else {
      let when = null;
      const mins = parseInt(durationMinutes, 10);
      if (!Number.isNaN(mins) && mins > 0) when = new Date(Date.now() + mins * 60000);
      else if (enableAt) when = new Date(enableAt);
      if (when && !Number.isNaN(when.getTime())) next.enableAt = when.toISOString();
      else if (enableAt === null || durationMinutes === 0 || durationMinutes === '') next.enableAt = null;
      // otherwise keep the existing enableAt (e.g. only the message was edited)
    }
    cachedGlobeStatus = next;
    await persistGlobeStatus();
    io.emit('globe_status_update', cachedGlobeStatus);
    res.json(globeWithRemaining());
  } catch (err) {
    console.error("Globe status error", err);
    res.status(500).json({ error: 'Failed to update globe status' });
  }
});

app.get('/api/config/globe', async (req, res) => {
  await evaluateGlobeStatus().catch(() => {});
  res.json(globeWithRemaining());
});

// Resolve each user's country/state/district/city from ALL stored location data, not just
// the forward-looking signup* fields: older accounts only have last* fields or a
// locationHistory entry. Priority per level: signup → last IP → most recent history entry
// (history sub-docs use lowercase keys) → profile country (country level only).
// ip-api often leaves district empty, so district additionally falls back to the resolved
// city. Emits resolvedCountry / resolvedRegion / resolvedCity / resolvedDistrict (in that
// order — District is computed last so it can reference resolvedCity).
const resolveUserLocationStages = () => {
  // Treat empty strings as "no value" so the fallback chain keeps going.
  const nz = (expr) => ({ $cond: [{ $or: [{ $eq: [expr, null] }, { $eq: [expr, ''] }] }, null, expr] });
  const hist = (lvl) => {
    const histKey = lvl.toLowerCase();
    return {
      $let: {
        vars: {
          h: {
            $let: {
              vars: { lastH: { $arrayElemAt: [{ $ifNull: ['$locationHistory', []] }, -1] } },
              in: { $cond: [{ $eq: [{ $type: '$$lastH' }, 'object'] }, '$$lastH', {}] }
            }
          }
        },
        in: { $ifNull: [`$$h.${histKey}`, null] }
      }
    };
  };
  const base = (lvl) => ({
    // CURRENT location wins (last* is re-stamped from the IP on every login), then the
    // last recorded history place, then the frozen signup location as fallback.
    $ifNull: [nz({ $ifNull: [`$last${lvl}`, null] }),
      { $ifNull: [nz(hist(lvl)), nz({ $ifNull: [`$signup${lvl}`, null] })] }]
  });
  return [
    { $addFields: { resolvedCountry: { $ifNull: [nz('$country'), base('Country')] } } },
    { $addFields: { resolvedRegion: base('Region') } },
    { $addFields: { resolvedCity: base('City') } },
    { $addFields: { resolvedDistrict: { $ifNull: [base('District'), '$resolvedCity'] } } }
  ];
};

// Location facets for the User Database filters: countries with user counts, plus the
// state (region) / district / city options cascaded by the current selection. Options are
// derived from every location a user has on record, so legacy accounts show up too.
app.get('/api/admin/user-facets', adminAuth, async (req, res) => {
  try {
    const { country, state, district, city } = req.query;
    const rx = (v) => ({ $regex: `^${String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' });
    // $match keys must be plain field paths (no leading $); $group references fields with a
    // single leading $. The earlier version used "$resolvedCountry" as a match key, which is
    // invalid and made the whole aggregate throw → empty dropdowns.
    const conds = [];
    if (country) conds.push({ resolvedCountry: rx(country) });
    if (state) conds.push({ resolvedRegion: rx(state) });
    if (district) conds.push({ resolvedDistrict: rx(district) });
    if (city) conds.push({ resolvedCity: rx(city) });
    const base = [
      { $match: {} },
      ...resolveUserLocationStages(),
      ...(conds.length ? [{ $match: { $and: conds } }] : [])
    ];
    const level = (field, sortName) => [
      ...base,
      { $match: { [field]: { $nin: [null, ''] } } },
      { $group: { _id: `$${field}`, count: { $sum: 1 } } },
      { $sort: sortName },
      { $limit: 300 }
    ];
    const [countryRows, stateRows, districtRows, cityRows] = await Promise.all([
      User.aggregate(level('resolvedCountry', { _id: 1 })),
      User.aggregate(level('resolvedRegion', { count: -1 })),
      User.aggregate(level('resolvedDistrict', { count: -1 })),
      User.aggregate(level('resolvedCity', { count: -1 }))
    ]);
    res.json({ countries: countryRows, states: stateRows, districts: districtRows, cities: cityRows });
  } catch (err) {
    console.error('User facets error', err);
    res.status(500).json({ message: 'Error fetching user facets' });
  }
});

app.get('/api/admin/users', adminAuth, async (req, res) => {
  try {
    const query = req.query.q;
    const limit = Math.min(parseInt(req.query.limit, 10) || 10, 100);

    // Shared mapper: decrypt only to mask in-place, and never expose the internal search key.
    // Also exposes resolvedLocation (signup → last IP → history fallback) so the admin UI can
    // show a location for legacy accounts that never had signup* fields filled.
    const toMasked = (u) => {
      const userObj = u.toObject();
      userObj.email = maskEmail(decryptEmail(userObj.email));
      delete userObj.emailHash;
      const lastH = Array.isArray(userObj.locationHistory) && userObj.locationHistory.length
        ? userObj.locationHistory[userObj.locationHistory.length - 1]
        : null;
      // Show the CURRENT place (re-stamped from the IP on every login), falling back to
      // history → frozen signup. (Signup-first made recently-migrated accounts look stale.)
      const pick = (last, hist, signup) => last || (hist ? String(hist) : '') || signup || '';
      const cityVal = pick(userObj.lastCity, lastH && lastH.city, userObj.signupCity);
      userObj.resolvedLocation = {
        city: cityVal,
        district: pick(userObj.lastDistrict, lastH && lastH.district, userObj.signupDistrict) || cityVal,
        region: pick(userObj.lastRegion, lastH && lastH.region, userObj.signupRegion),
        country: pick(userObj.country, (lastH && lastH.country) || '', userObj.signupCountry)
      };
      return userObj;
    };

    // Shared location filter (country / state / district / city) applied in BOTH search and
    // browse mode, so typed queries can be narrowed to the selected country's users.
    // Uses the same resolver as the facets endpoint (signup → last IP → locationHistory,
    // country also falls back to profile country, district also falls back to city), so
    // legacy accounts with only last*/history data match too.
    const nz = (expr) => ({ $cond: [{ $or: [{ $eq: [expr, null] }, { $eq: [expr, ''] }] }, null, expr] });
    const histExpr = (lvl) => {
      const histKey = lvl.toLowerCase();
      return {
        $let: {
          vars: {
            h: {
              $let: {
                vars: { lastH: { $arrayElemAt: [{ $ifNull: ['$locationHistory', []] }, -1] } },
                in: { $cond: [{ $eq: [{ $type: '$$lastH' }, 'object'] }, '$$lastH', {}] }
              }
            }
          },
          in: { $ifNull: [`$$h.${histKey}`, null] }
        }
      };
    };
    const baseExpr = (lvl) => ({
      // Same priority as the display resolver and facets: last → history → signup.
      $ifNull: [nz({ $ifNull: [`$last${lvl}`, null] }),
        { $ifNull: [nz(histExpr(lvl)), nz({ $ifNull: [`$signup${lvl}`, null] })] }]
    });
    const resolvedExpr = (lvl) => {
      if (lvl === 'Country') return { $ifNull: [nz('$country'), baseExpr('Country')] };
      if (lvl === 'District') return { $ifNull: [baseExpr('District'), baseExpr('City')] };
      return baseExpr(lvl);
    };
    const locCond = [];
    const locCondFor = (lvl, value) => locCond.push({
      $expr: { $regexMatch: { input: { $toString: resolvedExpr(lvl) }, regex: `^${String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, options: 'i' } }
    });
    if (req.query.country) locCondFor('Country', req.query.country);
    if (req.query.state) locCondFor('Region', req.query.state);
    if (req.query.district) locCondFor('District', req.query.district);
    if (req.query.city) locCondFor('City', req.query.city);

    // Archives map through the same masker, flagged so the admin UI can show the
    // username plus a "deleted account" marker and hide live-only actions.
    const toMaskedDeleted = (u) => ({ ...toMasked(u), isDeleted: true });

    // SEARCH MODE: query the FULL database (not the current page) with the same
    // keyset {sortField,_id} cursor pagination as browse mode, so every search —
    // including the magic tokens — can be paged instead of being capped at one page.
    if (query) {
      const searchLimit = Math.max(1, Math.min(parseInt(req.query.limit, 10) || 50, 100));
      let cur = null;
      if (req.query.cursor) {
        try {
          const { c, i, f } = JSON.parse(Buffer.from(req.query.cursor, 'base64').toString('utf8'));
          cur = { date: new Date(c), id: new mongoose.Types.ObjectId(i), field: f || 'createdAt' };
        } catch (e) { /* malformed cursor → first page */ }
      }
      const withKeyset = (filter, field) => {
        if (!cur || cur.field !== field) return filter;
        const ks = { $or: [{ [field]: { $lt: cur.date } }, { [field]: cur.date, _id: { $lt: cur.id } }] };
        return Object.keys(filter).length ? { $and: [filter, ks] } : ks;
      };
      const encodeCursor = (u, field = 'createdAt') => u
        ? Buffer.from(JSON.stringify({ c: new Date(u[field]).toISOString(), i: u._id.toString(), f: field })).toString('base64')
        : null;
      // One page-walk helper shared by all single-collection token modes.
      const pagedFind = async (model, filter, field, proj) => {
        let q = model.find(withKeyset(filter, field)).sort({ [field]: -1, _id: -1 }).limit(searchLimit + 1);
        if (proj) q = q.select(proj);
        const rows = await q;
        const hasMore = rows.length > searchLimit;
        const page = hasMore ? rows.slice(0, searchLimit) : rows;
        return { page, nextCursor: hasMore ? encodeCursor(page[page.length - 1], field) : null };
      };
      // Magic filter tokens (exact match, case-insensitive): @deleted, @guest, @live
      // (socket-connected right now), @offline (@ofline typo accepted). Location dropdown
      // filters still narrow these.
      const cmd = String(query).trim().toLowerCase();
      const onlineIds = Array.from(onlineUsers.keys()).map((id) => { try { return new mongoose.Types.ObjectId(String(id)); } catch (e) { return null; } }).filter(Boolean);
      const locAnd = locCond.length ? { $and: locCond } : {};
      if (cmd === '@deleted') {
        const { page, nextCursor } = await pagedFind(DeletedUser, locAnd, 'deletedAt');
        return res.json({ users: page.map(toMaskedDeleted), nextCursor });
      }
      if (cmd === '@guest') {
        const { page, nextCursor } = await pagedFind(User, { isGuest: true, ...locAnd }, 'createdAt', '-password');
        return res.json({ users: page.map(toMasked), nextCursor });
      }
      if (cmd === '@live') {
        const { page, nextCursor } = await pagedFind(User, { _id: { $in: onlineIds }, ...locAnd }, 'createdAt', '-password');
        return res.json({ users: page.map(toMasked), nextCursor });
      }
      if (cmd === '@offline' || cmd === '@ofline') {
        const { page, nextCursor } = await pagedFind(User, { _id: { $nin: onlineIds }, ...locAnd }, 'createdAt', '-password');
        return res.json({ users: page.map(toMasked), nextCursor });
      }
      const or = [
        { name: { $regex: query, $options: 'i' } },
        { username: { $regex: query, $options: 'i' } },
        { googleId: { $regex: query, $options: 'i' } },
        // The "ID:" shown in the admin user list is uniqueId (a String), so searching by it
        // must match this field — it was previously missing, which broke ID-based searches.
        { uniqueId: { $regex: query, $options: 'i' } }
      ];
      // Emails are stored as randomized AES ciphertext, so a $regex on `email` can never
      // match. Search by the deterministic HMAC instead (exact, case-insensitive match).
      if (query.includes('@')) {
        const h = hashEmail(query);
        if (h) or.push({ emailHash: h });
      }
      // The "User ID" shown in the admin UI is the MongoDB _id (24-hex ObjectId). $regex can't
      // match an _id, so when the query is a valid ObjectId, look it up exactly.
      if (/^[a-fA-F0-9]{24}$/.test(query)) {
        try { or.push({ _id: new mongoose.Types.ObjectId(query) }); } catch (e) { /* invalid id → skip */ }
      }
      const searchFilter = { $or: or };
      if (locCond.length) searchFilter.$and = locCond;
      // Deleted accounts stay in the database — search sees them too. Both collections are
      // walked with the SAME keyset page by page, merged newest-first (global top-N always
      // fits inside each collection's top N+1, so paging across them stays correct).
      const pq = withKeyset(searchFilter, 'createdAt');
      const [found, foundDeleted] = await Promise.all([
        User.find(pq).select('-password').sort({ createdAt: -1, _id: -1 }).limit(searchLimit + 1),
        DeletedUser.find(pq).sort({ createdAt: -1, _id: -1 }).limit(searchLimit + 1)
      ]);
      const merged = [...found.map(toMasked), ...foundDeleted.map(toMaskedDeleted)]
        .sort((a, b) => (new Date(b.createdAt) - new Date(a.createdAt)) || (String(b._id) > String(a._id) ? 1 : -1))
        .slice(0, searchLimit + 1);
      const sHasMore = merged.length > searchLimit;
      const sPage = sHasMore ? merged.slice(0, searchLimit) : merged;
      return res.json({ users: sPage, nextCursor: sHasMore && sPage.length ? encodeCursor(sPage[sPage.length - 1]) : null });
    }

    // BROWSE MODE ("Load All Users"): cursor-based keyset pagination over createdAt+​_id,
    // newest first. Fetch limit+1 to know whether another page exists without a COUNT.
    let filter = {};
    if (req.query.cursor) {
      try {
        const { c, i } = JSON.parse(Buffer.from(req.query.cursor, 'base64').toString('utf8'));
        const cDate = new Date(c);
        filter = {
          $or: [
            { createdAt: { $lt: cDate } },
            { createdAt: cDate, _id: { $lt: new mongoose.Types.ObjectId(i) } }
          ]
        };
      } catch (e) { /* malformed cursor → fall back to first page */ }
    }
    if (locCond.length) filter = Object.keys(filter).length ? { $and: [filter, ...locCond] } : { $and: locCond };
    const page = await User.find(filter).select('-password').sort({ createdAt: -1, _id: -1 }).limit(limit + 1);
    const hasMore = page.length > limit;
    const slice = hasMore ? page.slice(0, limit) : page;
    const last = slice[slice.length - 1];
    const nextCursor = hasMore && last
      ? Buffer.from(JSON.stringify({ c: last.createdAt.toISOString(), i: last._id.toString() })).toString('base64')
      : null;
    // First browse page also surfaces the 10 most recently deleted accounts at the end,
    // so the User Database keeps showing them (username + "deleted account") after deletion.
    let deletedTail = [];
    if (!req.query.cursor) {
      try {
        const dq = locCond.length ? { $and: locCond } : {};
        const recentDeleted = await DeletedUser.find(dq).sort({ deletedAt: -1 }).limit(10);
        deletedTail = recentDeleted.map(toMaskedDeleted);
      } catch (e) { console.error('deleted-user browse:', e.message); }
    }
    res.json({ users: [...slice.map(toMasked), ...deletedTail], nextCursor });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching users' });
  }
});

app.post('/api/admin/bot-action', adminAuth, async (req, res) => {
  try {
    const { action, userId } = req.body;
    if (action === 'delete') {
      await Message.deleteMany({ $or: [{ sender: userId }, { receiver: userId }] });
      await User.findByIdAndDelete(userId);
      res.json({ success: true });
    }
  } catch (err) {
    res.status(500).json({ error: 'Failed to perform bot action' });
  }
});

// --- Bot Training Admin APIs ---
app.get('/api/admin/bot-rules', adminAuth, async (req, res) => {
  try {
    const rules = await BotRule.find().sort({ createdAt: -1 });
    res.json(rules);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch rules' });
  }
});

app.post('/api/admin/bot-rules', adminAuth, async (req, res) => {
  try {
    const newRule = new BotRule(req.body);
    await newRule.save();
    res.json(newRule);
  } catch (err) {
    res.status(500).json({ error: 'Failed to save rule' });
  }
});

app.delete('/api/admin/bot-rules/:id', adminAuth, async (req, res) => {
  try {
    await BotRule.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete rule' });
  }
});

app.put('/api/admin/bot-rules/:id', adminAuth, async (req, res) => {
  try {
    const updatedRule = await BotRule.findByIdAndUpdate(req.params.id, req.body, { new: true });
    res.json({ success: true, rule: updatedRule });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update rule' });
  }
});

app.post('/api/admin/block', adminAuth, async (req, res) => {
  try {
    const { userId, isBlocked } = req.body;
    const user = await User.findByIdAndUpdate(userId, { isBlocked }, { new: true });
    if (isBlocked) {
      const socketId = onlineUsers.get(userId?.toString());
      if (socketId) {
        io.to(socketId).emit('force_logout', { message: 'You have been blocked by the admin.' });
      }
    }
    res.json({ success: true, isBlocked: user.isBlocked });
  } catch (error) {
    res.status(500).json({ message: 'Error blocking user' });
  }
});

app.post('/api/admin/test_push', adminAuth, async (req, res) => {
  try {
    const username = (req.body && req.body.username || '').trim().replace(/^@/, '');
    if (!username) return res.status(400).json({ message: 'username required' });
    if (!adminMessaging && !pushEnabled) return res.status(503).json({ message: 'Neither FCM (FIREBASE_SERVICE_ACCOUNT) nor web-push (VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY) is configured on the server — set the env vars and redeploy.' });
    const user = await User.findOne({ username }).select('_id username fcmToken pushSubscriptions ownedByAdmin').lean();
    if (!user) return res.status(404).json({ message: `User @${username} not found` });
    const subCount = (user.pushSubscriptions || []).length;
    if (!user.fcmToken && !subCount) return res.status(400).json({ message: `@${username} has no push channels at all — app never registered (FCM permission not granted / old build) and no browser subscription. Open the app or site and allow notifications, then retry.` });
    // Direct FCM send so the ADMIN sees the real Firebase outcome (message id or the
    // exact error code) instead of sendToUserDevices' swallowed fire-and-forget.
    let fcmResult = 'skipped (no fcmToken on user)';
    if (adminMessaging && user.fcmToken) {
      try {
        fcmResult = await adminMessaging.send({
          token: user.fcmToken,
          notification: { title: 'Twelo test', body: 'If this appeared, notifications are working \u2705' },
          data: { title: 'Twelo test', body: 'If this appeared, notifications are working \u2705', url: '/', avatar: '', sender: '' },
          android: { priority: 'high', collapseKey: 'twelo-test', ttl: 86400000, notification: { channelId: 'twelo_default', icon: 'ic_stat_twelo', color: '#4f46e5', defaultSound: true } }
        });
        auditPush({ evt: 'fcm-test-sent', user: username, msg: String(fcmResult) });
      } catch (e) {
        auditPush({ evt: 'fcm-test-error', user: username, code: String(e && e.code || ''), msg: String(e && e.message || e).slice(0, 200) });
        fcmResult = 'ERROR: ' + String(e && e.code || '') + ' ' + String(e && e.message || e).slice(0, 200);
      }
    }
    // Web push channels (best-effort, same as normal sends).
    if (pushEnabled && subCount) {
      sendToUserDevices(user, { title: 'Twelo test', body: 'If this appeared, notifications are working \u2705', url: '/' }).catch(() => {});
    }
    res.json({
      message: `Test push attempted for @${username}`,
      fcmConfigured: !!adminMessaging,
      fcmToken: user.fcmToken ? `yes (\u2026${String(user.fcmToken).slice(-12)})` : 'NO \u2014 app did not register',
      fcmSendResult: fcmResult,
      webPushConfigured: pushEnabled,
      webSubscriptions: subCount
    });
  } catch (e) {
    console.error('test_push error:', e);
    res.status(500).json({ message: e.message });
  }
});

// Push health board for debugging delivery complaints straight from the terminal:
//   server config flags, who is connected right now (transport/visibility/hidden),
//   and the last push decisions with their outcomes.
app.get('/api/admin/push-diagnostics', adminAuth, async (req, res) => {
  try {
    const connected = [];
    for (const [uid, sid] of onlineUsers.entries()) {
      const s = io.sockets.sockets.get(sid);
      connected.push({
        uid,
        transport: s && s.transport ? s.transport.name : 'gone',
        native: !!(s && s.data && s.data.nativeSocket),
        hidden: hiddenUsers.has(uid),
        lastVisibleAt: lastVisibleAt.get(uid) || null
      });
    }
    const username = (req.query.username || '').toString().trim().replace(/^@/, '');
    let user = null;
    if (username) {
      const u = await User.findOne({ username }).select('_id username fcmToken pushSubscriptions').lean();
      if (u) user = { _id: u._id, hasFcmToken: !!u.fcmToken, tokenTail: u.fcmToken ? String(u.fcmToken).slice(-12) : null, webSubs: (u.pushSubscriptions || []).length, reachable: receiverReachable(u._id) };
    }
    res.json({
      fcmConfigured: !!adminMessaging,
      webPushConfigured: pushEnabled,
      connectedUsers: connected,
      user,
      recentPushEvents: pushAuditLog.slice(-25).reverse()
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

app.post('/api/admin/broadcast', adminAuth, async (req, res) => {
  try {
    const { message, alertType, audience } = req.body;

    // Audience targeting: everyone (default), currently-online sockets only, guests only,
    // or registered (non-guest) users. The notification is persisted for the target set, so
    // even users who are offline right now find it in their bell when they return.
    const toOid = (id) => { try { return new mongoose.Types.ObjectId(String(id)); } catch (e) { return null; } };
    const onlineIds = Array.from(onlineUsers.keys()).map(toOid).filter(Boolean);
    let filter = {};
    if (audience === 'guests') filter = { isGuest: true };
    else if (audience === 'registered') filter = { isGuest: false };
    else if (audience === 'online') filter = { _id: { $in: onlineIds } };

    const newNotif = { type: 'system_alert', message, alertType: alertType || 'info', read: false, createdAt: new Date() };
    const r = await User.updateMany(filter, { $push: { notifications: newNotif } });

    // Realtime toast: global emit only for a truly global broadcast; otherwise target just
    // the connected sockets inside the audience, so guests-only never pings registered users.
    const toast = { message, type: 'broadcast', alertType: alertType || 'info' };
    if (!audience || audience === 'all') {
      io.emit('new_notification');
      io.emit('system_alert_toast', toast);
    } else {
      const toastFilter = audience === 'online' ? filter : { ...filter, _id: { $in: onlineIds } };
      const recipients = await User.find(toastFilter).select('_id').lean();
      recipients.forEach((u) => {
        const sid = onlineUsers.get(String(u._id));
        if (sid) { io.to(sid).emit('new_notification'); io.to(sid).emit('system_alert_toast', toast); }
      });
    }

    res.json({ success: true, sentCount: r.modifiedCount });
  } catch (error) {
    res.status(500).json({ message: 'Error sending broadcast' });
  }
});

// Admin create a new story
app.post('/api/admin/stories', adminAuth, async (req, res) => {
  try {
    const { mediaUrl, mediaType, songUrl } = req.body;
    if (!mediaUrl) return res.status(400).json({ message: 'Media URL is required' });
    
    const newStory = new Story({
      isAdminStory: true,
      mediaUrl,
      mediaType: mediaType || 'image',
      visibility: 'everyone',
      songUrl: songUrl || null
    });
    
    await newStory.save();
    
    // Emit socket event to notify all connected clients
    io.emit('new_story');
    
    res.status(201).json(newStory);
  } catch (error) {
    console.error('Error creating admin story:', error);
    res.status(500).json({ message: 'Error creating admin story' });
  }
});

// Admin get all global stories
app.get('/api/admin/stories', adminAuth, async (req, res) => {
  try {
    const stories = await Story.find({ isAdminStory: true })
      .sort({ createdAt: -1 })
      .populate('viewedBy', 'username avatarUrl uniqueId name')
      .populate('likedBy', 'username avatarUrl uniqueId name');
    res.json(stories);
  } catch (error) {
    console.error('Error fetching admin stories:', error);
    res.status(500).json({ message: 'Error fetching stories' });
  }
});

// Admin delete a global story
app.delete('/api/admin/stories/:id', adminAuth, async (req, res) => {
  try {
    const story = await Story.findOneAndDelete({ _id: req.params.id, isAdminStory: true });
    if (!story) return res.status(404).json({ message: 'Story not found' });
    
    io.emit('story_deleted', { storyId: req.params.id });
    
    res.json({ message: 'Story deleted successfully' });
  } catch (error) {
    console.error('Error deleting admin story:', error);
    res.status(500).json({ message: 'Error deleting story' });
  }
});

app.post('/api/admin/notify-user', adminAuth, async (req, res) => {
  try {
    const { userId, message } = req.body;
    
    const newNotif = { type: 'system_alert', message, read: false, createdAt: new Date() };
    await User.findByIdAndUpdate(userId, { $push: { notifications: newNotif } });

    const socketId = onlineUsers.get(userId?.toString());
    if (socketId) {
      io.to(socketId).emit('new_notification');
      io.to(socketId).emit('system_alert_toast', { message, type: 'personal' });
    }
    
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ message: 'Error sending personal notification' });
  }
});

app.post('/api/admin/delete-user', adminAuth, async (req, res) => {
  try {
    const { userId } = req.body;
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: 'User not found' });

    // Move to DeletedUser (or simply delete for admin wipe)
    const deletedUserData = user.toObject();
    deletedUserData.originalUserId = String(deletedUserData._id); // archive gets a new _id — keep the live one for reference
    delete deletedUserData._id;
    // Archiving must never block the deletion itself — legacy/guest documents can miss
    // fields the archive schema wants, and then the account could never be closed.
    try {
      const archivedUser = new DeletedUser(deletedUserData);
      await archivedUser.save();
    } catch (archiveErr) {
      console.error('Failed to archive deleted user (continuing with deletion):', archiveErr.message);
    }

    // Clean up references in other users
    await User.updateMany(
      { $or: [{ followers: userId }, { following: userId }, { friendRequests: userId }] },
      { $pull: { followers: userId, following: userId, friendRequests: userId } }
    );

    await User.findByIdAndDelete(userId);

    const socketId = onlineUsers.get(userId?.toString());
    if (socketId) {
      io.to(socketId).emit('force_logout', { message: 'Your account has been permanently deleted by the admin.' });
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting user' });
  }
});

// Admin Route to fetch all chats for a specific user
app.get('/api/admin/users/:id/chats', adminAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const messages = await Message.find({
      $or: [{ sender: id }, { receiver: id }]
    })
      .populate('sender', 'username')
      .populate('receiver', 'username')
      .sort({ createdAt: -1 })
      .limit(500); // limit to last 500 messages to prevent overload
    res.json(messages);
  } catch (error) {
    console.error("Error fetching user chats:", error);
    res.status(500).json({ message: 'Error fetching user chats' });
  }
});

app.post('/api/admin/clear-queue', adminAuth, async (req, res) => {
  _fallbackQueue = [];
  if (pubClient) {
    try {
      const buckets = ['rq:male_female','rq:male_male','rq:male_any','rq:female_male','rq:female_female','rq:female_any'];
      await Promise.all(buckets.map(b => pubClient.del(b)));
    } catch(e) {}
  }
  res.json({ success: true, queuedRandom: 0 });
});

// Build a professional, reason-based official warning delivered to a reported user.
function buildWarningMessage(reason, username) {
  const who = username ? `@${username}` : 'Your account';
  const map = {
    'Sexual Harassment': 'sexual harassment and inappropriate sexual conduct',
    'Spam / Scams': 'spam, scams or misleading behaviour',
    'Abuse / Insult': 'abusive language, insults or harassment of other users',
    'Other Inappropriate Behavior': 'behaviour that violates our community guidelines'
  };
  const what = map[reason] || 'conduct that violates our community guidelines';
  return `⚠️ Community Guidelines Warning\n\n${who} has been reported and reviewed by our moderation team for ${what}. This is an official warning. Repeated violations may lead to temporary restrictions or a permanent ban from Twelo. Please treat other users with respect.`;
}

app.get('/api/admin/reports', adminAuth, async (req, res) => {
  try {
    const reports = await Report.find({ status: 'pending' }).sort({ createdAt: -1 }).lean();
    // How many total reports exist against each reported user (repeat-offender signal).
    const counts = await Report.aggregate([
      { $group: { _id: '$reportedUserId', count: { $sum: 1 } } }
    ]);
    const countMap = {};
    counts.forEach(c => { if (c._id) countMap[String(c._id)] = c.count; });
    const withCounts = reports.map(r => ({ ...r, reportsAgainstUser: countMap[String(r.reportedUserId)] || 1 }));
    res.json(withCounts);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching reports' });
  }
});

// Admin sends an (optionally custom) reason-based warning to the reported user's notifications.
// Once sent it is flagged so it cannot be delivered twice for the same report.
app.post('/api/admin/reports/:id/warn', adminAuth, async (req, res) => {
  try {
    const report = await Report.findById(req.params.id);
    if (!report) return res.status(404).json({ message: 'Report not found' });
    if (report.warnSent) return res.status(409).json({ message: 'Warning already sent for this report' });

    const message = (req.body && req.body.message && req.body.message.trim())
      || buildWarningMessage(report.reason, report.reportedUsername);

    const newNotif = { type: 'system_alert', message, alertType: 'warning', read: false, createdAt: new Date() };
    await User.findByIdAndUpdate(report.reportedUserId, { $push: { notifications: newNotif } });
    report.warnSent = true;
    report.warningMessage = message;
    await report.save();

    const socketId = onlineUsers.get(String(report.reportedUserId));
    if (socketId) {
      io.to(socketId).emit('new_notification');
      io.to(socketId).emit('system_alert_toast', { message, type: 'personal' });
    }
    res.json({ success: true, warnSent: true, message });
  } catch (error) {
    console.error('[Report warn]', error);
    res.status(500).json({ message: 'Error sending warning' });
  }
});

app.get('/api/admin/bots/requests', adminAuth, async (req, res) => {
  try {
    const bots = await User.find({ ownedByAdmin: true }).select('_id friendRequests username name age country countryCode gender bio avatarUrl dedicatedTo').lean();
    let allRequests = [];
    for (let bot of bots) {
      if (bot.friendRequests && bot.friendRequests.length > 0) {
        const requesters = await User.find({ _id: { $in: bot.friendRequests } }).select('username uniqueId avatarUrl').lean();
        for (let rq of requesters) {
          allRequests.push({
            bot: {
              _id: bot._id, username: bot.username, name: bot.name, age: bot.age,
              country: bot.country, countryCode: bot.countryCode, gender: bot.gender,
              bio: bot.bio, avatarUrl: bot.avatarUrl,
              // If this persona already belongs to another user, accepting will clone a
              // fresh one, so the form should start blank rather than reuse their data.
              dedicatedTo: bot.dedicatedTo ? bot.dedicatedTo.toString() : null
            },
            requester: rq
          });
        }
      }
    }
    res.json(allRequests);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching bot requests' });
  }
});

// Aggregate the admin bots' social state straight from the DB so the panel can hydrate on
// load / refresh. This state used to live ONLY in React component state, so a page refresh
// wiped the "Connected / Requested / Blocked" indicators and made previously-added friends
// look like they had been deleted (the DB writes were fine — only the UI forgot). Returns:
//   connected = users any admin bot follows OR is followed by (mutual/one-way)
//   requested = users that still have one of the bots in THEIR pending friendRequests (outbound)
//   blocked   = users any admin bot has blocked
app.get('/api/admin/bots/contacts', adminAuth, async (req, res) => {
  try {
    const bots = await User.find({ ownedByAdmin: true })
      .select('_id followers following blockedUsers').lean();
    const botIds = bots.map(b => b._id);
    const connected = new Set();
    const blocked = new Set();
    bots.forEach(b => {
      (b.followers || []).forEach(id => id && connected.add(id.toString()));
      (b.following || []).forEach(id => id && connected.add(id.toString()));
      (b.blockedUsers || []).forEach(id => id && blocked.add(id.toString()));
    });
    const pending = await User.find({ friendRequests: { $in: botIds } }, { _id: 1 }).lean();
    const requested = new Set(pending.map(u => u._id.toString()));
    res.json({
      connected: [...connected],
      requested: [...requested],
      blocked: [...blocked]
    });
  } catch (error) {
    console.error('[admin contacts]', error);
    res.status(500).json({ message: 'Error fetching bot contacts' });
  }
});

// Shared admin-bot persona identity application. Claims (or clones, when the persona already
// serves a DIFFERENT user) a persona dedicated to THIS user and applies the admin-chosen
// name/username/age/country/gender/bio/avatar. Returns the (possibly new) bot doc; the caller
// still needs to save it unless a fresh clone was created (already saved here). Used by BOTH
// the accept flow and the follow/send-request flow so the admin always appears with a real
// identity — never an unnamed shared persona — before a request is ever delivered.
const applyBotPersonaIdentity = async (bot, user, idn) => {
  const owner = bot.dedicatedTo ? bot.dedicatedTo.toString() : null;
  // If this persona already serves a DIFFERENT user, clone a brand-new dedicated bot for the
  // current user instead of overwriting the shared one.
  if (owner && owner !== user._id.toString()) {
    const cleanU = String(idn.username || '').trim().toLowerCase().replace(/[^a-z0-9_.]/g, '');
    let uname = cleanU || `friend${Date.now().toString(36)}`;
    const taken = await User.findOne({ username: uname }).lean();
    if (taken) uname = `${uname}${Math.floor(Math.random() * 9000 + 1000)}`;
    const rn = Math.floor(Math.random() * 900) + 100;
    const cloned = new User({
      name: (idn.name && String(idn.name).trim().slice(0, 60)) || bot.name || `User${rn}`,
      username: uname,
      email: `fake_${Date.now()}_${Math.floor(Math.random() * 1000)}@twelo.com`,
      googleId: `fake_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      uniqueId: await generateUniqueUniqueId(),
      avatarUrl: (idn.avatarUrl && String(idn.avatarUrl).trim()) || bot.avatarUrl || generateAvatarUrl(bot.gender),
      ownedByAdmin: true,
      dedicatedTo: user._id
    });
    await cloned.save();
    return cloned;
  }
  if (!bot.dedicatedTo) bot.dedicatedTo = user._id; // first person to claim this persona
  // Apply the (edited) identity to THIS user's dedicated bot only.
  if (idn.name && String(idn.name).trim()) bot.name = String(idn.name).trim().slice(0, 60);
  if (idn.username && String(idn.username).trim()) {
    const uname = String(idn.username).trim().toLowerCase().replace(/[^a-z0-9_.]/g, '');
    if (uname) {
      const clash = await User.findOne({ username: uname, _id: { $ne: bot._id } }).lean();
      if (!clash) {
        if (bot.username && !bot.pastUsernames.includes(bot.username)) bot.pastUsernames.push(bot.username);
        bot.username = uname;
      }
    }
  }
  if (idn.age) { const a = parseInt(idn.age, 10); if (!isNaN(a)) bot.age = Math.max(1, Math.min(120, a)); }
  if (idn.country && String(idn.country).trim()) bot.country = String(idn.country).trim().slice(0, 60);
  if (idn.countryCode && String(idn.countryCode).trim()) bot.countryCode = String(idn.countryCode).trim().slice(0, 4);
  if (idn.gender && ['male', 'female'].includes(idn.gender)) bot.gender = idn.gender;
  if (idn.bio !== undefined) bot.bio = String(idn.bio).slice(0, 150);
  if (idn.avatarUrl && String(idn.avatarUrl).trim()) bot.avatarUrl = String(idn.avatarUrl).trim();
  return bot;
};

app.post('/api/admin/bots/accept/:botId/:userId', adminAuth, async (req, res) => {
  try {
    let bot = await User.findById(req.params.botId);
    const user = await User.findById(req.params.userId);
    if (!bot || !user || !bot.ownedByAdmin) return res.status(404).json({ message: "Invalid request" });

    // Per-friend identity: the admin chooses how they appear to THIS user (claim/clone + fields).
    const idn = (req.body && req.body.identity) || {};
    bot = await applyBotPersonaIdentity(bot, user, idn);

    // Drop the pending request from the ORIGINAL persona if we cloned to a new bot.
    if (req.params.botId !== bot._id.toString()) {
      await User.findByIdAndUpdate(req.params.botId, { $pull: { friendRequests: user._id } });
    }
    bot.friendRequests = bot.friendRequests.filter(id => id.toString() !== user._id.toString());
    if (!bot.followers.includes(user._id)) bot.followers.push(user._id);
    if (!user.following.includes(bot._id)) user.following.push(bot._id);
    
    user.notifications.push({ type: 'request_accepted', user: bot._id });
    
    await bot.save();
    await user.save();

    // Alert user that request was accepted
    const receiverSocketId = onlineUsers.get(user._id?.toString());
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('request_accepted_alert');
      io.to(receiverSocketId).emit('new_notification');
    }

    res.json({ message: "Bot request accepted", bot: { _id: bot._id, name: bot.name, username: bot.username, avatarUrl: bot.avatarUrl } });
  } catch (error) {
    res.status(500).json({ message: 'Error accepting bot request' });
  }
});

// Follow-back: an admin bot reaches out to a real user. If the user already follows
// the bot we connect immediately; otherwise we send a REAL follow request that the
// user can Accept/Reject from their notifications — exactly like normal users do
// (previously it silently auto-followed and only fired a "started following you" ping).
app.post('/api/admin/bots/follow/:botId/:userId', adminAuth, async (req, res) => {
  try {
    let bot = await User.findById(req.params.botId);
    const user = await User.findById(req.params.userId);
    if (!bot || !user || !bot.ownedByAdmin) return res.status(404).json({ message: "Invalid request" });

    // Set the admin's persona identity BEFORE reaching out (same claim/clone + fields as accept),
    // so the user receives the request from a real named profile, never an unnamed shared bot.
    const idn = (req.body && req.body.identity) || {};
    if (idn && Object.keys(idn).length) bot = await applyBotPersonaIdentity(bot, user, idn);

    const botId = bot._id.toString();
    const userId = user._id.toString();
    const userFollowsBot = (user.following || []).some(id => id.toString() === botId);

    const botOut = { _id: bot._id, name: bot.name, username: bot.username, avatarUrl: bot.avatarUrl };

    if (userFollowsBot) {
      // User already follows the bot -> complete the mutual friendship right away.
      if (!bot.dedicatedTo) bot.dedicatedTo = user._id; // claim the persona for this user
      if (!bot.following.some(id => id.toString() === userId)) bot.following.push(user._id);
      if (!bot.followers.some(id => id.toString() === userId)) bot.followers.push(user._id);
      if (!user.followers.some(id => id.toString() === botId)) user.followers.push(bot._id);
      if (!user.following.some(id => id.toString() === botId)) user.following.push(bot._id);
      user.notifications = (user.notifications || []).filter(n => !(n.type === 'follow_request' && n.user && n.user.toString() === botId));
      user.notifications.push({ type: 'started_following_you', user: bot._id });
      await bot.save();
      await user.save();
      const us = onlineUsers.get(userId);
      if (us) io.to(us).emit('new_notification');
      return res.json({ connected: true, message: "Connected", bot: botOut });
    }

    // Otherwise send a pending follow REQUEST the user can accept.
    if (!user.friendRequests.some(id => id.toString() === botId)) user.friendRequests.push(bot._id);
    user.notifications = (user.notifications || []).filter(n => !(n.type === 'follow_request' && n.user && n.user.toString() === botId));
    user.notifications.push({ type: 'follow_request', user: bot._id });
    await bot.save();
    await user.save();

    const userSocketId = onlineUsers.get(userId);
    if (userSocketId) io.to(userSocketId).emit('new_notification');
    try { pushToOfflineUser(user, { title: 'New request', body: `@${bot.username} wants to follow you` }); } catch (e) {}
    res.json({ sent: true, message: "Request sent", bot: botOut });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error sending request' });
  }
});

// Block/unblock a user from an admin bot's perspective (peer block via blockedUsers).
app.post('/api/admin/bots/block', adminAuth, async (req, res) => {
  try {
    const { botId, userId, blocked } = req.body || {};
    const bot = await User.findById(botId);
    if (!bot || !userId || !bot.ownedByAdmin) return res.status(404).json({ message: "Invalid request" });
    bot.blockedUsers = bot.blockedUsers || [];
    if (blocked) {
      if (!bot.blockedUsers.some(id => id.toString() === String(userId))) bot.blockedUsers.push(userId);
    } else {
      bot.blockedUsers = bot.blockedUsers.filter(id => id.toString() !== String(userId));
    }
    await bot.save();
    res.json({ success: true, blocked: !!blocked });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error updating block' });
  }
});

app.get('/api/admin/bots/chats', adminAuth, async (req, res) => {
  try {
    const bots = await User.find({ ownedByAdmin: true }).populate('followers', 'username avatarUrl').populate('following', 'username avatarUrl').lean();
    let result = [];
    const seen = new Set();

    bots.forEach(bot => {
      // A bot is "friends" with both the users who follow it and the users it follows
      // (the follow-back flow makes the bot follow a real user who then accepts).
      const contacts = [...(bot.followers || []), ...(bot.following || [])];
      contacts.forEach(user => {
        if (!user || !user._id) return;
        const key = `${bot._id}_${user._id}`;
        if (seen.has(key)) return; seen.add(key);
        result.push({ bot: bot, user: user });
      });
    });

    res.json(result);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching bot chats' });
  }
});

// Recent conversations between an admin bot and a user, newest activity first,
// each with a last-message preview. Backs the "Chats" tab of the Live Random page.
app.get('/api/admin/bots/conversations', adminAuth, async (req, res) => {
  try {
    const bots = await User.find({ ownedByAdmin: true }).select('_id username name avatarUrl').lean();
    const botIds = bots.map(b => b._id);
    if (botIds.length === 0) return res.json([]);
    const botMap = {}; bots.forEach(b => { botMap[String(b._id)] = b; });
    const msgs = await Message.find({ $or: [{ sender: { $in: botIds } }, { receiver: { $in: botIds } }] })
      .sort({ createdAt: -1 }).limit(800).lean();
    const seen = new Set(); const result = [];
    for (const m of msgs) {
      const s = String(m.sender), r = String(m.receiver);
      const botId = botMap[s] ? s : (botMap[r] ? r : null);
      if (!botId) continue;
      const userId = botId === s ? r : s;
      const key = `${botId}_${userId}`;
      if (seen.has(key)) continue; seen.add(key);
      const preview = m.messageType === 'text' ? decryptMsg(m.message) : (m.message || '');
      result.push({ bot: botMap[botId], userId, lastMessage: preview || (m.fileUrl ? '📎 Attachment' : ''), lastAt: m.createdAt, mine: botId === s });
      if (result.length >= 50) break;
    }
    const userIds = result.map(x => x.userId);
    const users = await User.find({ _id: { $in: userIds } }).select('_id username name avatarUrl').lean();
    const uMap = {}; users.forEach(u => { uMap[String(u._id)] = u; });
    result.forEach(x => { x.user = uMap[String(x.userId)] || { _id: x.userId, username: 'unknown', name: 'Unknown' }; });
    res.json(result);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching conversations' });
  }
});

app.get('/api/admin/bots/messages/:botId/:userId', adminAuth, async (req, res) => {
  try {
    const messages = await Message.find({
      $or: [
        { sender: req.params.botId, receiver: req.params.userId },
        { sender: req.params.userId, receiver: req.params.botId }
      ]
    }).sort({ createdAt: 1 }).lean();
    // Messages are stored AES-encrypted; decrypt so the admin sees real text, not ciphertext.
    const decrypted = messages.map(m => {
      const obj = m.toObject ? m.toObject() : Object.assign({}, m);
      if (obj.messageType === 'text') obj.message = decryptMsg(obj.message);
      if (obj.replyTo && obj.replyTo.messageText) {
        obj.replyTo = Object.assign({}, obj.replyTo, { messageText: decryptMsg(obj.replyTo.messageText) });
      }
      return obj;
    });
    res.json(decrypted);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching bot messages' });
  }
});

app.post('/api/admin/reports/:id/resolve', adminAuth, async (req, res) => {
  try {
    // Atomically claim the transition pending -> resolved. Only the FIRST concurrent
    // request wins; rapid double/triple clicks return here with null and are treated
    // as an idempotent success, so the reporter can never be notified more than once.
    const report = await Report.findOneAndUpdate(
      { _id: req.params.id, status: { $ne: 'resolved' } },
      { status: 'resolved', resolvedAt: new Date() },
      { new: true }
    );

    if (!report) {
      const existing = await Report.findById(req.params.id);
      if (!existing) return res.status(404).json({ message: 'Report not found' });
      return res.json({ success: true, alreadyResolved: true });
    }

    // Let the reporter know action was taken (professional notice, delivered once).
    // The actionTaken flag is flipped atomically so even the winning request can't
    // race a duplicate notice if it is retried.
    if (!report.actionTaken && report.reporterId) {
      const claimed = await Report.findOneAndUpdate(
        { _id: report._id, actionTaken: { $ne: true } },
        { actionTaken: true },
        { new: true }
      );
      if (claimed) {
        const actionMessage = `✅ Action taken on your report\n\nThank you for reporting @${report.reportedUsername} for "${report.reason}". Our moderation team has reviewed it and taken appropriate action to keep Twelo safe for everyone.`;
        const notif = { type: 'system_alert', message: actionMessage, alertType: 'success', read: false, createdAt: new Date() };
        await User.findByIdAndUpdate(report.reporterId, { $push: { notifications: notif } });
        const rSocketId = onlineUsers.get(String(report.reporterId));
        if (rSocketId) {
          io.to(rSocketId).emit('new_notification');
          io.to(rSocketId).emit('system_alert_toast', { message: actionMessage, type: 'personal' });
        }
      }
    }
    res.json({ success: true });
  } catch (error) {
    console.error('[Report resolve]', error);
    res.status(500).json({ message: 'Error resolving report' });
  }
});

// --- Country Facts Admin Routes ---
app.get('/api/admin/country-facts', adminAuth, async (req, res) => {
  try {
    const facts = await CountryFact.find().sort({ countryName: 1 });
    res.json(facts);
  } catch (err) {
    res.status(500).json({ message: 'Error fetching country facts', error: err.message });
  }
});

app.post('/api/admin/country-facts', adminAuth, async (req, res) => {
  try {
    const { countryCode, countryName, facts } = req.body;
    if (!countryCode || !countryName) return res.status(400).json({ message: 'Missing country code or name' });
    
    const uppercaseCode = countryCode.toUpperCase();
    let countryFact = await CountryFact.findOne({ countryCode: uppercaseCode });
    if (countryFact) {
      countryFact.countryName = countryName;
      countryFact.facts = facts || [];
      await countryFact.save();
    } else {
      countryFact = new CountryFact({ countryCode: uppercaseCode, countryName, facts: facts || [] });
      await countryFact.save();
    }
    res.json({ success: true, countryFact });
  } catch (err) {
    res.status(500).json({ message: 'Error saving country fact', error: err.message });
  }
});

app.delete('/api/admin/country-facts/:id', adminAuth, async (req, res) => {
  try {
    await CountryFact.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: 'Error deleting country fact', error: err.message });
  }
});

// ============================================================
// OPTIMIZED REDIS-BASED RANDOM CHAT MATCHMAKING
// Uses Redis Sorted Sets (ZSETs) per gender-bucket:
//   rq:{senderGender}_{wantGender}  e.g. rq:male_female
// Score = timestamp for FIFO fairness.
// User metadata stored in Hash: rq_meta:{userId}
// All operations are O(log N) worst-case, Ω(1) best-case.
// Supports horizontal scaling across multiple server instances.
// ============================================================
let videoChatQueue = [];
const activeVideoChats = new Map();
const activeRandomChats = new Map(); // roomId -> { user1, user2 }
const adminBusySockets = new Set(); // Track which admin sockets are currently intercepting
let lastGlobePushTime = 0; // Cooldown tracker for push notifications (5 min throttle)

// ── Live random-chat waiting board (admin "Live Random" page) ──────────────
// Tracks users who pressed match but did NOT get a real partner, so an admin
// watching the live page can intercept them. Newest first, capped to 10 so the
// feed stays light. This replaces the old "New Random Chat Waiting" popup.
const liveRandomWaiting = new Map(); // userId -> { userId, socketId, username, avatarUrl, country, countryCode, gender, wantGender, ts }
const LIVE_QUEUE_MAX = 10;

// Total real users signed in right now ("live on site"). Bots never own a socket, so
// unique non-bot userIds across activeSessions is the live count. ownedByAdmin ids are
// cached ~60s so we don't hit the DB on every board change / 4s tick.
const _botIdCache = { ids: null, at: 0 };
function _refreshBotIdCache() {
  const now = Date.now();
  if (_botIdCache.ids && now - _botIdCache.at < 60000) return Promise.resolve(_botIdCache.ids);
  return User.find({ ownedByAdmin: true }).select('_id').lean()
    .then(bots => { _botIdCache.ids = new Set(bots.map(b => String(b._id))); _botIdCache.at = now; return _botIdCache.ids; })
    .catch(() => _botIdCache.ids || new Set());
}
function getLiveUserCount() {
  const botIds = _botIdCache.ids || new Set();
  const uniq = new Set();
  try {
    activeSessions.forEach((s) => {
      const uid = s.userId ? String(s.userId) : null;
      if (!uid || !/^[a-fA-F0-9]{24}$/.test(uid) || botIds.has(uid)) return;
      uniq.add(uid);
    });
  } catch (e) { /* non-blocking */ }
  return uniq.size;
}
// Keep the bot cache warm without blocking the counter.
_refreshBotIdCache();
setInterval(() => { _refreshBotIdCache(); }, 60000);

// Is any admin currently on (or actively intercepting from) the Live Random page?
// An admin mid-intercept also counts as watching, so a second user who can't find a
// real match is HELD on the board instead of dropped to an AI bot while the admin is
// busy chatting with the first user.
function isLiveAdminWatching() {
  try {
    if (adminBusySockets.size > 0) return true;
    const room = io.sockets.adapter.rooms.get('admin_live');
    return !!(room && room.size > 0);
  } catch (e) { return false; }
}

function broadcastLiveQueue() {
  try {
    const arr = Array.from(liveRandomWaiting.values())
      .sort((a, b) => b.ts - a.ts) // latest users on top
      .slice(0, LIVE_QUEUE_MAX)
      .map(u => ({ userId: u.userId, username: u.username, avatarUrl: u.avatarUrl, country: u.country, countryCode: u.countryCode, gender: u.gender, waitingSince: u.ts }));
    io.to('admin_live').emit('admin_random_queue', arr);
    // Queue size just changed — refresh the admin stats row in the same tick.
    broadcastLiveStats();
  } catch (e) { console.error('[liveQueue] broadcast failed:', e.message); }
}

function addToLiveWaiting(entry) {
  if (!entry || !entry.userId) return;
  const existing = liveRandomWaiting.get(entry.userId);
  liveRandomWaiting.set(entry.userId, { ...entry, ts: existing ? existing.ts : Date.now() });
  broadcastLiveQueue();
  // Whenever a second user lands on the board, immediately pair the waiting users
  // so the board only ever shows a genuinely lone searcher (admin's requested behavior).
  setImmediate(() => { try { autoPairLiveWaiting(); } catch (e) { console.error('[autoPair]', e.message); } });
}

// Connect two users who are both sitting on the live waiting board. This IGNORES the
// gender filter on purpose: these two already failed to match during search precisely
// because their filters conflicted, and the admin opted into always-pairing. Mirrors the
// real-match handshake (room + match_found + coin deduction + board/queue cleanup).
function pairTwoLiveUsers(a, b) {
  try {
    const sockA = io.sockets.sockets.get(a.socketId);
    const sockB = io.sockets.sockets.get(b.socketId);
    if (!sockA || !sockA.connected || !sockB || !sockB.connected) {
      // Can't pair dead sockets; drop them from the board so they don't linger.
      removeFromLiveWaiting(a.userId);
      removeFromLiveWaiting(b.userId);
      return false;
    }
    sockA.data.randomSearching = false;
    sockB.data.randomSearching = false;
    const roomId = `random_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const userA = { userId: a.userId, socketId: a.socketId, genderFilter: a.wantGender, userGender: a.gender, userCountry: a.country, userCountryCode: a.countryCode };
    const userB = { userId: b.userId, socketId: b.socketId, genderFilter: b.wantGender, userGender: b.gender, userCountry: b.country, userCountryCode: b.countryCode };
    activeRandomChats.set(roomId, { user1: userA, user2: userB });
    if (activeSessions.has(userA.socketId)) activeSessions.get(userA.socketId).matchesMade += 1;
    if (activeSessions.has(userB.socketId)) activeSessions.get(userB.socketId).matchesMade += 1;
    // The pairing itself is synchronous; the meta (coins + country facts) is fire-and-forget.
    (async () => {
      try {
        await Promise.all([userA, userB].map(async uu => {
          if (!uu.genderFilter || uu.genderFilter === 'any') return;
          const dbU = await User.findById(uu.userId);
          if (dbU && dbU.coins >= 2) { dbU.coins -= 2; await dbU.save(); io.to(uu.socketId).emit('coins_deducted', { amount: 2, balance: dbU.coins }); }
        }));
      } catch (e) { console.error('[autoPair coins]', e.message); }
      try {
        const [recA, recB] = await Promise.all([
          User.findById(userA.userId).select('country countryCode').lean(),
          User.findById(userB.userId).select('country countryCode').lean(),
        ]);
        const [metaB, metaA] = await Promise.all([buildPartnerCountryMeta(recB), buildPartnerCountryMeta(recA)]);
        io.to(userA.socketId).emit('match_found', { roomId, partnerId: userB.userId, partnerAvatar: null, ...metaB });
        io.to(userB.socketId).emit('match_found', { roomId, partnerId: userA.userId, partnerAvatar: null, ...metaA });
      } catch (e) { console.error('[autoPair meta]', e.message); }
    })();
    if (pubClient) { redisQueueRemove(pubClient, a.userId).catch(() => {}); redisQueueRemove(pubClient, b.userId).catch(() => {}); }
    _fallbackQueue = _fallbackQueue.filter(u => u.userId !== a.userId && u.userId !== b.userId);
    liveRandomWaiting.delete(a.userId);
    liveRandomWaiting.delete(b.userId);
    broadcastLiveQueue();
    return true;
  } catch (e) { console.error('[pairTwoLiveUsers]', e.message); return false; }
}

// Greedily pair up every waiting user (oldest first). Runs whenever the board changes
// and on a short safety-net tick. Leaves a lone odd user waiting (never a bot while an
// admin is watching — that is handled by scheduleCompanionFallback).
function autoPairLiveWaiting() {
  // Only override gender filters while an admin is actually on the Live board.
  // With nobody watching, leave the normal AI-companion fallback to respect each
  // user's paid filter instead of pairing them with a wrong-gender stranger.
  if (!isLiveAdminWatching()) return;
  let guard = 0;
  while (liveRandomWaiting.size >= 2 && guard++ < 50) {
    const ordered = Array.from(liveRandomWaiting.values()).sort((x, y) => x.ts - y.ts);
    const a = ordered[0];
    const b = ordered[1];
    if (!a || !b) break;
    if (!pairTwoLiveUsers(a, b)) break; // stale socket cleanup made no progress -> stop, let the sweeper recover
  }
}

function removeFromLiveWaiting(userId) {
  if (liveRandomWaiting.delete(userId)) broadcastLiveQueue();
}

// Periodically drop entries whose socket disconnected or stopped searching, so a
// user who got matched / cancelled / left never lingers on the board.
setInterval(() => {
  let changed = false;
  for (const [uid, u] of liveRandomWaiting.entries()) {
    const s = io.sockets.sockets.get(u.socketId);
    if (!s || !s.connected || !s.data.randomSearching) { liveRandomWaiting.delete(uid); changed = true; }
  }
  if (changed) broadcastLiveQueue();
}, 8000);

// Safety-net: if two compatible-or-not users ever end up on the board without the
// add-trigger firing (e.g. reconnects), pair them within a couple of seconds.
setInterval(() => {
  try { if (liveRandomWaiting.size >= 2) autoPairLiveWaiting(); } catch (e) { /* non-blocking */ }
}, 2500);

// Assign an AI companion to a still-searching user (used when nobody is watching
// the live board, or after the admin leaves). Removes them from every queue.
async function assignAiCompanion(socket, ctx) {
  try {
    if (!socket.connected || !socket.data.randomSearching) { removeFromLiveWaiting(ctx.userId); return; }
    if (pubClient) { try { await redisQueueRemove(pubClient, ctx.userId); } catch (e) {} }
    const qi = _fallbackQueue.findIndex(e => e.userId === ctx.userId && e.socketId === socket.id);
    if (qi !== -1) _fallbackQueue.splice(qi, 1);
    socket.data.randomSearching = false;
    const companion = createAiCompanion(ctx.userGender, ctx.userCountry, ctx.userCountryCode, ctx.genderFilter);
    const roomId = `ai_room_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    activeRandomChats.set(roomId, { user1: { userId: ctx.userId, socketId: socket.id, genderFilter: ctx.genderFilter, userGender: ctx.userGender, userCountry: ctx.userCountry, userCountryCode: ctx.userCountryCode }, user2: { userId: companion.id, socketId: null }, isAiCompanion: true, companion });
    const factData = await getRandomCountryFact(ctx.userCountryCode);
    if (ctx.genderFilter && ctx.genderFilter !== 'any') {
      try { const dbU = await User.findById(ctx.userId); if (dbU && dbU.coins >= 2) { dbU.coins -= 2; await dbU.save(); io.to(socket.id).emit('coins_deducted', { amount: 2, balance: dbU.coins }); } } catch (e) {}
    }
    io.to(socket.id).emit('match_found', { roomId, partnerId: companion.id, partnerAvatar: companion.avatarUrl, partnerCountry: factData.countryCode !== 'UN' ? factData.countryName : companion.country, partnerCountryCode: factData.countryCode !== 'UN' ? factData.countryCode : companion.countryCode, partnerFact: factData.fact, partnerName: 'Stranger', isAiCompanion: true });
    removeFromLiveWaiting(ctx.userId);
  } catch (e) { console.error('[companion]', e.message); }
}

// ── Live stats row for the admin "Live Random" page ──────────────────────
// Pairs = active stranger chats right now (each room holds two people, so 10 users
// in chat reads as 5 pairs). In Chat = real users inside a room. Queue = the size of
// the waiting board. Reuses the same live maps the 4s counter below already walks.
function broadcastLiveStats() {
  try {
    let inRoom = 0;
    let realRooms = 0;
    for (const chat of activeRandomChats.values()) {
      if (chat.isAiCompanion) inRoom += 1;
      else { inRoom += 2; realRooms += 1; }
    }
    io.to('admin_live').emit('live_random_stats', { pairs: realRooms, inChat: inRoom, queue: liveRandomWaiting.size, liveUsers: getLiveUserCount() });
  } catch (e) { /* non-blocking */ }
}

// ── Live "users in match rooms" counter for the Home screen pill ────────────
// Counts REAL users currently inside an active random-chat room: 2 per real matched
// room, 1 per AI-companion room (the human; the companion is a bot and doesn't count).
// Diff-broadcast every 4s so any set/delete on activeRandomChats is picked up without
// touching every mutation site. Clients fall back to a fake number while this is < 8.
let lastInRoomCount = -1;
setInterval(() => {
  try {
    let n = 0;
    for (const chat of activeRandomChats.values()) n += chat.isAiCompanion ? 1 : 2;
    if (n !== lastInRoomCount) { lastInRoomCount = n; io.emit('in_room_count', { count: n }); }
    broadcastLiveStats();
  } catch (e) { /* non-blocking */ }
}, 4000);

// Cancel a still-searching user's random search: clears every queue/board entry and
// tells the client to drop back to idle (the client listens for 'cancel_search').
async function cancelRandomSearch(socket, userId) {
  socket.data.randomSearching = false;
  if (pubClient) { try { await redisQueueRemove(pubClient, userId); } catch (e) {} }
  _fallbackQueue = _fallbackQueue.filter(u => u.userId !== userId);
  removeFromLiveWaiting(userId);
  socket.emit('cancel_search', userId);
}

// Arm the AI-companion fallback. While an admin is actively watching the live
// board we HOLD the user (no bot) so they stay available to intercept; the check
// re-runs every 2s. If the admin never intercepts within 30s the search is cancelled
// (user returns to idle). If the admin leaves the board before that, a bot is assigned.
const LIVE_HOLD_MAX_MS = 30000;
function scheduleCompanionFallback(socket, ctx) {
  const startedAt = Date.now();
  const tryFallback = () => {
    if (!socket.connected || !socket.data.randomSearching) { removeFromLiveWaiting(ctx.userId); return; }
    if (isLiveAdminWatching()) {
      if (Date.now() - startedAt >= LIVE_HOLD_MAX_MS) { cancelRandomSearch(socket, ctx.userId); return; }
      setTimeout(tryFallback, 2000);
      return;
    }
    assignAiCompanion(socket, ctx);
  };
  setTimeout(tryFallback, AI_COMPANION_FALLBACK_DELAY_MS);
}

// Helper: determine which ZSET buckets to search for a given user
function getMatchBuckets(myGender, wantGender) {
  // A waiting user in bucket rq:<theirGender>_<theirWant> is compatible with me only if THEY
  // would accept me — i.e. their want is 'any' or exactly my gender. Self-collision is handled
  // later in redisQueueFindMatch (which parks and skips my own id), so we must NOT filter out
  // same-gender buckets here. The old `.filter(!startsWith(rq:<myGender>_))` removed
  // rq:<myGender>_any and rq:<myGender>_<myGender>, so two same-gender "Any" users (the common
  // case, since most accounts default to gender 'male') never looked in each other's bucket and
  // always fell back to an AI companion.
  if (wantGender === 'any') {
    // I accept anyone → everyone who accepts my gender: any-wanters + people who specifically want me.
    return [`rq:male_any`, `rq:female_any`, `rq:male_${myGender}`, `rq:female_${myGender}`];
  }
  // I want a specific gender → only that gender, and only those who accept me (want any or want me).
  return [`rq:${wantGender}_any`, `rq:${wantGender}_${myGender}`];
}

// Helper: which ZSET bucket does this user sit in while waiting?
function getMyBucket(myGender, wantGender) {
  return `rq:${myGender}_${wantGender}`; // e.g. rq:male_female
}

// Helper: add user to their waiting bucket + store metadata
async function redisQueueAdd(redis, userId, socketId, myGender, wantGender, country, countryCode) {
  const bucket = getMyBucket(myGender, wantGender);
  const score = Date.now();
  const metaKey = `rq_meta:${userId}`;
  await Promise.all([
    redis.zadd(bucket, score, userId),
    redis.hset(metaKey, 'socketId', socketId, 'gender', myGender, 'want', wantGender, 'country', country, 'countryCode', countryCode, 'bucket', bucket),
    redis.expire(metaKey, 300) // 5 min TTL so stale entries auto-clean
  ]);
}

// Helper: remove user from their waiting bucket + delete metadata
async function redisQueueRemove(redis, userId) {
  const metaKey = `rq_meta:${userId}`;
  const meta = await redis.hgetall(metaKey);
  if (meta && meta.bucket) {
    await Promise.all([
      redis.zrem(meta.bucket, userId),
      redis.del(metaKey)
    ]);
  }
}

// Helper: pop first compatible waiting user from Redis (O(log N))
// Returns meta object or null if no match found
async function redisQueueFindMatch(redis, myUserId, myGender, wantGender, io) {
  const buckets = getMatchBuckets(myGender, wantGender);
  let parkedSelf = null; // { bucket, score } if we popped ourselves while scanning
  for (const bucket of buckets) {
    // Pop candidates from this bucket until we find a real match or it empties. The guard
    // bounds work on a heavily-contended bucket.
    for (let guard = 0; guard < 10; guard++) {
      const result = await redis.zpopmin(bucket, 1);
      if (!result || result.length < 2) break; // bucket now empty
      const candidateId = result[0];
      const candidateScore = result[1];
      if (candidateId === myUserId) {
        // Popped ourselves: park (remember original score) and keep scanning this bucket for
        // a real partner instead of abandoning it (the old code skipped the whole bucket here).
        parkedSelf = { bucket, score: candidateScore };
        continue;
      }
      const metaKey = `rq_meta:${candidateId}`;
      const meta = await redis.hgetall(metaKey);
      if (!meta || !meta.socketId) { await redis.del(metaKey); continue; } // stale entry, try next
      const candidateSocket = io.sockets.sockets.get(meta.socketId);
      if (!candidateSocket || !candidateSocket.connected) { await redis.del(metaKey); continue; } // socket gone, try next
      // Atomically claim the candidate: if a concurrent matcher already took them, del returns 0.
      const claimed = await redis.del(metaKey);
      if (!claimed) continue;
      // Cancel the claimed candidate's pending AI-companion fallback so they don't also get a bot.
      candidateSocket.data.randomSearching = false;
      return { userId: candidateId, ...meta };
    }
  }
  // No partner found — restore ourselves to the exact position we were popped from so we keep
  // waiting (the caller's AI-companion fallback timer relies on our meta still being present).
  if (parkedSelf) await redis.zadd(parkedSelf.bucket, parkedSelf.score, myUserId);
  return null; // No compatible user found
}

// In-memory fallback queue (used only when Redis is unavailable)
let _fallbackQueue = []; // [{ userId, socketId, genderFilter, userGender, country, countryCode }]

// Compatibility shim so old references like .length still work on fallback
const randomChatQueue = new Proxy(_fallbackQueue, {
  get(target, prop) { return target[prop]; }
});

// Mark a batch of messages as delivered (two grey ticks) and tell their senders.
// Called when the receiver's device actually got them: while online at send time,
// or on their next socket connection for everything that queued up while offline.
async function markDeliveredAndNotify(senderId, receiverId, now) {
  try {
    const updated = await Message.updateMany(
      { sender: senderId, receiver: receiverId, isDelivered: false },
      { $set: { isDelivered: true, deliveredAt: now } }
    );
    if (!updated || !updated.modified) return;
    // Notify the sender's device(s) so the tick count updates live
    for (const sid of Array.from(onlineUsers.entries())) {
      if (sid[0] === String(senderId)) io.to(sid[1]).emit('messages_delivered', { senderId: receiverId });
    }
    // Also notify the receiver's own device(s) so a re-opened chat reflects delivery
    for (const sid of Array.from(onlineUsers.entries())) {
      if (sid[0] === String(receiverId)) io.to(sid[1]).emit('messages_delivered', { senderId: receiverId });
    }
  } catch (e) {
    console.error('markDeliveredAndNotify error:', e.message);
  }
}

io.on('connection', (socket) => {
  console.log('Socket connected:', socket.id);

  // Register user online
  socket.on('register', async (userId) => {
    // Only an authenticated socket may claim presence. This stops an untrusted
    // client from mapping itself as (or shadowing) another user's userId.
    if (!socket.data.authenticated || !socket.data.userId) {
      return;
    }
    const effectiveUserId = socket.data.userId;
    onlineUsers.set(effectiveUserId, socket.id);
    activeSessions.set(socket.id, { userId: effectiveUserId, startTime: Date.now(), messagesSent: 0, matchesMade: 0 });
    console.log(`User ${effectiveUserId} registered with socket ${socket.id}`);
    io.emit('online_users', Array.from(onlineUsers.keys()));
    // Immediately sync the Home "users in rooms" pill for this fresh socket so it
    // doesn't sit on the fake number until the next interval tick fires.
    if (lastInRoomCount >= 0) io.to(socket.id).emit('in_room_count', { count: lastInRoomCount });

    // Coming online counts as receiving everything that arrived while offline:
    // flip those one-tick messages to two ticks for their senders.
    try {
      // Both reads are independent — fetch them in parallel to shave one round-trip
      // off every connect (matters most on the mobile resume path).
      const [meDoc, pending] = await Promise.all([
        User.findById(effectiveUserId).select('following').lean(),
        Message.distinct('sender', {
          receiver: effectiveUserId,
          isDelivered: false,
          isDeletedForEveryone: { $ne: true },
          deletedBy: { $ne: effectiveUserId },
        }),
      ]);
      // Cap the work per connection and include followed users so a legacy backlog
      // (messages stored before delivery receipts existed) cannot slow down login.
      const followSet = new Set((meDoc?.following || []).map(id => String(id)));
      const targets = pending
        .map(id => String(id))
        .filter(id => id === effectiveUserId || followSet.has(id))
        .slice(0, 50);
      const now = new Date();
      // Fire the (independent, capped) sender flushes in parallel instead of one-by-one.
      // Each markDeliveredAndNotify already swallows its own errors, so a slow or failed
      // sender can't stall the rest — this keeps the register ack fast on flappy mobile
      // reconnects (the "chats load slow right after opening the app" complaint).
      await Promise.all(targets.map(senderId => markDeliveredAndNotify(senderId, effectiveUserId, now)));
    } catch (e) {
      console.error('Delivery flush on connect failed:', e.message);
    }
    
    // Send globe status on connect
    try {
      if (cachedGlobeStatus) {
        socket.emit('globe_status_update', globeWithRemaining());
      }
    } catch (e) {}
  });

  // Story Comments Rooms
  socket.on('join_story_room', (storyId) => {
    socket.join(`story_${storyId}`);
  });

  // Client reports tab/app visibility (called on connect + every visibilitychange,
  // plus Capacitor pause/resume/appStateChange on native).
  socket.on('user_visibility', (data) => {
    const uid = String(socket.data.userId || '');
    if (!uid) return;
    if (data && data.hidden) { hiddenUsers.add(uid); } else { hiddenUsers.delete(uid); lastVisibleAt.set(uid, Date.now()); }
  });
  
  socket.on('leave_story_room', (storyId) => {
    socket.leave(`story_${storyId}`);
  });

  // Handle incoming private message
  socket.on('send_message', async ({ tempId, senderId, receiverId, messageText, replyTo, messageType = 'text', fileUrl = null, isViewOnce = false }) => {
    try {
      // Prevent impersonation: for an authenticated socket the sender identity is
      // taken from the verified token, never from the (client-controlled) payload.
      if (socket.data.authenticated && socket.data.userId) {
        senderId = socket.data.userId;
      }
      if (activeSessions.has(socket.id)) {
        activeSessions.get(socket.id).messagesSent += 1;
      }

      // ONE lean read for both parties. This single round-trip powers the block guard AND
      // the toast/offline-push enrichment below, so a sent message costs 1 user query
      // instead of 4 (previously two block-guard + two non-lean sender/receiver lookups).
      let senderDoc = null, receiverDoc = null;
      try {
        const docs = await User.find({ _id: { $in: [senderId, receiverId] } })
          .select('_id blockedUsers username avatarUrl followers following pushSubscriptions fcmToken ownedByAdmin')
          .lean();
        senderDoc = docs.find(d => String(d._id) === String(senderId)) || null;
        receiverDoc = docs.find(d => String(d._id) === String(receiverId)) || null;
        const senderBlockedReceiver = (senderDoc?.blockedUsers || []).some(id => String(id) === String(receiverId));
        const receiverBlockedSender = (receiverDoc?.blockedUsers || []).some(id => String(id) === String(senderId));
        if (senderBlockedReceiver || receiverBlockedSender) {
          io.to(socket.id).emit('message_blocked', { tempId, reason: receiverBlockedSender ? 'blocked_by_receiver' : 'you_blocked' });
          return;
        }
      } catch (blockErr) {
        console.error('[Block guard] lookup failed:', blockErr.message);
      }
      
      // Encrypt message text before saving to DB for privacy
      const encryptedMsgText = (messageType === 'text' && messageText) ? encryptMsg(messageText) : messageText;
      let encryptedReplyTo = replyTo;
      if (replyTo && replyTo.messageText) {
        encryptedReplyTo = Object.assign({}, replyTo, { messageText: encryptMsg(replyTo.messageText) });
      }
      const message = new Message({
        sender: senderId,
        receiver: receiverId,
        message: encryptedMsgText,
        replyTo: encryptedReplyTo,
        messageType: messageType,
        fileUrl: fileUrl,
        isViewOnce: isViewOnce
      });
      await message.save();

      const receiverSocketId = onlineUsers.get(receiverId?.toString());
      const senderSocketId = onlineUsers.get(senderId?.toString());
      // Receiver connected = their device received it straight away -> delivered (two ticks).
      // Persist async (fire-and-forget): the in-memory deliveredNow flag already drives the
      // ack we send back, so we don't block the handler on this write.
      const deliveredNow = !!receiverSocketId;
      if (deliveredNow) {
        Message.updateOne(
          { _id: message._id },
          { $set: { isDelivered: true, deliveredAt: new Date() } }
        ).catch(e => console.error('delivered update failed:', e.message));
      }

      const payload = {
        _id: message._id.toString(),
        sender: senderId.toString(),
        receiver: receiverId.toString(),
        message: messageText,
        replyTo: replyTo,
        messageType: messageType,
        fileUrl: fileUrl,
        isViewOnce: isViewOnce,
        isDelivered: deliveredNow,
        isViewed: false,
        reactions: [],
        createdAt: message.createdAt
      };


      // Echo real message ID back to sender to update their UI
      io.to(socket.id).emit('message_sent', { tempId, message: payload });
      // If it landed while the receiver was online, upgrade the sender's other tabs too
      if (deliveredNow && senderSocketId && senderSocketId !== socket.id) {
        io.to(senderSocketId).emit('messages_delivered', { senderId: receiverId });
      }
      
      // Also echo to sender's OTHER devices/tabs
      if (senderSocketId && senderSocketId !== socket.id) {
        io.to(senderSocketId).emit('receive_message', payload);
      }

      // Enrich payload with sender info for the receiver's rich toast (from the merged read above).
      payload.senderUsername = senderDoc?.username || '';
      payload.senderAvatarUrl = senderDoc?.avatarUrl || '';
      // Re-emit enriched payload to the receiver's live socket.
      if (receiverSocketId) {
        io.to(receiverSocketId).emit('receive_message', payload);
      }

      // Receiver is an admin-owned bot: it has no socket of its own, so push the live
      // message to every watching admin so the open bot-chat updates without a refresh.
      if (receiverDoc && receiverDoc.ownedByAdmin) {
        io.to('admin_room').emit('receive_message', payload);
      }

      // Offline push (mutual followers only, receiver not effectively reachable).
      // Runs off the hot path as fire-and-forget so the socket handler returns
      // immediately after the emits above.
      if (senderDoc && receiverDoc && !receiverReachable(receiverId) && !receiverDoc.ownedByAdmin) {
        const rid = String(receiverId);
        const isMutual = (senderDoc.followers || []).some(id => String(id) === rid) &&
                         (senderDoc.following || []).some(id => String(id) === rid);
        const hasAnyChannel = (receiverDoc.pushSubscriptions && receiverDoc.pushSubscriptions.length > 0) || receiverDoc.fcmToken;
        if (isMutual && hasAnyChannel) {
          // Body shows the actual message text (truncated). Messages are only encrypted
          // at rest (server decrypts for delivery anyway), so this leaks nothing extra.
          sendToUserDevices(receiverDoc, {
            title: `New message from ${senderDoc.username}`,
            body: messageType === 'text'
              ? (String(messageText || '').trim().slice(0, 90) || 'You have a new message')
              : `Sent a ${messageType}`,
            url: `/?chat=${senderId}`,
            // Native service uses these for the Instagram-style look: sender's photo as
            // the large icon and their name as the notification title.
            avatar: senderDoc.avatarUrl || '',
            sender: senderDoc.username || ''
          }).catch(e => console.error('offline push failed:', e.message));
        }
      }
    } catch (error) {
      console.error(error);
    }
  });

  // Handle message deletion
  socket.on('delete_message', async ({ messageId, type, userId }) => {
    try {
      const message = await Message.findById(messageId);
      if (!message) return;

      if (type === 'everyone') {
        // Only sender can delete for everyone
        if (message.sender.toString() === userId) {
          // Preserve the original (still-encrypted) content for moderation/report
          // review before replacing the visible copy with a tombstone.
          await Message.findByIdAndUpdate(messageId, {
            $set: {
              isDeletedForEveryone: true,
              moderationSnapshot: {
                content: message.message,
                type: message.messageType,
                fileUrl: message.fileUrl || null,
                deletedAt: new Date()
              },
              message: '🚫 This message was deleted', messageType: 'text', fileUrl: null
            }
          });
          const receiverSocketId = onlineUsers.get(message.receiver?.toString());
          const senderSocketId = onlineUsers.get(message.sender?.toString());
          const payload = { messageId, type: 'everyone' };
          
          if (receiverSocketId) io.to(receiverSocketId).emit('message_deleted', payload);
          if (senderSocketId) io.to(senderSocketId).emit('message_deleted', payload);
        }
      } else if (type === 'me') {
        // Add to deletedBy array
        await Message.findByIdAndUpdate(messageId, { $addToSet: { deletedBy: userId } });
        const socketId = onlineUsers.get(userId?.toString());
        if (socketId) io.to(socketId).emit('message_deleted', { messageId, type: 'me' });
      }
    } catch (error) {
      console.error(error);
    }
  });

  // Handle message reactions (double-tap heart / long-press emoji picker).
  // Only the two participants may react; one emoji per user (reacting again with the
  // same emoji removes it, a different one replaces it). Broadcast the full reaction
  // list to both sides so every open view stays in sync in real time.
  socket.on('message_reaction', async ({ messageId, emoji, userId }) => {
    try {
      if (socket.data.authenticated && socket.data.userId) userId = socket.data.userId;
      if (!userId) return;
      const message = await Message.findById(messageId);
      if (!message) return;
      const uid = String(userId);
      if (String(message.sender) !== uid && String(message.receiver) !== uid) return;
      const clean = String(emoji || '').trim();
      const updated = (message.reactions || []).filter(r => String(r.userId) !== uid);
      if (clean) updated.push({ userId: uid, emoji: clean.slice(0, 8) });
      await Message.findByIdAndUpdate(messageId, { $set: { reactions: updated } });
      const payload = { messageId, reactions: updated.map(r => ({ userId: String(r.userId), emoji: r.emoji })) };
      const senderSocketId = onlineUsers.get(String(message.sender));
      const receiverSocketId = onlineUsers.get(String(message.receiver));
      if (senderSocketId) io.to(senderSocketId).emit('message_reaction_updated', payload);
      if (receiverSocketId && receiverSocketId !== senderSocketId) io.to(receiverSocketId).emit('message_reaction_updated', payload);
    } catch (error) {
      console.error('[message_reaction]', error);
    }
  });

  // --- Real-time Notifications ---
  socket.on('send_friend_request', ({ targetUserId }) => {
    const receiverSocketId = onlineUsers.get(targetUserId?.toString());
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('new_notification');
    }
  });

  socket.on('accept_friend_request', ({ requesterId }) => {
    const receiverSocketId = onlineUsers.get(requesterId?.toString());
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('request_accepted_alert');
    }
  });

  socket.on('reject_friend_request', ({ requesterId }) => {
    const receiverSocketId = onlineUsers.get(requesterId?.toString());
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('request_rejected_alert');
    }
  });

  // --- WebRTC Audio/Video Call Events ---
  
  // Call User (Initiate call)
  socket.on('call_user', async ({ userToCall, signalData, from, fromUsername, fromAvatar, isVideo }) => {
    const receiverSocketId = onlineUsers.get(userToCall?.toString());
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('incoming_call', {
        signal: signalData,
        from,
        fromSocketId: socket.id,
        fromUsername,
        fromAvatar,
        isVideo
      });
      return;
    }
    // Target may be an admin-owned bot (a fake account with no socket of its own). Route
    // the WebRTC signaling to the watching admin so they can answer like a real user.
    try {
      const target = await User.findById(userToCall).select('ownedByAdmin username avatarUrl').lean();
      if (target && target.ownedByAdmin) {
        const adminRoom = io.sockets.adapter.rooms.get('admin_room');
        if (adminRoom && adminRoom.size > 0) {
          io.to('admin_room').emit('admin_incoming_call', {
            signal: signalData,
            from,
            fromSocketId: socket.id,
            fromUsername,
            fromAvatar,
            isVideo,
            botId: String(userToCall),
            botUsername: target.username,
            botAvatar: target.avatarUrl
          });
          return;
        }
      }
    } catch (e) { console.error('[call_user] admin-bot routing failed:', e.message); }
    // Receiver is not online — notify caller immediately ONLY on the initial offer
    if (signalData && signalData.type === 'offer') {
      socket.emit('call_failed', { reason: 'User is offline or unavailable' });
    }
  });

  // Answer Call
  socket.on('answer_call', ({ to, toSocketId, signal }) => {
    // Prefer direct socket ID routing to handle multiple tabs/self-calling gracefully
    const callerSocketId = toSocketId || onlineUsers.get(to?.toString());
    console.log(`[answer_call] to: ${to}, callerSocketId: ${callerSocketId}`);
    if (callerSocketId) {
      io.to(callerSocketId).emit('call_accepted', signal);
    } else {
      console.log(`[answer_call] FAIL! User ${to} not found in onlineUsers`);
    }
  });

  // Decline/End Call
  socket.on('end_call', ({ to, toSocketId }) => {
    const otherSocketId = toSocketId || onlineUsers.get(to?.toString());
    if (otherSocketId) {
      io.to(otherSocketId).emit('call_ended');
    }
  });

    // Handle chat theme change
    socket.on('change_chat_theme', async ({ targetUserId, themeId, senderId }) => {
      try {
        const userId = senderId;
        if (!userId) return;
        
        // Update both users symmetrically
        await User.findByIdAndUpdate(userId, { $set: { [`chatThemes.${targetUserId}`]: themeId } });
        await User.findByIdAndUpdate(targetUserId, { $set: { [`chatThemes.${userId}`]: themeId } });
        
        const senderObj = await User.findById(userId).select('username');
        
        // Broadcast theme change
        const payload = { themeId, setterId: userId, targetUserId };
        io.to(socket.id).emit('chat_theme_changed', payload);
        const receiverSocketId = onlineUsers.get(targetUserId?.toString());
        if (receiverSocketId) {
          io.to(receiverSocketId).emit('chat_theme_changed', payload);
        }
        // Send to sender's other sockets
        const senderOtherSockets = onlineUsers.get(userId?.toString());
        if (senderOtherSockets && senderOtherSockets !== socket.id) {
           io.to(senderOtherSockets).emit('chat_theme_changed', payload);
        }

        // Generate system message
        const themeNames = { 'default': 'Default', 'whatsapp_light': 'Doodle Chat', 'romantic_love': 'Romantic Love', 'midnight_stars': 'Midnight Stars', 'cyberpunk': 'Cyberpunk Neon', 'cherry_blossom': 'Cherry Blossom', 'ocean_waves': 'Ocean Waves', 'sunset_vibes': 'Sunset Vibes', 'forest_leaves': 'Forest Leaves', 'coffee_shop': 'Coffee Shop', 'galaxy_nebula': 'Galaxy Nebula', 'minimal_dots': 'Minimalist Dots', 'retro_arcade': 'Retro Arcade', 'luxury_gold': 'Luxury Gold' };
        const tName = themeNames[themeId] || 'a new theme';
        const sysMessage = new Message({
          sender: userId,
          receiver: targetUserId,
          message: `${senderObj?.username || 'User'} changed the theme to ${tName}.`,
          messageType: 'system',
          isViewed: false
        });
        await sysMessage.save();
        
        const msgPayload = {
          _id: sysMessage._id.toString(),
          sender: userId.toString(),
          receiver: targetUserId.toString(),
          message: sysMessage.message,
          messageType: 'system',
          isViewed: false,
          createdAt: sysMessage.createdAt
        };
        
        io.to(socket.id).emit('receive_message', msgPayload);
        if (receiverSocketId) {
          io.to(receiverSocketId).emit('receive_message', msgPayload);
        }
        
      } catch (err) {
        console.error("Theme change error:", err);
      }
    });

    socket.on('admin_online', async () => {
      socket.join('admin_room');
      const bots = await User.find({ ownedByAdmin: true }).select('_id');
      bots.forEach(bot => {
        onlineUsers.set(bot._id.toString(), socket.id);
      });
    });

    // Admin opened / closed the "Live Random" page. While at least one admin is in
    // the admin_live room, unmatched users are HELD on the board (no AI bot) so the
    // admin can intercept them.
    socket.on('admin_watch_live', () => {
      socket.join('admin_live');
      // Clear any waiting pairs first so the board the admin sees holds only genuine singles.
      try { if (liveRandomWaiting.size >= 2) autoPairLiveWaiting(); } catch (e) { /* non-blocking */ }
      broadcastLiveQueue(); // send the current board immediately to the new watcher
      broadcastLiveStats(); // and the pairs / in-chat / queue row too
    });
    socket.on('admin_unwatch_live', () => { socket.leave('admin_live'); });

    socket.on('admin_intercept_random', async ({ targetUserId }) => {
      // Find target user's socket — check Redis first, then fallback queue
      let targetUserSocket = null;
      if (pubClient) {
        try {
          const meta = await pubClient.hgetall(`rq_meta:${targetUserId}`);
          if (meta && meta.socketId) {
            targetUserSocket = meta.socketId;
            await redisQueueRemove(pubClient, targetUserId);
          }
        } catch(e) {}
      }
      if (!targetUserSocket) {
        const idx = _fallbackQueue.findIndex(u => u.userId === targetUserId);
        if (idx !== -1) { targetUserSocket = _fallbackQueue[idx].socketId; _fallbackQueue.splice(idx, 1); }
      }
      if (targetUserSocket) {
        // If this admin is already inside another intercept, end it FIRST: intercepting a
        // new user must instantly disconnect the previous one (they get chat-ended normally).
        for (const [rid, c] of activeRandomChats.entries()) {
          if (c && !c.isAiCompanion && (c.user1?.socketId === socket.id || c.user2?.socketId === socket.id)) {
            const otherSockId = c.user1?.socketId === socket.id ? c.user2?.socketId : c.user1?.socketId;
            if (otherSockId) io.to(otherSockId).emit('anonymous_chat_ended');
            activeRandomChats.delete(rid);
          }
        }
        adminBusySockets.add(socket.id);
        // Take the user off the live board and stop their held AI-companion fallback so
        // the deferred timer cannot later drop a bot into this intercept chat.
        removeFromLiveWaiting(targetUserId);
        const tSock = io.sockets.sockets.get(targetUserSocket);
        if (tSock) tSock.data.randomSearching = false;
        
          const randomNames = ["Rahul", "Priya", "Aman", "Neha", "Rohan", "Sneha", "Karan", "Pooja", "Vikram", "Anjali", "Kabir", "Meera", "Aditya", "Riya", "Aryan", "Zara"];
          const randomName = randomNames[Math.floor(Math.random() * randomNames.length)];
          const randomSuffix = Math.floor(Math.random() * 900) + 100;

          // Per-user identity: reuse the persona already dedicated to this user (if any)
          // so intercepting them again never changes what an existing friend sees.
          let fakeUser = await User.findOne({ ownedByAdmin: true, dedicatedTo: targetUserId });
          if (!fakeUser) {
            fakeUser = new User({
              name: randomName,
              username: `${randomName.toLowerCase()}${randomSuffix}`,
              email: `fake_${Date.now()}_${Math.floor(Math.random() * 1000)}@twelo.com`,
              googleId: `fake_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
              uniqueId: await generateUniqueUniqueId(),
              avatarUrl: generateAvatarUrl(['male', 'female'][Math.floor(Math.random() * 2)]),
              ownedByAdmin: true,
              dedicatedTo: targetUserId
            });
            await fakeUser.save();
          }
        
        onlineUsers.set(fakeUser._id.toString(), socket.id);
        
        const roomId = `room_${Date.now()}_${Math.random().toString(36).substring(7)}`;
        activeRandomChats.set(roomId, {
          user1: { userId: targetUserId, socketId: targetUserSocket },
          user2: { userId: fakeUser._id.toString(), socketId: socket.id }
        });
        
        const targetDbUser = await User.findById(targetUserId).select('username avatarUrl country countryCode gender').lean();
        
        const factData = await getRandomCountryFact('UN');
        io.to(targetUserSocket).emit('match_found', {
          roomId,
          partnerId: fakeUser._id.toString(),
          partnerAvatar: fakeUser.avatarUrl,
          partnerCountry: factData.countryName,
          partnerCountryCode: factData.countryCode,
          partnerFact: factData.fact
        });
        
        io.to(socket.id).emit('admin_intercept_started', {
          roomId,
          targetUser: targetDbUser,
          botAccount: fakeUser
        });
      }
    }); // end admin_intercept_random

    // Admin tapped Cancel on a waiting user: stop holding them for intercept and match them
    // with a real AI-companion bot instead.
    socket.on('admin_release_to_bot', async ({ targetUserId }) => {
      try {
        if (!targetUserId) return;
        const entry = liveRandomWaiting.get(targetUserId);
        if (!entry) return;
        const userSocket = io.sockets.sockets.get(entry.socketId);
        removeFromLiveWaiting(targetUserId);
        if (pubClient) { try { await redisQueueRemove(pubClient, targetUserId); } catch (e) {} }
        _fallbackQueue = _fallbackQueue.filter(u => u.userId !== targetUserId);
        if (!userSocket || !userSocket.connected) { broadcastLiveQueue(); return; }
        assignAiCompanion(userSocket, {
          userId: targetUserId,
          userGender: entry.gender,
          userCountry: entry.country,
          userCountryCode: entry.countryCode,
          genderFilter: entry.wantGender,
        });
      } catch (e) { console.error('[admin_release_to_bot]', e.message); }
    });

    // --- Anonymous Random Chat Events (Redis-optimized) ---
    socket.on('search_random', async (payload) => {
      try {
        // Recompute effective status first so an elapsed timer unlocks instantly,
        // then block the search only if the globe is genuinely still offline.
        await evaluateGlobeStatus();
        if (!cachedGlobeStatus.isEnabled) {
          io.to(socket.id).emit('cancel_search');
          return; // Globe is offline, ignore search
        }
      } catch (e) { console.error("Globe check error", e); }

      // Handle both old string payload and new object payload from updated clients
      const userId = typeof payload === 'string' ? payload : payload.userId;
      const isBotEligible = typeof payload === 'object' ? payload.isBotEligible : false;
      let genderFilter = typeof payload === 'object' ? (payload.genderFilter || 'any') : 'any';

      let userGender = 'male';
      let userCoins = 0;
      let targetDbUser = null;
      let userCountry = 'Earth';
      let userCountryCode = 'UN';
      try {
          const u = await User.findById(userId).select('gender coins username avatarUrl country countryCode').lean();
          if(u) {
             userGender = u.gender;
             userCoins = u.coins;
             userCountry = u.country || 'Earth';
             userCountryCode = u.countryCode || 'UN';
             targetDbUser = u;
          }
      } catch (err) {}

      // Gender filter is a paid feature (2 coins per real match). Users who can't
      // afford it are NOT blocked from searching — they just search unfiltered, so
      // they still land on the admin Live board for interception instead of vanishing.
      if (genderFilter !== 'any' && userCoins < 2) {
        genderFilter = 'any';
      }

      // Mark this socket as actively searching. The AI-companion fallback below keys off this
      // socket-scoped flag (not the Redis meta) so a reconnect / stale meta can never strand a
      // user with neither a real match nor a bot.
      socket.data.randomSearching = true;

      // ── REDIS PATH (primary, O(log N)) ────────────────────────────
      if (pubClient) {
        try {
          // Ensure the user is not already waiting (idempotent)
          const existingMeta = await pubClient.hgetall(`rq_meta:${userId}`);
          if (!existingMeta || !existingMeta.socketId || existingMeta.socketId !== socket.id) {
            await redisQueueAdd(pubClient, userId, socket.id, userGender, genderFilter, userCountry, userCountryCode);
          }

          // Try to find a compatible match (Ω(1) best-case)
          const matched = await redisQueueFindMatch(pubClient, userId, userGender, genderFilter, io);

          if (matched) {
            // A real partner was found — stop our own AI-companion fallback. (The claimed
            // partner's flag is cleared inside redisQueueFindMatch.)
            socket.data.randomSearching = false;
            removeFromLiveWaiting(matched.userId); // claimed partner leaves the live board
            // Remove ourselves from the queue too
            await redisQueueRemove(pubClient, userId);

            const user1 = { userId, socketId: socket.id, genderFilter, userGender, userCountry, userCountryCode };
            const user2 = { userId: matched.userId, socketId: matched.socketId, genderFilter: matched.want, userGender: matched.gender, userCountry: matched.country, userCountryCode: matched.countryCode };

            // Deduct coins if filters were used (non-blocking)
            Promise.all([
              user1.genderFilter !== 'any' ? User.findById(user1.userId).then(async dbU => { if (dbU && dbU.coins >= 2) { dbU.coins -= 2; await dbU.save(); io.to(user1.socketId).emit('coins_deducted', { amount: 2, balance: dbU.coins }); } }) : Promise.resolve(),
              user2.genderFilter !== 'any' ? User.findById(user2.userId).then(async dbU => { if (dbU && dbU.coins >= 2) { dbU.coins -= 2; await dbU.save(); io.to(user2.socketId).emit('coins_deducted', { amount: 2, balance: dbU.coins }); } }) : Promise.resolve()
            ]).catch(e => console.error('Coin deduction error', e));

            const roomId = `random_${Date.now()}_${Math.random().toString(36).substring(2,8)}`;
            activeRandomChats.set(roomId, { user1, user2 });
            if (activeSessions.has(user1.socketId)) activeSessions.get(user1.socketId).matchesMade += 1;
            if (activeSessions.has(user2.socketId)) activeSessions.get(user2.socketId).matchesMade += 1;

            try {
              const [u1Record, u2Record] = await Promise.all([User.findById(user1.userId).select('country countryCode').lean(), User.findById(user2.userId).select('country countryCode').lean()]);
              const [metaU2, metaU1] = await Promise.all([buildPartnerCountryMeta(u2Record), buildPartnerCountryMeta(u1Record)]);
              io.to(user1.socketId).emit('match_found', { roomId, partnerId: user2.userId, partnerAvatar: null, ...metaU2 });
              io.to(user2.socketId).emit('match_found', { roomId, partnerId: user1.userId, partnerAvatar: null, ...metaU1 });
            } catch (err) { console.error('Error emitting match_found', err); }
            return;
          }

          // No real user found — put them on the admin live board (no popup) and arm the
          // AI-companion fallback (held while an admin is watching so they can intercept).
          if (targetDbUser) {
            addToLiveWaiting({ userId, socketId: socket.id, username: targetDbUser.username, avatarUrl: targetDbUser.avatarUrl, country: userCountry, countryCode: userCountryCode, gender: userGender, wantGender: genderFilter });
          }
          scheduleCompanionFallback(socket, { userId, userGender, userCountry, userCountryCode, genderFilter });
          return;
        } catch (redisErr) {
          console.error('[MATCH] Redis error, falling back to in-memory queue:', redisErr.message);
        }
      }

      // ── IN-MEMORY FALLBACK (when Redis unavailable) ────────────────
      if (!_fallbackQueue.some(u => u.userId === userId)) {
        _fallbackQueue.push({ userId, socketId: socket.id, genderFilter, userGender, userCountry, userCountryCode });
      }
      const myIndex = _fallbackQueue.findIndex(u => u.userId === userId);
      let matchedIndex = -1;
      for (let i = 0; i < _fallbackQueue.length; i++) {
        if (i === myIndex) continue;
        const p = _fallbackQueue[i];
        if ((genderFilter === 'any' || genderFilter === p.userGender) && (p.genderFilter === 'any' || p.genderFilter === userGender)) { matchedIndex = i; break; }
      }
      if (matchedIndex !== -1) {
        const u2 = _fallbackQueue[matchedIndex];
        socket.data.randomSearching = false;
        removeFromLiveWaiting(u2.userId); // claimed partner leaves the live board
        const pSock = io.sockets.sockets.get(u2.socketId); if (pSock) pSock.data.randomSearching = false;
        if (myIndex > matchedIndex) { _fallbackQueue.splice(myIndex, 1); _fallbackQueue.splice(matchedIndex, 1); } else { _fallbackQueue.splice(matchedIndex, 1); _fallbackQueue.splice(myIndex, 1); }
        const u1 = { userId, socketId: socket.id, genderFilter, userGender, userCountry, userCountryCode };
        const roomId = `random_${Date.now()}_${Math.random().toString(36).substring(2,8)}`;
        activeRandomChats.set(roomId, { user1: u1, user2: u2 });
        if (activeSessions.has(u1.socketId)) activeSessions.get(u1.socketId).matchesMade += 1;
        if (activeSessions.has(u2.socketId)) activeSessions.get(u2.socketId).matchesMade += 1;
        try {
          const [ur1, ur2] = await Promise.all([User.findById(u1.userId).select('country countryCode').lean(), User.findById(u2.userId).select('country countryCode').lean()]);
          const [metaUr2, metaUr1] = await Promise.all([buildPartnerCountryMeta(ur2), buildPartnerCountryMeta(ur1)]);
          io.to(u1.socketId).emit('match_found', { roomId, partnerId: u2.userId, partnerAvatar: null, ...metaUr2 });
          io.to(u2.socketId).emit('match_found', { roomId, partnerId: u1.userId, partnerAvatar: null, ...metaUr1 });
        } catch(err) { console.error('Error emitting match_found (fallback)', err); }
        return;
      }
      // No real match in the fallback queue either — show on the live board + arm the
      // AI-companion fallback (held while an admin is watching so they can intercept).
      if (targetDbUser) {
        addToLiveWaiting({ userId, socketId: socket.id, username: targetDbUser.username, avatarUrl: targetDbUser.avatarUrl, country: userCountry, countryCode: userCountryCode, gender: userGender, wantGender: genderFilter });
      }
      scheduleCompanionFallback(socket, { userId, userGender, userCountry, userCountryCode, genderFilter });
    });

  
  
  // --- Video Match Logic (Redis Distributed) ---
  let fallbackVideoQueue = [];
  const fallbackVideoChats = new Map();

  // Pair up waiting users from the shared Redis queue. Runs under a short lock so two
  // near-simultaneous Match taps can't grab the same partner. Returns false if the lock
  // was busy (caller should retry), true otherwise.
  async function reconcileVideoQueue() {
    if (!pubClient) return true;
    const locked = await pubClient.set('video_match_lock', '1', 'NX', 'EX', 5);
    if (!locked) return false;
    try {
      const pending = [];
      while (pending.length < 2) {
        const popped = await pubClient.lpop('video_match_queue');
        if (!popped) break;
        try {
          const parsed = JSON.parse(popped);
          const alive = await io.in(parsed.socketId).fetchSockets();
          if (alive.length === 0) { console.log(`[VIDEO MATCH] Discarding dead socket: ${parsed.socketId}`); continue; }
          if (await pubClient.get(`vid_matched:${parsed.socketId}`)) continue; // already paired this round
          pending.push(parsed);
        } catch (e) { console.error('[VIDEO MATCH] Garbage in queue:', e.message); }
      }
      if (pending.length === 2) {
        const [user1, user2] = pending;
        await pubClient.set(`vid_matched:${user1.socketId}`, '1', 'EX', 60);
        await pubClient.set(`vid_matched:${user2.socketId}`, '1', 'EX', 60);
        const roomId = `video_room_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
        await pubClient.hset('active_video_chats', roomId, JSON.stringify({ user1, user2 }));
        await pubClient.set(`vid_usr:${user1.socketId}`, roomId, 'EX', 3600);
        await pubClient.set(`vid_usr:${user2.socketId}`, roomId, 'EX', 3600);
        console.log(`[VIDEO MATCH] SUCCESS! Matching ${user1.socketId} with ${user2.socketId}`);
        io.to(user1.socketId).emit('video_match_found', { roomId, partnerId: user2.userId, initiator: true });
        io.to(user2.socketId).emit('video_match_found', { roomId, partnerId: user1.userId, initiator: false });
      } else {
        // Not enough live users — put back whoever we drained but didn't match.
        for (const p of pending) await pubClient.rpush('video_match_queue', JSON.stringify(p));
      }
      return true;
    } finally {
      await pubClient.del('video_match_lock');
    }
  }

  socket.on('start_video_match', async ({ userId }) => {
    console.log(`[VIDEO MATCH] Received start_video_match from ${userId} (Socket: ${socket.id})`);
    if (!pubClient) {
      console.log('[VIDEO MATCH] Redis pubClient is missing. Using in-memory fallback.');
      // Fallback: In-memory matching if Redis is down
      fallbackVideoQueue = fallbackVideoQueue.filter(u => u.socketId !== socket.id);
      if (fallbackVideoQueue.length > 0) {
        const user2 = fallbackVideoQueue.shift();
        if (user2.socketId === socket.id) {
          fallbackVideoQueue.push({ userId, socketId: socket.id });
          return;
        }
        const roomId = `video_room_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
        const user1 = { userId, socketId: socket.id };
        fallbackVideoChats.set(roomId, { user1, user2 });
        io.to(user1.socketId).emit('video_match_found', { roomId, partnerId: user2.userId, initiator: true });
        io.to(user2.socketId).emit('video_match_found', { roomId, partnerId: user1.userId, initiator: false });
      } else {
        fallbackVideoQueue.push({ userId, socketId: socket.id });
        setTimeout(() => {
          const idx = fallbackVideoQueue.findIndex(u => u.socketId === socket.id);
          if (idx !== -1) io.to(socket.id).emit('video_match_failed');
        }, 3000);
      }
      return;
    }
    
    try {
      // Join the queue FIRST, then reconcile. (The old code tried to pop a partner
      // BEFORE enqueuing, so two users who tapped Match together both saw an empty
      // queue, both enqueued, and neither paired -> both timed out after 15s.)
      const self = JSON.stringify({ userId, socketId: socket.id });
      await pubClient.lrem('video_match_queue', 0, self);
      await pubClient.del(`vid_matched:${socket.id}`); // clear stale flag from a previous search
      await pubClient.rpush('video_match_queue', self);
      console.log(`[VIDEO MATCH] ${socket.id} joined queue, reconciling...`);

      const paired = await reconcileVideoQueue();
      if (paired === false) setTimeout(() => { reconcileVideoQueue().catch(() => {}); }, 250);

      // UI timeout fallback: if after 15s we are STILL sitting in the queue, we never matched.
      setTimeout(async () => {
        try {
          const removed = await pubClient.lrem('video_match_queue', 0, self);
          if (removed > 0) {
            console.log(`[VIDEO MATCH] 15-second timeout hit for ${socket.id}. Match failed.`);
            io.to(socket.id).emit('video_match_failed');
          }
        } catch (e) { console.error('[VIDEO MATCH] Error in timeout cleanup:', e.message); }
      }, 15000);
    } catch (err) {
      console.error('[VIDEO MATCH] Redis error during match:', err.message);
      // Fallback in case Redis fails
      io.to(socket.id).emit('video_match_failed');
    }
  });

  socket.on('cancel_video_match', async ({ userId } = {}) => {
    try {
      if (pubClient) {
        await pubClient.lrem('video_match_queue', 0, JSON.stringify({ userId, socketId: socket.id }));
      } else {
        fallbackVideoQueue = fallbackVideoQueue.filter(u => u.socketId !== socket.id);
      }
    } catch (err) {
      console.error('[VIDEO MATCH] Redis error during cancel:', err.message);
    }
  });

  socket.on('video_webrtc_signal', async ({ roomId, signalData }) => {
    if (!pubClient) {
      const chat = fallbackVideoChats.get(roomId);
      if (chat) {
        const receiverSocketId = (chat.user1.socketId === socket.id) ? chat.user2.socketId : chat.user1.socketId;
        io.to(receiverSocketId).emit('video_webrtc_signal', { signalData });
      }
      return;
    }
    try {
      const chatStr = await pubClient.hget('active_video_chats', roomId);
      if (!chatStr) return;
      const chat = JSON.parse(chatStr);
      
      const receiverSocketId = (chat.user1.socketId === socket.id) ? chat.user2.socketId : chat.user1.socketId;
      io.to(receiverSocketId).emit('video_webrtc_signal', { signalData });
    } catch (err) {
      console.error('[VIDEO MATCH] Redis error during signal:', err.message);
    }
  });

  socket.on('video_skip', async ({ roomId }) => {
    if (!pubClient) {
      const chat = fallbackVideoChats.get(roomId);
      if (chat) {
        const receiverSocketId = (chat.user1.socketId === socket.id) ? chat.user2.socketId : chat.user1.socketId;
        io.to(receiverSocketId).emit('video_partner_skipped');
        fallbackVideoChats.delete(roomId);
      }
      return;
    }
    try {
      const chatStr = await pubClient.hget('active_video_chats', roomId);
      if (!chatStr) return;
      
      const chat = JSON.parse(chatStr);
      const receiverSocketId = (chat.user1.socketId === socket.id) ? chat.user2.socketId : chat.user1.socketId;
      
      io.to(receiverSocketId).emit('video_partner_skipped');
      
      await pubClient.hdel('active_video_chats', roomId);
      await pubClient.del(`vid_usr:${chat.user1.socketId}`);
      await pubClient.del(`vid_usr:${chat.user2.socketId}`);
    } catch (err) {
      console.error('[VIDEO MATCH] Redis error during skip:', err.message);
    }
  });
  // --- End Video Match Logic ---


  socket.on('cancel_search', async (userId) => {
    socket.data.randomSearching = false;
    if (pubClient) {
      try { await redisQueueRemove(pubClient, userId); } catch(e) {}
    }
    _fallbackQueue = _fallbackQueue.filter(u => u.userId !== userId);
    removeFromLiveWaiting(userId); // user stopped searching → leave the live board
  });

  socket.on('send_anonymous_message', ({ roomId, messageText }) => {
    const chat = activeRandomChats.get(roomId);
    if (!chat) return;

    if (chat.isAiCompanion) {
      (async () => {
        const { reply, followUp, action } = await generateAiCompanionReply(chat, messageText, roomId);
        if (!activeRandomChats.has(roomId)) return;

        if (action === 'disconnect_immediately') {
          // Calculate read delay (roughly 150ms per 5 characters, min 1000ms, max 4000ms)
          const readDelay = Math.max(1000, Math.min(4000, ((messageText || '').length / 5) * 150));
          setTimeout(() => {
            if (!activeRandomChats.has(roomId)) return;
            activeRandomChats.delete(roomId);
            io.to(socket.id).emit('anonymous_chat_ended');
          }, readDelay + 2000);
          return;
        }

        const sendDelay = (text) => Math.max(1000, Math.min(6000, (text.length / 5) * 200));
        
        const executeAction = () => {
          if (action === 'disconnect') {
            setTimeout(() => {
               activeRandomChats.delete(roomId);
               io.to(socket.id).emit('anonymous_chat_ended');
            }, 2000);
          }
        };

        const typeAndSend = (text, callback) => {
          if (!text) {
            callback();
            return;
          }
          const typingDelay = sendDelay(text);
          setTimeout(() => {
            io.to(socket.id).emit('receive_anonymous_typing', { isTyping: true });
            setTimeout(() => {
              io.to(socket.id).emit('receive_anonymous_typing', { isTyping: false });
              if (!activeRandomChats.has(roomId)) return;
              
              io.to(socket.id).emit('receive_anonymous_message', {
                _id: `ai-companion-${Date.now()}-${Math.random().toString(36).substr(2,9)}`,
                message: text,
                senderSocket: 'ai-companion',
                createdAt: new Date().toISOString()
              });
              
              callback();
            }, typingDelay);
          }, 650);
        };

        // Calculate read delay (roughly 150ms per 5 characters, min 1000ms, max 4000ms)
        const readDelay = Math.max(1000, Math.min(4000, ((messageText || '').length / 5) * 150));

        setTimeout(() => {
          // First send the reply
          typeAndSend(reply, () => {
            // Then send the follow-up, if any
            if (followUp) {
              typeAndSend(followUp, executeAction);
            } else {
              executeAction();
            }
          });
        }, readDelay);

      })();
      return;
    }

    const senderSocketId = socket.id;
    const receiverSocketId = chat.user1.socketId === socket.id ? chat.user2.socketId : chat.user1.socketId;
    
    if (activeSessions.has(socket.id)) {
       activeSessions.get(socket.id).messagesSent += 1;
    }
    
    io.to(receiverSocketId).emit('receive_anonymous_message', { 
      _id: `anon-${Date.now()}`,
      message: messageText, 
      senderSocket: senderSocketId,
      createdAt: new Date().toISOString()
    });
  });

  socket.on('send_anonymous_typing', ({ roomId, isTyping }) => {
    const chat = activeRandomChats.get(roomId);
    if (!chat) return;
    
    if (chat.isAiCompanion) {
      return;
    }

    const receiverSocketId = chat.user1.socketId === socket.id ? chat.user2.socketId : chat.user1.socketId;
    io.to(receiverSocketId).emit('receive_anonymous_typing', { isTyping });
  });

  socket.on('leave_anonymous_chat', ({ roomId }) => {
    const chat = activeRandomChats.get(roomId);
    if (chat) {
      if (chat.isAiCompanion) {
         // Mark session as ended in DB (keep data for analytics, don't delete)
         AiBotSession.findOneAndUpdate(
           { sessionId: roomId },
           { isActive: false, endedAt: new Date() }
         ).catch(e => console.error('AiBotSession end error:', e));
         activeRandomChats.delete(roomId);
         return;
      }
      
      if (chat.user1.socketId) adminBusySockets.delete(chat.user1.socketId);
      if (chat.user2.socketId) adminBusySockets.delete(chat.user2.socketId);
      adminBusySockets.delete(socket.id);

      const receiverSocketId = chat.user1.socketId === socket.id ? chat.user2.socketId : chat.user1.socketId;
      io.to(receiverSocketId).emit('anonymous_chat_ended');
      activeRandomChats.delete(roomId);
    }
  });

  // Handle user disconnect
  socket.on('mark_viewed', async ({ messageId, receiverId, senderId }) => {
    try {
      const now = new Date();
      const msg = await Message.findById(messageId);
      if (!msg) return;

      msg.isViewed = true;
      msg.viewedAt = now;
      // Seeing it implies the device had it - keep the delivery receipt consistent.
      if (!msg.isDelivered) { msg.isDelivered = true; msg.deliveredAt = now; }
      await msg.save();

      if (!msg.isViewOnce) {
        // Mark all older regular messages from the same sender as viewed
        await Message.updateMany(
          { sender: senderId, receiver: receiverId, createdAt: { $lte: msg.createdAt }, isViewed: false, isViewOnce: { $ne: true } },
          { $set: { isViewed: true, viewedAt: now, isDelivered: true, deliveredAt: now } }
        );
        // Emit messages_marked_read to update the entire chat state
        const senderSocketId = onlineUsers.get(senderId?.toString());
        if (senderSocketId) {
          io.to(senderSocketId).emit('messages_marked_read', { readerId: receiverId, viewedAt: now });
        }
        const receiverSocketId = onlineUsers.get(receiverId?.toString());
        if (receiverSocketId) {
          io.to(receiverSocketId).emit('messages_marked_read', { readerId: receiverId, viewedAt: now });
        }
      } else {
        // For view-once, just update this specific message
        const senderSocketId = onlineUsers.get(senderId?.toString());
        if (senderSocketId) {
          io.to(senderSocketId).emit('message_viewed', { messageId, receiverId, viewedAt: now });
        }
        const receiverSocketId = onlineUsers.get(receiverId?.toString());
        if (receiverSocketId) {
          io.to(receiverSocketId).emit('message_viewed', { messageId, receiverId, viewedAt: now });
        }
      }
    } catch (error) {
      console.error('Error marking viewed:', error);
    }
  });

  socket.on('mark_all_read', async ({ senderId, receiverId }) => {
    try {
      const now = new Date();
      await Message.updateMany(
        { sender: senderId, receiver: receiverId, isViewed: false, isViewOnce: { $ne: true } },
        { $set: { isViewed: true, viewedAt: now, isDelivered: true, deliveredAt: now } }
      );
      // Notify the ORIGINAL SENDER that their messages were read (seen status)
      const senderSocketId = onlineUsers.get(senderId?.toString());
      if (senderSocketId) {
        io.to(senderSocketId).emit('messages_marked_read', { readerId: receiverId, viewedAt: now });
      }
      // Also notify the RECEIVER's own socket so their chat list updates instantly
      const receiverSocketId = onlineUsers.get(receiverId?.toString());
      if (receiverSocketId) {
        io.to(receiverSocketId).emit('messages_marked_read', { readerId: receiverId, viewedAt: now });
      }
    } catch (error) {
      console.error('Error marking all read:', error);
    }
  });

  socket.on('typing_status', ({ senderId, receiverId, isTyping }) => {
    const receiverSocketId = onlineUsers.get(receiverId?.toString());
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('typing_status_received', { senderId, isTyping });
    }
  });

  socket.on('disconnect', () => {
    adminBusySockets.delete(socket.id);
    // Visibility flag must die with the socket, or a reconnected visible tab would
    // keep getting duplicate pushes.
    for (const [uid, sid] of onlineUsers.entries()) {
      if (sid === socket.id) { hiddenUsers.delete(uid); lastVisibleAt.delete(uid); break; }
    }
    // Remove from in-memory fallback queue
    _fallbackQueue = _fallbackQueue.filter(u => u.socketId !== socket.id);
    // Remove from the admin live board if this was a waiting user
    for (const [uid, u] of liveRandomWaiting.entries()) {
      if (u.socketId === socket.id) liveRandomWaiting.delete(uid);
    }
    broadcastLiveQueue();
    // Redis: find user by socketId via onlineUsers map and remove from queue
    if (pubClient) {
      try {
        for (const [uid, sid] of onlineUsers.entries()) {
          if (sid === socket.id) {
            redisQueueRemove(pubClient, uid).catch(() => {});
            break;
          }
        }
      } catch(e) {}
    }
    
    // Cleanup active video chats
    if (pubClient) {
      pubClient.get(`vid_usr:${socket.id}`).then(async (roomId) => {
        if (roomId) {
          const chatStr = await pubClient.hget('active_video_chats', roomId);
          if (chatStr) {
            const chat = JSON.parse(chatStr);
            const receiverSocketId = (chat.user1.socketId === socket.id) ? chat.user2.socketId : chat.user1.socketId;
            io.to(receiverSocketId).emit('video_partner_skipped');
            await pubClient.hdel('active_video_chats', roomId);
            await pubClient.del(`vid_usr:${chat.user1.socketId}`);
            await pubClient.del(`vid_usr:${chat.user2.socketId}`);
          }
        }
      }).catch(e => console.error('[VIDEO MATCH] Error cleaning up disconnected user:', e.message));
    }

    for (const [roomId, chat] of activeRandomChats.entries()) {
      if (chat.user1.socketId === socket.id || chat.user2.socketId === socket.id) {
        const receiverSocketId = chat.user1.socketId === socket.id ? chat.user2.socketId : chat.user1.socketId;
        io.to(receiverSocketId).emit('anonymous_chat_ended');
        activeRandomChats.delete(roomId);
      }
    }

    for (let [userId, mappedSocketId] of onlineUsers.entries()) {
      if (mappedSocketId === socket.id) {
        onlineUsers.delete(userId);
        User.findByIdAndUpdate(userId, { lastActive: new Date() }).catch(e => console.error(e));
        console.log(`User ${userId} disconnected`);
      }
    }
    
    // Save session independently of whether the socket was still the "active" one in onlineUsers
    if (activeSessions.has(socket.id)) {
      const session = activeSessions.get(socket.id);
      const endTime = Date.now();
      const durationMs = endTime - session.startTime;
      
      if (durationMs > 1000) { // Only save if more than 1 second
        new UserSession({
           user: session.userId,
           startTime: new Date(session.startTime),
           endTime: new Date(endTime),
           durationMs,
           messagesSent: session.messagesSent,
           matchesMade: session.matchesMade
        }).save().catch(e => console.error("Error saving session", e));
      }
      activeSessions.delete(socket.id);
    }
    io.emit('online_users', Array.from(onlineUsers.keys()));
  });
});

// Optimizations (compression, keepAlive, health API) are applied once right after
// the HTTP server is created above.

const PORT = process.env.PORT || 5000;
registerRoomsHub(io, typeof app !== 'undefined' ? app : undefined);
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

setTimeout(async () => {
  try {
    const bots = await User.find({ ownedByAdmin: true }).select('_id');
    const botIds = bots.map(b => b._id);
    if (botIds.length > 0) {
      await User.updateMany({}, { $pull: { followers: { $in: botIds }, following: { $in: botIds }, friendRequests: { $in: botIds } } });
      await User.deleteMany({ ownedByAdmin: true });
      console.log('Cleaned up bots');
    }
  } catch(e) {}
}, 5000);

// One-time repair: admin bot personas used to get a random uniqueId with no
// collision check. If a bot shares a real user's display ID, the shared ID is
// ambiguous in search; give the bot a fresh unique one (real accounts keep
// theirs). Runs once per boot, a few seconds after startup.
let botIdCollisionRepaired = false;
setTimeout(async () => {
  if (botIdCollisionRepaired) return;
  try {
    const dupes = await User.aggregate([
      { $group: { _id: '$uniqueId', count: { $sum: 1 }, ids: { $push: '$_id' }, botFlag: { $push: '$ownedByAdmin' } } },
      { $match: { count: { $gt: 1 }, _id: { $ne: null } } }
    ]);
    for (const d of dupes) {
      for (let i = 0; i < d.ids.length; i++) {
        // Re-id only the bot members of the collision group.
        if (!d.botFlag[i]) continue;
        const fresh = await generateUniqueUniqueId();
        await User.updateOne({ _id: d.ids[i] }, { uniqueId: fresh });
        console.log(`Repaired colliding bot uniqueId -> ${fresh}`);
      }
    }
    botIdCollisionRepaired = true;
  } catch (e) {
    console.error('Bot uniqueId repair failed:', e.message);
  }
}, 8000);









