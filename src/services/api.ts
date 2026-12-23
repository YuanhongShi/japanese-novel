import { Platform } from 'react-native';
import {
  AozoraCatalogItem,
  AppSettings,
  Chapter,
  FreeLookupResult,
  LLMExplanation,
  SyosetsuItem,
} from '../types';
import { filterAozoraCatalog } from '../constants/aozoraCatalog';
import {
  fetchAozoraDirect,
  fetchKakuyomuDirect,
  searchKakuyomuDirect,
} from './directNovels';

const IS_NATIVE = Platform.OS !== 'web';

function normalizeBase(url: string): string {
  return (url || 'http://localhost:3001').replace(/\/+$/, '');
}

async function fetchJsonWithTimeout<T>(
  url: string,
  options: RequestInit = {},
  timeoutMs = 15000
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || `请求失败 (HTTP ${res.status})`);
    }
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkServerHealth(serverUrl: string): Promise<boolean> {
  if (!serverUrl || !serverUrl.trim()) return false;
  try {
    const data = await fetchJsonWithTimeout<{ ok: boolean }>(
      `${normalizeBase(serverUrl)}/api/health`,
      {},
      2200
    );
    return Boolean(data?.ok);
  } catch {
    return false;
  }
}

/**
 * Direct mobile lookup (Google Translate + Jisho.org) — zero local server required!
 */
async function directFreeLookup(
  text: string,
  context: string,
  targetLang: string
): Promise<FreeLookupResult> {
  const translateOne = async (q: string) => {
    if (!q.trim()) return { translation: '', romaji: '' };
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=ja&tl=${encodeURIComponent(
      targetLang
    )}&dt=t&dt=rm&q=${encodeURIComponent(q.trim())}`;
    const res = await fetch(url);
    const data = await res.json();
    let translation = '';
    let romaji = '';
    if (Array.isArray(data?.[0])) {
      for (const seg of data[0]) {
        if (typeof seg?.[0] === 'string') translation += seg[0];
        if (typeof seg?.[3] === 'string' && !romaji) romaji = seg[3];
      }
    }
    return { translation: translation.trim(), romaji: romaji.trim() };
  };

  const fetchJisho = async (keyword: string): Promise<FreeLookupResult['jisho']> => {
    if (Platform.OS === 'web' || keyword.length > 22) return [];
    const r = await fetch(
      `https://jisho.org/api/v1/search/words?keyword=${encodeURIComponent(keyword)}`
    );
    if (!r.ok) return [];
    const j = await r.json();
    return (j?.data || []).slice(0, 5).map((entry: any) => ({
      word: entry.japanese?.[0]?.word || entry.japanese?.[0]?.reading || keyword,
      reading: entry.japanese?.[0]?.reading || '',
      isCommon: Boolean(entry.is_common),
      jlpt: Array.isArray(entry.jlpt) ? entry.jlpt : [],
      senses: (entry.senses || []).slice(0, 4).map((s: any) => ({
        definitions: s.english_definitions || [],
        partsOfSpeech: s.parts_of_speech || [],
        tags: s.tags || [],
      })),
    }));
  };

  const [wordRes, ctxRes, jishoRes] = await Promise.allSettled([
    translateOne(text),
    context && context !== text
      ? translateOne(context)
      : Promise.resolve({ translation: '', romaji: '' }),
    fetchJisho(text.trim()),
  ]);

  const wordData =
    wordRes.status === 'fulfilled' ? wordRes.value : { translation: '', romaji: '' };
  const ctxData =
    ctxRes.status === 'fulfilled' ? ctxRes.value : { translation: '', romaji: '' };
  const jisho = jishoRes.status === 'fulfilled' ? jishoRes.value : [];

  return {
    text,
    reading: jisho[0]?.reading || '',
    romaji: wordData.romaji,
    baseForm: jisho[0]?.word && jisho[0].word !== text ? jisho[0].word : '',
    partOfSpeech: jisho[0]?.senses?.[0]?.partsOfSpeech?.[0] || '',
    jlpt: jisho[0]?.jlpt?.[0]?.toUpperCase().replace('JLPT-', '') || '',
    translation: wordData.translation,
    contextTranslation: ctxData.translation,
    tokens: [],
    jisho,
  };
}

