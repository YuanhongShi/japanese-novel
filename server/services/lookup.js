import { tokenizeJapanese } from './furigana.js';

/**
 * Free Google Translate endpoint (no API key required) for Japanese -> Chinese / English
 */
export async function googleTranslate(text, targetLang = 'zh-CN') {
  if (!text || !text.trim()) return { translation: '', romaji: '' };
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=ja&tl=${encodeURIComponent(
    targetLang
  )}&dt=t&dt=rm&q=${encodeURIComponent(text.trim())}`;

  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
  });
  if (!res.ok) {
    throw new Error(`Google Translate HTTP ${res.status}`);
  }
  const data = await res.json();
  let translation = '';
  let romaji = '';

  if (Array.isArray(data?.[0])) {
    for (const seg of data[0]) {
      if (typeof seg?.[0] === 'string') {
        translation += seg[0];
      }
      if (typeof seg?.[3] === 'string' && !romaji) {
        romaji = seg[3];
      }
    }
  }
  return { translation: translation.trim(), romaji: romaji.trim() };
}

/**
 * Free Jisho.org API lookup for Japanese words (JLPT level, readings, parts of speech, definitions)
 */
export async function lookupJisho(keyword) {
  if (!keyword || !keyword.trim()) return [];
  const url = `https://jisho.org/api/v1/search/words?keyword=${encodeURIComponent(
    keyword.trim()
  )}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'KotoYomi/1.0' },
  });
  if (!res.ok) {
    throw new Error(`Jisho API HTTP ${res.status}`);
  }
  const json = await res.json();
  const entries = Array.isArray(json?.data) ? json.data.slice(0, 5) : [];

  return entries.map((entry) => {
    const primary = entry.japanese?.[0] || {};
    return {
      word: primary.word || primary.reading || keyword,
      reading: primary.reading || '',
      isCommon: Boolean(entry.is_common),
      jlpt: Array.isArray(entry.jlpt) ? entry.jlpt : [],
      senses: (entry.senses || []).slice(0, 4).map((s) => ({
        definitions: s.english_definitions || [],
        partsOfSpeech: s.parts_of_speech || [],
        tags: s.tags || [],
      })),
    };
  });
}

/**
 * Combined free dictionary + Google Translate + Kuromoji morphological analysis
 */
export async function freeLookup({ text, context = '', targetLang = 'zh-CN' }) {
  const cleanText = String(text || '').trim();
  const cleanContext = String(context || '').trim();

  // Run morphology, Jisho, and Google Translate in parallel
  const [tokensResult, wordTransResult, contextTransResult, jishoResult] =
    await Promise.allSettled([
      tokenizeJapanese(cleanText),
      googleTranslate(cleanText, targetLang),
      cleanContext && cleanContext !== cleanText
        ? googleTranslate(cleanContext, targetLang)
        : Promise.resolve({ translation: '', romaji: '' }),
      cleanText.length <= 24 ? lookupJisho(cleanText) : Promise.resolve([]),
    ]);

  const tokens = tokensResult.status === 'fulfilled' ? tokensResult.value : [];
  const wordTrans =
    wordTransResult.status === 'fulfilled'
      ? wordTransResult.value
      : { translation: '', romaji: '' };
  const contextTrans =
    contextTransResult.status === 'fulfilled'
      ? contextTransResult.value
      : { translation: '', romaji: '' };
  let jisho = jishoResult.status === 'fulfilled' ? jishoResult.value : [];

  // If exact surface lookup returned nothing on Jisho, retry using kuromoji base form (e.g., 食べた -> 食べる)
  if (jisho.length === 0 && tokens.length >= 1 && tokens[0].baseForm !== cleanText) {
    try {
      jisho = await lookupJisho(tokens[0].baseForm);
    } catch {
      // Ignore fallback error
    }
  }

  const reading =
    tokens.length > 0
      ? tokens.map((t) => t.reading).join('')
      : jisho[0]?.reading || '';

  const primaryJlpt = jisho[0]?.jlpt?.[0]?.toUpperCase().replace('JLPT-', '') || '';

  return {
    text: cleanText,
    reading,
    romaji: wordTrans.romaji || '',
    baseForm: tokens.length === 1 ? tokens[0].baseForm : '',
    partOfSpeech:
      tokens.length === 1
        ? [tokens[0].pos, tokens[0].posDetail].filter(Boolean).join('・')
        : jisho[0]?.senses?.[0]?.partsOfSpeech?.[0] || '',
    jlpt: primaryJlpt,
    translation: wordTrans.translation || '',
    contextTranslation: contextTrans.translation || '',
    tokens,
    jisho,
  };
}

/**
 * Call user-configured LLM (Gemini / OpenAI / DeepSeek / Custom OpenAI-compatible such as Ollama)
 * for deep Japanese context, grammar, conjugation, and nuance explanation.
 */
export async function explainWithLLM({
  text,
  context = '',
  provider = 'gemini',
  apiKey = '',
  model = '',
  baseUrl = '',
  targetLang = 'zh-CN',
}) {
  const cleanText = String(text || '').trim();
  const cleanContext = String(context || '').trim();
  const langName = targetLang === 'en' ? 'English' : '简体中文';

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

  const userPrompt = cleanContext && cleanContext !== cleanText
    ? `选中内容：「${cleanText}」\n所在小说原句：「${cleanContext}」\n请详细讲解选中内容在该句中的含义、读音、变形/语法与语感。`
    : `选中内容：「${cleanText}」\n请详细讲解其含义、读音、语法拆解与语感。`;

  let rawContent = '';

  if (provider === 'gemini') {
    if (!apiKey) throw new Error('请先在设置中填写 Gemini API Key');
    const chosenModel = model || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      chosenModel
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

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
    // OpenAI / DeepSeek / Custom OpenAI-compatible (Ollama, OpenRouter, etc.)
    let endpoint = '';
    let chosenModel = model;

    if (provider === 'openai') {
      if (!apiKey) throw new Error('请先在设置中填写 OpenAI API Key');
      endpoint = 'https://api.openai.com/v1/chat/completions';
      chosenModel = chosenModel || 'gpt-4o-mini';
    } else if (provider === 'deepseek') {
      if (!apiKey) throw new Error('请先在设置中填写 DeepSeek API Key');
      endpoint = 'https://api.deepseek.com/v1/chat/completions';
      chosenModel = chosenModel || 'deepseek-chat';
    } else {
      const cleanedBase = (baseUrl || 'http://localhost:11434/v1').replace(/\/+$/, '');
      endpoint = cleanedBase.endsWith('/chat/completions')
        ? cleanedBase
        : `${cleanedBase}/chat/completions`;
      chosenModel = chosenModel || 'qwen2.5:7b';
    }

    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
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

  // Parse JSON response gracefully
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
