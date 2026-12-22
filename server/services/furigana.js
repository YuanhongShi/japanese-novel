import path from 'path';
import { fileURLToPath } from 'url';
import kuromoji from 'kuromoji';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DICT_PATH = path.resolve(__dirname, '../node_modules/kuromoji/dict');

let tokenizerPromise = null;

export function getTokenizer() {
  if (!tokenizerPromise) {
    tokenizerPromise = new Promise((resolve, reject) => {
      kuromoji.builder({ dicPath: DICT_PATH }).build((err, tokenizer) => {
        if (err) {
          tokenizerPromise = null;
          reject(err);
        } else {
          resolve(tokenizer);
        }
      });
    });
  }
  return tokenizerPromise;
}

export function katakanaToHiragana(str = '') {
  return str.replace(/[\u30a1-\u30f6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}

export function containsKanji(str = '') {
  return /[\u4e00-\u9faf\u3400-\u4dbf々〆ヶ]/.test(str);
}

/**
 * Splits a surface word containing kanji + okurigana so only the kanji prefix gets furigana.
 * Example: ("食べる", "たべる") => "｜食《た》べる"
 */
function formatRubyToken(surface, readingHiragana) {
  if (!surface || !readingHiragana || !containsKanji(surface)) {
    return surface;
  }
  if (surface === readingHiragana) {
    return surface;
  }

  // Strip common kana prefix
  let prefixLen = 0;
  while (
    prefixLen < surface.length &&
    prefixLen < readingHiragana.length &&
    surface[prefixLen] === readingHiragana[prefixLen] &&
    !containsKanji(surface[prefixLen])
  ) {
    prefixLen++;
  }

  // Strip common kana suffix (okurigana)
  let suffixLen = 0;
  while (
    suffixLen < surface.length - prefixLen &&
    suffixLen < readingHiragana.length - prefixLen &&
    surface[surface.length - 1 - suffixLen] ===
      readingHiragana[readingHiragana.length - 1 - suffixLen] &&
    !containsKanji(surface[surface.length - 1 - suffixLen])
  ) {
    suffixLen++;
  }

  const prefix = surface.slice(0, prefixLen);
  const kanjiPart = surface.slice(prefixLen, surface.length - suffixLen);
  const suffix = suffixLen > 0 ? surface.slice(surface.length - suffixLen) : '';
  const readingPart = readingHiragana.slice(
    prefixLen,
    readingHiragana.length - suffixLen
  );

  if (!kanjiPart || !readingPart || kanjiPart === readingPart) {
    return surface;
  }

  return `${prefix}｜${kanjiPart}《${readingPart}》${suffix}`;
}

/**
 * Annotates plain Japanese text with Aozora-format furigana: ｜漢字《かんじ》.
 * Preserves any existing 《...》 ruby annotations.
 */
export async function annotateWithFurigana(text) {
  if (!text || typeof text !== 'string') return '';
  const tokenizer = await getTokenizer();

  // Split around existing ruby expressions so we don't double-annotate them
  const existingRubyRegex = /(｜[^｜《》\n]+《[^《》\n]+》|[\u4e00-\u9faf\u3400-\u4dbf々〆ヶ]+《[^《》\n]+》)/g;
  const parts = text.split(existingRubyRegex);

  const output = parts.map((part, idx) => {
    // Odd indices are matched existing ruby spans
    if (idx % 2 === 1) return part;
    if (!part || !containsKanji(part)) return part;

    const tokens = tokenizer.tokenize(part);
    return tokens
      .map((t) => {
        const surface = t.surface_form;
        if (!containsKanji(surface) || !t.reading || t.reading === '*') {
          return surface;
        }
        const hira = katakanaToHiragana(t.reading);
        return formatRubyToken(surface, hira);
      })
      .join('');
  });

  return output.join('');
}

/**
 * Tokenizes a Japanese phrase or sentence for dictionary & grammar inspection.
 */
export async function tokenizeJapanese(text) {
  if (!text || typeof text !== 'string') return [];
  const tokenizer = await getTokenizer();
  const tokens = tokenizer.tokenize(text);
  return tokens.map((t) => ({
    surface: t.surface_form,
    reading: t.reading && t.reading !== '*' ? katakanaToHiragana(t.reading) : t.surface_form,
    baseForm: t.basic_form && t.basic_form !== '*' ? t.basic_form : t.surface_form,
    pos: t.pos || '',
    posDetail: t.pos_detail_1 && t.pos_detail_1 !== '*' ? t.pos_detail_1 : '',
    conjugatedForm: t.conjugated_form && t.conjugated_form !== '*' ? t.conjugated_form : '',
    isKanji: containsKanji(t.surface_form),
  }));
}
