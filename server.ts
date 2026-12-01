import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

const TASK_UPLOAD_DIR = path.resolve(__dirname, 'uploads', 'task-attachments');
const MAX_TASK_UPLOAD_BYTES = 5 * 1024 * 1024;
const BOOTSTRAP_ADMIN_EMAILS = ['surreyoaklandscapes@gmail.com', 'abdul.cute33@gmail.com'];
const ALLOWED_TASK_EXTENSIONS: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.csv': 'text/csv',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'application/octet-stream',
  '.fig': 'application/octet-stream',
  '.psd': 'application/octet-stream',
  '.ai': 'application/postscript',
  '.zip': 'application/zip',
};
const UUID_V4_REGEX = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function resolveConfinedUploadPath(fileName: string): string {
  const safeBase = path.basename(fileName);
  const resolved = path.resolve(TASK_UPLOAD_DIR, safeBase);
  if (!resolved.startsWith(TASK_UPLOAD_DIR + path.sep)) {
    throw new Error('Invalid storage path');
  }
  return resolved;
}

function sanitizeDownloadFilename(name: string): string {
  return path.basename(name).replace(/[\r\n"\\/]+/g, '_').slice(0, 180) || 'attachment';
}

app.post(
  '/api/task-files/upload',
  express.json({ limit: '8mb' }),
  requireFirebaseAuth,
  (req: AuthedRequest, res) => {
    try {
      const { fileName, dataBase64 } = (req.body || {}) as {
        fileName?: unknown;
        mimeType?: unknown;
        dataBase64?: unknown;
      };

      if (typeof fileName !== 'string' || !fileName.trim()) {
        return res.status(400).json({ error: 'A valid file name is required.' });
      }
      if (typeof dataBase64 !== 'string' || !dataBase64.trim()) {
        return res.status(400).json({ error: 'File content is required.' });
      }

      const cleanOriginalName = sanitizeDownloadFilename(fileName.trim());
      const ext = path.extname(cleanOriginalName).toLowerCase();
      const safeMime = ALLOWED_TASK_EXTENSIONS[ext];
      if (!safeMime) {
        return res.status(400).json({ error: `Unsupported file extension: ${ext || 'none'}` });
      }

      const buffer = Buffer.from(dataBase64, 'base64');
      if (buffer.length === 0) {
        return res.status(400).json({ error: 'Uploaded file is empty.' });
      }
      if (buffer.length > MAX_TASK_UPLOAD_BYTES) {
        return res.status(413).json({ error: 'File exceeds the 5 MB attachment limit.' });
      }

      fs.mkdirSync(TASK_UPLOAD_DIR, { recursive: true });
      const fileId = crypto.randomUUID();
      const storedName = `${fileId}${ext}`;
      const filePath = resolveConfinedUploadPath(storedName);
      const metaPath = resolveConfinedUploadPath(`${fileId}.meta.json`);
      const uploadedAt = new Date().toISOString();

      fs.writeFileSync(filePath, buffer);
      fs.writeFileSync(
        metaPath,
        JSON.stringify({
          fileId,
          storedName,
          originalName: cleanOriginalName,
          mimeType: safeMime,
          sizeBytes: buffer.length,
          uploadedByUid: req.authUser?.uid || '',
          uploadedByEmail: req.authUser?.email || '',
          uploadedAt,
        }),
        'utf8'
      );

      return res.status(201).json({
        fileId,
        name: cleanOriginalName,
        mimeType: safeMime,
        sizeBytes: buffer.length,
        uploadedAt,
      });
    } catch (err) {
      console.error('Task file upload error:', err);
      return res.status(500).json({ error: 'Could not store uploaded task attachment.' });
    }
  }
);

app.use(express.json({ limit: '2mb' }));

// Cached Google x509 certs for Firebase ID token verification
let certCache: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getGoogleCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && certCache.expiresAt > now) {
    return certCache.certs;
  }
  const resp = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
  if (!resp.ok) {
    throw new Error('Failed to fetch Firebase public verification certificates.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600_000;
  const certs = (await resp.json()) as Record<string, string>;
  certCache = { certs, expiresAt: now + ttlMs };
  return certs;
}

function base64UrlDecode(str: string): Buffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return Buffer.from(padded, 'base64');
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseUser> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed bearer token');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as { alg?: string; kid?: string };
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    email?: string;
    email_verified?: boolean;
    exp?: number;
    iat?: number;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Invalid token algorithm or key ID');
  }

  const certs = await getGoogleCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('Signing certificate not found for token');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  const signatureValid = verifier.verify(cert, base64UrlDecode(sigB64));
  if (!signatureValid) {
    throw new Error('Invalid token signature');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${firebaseConfig.projectId}`;
  if (payload.aud !== firebaseConfig.projectId || payload.iss !== expectedIssuer) {
    throw new Error('Token audience or issuer mismatch');
  }
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Token expired');
  }
  if (!payload.sub) {
    throw new Error('Missing subject UID');
  }

  return {
    uid: payload.sub,
    email: payload.email || '',
    emailVerified: Boolean(payload.email_verified),
  };
}

interface AuthedRequest extends express.Request {
  authUser?: VerifiedFirebaseUser;
}

async function requireFirebaseAuth(req: AuthedRequest, res: express.Response, next: express.NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Sign in to run AI and operational queries.' });
  }
  try {
    const token = authHeader.slice('Bearer '.length).trim();
    const verified = await verifyFirebaseIdToken(token);
    if (!verified.emailVerified) {
      return res.status(403).json({ error: 'Verified email required.' });
    }
    req.authUser = verified;
    return next();
  } catch (err) {
    console.error('Auth verification failed:', err);
    return res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

function getGeminiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const AGENT_SYSTEM_GUIDELINES: Record<string, string> = {
  'Product Research Agent':
    'Analyse UK wellness product opportunities, search demand, margins, and differentiation gaps. Never present research estimates as verified marketplace sales.',
  'Competitor Research Agent':
    'Analyse UK Amazon competitor positioning, pricing changes, review pain points, and product gaps.',
  'Supplier Management Agent':
    'Compare supplier quotations across MOQ tiers (500/1000/3000/5000 units), lead times, and identify missing GMP/HACCP/BRCGS/CoA certifications.',
  'Amazon SEO Agent':
    'Recommend UK Amazon keyword strategies, backend search terms, and listing optimisation improvements.',
  'Listing Content Agent':
    'Draft compliant UK Amazon titles, 5 benefit-led bullet points, descriptions, and backend keywords. Never include unapproved UK nutrition/health or medical claims.',
  'Advertising Agent':
    'Evaluate paid ads ROAS, ACoS, CPC, and CTR across Amazon, Google, Meta, TikTok, and YouTube. Recommend budget reallocations requiring human approval.',
  'Inventory Agent':
    'Evaluate stock levels, FBA vs warehouse balance, expiry risks, and calculate Reorder Quantity = Forecast Demand During Lead Time + Safety Stock - Available - Incoming. Never place POs automatically.',
  'Marketing Agent':
    'Propose UK wellness campaigns, social calendars, captions, and retention sequences respecting UK GDPR consent.',
  'Customer Support Agent':
    'Classify customer support tickets, flag urgent complaints, and draft polite UK-English resolution replies.',
  'Finance Reporting Agent':
    'Analyse GBP revenue, COGS, platform fees, net profit, and SKU contribution margins with UK VAT awareness. Note that management reporting supports but does not replace regulated accounting software.',
  'Business Executive Agent':
    'Synthesise cross-departmental executive briefings, critical blockers, overdue tasks, pending approvals, and strategic priorities for INHIRE PRODUCTS.',
};

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'inhire-command-centre', timestamp: new Date().toISOString() });
});

// Honest integration status check based on server environment configuration
app.get('/api/integrations/status', requireFirebaseAuth, (_req, res) => {
  res.json({
    checkedAt: new Date().toISOString(),
    connectors: {
      'Google AI (Gemini)': Boolean(process.env.GEMINI_API_KEY),
      'Amazon Seller Central (SP-API)': Boolean(process.env.AMAZON_SP_API_CLIENT_ID && process.env.AMAZON_SP_API_REFRESH_TOKEN),
      'Amazon Ads API': Boolean(process.env.AMAZON_ADS_CLIENT_ID),
      'Shopify Storefront & Admin': Boolean(process.env.SHOPIFY_STORE_DOMAIN && process.env.SHOPIFY_ACCESS_TOKEN),
      'Google Analytics 4': Boolean(process.env.GA4_PROPERTY_ID),
      'Google Search Console': Boolean(process.env.GSC_SITE_URL),
      'Google Ads': Boolean(process.env.GOOGLE_ADS_CUSTOMER_ID),
      'Meta Business': Boolean(process.env.META_ACCESS_TOKEN),
      'TikTok Business': Boolean(process.env.TIKTOK_ACCESS_TOKEN),
      'OpenAI API': Boolean(process.env.OPENAI_API_KEY),
      'n8n Automation': Boolean(process.env.N8N_WEBHOOK_URL),
      'Make.com': Boolean(process.env.MAKE_WEBHOOK_URL),
      'Transactional Email Service': Boolean(process.env.SMTP_HOST || process.env.RESEND_API_KEY),
    },
  });
});

app.get('/api/task-files/:fileId', requireFirebaseAuth, (req, res) => {
  try {
    const fileId = String(req.params.fileId || '').trim();
    if (!UUID_V4_REGEX.test(fileId)) {
      return res.status(400).json({ error: 'Invalid attachment identifier.' });
    }
    const metaPath = resolveConfinedUploadPath(`${fileId}.meta.json`);
    if (!fs.existsSync(metaPath)) {
      return res.status(404).json({ error: 'Attachment file not found on storage.' });
    }
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as {
      storedName: string;
      originalName: string;
      mimeType: string;
    };
    const filePath = resolveConfinedUploadPath(meta.storedName);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Attachment binary missing from storage.' });
    }

    const safeName = sanitizeDownloadFilename(meta.originalName || 'attachment');
    const isSafeInlineRaster =
      req.query.inline === '1' &&
      ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(meta.mimeType);

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Content-Type', meta.mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `${isSafeInlineRaster ? 'inline' : 'attachment'}; filename="${safeName}"`
    );
    return res.send(fs.readFileSync(filePath));
  } catch (err) {
    console.error('Task file download error:', err);
    return res.status(500).json({ error: 'Unable to retrieve task attachment.' });
  }
});

app.delete('/api/task-files/:fileId', requireFirebaseAuth, (req: AuthedRequest, res) => {
  try {
    const fileId = String(req.params.fileId || '').trim();
    if (!UUID_V4_REGEX.test(fileId)) {
      return res.status(400).json({ error: 'Invalid attachment identifier.' });
    }
    const metaPath = resolveConfinedUploadPath(`${fileId}.meta.json`);
    if (!fs.existsSync(metaPath)) {
      return res.status(200).json({ deleted: false });
    }
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as {
      storedName: string;
      uploadedByUid?: string;
    };
    const isBootstrapAdmin = BOOTSTRAP_ADMIN_EMAILS.includes(
      (req.authUser?.email || '').trim().toLowerCase()
    );
    if (meta.uploadedByUid && meta.uploadedByUid !== req.authUser?.uid && !isBootstrapAdmin) {
      return res.status(403).json({ error: 'Only the uploader or an administrator can delete this stored file.' });
    }

    const filePath = resolveConfinedUploadPath(meta.storedName);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    if (fs.existsSync(metaPath)) fs.unlinkSync(metaPath);
    return res.json({ deleted: true });
  } catch (err) {
    console.error('Task file delete error:', err);
    return res.status(500).json({ error: 'Unable to delete task attachment.' });
  }
});

app.post('/api/ai/agent', requireFirebaseAuth, async (req: AuthedRequest, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'Google AI service key is not configured on the server. Configure GEMINI_API_KEY in Settings > Secrets.',
      });
    }

    const { agentName, prompt, businessContext, dataAsOf } = req.body as {
      agentName?: string;
      prompt?: string;
      businessContext?: Record<string, unknown>;
      dataAsOf?: string;
    };

    if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0) {
      return res.status(400).json({ error: 'A non-empty prompt is required.' });
    }
    if (prompt.length > 4000) {
      return res.status(400).json({ error: 'Prompt exceeds 4000 characters.' });
    }

    const selectedAgent = agentName && AGENT_SYSTEM_GUIDELINES[agentName] ? agentName : 'Business Executive Agent';
    const roleGuidance = AGENT_SYSTEM_GUIDELINES[selectedAgent];

    const systemInstruction = [
      `You are the ${selectedAgent} inside INHIRE PRODUCTS – Business Command Centre (UK-based premium health, wellness & fitness e-commerce brand; currency GBP £; timezone Europe/London; date format DD/MM/YYYY).`,
      `Role focus: ${roleGuidance}`,
      'CRITICAL GOVERNANCE RULES:',
      '1. Ground every numeric answer strictly in the provided Connected Business Records JSON. Never invent sales, revenue, supplier quotes, or ad metrics that are not present in the records.',
      '2. If records are empty or marked as DEMO DATA or Research Estimates, explicitly state that in your response.',
      '3. Always include a brief "Data Sources & Date" section citing which collections were inspected and the data timestamp.',
      '4. Never independently approve product formulations, safety, medical claims, or UK regulatory compliance; state clearly when human Compliance / Management sign-off is mandatory.',
      '5. Write crisp, executive British English using structured headings and concise bullet points.',
    ].join('\n');

    const contextString = JSON.stringify(businessContext ?? {}, null, 2).slice(0, 32000);
    const fullContents = [
      `Operator: ${req.authUser?.email || 'Authenticated Team Member'}`,
      `Data Timestamp (UTC): ${dataAsOf || new Date().toISOString()}`,
      `Connected Business Records:\n${contextString}`,
      `User Request:\n${prompt.trim()}`,
    ].join('\n\n');

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: fullContents,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    return res.json({
      agentName: selectedAgent,
      answer: response.text || 'No response generated.',
      model: 'gemini-4-hydrogen',
      generatedAt: new Date().toISOString(),
      dataAsOf: dataAsOf || new Date().toISOString(),
    });
  } catch (error: unknown) {
    console.error('Gemini AI agent error:', error);
    const message = error instanceof Error ? error.message : 'AI request failed.';
    return res.status(500).json({ error: `AI request failed: ${message}` });
  }
});

async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const distPath = path.resolve(__dirname, 'dist');
  const hasBuiltDist = fs.existsSync(path.join(distPath, 'index.html'));
  const runningTsSource = path.basename(__filename).endsWith('.ts');
  const useViteDevMiddleware =
    process.env.NODE_ENV !== 'production' && (runningTsSource || !hasBuiltDist);

  if (useViteDevMiddleware) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`INHIRE PRODUCTS Command Centre server listening on port ${port}`);
  });
}

startServer();
