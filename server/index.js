import express from 'express';
import cors from 'cors';
import multer from 'multer';
import {
  annotateWithFurigana,
  getTokenizer,
  tokenizeJapanese,
} from './services/furigana.js';
import {
  parseEpubBuffer,
  parsePdfBuffer,
  parseTxtBuffer,
} from './services/fileParser.js';
import {
  fetchAozoraNovel,
  fetchKakuyomuNovel,
  fetchSyosetsuNovel,
  searchAozoraCatalog,
  searchKakuyomu,
  searchSyosetsu,
} from './services/onlineNovels.js';
import { explainWithLLM, freeLookup } from './services/lookup.js';

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(cors());
app.use(express.json({ limit: '15mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB max
});

// Warm up kuromoji dictionary asynchronously on boot
getTokenizer()
  .then(() => console.log('[KotoYomi Server] Kuromoji Japanese dictionary loaded.'))
  .catch((err) => console.warn('[KotoYomi Server] Kuromoji warm-up warning:', err.message));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'kotoyomi-companion',
    features: ['furigana', 'pdf', 'epub', 'txt', 'aozora', 'syosetsu', 'lookup', 'llm'],
  });
});

// 1. Japanese auto-furigana annotation
app.post('/api/furigana', async (req, res) => {
  try {
    const { text } = req.body || {};
    if (!text) return res.status(400).json({ error: 'text is required' });
    const annotated = await annotateWithFurigana(text);
    res.json({ annotated });
  } catch (err) {
    res.status(500).json({ error: err.message || '振假名生成失败' });
  }
});

// 2. Japanese morphological tokenization
app.post('/api/tokenize', async (req, res) => {
  try {
    const { text } = req.body || {};
    if (!text) return res.status(400).json({ error: 'text is required' });
    const tokens = await tokenizeJapanese(text);
    res.json({ tokens });
  } catch (err) {
    res.status(500).json({ error: err.message || '分词失败' });
  }
});

// 3. Import local PDF / EPUB / TXT novel
app.post('/api/import', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: '请上传 PDF、EPUB 或 TXT 文件' });
    }
    const originalName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    const lower = originalName.toLowerCase();

    let parsed;
    if (lower.endsWith('.pdf') || req.file.mimetype === 'application/pdf') {
      parsed = await parsePdfBuffer(req.file.buffer, originalName);
    } else if (lower.endsWith('.epub') || req.file.mimetype.includes('epub')) {
      parsed = await parseEpubBuffer(req.file.buffer, originalName);
    } else {
      parsed = parseTxtBuffer(req.file.buffer, originalName);
    }

    res.json(parsed);
  } catch (err) {
    console.error('[Import Error]', err);
    res.status(500).json({ error: err.message || '文件解析失败' });
  }
});

// 4. Online novels: Aozora Bunko
app.get('/api/novels/aozora/search', (req, res) => {
  const q = String(req.query.q || '');
  res.json({ items: searchAozoraCatalog(q) });
});

app.get('/api/novels/aozora/fetch', async (req, res) => {
  try {
    const idOrUrl = String(req.query.id || req.query.url || '');
    if (!idOrUrl) return res.status(400).json({ error: 'id or url is required' });
    const novel = await fetchAozoraNovel(idOrUrl);
    res.json(novel);
  } catch (err) {
    res.status(500).json({ error: err.message || '青空文庫作品获取失败' });
  }
});

// 5. Online novels: カクヨム (Kakuyomu) & 小説家になろう
app.get('/api/novels/kakuyomu/search', async (req, res) => {
  try {
    const query = String(req.query.q || '');
    const genre = String(req.query.genre || 'all');
    const limit = Number(req.query.limit || 20);
    const items = await searchKakuyomu({ query, genre, limit });
    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: err.message || 'カクヨム 搜索失败' });
  }
});

app.get('/api/novels/kakuyomu/fetch/:workId', async (req, res) => {
  try {
    const maxChapters = Number(req.query.maxChapters || 5);
    const start = Number(req.query.start || 0);
    const novel = await fetchKakuyomuNovel(req.params.workId, maxChapters, start);
    res.json(novel);
  } catch (err) {
    res.status(500).json({ error: err.message || 'カクヨム 章节获取失败' });
  }
});

app.get('/api/novels/syosetsu/search', async (req, res) => {
  try {
    const query = String(req.query.q || '');
    const order = String(req.query.order || 'weekly');
    const limit = Number(req.query.limit || 15);
    const items = await searchSyosetsu({ query, order, limit });
    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: err.message || '小説家になろう搜索失败' });
  }
});

app.get('/api/novels/syosetsu/fetch/:ncode', async (req, res) => {
  try {
    const maxChapters = Number(req.query.maxChapters || 5);
    const novel = await fetchSyosetsuNovel(req.params.ncode, maxChapters);
    res.json(novel);
  } catch (err) {
    res.status(500).json({ error: err.message || '小説家になろう章节获取失败' });
  }
});

// 6. Free word/sentence lookup (Jisho + Google Translate + Kuromoji)
app.post('/api/lookup/free', async (req, res) => {
  try {
    const { text, context, targetLang } = req.body || {};
    if (!text) return res.status(400).json({ error: 'text is required' });
    const result = await freeLookup({ text, context, targetLang });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message || '查词失败' });
  }
});

// 7. LLM deep explanation (Gemini / OpenAI / DeepSeek / Custom)
app.post('/api/lookup/llm', async (req, res) => {
  try {
    const { text, context, provider, apiKey, model, baseUrl, targetLang } = req.body || {};
    if (!text) return res.status(400).json({ error: 'text is required' });
    const result = await explainWithLLM({
      text,
      context,
      provider,
      apiKey,
      model,
      baseUrl,
      targetLang,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message || 'AI 解析失败' });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[KotoYomi Server] Running at http://localhost:${PORT}`);
});