/**
 * Direct mobile LLM explanation (DeepSeek / OpenAI / Gemini / Custom OpenAI-compatible)
 * Runs directly on iPhone/Android with zero local server required!
 */
async function directExplainWithLLM(
  settings: AppSettings,
  text: string,
  context: string
): Promise<LLMExplanation> {
  const cleanText = text.trim();
  const cleanContext = context.trim();
  const langName = settings.targetLang === 'en' ? 'English' : '简体中文';

  const systemPrompt = `你是一位专业的日语文学导师和语言学家。用户在阅读日语小说时选中了一段日语词汇或句子，请用${langName}进行清晰、准确、地道的讲解。
请严格返回合法 JSON（不要包含 markdown 代码块标记），字段结构如下：
{
  "reading": "平假名读音",
  "baseForm": "词典原形（若为动词/形容词变形请给出原形及变形说明，否则留空）",
  "partOfSpeech": "词性（如：五段动词・他动词 / 副词 / 惯用表达）",
  "jlpt": "估计 JLPT 等级（如 N3、N2、N1，不确定可写 文学常用）",
  "meaning": "简洁核心释义",
  "contextExplanation": "结合小说原句语境的深入解释与翻译（如果提供了原句）",
  "grammarBreakdown": "语法结构、动词活用、助词用法或文学修辞拆解",
  "nuance": "语感、使用场景或近义词辨析",
  "examples": [
    { "jp": "日文例句1", "reading": "假名读音", "zh": "翻译" },
    { "jp": "日文例句2", "reading": "假名读音", "zh": "翻译" }
  ]
}`;

  const userPrompt =
    cleanContext && cleanContext !== cleanText
      ? `选中内容：「${cleanText}」\n所在小说原句：「${cleanContext}」\n请详细讲解选中内容在该句中的含义、读音、变形/语法与语感。`
      : `选中内容：「${cleanText}」\n请详细讲解其含义、读音、语法拆解与语感。`;

  let rawContent = '';
  const provider = settings.llmProvider;

  if (provider === 'gemini') {
    if (!settings.llmApiKey) throw new Error('请先在设置中填写 Gemini API Key');
    const model = settings.llmModel || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(settings.llmApiKey)}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.3,
          responseMimeType: 'application/json',
        },
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message || `Gemini API 错误 (HTTP ${res.status})`);
    }
    rawContent = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  } else {
    let endpoint = '';
    let chosenModel = settings.llmModel;

    if (provider === 'openai') {
      if (!settings.llmApiKey) throw new Error('请先在设置中填写 OpenAI API Key');
      endpoint = 'https://api.openai.com/v1/chat/completions';
      chosenModel = chosenModel || 'gpt-4o-mini';
    } else if (provider === 'deepseek') {
      if (!settings.llmApiKey) throw new Error('请先在设置中填写 DeepSeek API Key');
      endpoint = 'https://api.deepseek.com/v1/chat/completions';
      chosenModel = chosenModel || 'deepseek-chat';
    } else {
      const cleanedBase = (settings.llmBaseUrl || 'http://localhost:11434/v1').replace(/\/+$/, '');
      endpoint = cleanedBase.endsWith('/chat/completions')
        ? cleanedBase
        : `${cleanedBase}/chat/completions`;
      chosenModel = chosenModel || 'qwen2.5:7b';
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (settings.llmApiKey) {
      headers.Authorization = `Bearer ${settings.llmApiKey}`;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: chosenModel,
        temperature: 0.3,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message || `LLM API 错误 (HTTP ${res.status})`);
    }
    rawContent = data?.choices?.[0]?.message?.content || '';
  }

  try {
    const cleaned = rawContent
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '');
    const parsed = JSON.parse(cleaned);
    return {
      reading: parsed.reading || '',
      baseForm: parsed.baseForm || '',
      partOfSpeech: parsed.partOfSpeech || '',
      jlpt: parsed.jlpt || '',
      meaning: parsed.meaning || '',
      contextExplanation: parsed.contextExplanation || '',
      grammarBreakdown: parsed.grammarBreakdown || '',
      nuance: parsed.nuance || '',
      examples: Array.isArray(parsed.examples) ? parsed.examples : [],
      raw: rawContent,
    };
  } catch {
    return {
      reading: '',
      baseForm: '',
      partOfSpeech: '',
      jlpt: '',
      meaning: '',
      contextExplanation: rawContent,
      grammarBreakdown: '',
      nuance: '',
      examples: [],
      raw: rawContent,
    };
  }
}

