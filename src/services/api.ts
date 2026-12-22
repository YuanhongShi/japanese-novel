import { Platform } from 'react-native';
import {
  AozoraCatalogItem,
  AppSettings,
  Chapter,
  FreeLookupResult,
  LLMExplanation,
  SyosetsuItem,
} from '../types';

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
  try {
    const data = await fetchJsonWithTimeout<{ ok: boolean }>(
      `${normalizeBase(serverUrl)}/api/health`,
      {},
      3000
    );
    return Boolean(data?.ok);
  } catch {
    return false;
  }
}

/**
 * Direct fallback lookup when companion server is offline (works natively on iOS/Android;
 * Google Translate also supports browser fetch).
 */
async function directFallbackFreeLookup(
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

  const [wordRes, ctxRes] = await Promise.allSettled([
    translateOne(text),
    context && context !== text ? translateOne(context) : Promise.resolve({ translation: '', romaji: '' }),
  ]);

  const wordData = wordRes.status === 'fulfilled' ? wordRes.value : { translation: '', romaji: '' };
  const ctxData = ctxRes.status === 'fulfilled' ? ctxRes.value : { translation: '', romaji: '' };

  let jisho: FreeLookupResult['jisho'] = [];
  if (Platform.OS !== 'web' && text.length <= 20) {
    try {
      const r = await fetch(
        `https://jisho.org/api/v1/search/words?keyword=${encodeURIComponent(text)}`
      );
      const j = await r.json();
      jisho = (j?.data || []).slice(0, 4).map((entry: any) => ({
        word: entry.japanese?.[0]?.word || entry.japanese?.[0]?.reading || text,
        reading: entry.japanese?.[0]?.reading || '',
        isCommon: Boolean(entry.is_common),
        jlpt: entry.jlpt || [],
        senses: (entry.senses || []).slice(0, 3).map((s: any) => ({
          definitions: s.english_definitions || [],
          partsOfSpeech: s.parts_of_speech || [],
          tags: s.tags || [],
        })),
      }));
    } catch {
      // Ignore CORS/offline error
    }
  }

  return {
    text,
    reading: jisho[0]?.reading || '',
    romaji: wordData.romaji,
    baseForm: '',
    partOfSpeech: jisho[0]?.senses?.[0]?.partsOfSpeech?.[0] || '',
    jlpt: jisho[0]?.jlpt?.[0]?.toUpperCase().replace('JLPT-', '') || '',
    translation: wordData.translation,
    contextTranslation: ctxData.translation,
    tokens: [],
    jisho,
  };
}

export async function lookupFreeWord(
  settings: AppSettings,
  text: string,
  context: string
): Promise<FreeLookupResult> {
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
    return directFallbackFreeLookup(text, context, settings.targetLang);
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

  // Try companion server first (avoids CORS on Web)
  try {
    return await fetchJsonWithTimeout<LLMExplanation>(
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
  } catch (serverErr: any) {
    // If the error came from the LLM API itself (not network refusal), surface it directly
    if (serverErr?.message && !serverErr.message.includes('fetch') && !serverErr.message.includes('abort')) {
      throw serverErr;
    }

    // Direct Gemini fallback when companion server is offline
    if (settings.llmProvider === 'gemini' && settings.llmApiKey) {
      const model = settings.llmModel || 'gemini-2.5-flash';
      const prompt = `你是日语文学导师。请用中文以 JSON 格式讲解日语表达「${text}」${
        context && context !== text ? `（出自原句：「${context}」）` : ''
      }。返回字段：reading, baseForm, partOfSpeech, jlpt, meaning, contextExplanation, grammarBreakdown, nuance, examples(数组，含jp,reading,zh)。`;
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent?key=${encodeURIComponent(settings.llmApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Gemini 请求失败');
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      try {
        const parsed = JSON.parse(raw.replace(/^```json\s*/i, '').replace(/\s*```$/, ''));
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
          raw,
        };
      } catch {
        return {
          reading: '',
          baseForm: '',
          partOfSpeech: '',
          jlpt: '',
          meaning: '',
          contextExplanation: raw,
          grammarBreakdown: '',
          nuance: '',
          examples: [],
          raw,
        };
      }
    }

    throw new Error(
      serverErr?.message || '无法连接本地配套服务，请启动 server（npm run server）或在设置中检查服务地址'
    );
  }
}

export async function generateFuriganaOnServer(
  serverUrl: string,
  text: string
): Promise<string> {
  const data = await fetchJsonWithTimeout<{ annotated: string }>(
    `${normalizeBase(serverUrl)}/api/furigana`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    },
    25000
  );
  return data.annotated;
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
  const data = await fetchJsonWithTimeout<{ items: AozoraCatalogItem[] }>(
    `${normalizeBase(serverUrl)}/api/novels/aozora/search?q=${encodeURIComponent(query)}`,
    {},
    10000
  );
  return data.items || [];
}

export async function fetchAozoraNovelContent(
  serverUrl: string,
  idOrUrl: string
): Promise<{
  title: string;
  author: string;
  summary: string;
  accentColor: string;
  sourceUrl: string;
  chapters: Chapter[];
}> {
  return fetchJsonWithTimeout(
    `${normalizeBase(serverUrl)}/api/novels/aozora/fetch?id=${encodeURIComponent(idOrUrl)}`,
    {},
    20000
  );
}

export async function searchKakuyomuNovels(
  serverUrl: string,
  query = '',
  genre = 'all'
): Promise<SyosetsuItem[]> {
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
  maxChapters = 5
): Promise<{
  title: string;
  author: string;
  summary: string;
  accentColor: string;
  sourceUrl: string;
  chapters: Chapter[];
}> {
  return fetchJsonWithTimeout(
    `${normalizeBase(serverUrl)}/api/novels/kakuyomu/fetch/${encodeURIComponent(
      workId
    )}?maxChapters=${maxChapters}`,
    {},
    30000
  );
}

export async function searchSyosetsuNovels(
  serverUrl: string,
  query = '',
  order = 'weekly'
): Promise<SyosetsuItem[]> {
  const data = await fetchJsonWithTimeout<{ items: SyosetsuItem[] }>(
    `${normalizeBase(serverUrl)}/api/novels/syosetsu/search?q=${encodeURIComponent(
      query
    )}&order=${encodeURIComponent(order)}`,
    {},
    15000
  );
  return data.items || [];
}

export async function fetchSyosetsuNovelContent(
  serverUrl: string,
  ncode: string,
  maxChapters = 5
): Promise<{
  title: string;
  author: string;
  summary: string;
  accentColor: string;
  sourceUrl: string;
  chapters: Chapter[];
}> {
  return fetchJsonWithTimeout(
    `${normalizeBase(serverUrl)}/api/novels/syosetsu/fetch/${encodeURIComponent(
      ncode
    )}?maxChapters=${maxChapters}`,
    {},
    25000
  );
}