export async function lookupFreeWord(
  settings: AppSettings,
  text: string,
  context: string
): Promise<FreeLookupResult> {
  // On standalone iOS/Android, call Google Translate + Jisho directly for instant response (no local server needed!)
  if (IS_NATIVE) {
    return directFreeLookup(text, context, settings.targetLang);
  }
  try {
    return await fetchJsonWithTimeout<FreeLookupResult>(
      `${normalizeBase(settings.serverUrl)}/api/lookup/free`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          context,
          targetLang: settings.targetLang,
        }),
      },
      12000
    );
  } catch {
    return directFreeLookup(text, context, settings.targetLang);
  }
}

export async function lookupWithLLM(
  settings: AppSettings,
  text: string,
  context: string
): Promise<LLMExplanation> {
  if (settings.llmProvider === 'none') {
    throw new Error('请先在「设置」中选择大模型服务并填入 API Key');
  }

  // On standalone iOS/Android, call DeepSeek / OpenAI / Gemini / Custom directly with zero server dependency!
  if (IS_NATIVE) {
    return directExplainWithLLM(settings, text, context);
  }

  // On Web, proxy through companion server to avoid browser CORS
  return fetchJsonWithTimeout<LLMExplanation>(
    `${normalizeBase(settings.serverUrl)}/api/lookup/llm`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        context,
        provider: settings.llmProvider,
        apiKey: settings.llmApiKey,
        model: settings.llmModel,
        baseUrl: settings.llmBaseUrl,
        targetLang: settings.targetLang,
      }),
    },
    30000
  );
}

/**
 * Generates Aozora-style furigana (｜漢字《かんじ》) directly via user's configured LLM
 * when running standalone on iPhone without a local Kuromoji server.
 */
async function generateFuriganaDirectWithLLM(
  settings: AppSettings,
  text: string
): Promise<string> {
  if (settings.llmProvider === 'none') {
    throw new Error(
      '离线标振假名需要配置 AI 大模型（如 DeepSeek / Gemini）或连接本地解析服务。'
    );
  }

  const systemPrompt =
    '你是日语振假名标注助手。请将用户输入的日文中的汉字标注平假名读音，严格使用青空文库格式：｜漢字《かんじ》（只给汉字部分标假名，送假名留在外面，例如「食べる」写作「｜食《た》べる」）。保留所有原有换行、标点和已有的《...》注音，不要添加任何解释文字，只输出标注后的日文正文。';

  // Split long chapters into ~1500-char chunks so LLM responses stay fast and complete
  const paragraphs = text.split('\n');
  const chunks: string[] = [];
  let buf: string[] = [];
  let len = 0;
  for (const p of paragraphs) {
    buf.push(p);
    len += p.length + 1;
    if (len >= 1400) {
      chunks.push(buf.join('\n'));
      buf = [];
      len = 0;
    }
  }
  if (buf.length > 0) chunks.push(buf.join('\n'));

  const callChunk = async (chunk: string): Promise<string> => {
    if (!/[\u4e00-\u9faf\u3400-\u4dbf]/.test(chunk)) return chunk;

    if (settings.llmProvider === 'gemini') {
      const model = settings.llmModel || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(settings.llmApiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: chunk }] }],
          generationConfig: { temperature: 0.1 },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Gemini 振假名请求失败');
      return (data?.candidates?.[0]?.content?.parts?.[0]?.text || chunk).trim();
    }

    let endpoint = 'https://api.deepseek.com/v1/chat/completions';
    let chosenModel = settings.llmModel || 'deepseek-chat';
    if (settings.llmProvider === 'openai') {
      endpoint = 'https://api.openai.com/v1/chat/completions';
      chosenModel = settings.llmModel || 'gpt-4o-mini';
    } else if (settings.llmProvider === 'custom') {
      const base = (settings.llmBaseUrl || 'http://localhost:11434/v1').replace(/\/+$/, '');
      endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (settings.llmApiKey) headers.Authorization = `Bearer ${settings.llmApiKey}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: chosenModel,
        temperature: 0.1,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: chunk },
        ],
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error?.message || 'AI 振假名生成失败');
    return (data?.choices?.[0]?.message?.content || chunk).trim();
  };

  const results: string[] = [];
  for (const ch of chunks) {
    results.push(await callChunk(ch));
  }
  return results.join('\n');
}

export async function generateFurigana(
  settings: AppSettings,
  serverOnline: boolean,
  text: string
): Promise<string> {
  if (serverOnline) {
    try {
      const data = await fetchJsonWithTimeout<{ annotated: string }>(
        `${normalizeBase(settings.serverUrl)}/api/furigana`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        },
        25000
      );
      return data.annotated;
    } catch {
      // Fall through to direct LLM furigana on mobile
    }
  }
  return generateFuriganaDirectWithLLM(settings, text);
}

export async function uploadFileToServer(
  serverUrl: string,
  asset: { uri: string; name: string; mimeType?: string; file?: File }
): Promise<{
  title: string;
  author: string;
  format: 'pdf' | 'epub' | 'txt';
  chapters: Chapter[];
}> {
  const formData = new FormData();

  if (Platform.OS === 'web') {
    if (asset.file) {
      formData.append('file', asset.file, asset.name);
    } else {
      const resp = await fetch(asset.uri);
      const blob = await resp.blob();
      formData.append('file', blob, asset.name);
    }
  } else {
    formData.append('file', {
      uri: asset.uri,
      name: asset.name,
      type: asset.mimeType || 'application/octet-stream',
    } as any);
  }

  const res = await fetch(`${normalizeBase(serverUrl)}/api/import`, {
    method: 'POST',
    body: formData,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || '文件导入解析失败');
  }
  return data;
}

export async function searchAozoraNovels(
  serverUrl: string,
  query = ''
): Promise<AozoraCatalogItem[]> {
  if (IS_NATIVE) {
    return filterAozoraCatalog(query);
  }
  try {
    const data = await fetchJsonWithTimeout<{ items: AozoraCatalogItem[] }>(
      `${normalizeBase(serverUrl)}/api/novels/aozora/search?q=${encodeURIComponent(query)}`,
      {},
      6000
    );
    return data.items || filterAozoraCatalog(query);
  } catch {
    return filterAozoraCatalog(query);
  }
}

export async function fetchAozoraNovelContent(
  serverUrl: string,
  idOrUrl: string,
  directUrl?: string
): Promise<{
  title: string;
  author: string;
  summary: string;
  accentColor: string;
  sourceUrl: string;
  chapters: Chapter[];
}> {
  // Standalone iPhone/Android fetches Aozora Bunko directly & decodes Shift_JIS on-device!
  if (IS_NATIVE) {
    return fetchAozoraDirect(idOrUrl);
  }
  const param = directUrl
    ? `url=${encodeURIComponent(directUrl)}`
    : `id=${encodeURIComponent(idOrUrl)}`;
  return fetchJsonWithTimeout(
    `${normalizeBase(serverUrl)}/api/novels/aozora/fetch?${param}`,
    {},
    20000
  );
}

export async function searchKakuyomuNovels(
  serverUrl: string,
  query = '',
  genre = 'all'
): Promise<SyosetsuItem[]> {
  // Standalone iPhone/Android fetches Kakuyomu rankings & search directly!
  if (IS_NATIVE) {
    return searchKakuyomuDirect(query, genre, 20);
  }
  const data = await fetchJsonWithTimeout<{ items: SyosetsuItem[] }>(
    `${normalizeBase(serverUrl)}/api/novels/kakuyomu/search?q=${encodeURIComponent(
      query
    )}&genre=${encodeURIComponent(genre)}`,
    {},
    20000
  );
  return data.items || [];
}

export async function fetchKakuyomuNovelContent(
  serverUrl: string,
  workId: string,
  maxChapters = 5,
  startIndex = 0
): Promise<{
  title: string;
  author: string;
  summary: string;
  accentColor: string;
  sourceUrl: string;
  totalEpisodes?: number;
  serialStatus?: 'ongoing' | 'completed';
  chapters: Chapter[];
}> {
  // Standalone iPhone/Android fetches Kakuyomu chapters directly!
  if (IS_NATIVE) {
    return fetchKakuyomuDirect(workId, maxChapters, startIndex);
  }
  return fetchJsonWithTimeout(
    `${normalizeBase(serverUrl)}/api/novels/kakuyomu/fetch/${encodeURIComponent(
      workId
    )}?maxChapters=${maxChapters}&start=${startIndex}`,
    {},
    30000
  );
}
