import Encoding from 'encoding-japanese';
import { Chapter, SyosetsuItem } from '../types';
import { AOZORA_CATALOG } from '../constants/aozoraCatalog';
import { splitTextToChapters } from '../utils/clientParser';

const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

/**
 * Decodes Japanese bytes (auto-detecting UTF-8, Shift_JIS, EUC-JP) purely in JS (works on iOS/Android Hermes!).
 */
export function decodeJapaneseBytes(bytes: Uint8Array, preferSjis = false): string {
  const detected = Encoding.detect(bytes);
  const fromEncoding =
    detected && detected !== 'ASCII'
      ? detected
      : preferSjis
      ? 'SJIS'
      : 'UTF8';
  const unicodeArray = Encoding.convert(bytes, {
    to: 'UNICODE',
    from: fromEncoding as any,
  });
  return Encoding.codeToString(unicodeArray);
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/**
 * Pure-JS HTML -> Aozora ruby text converter preserving `<ruby><rb>漢字</rb><rt>かんじ</rt></ruby>`.
 */
export function htmlFragmentToAozora(html: string): string {
  let out = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<rp>[\s\S]*?<\/rp>/gi, '')
    .replace(/<ruby[^>]*>([\s\S]*?)<\/ruby>/gi, (_, inner: string) => {
      const cleaned = inner
        .replace(/<rb[^>]*>/gi, '')
        .replace(/<\/rb>/gi, '')
        .replace(/([^<>]+)<rt[^>]*>([^<>]+)<\/rt>/gi, '｜$1《$2》');
      return cleaned.replace(/<[^>]+>/g, '');
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  out = decodeHtmlEntities(out)
    .replace(/［＃[^］]*］/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return out;
}

/**
 * Directly fetches and parses an Aozora Bunko XHTML novel from aozora.gr.jp on-device (no server needed!).
 */
export async function fetchAozoraDirect(idOrUrl: string): Promise<{
  title: string;
  author: string;
  summary: string;
  accentColor: string;
  sourceUrl: string;
  chapters: Chapter[];
}> {
  const catalogItem = AOZORA_CATALOG.find(
    (item) => item.id === idOrUrl || item.url === idOrUrl
  );
  const url = catalogItem ? catalogItem.url : idOrUrl;

  if (!url || !url.startsWith('https://www.aozora.gr.jp/')) {
    throw new Error('无效的青空文庫地址');
  }

  const res = await fetch(url, { headers: { 'User-Agent': MOBILE_UA } });
  if (!res.ok) {
    throw new Error(`无法获取青空文庫页面 (HTTP ${res.status})`);
  }

  const buf = await res.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const html = decodeJapaneseBytes(bytes, !contentType.includes('utf-8'));

  // Extract main_text block from Aozora XHTML
  let mainHtml = html;
  const mainStart = html.search(/<div[^>]*class=["'][^"']*main_text[^"']*["'][^>]*>/i);
  if (mainStart >= 0) {
    const afterStart = html.slice(mainStart);
    const biblioIdx = afterStart.search(/<div[^>]*class=["'][^"']*bibliographical_information[^"']*["']/i);
    mainHtml = biblioIdx > 0 ? afterStart.slice(0, biblioIdx) : afterStart;
  } else {
    const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    if (bodyMatch?.[1]) mainHtml = bodyMatch[1];
  }

  const aozoraText = htmlFragmentToAozora(mainHtml);
  const chapters = splitTextToChapters(aozoraText, '本文');

  return {
    title: catalogItem?.title || '青空文庫作品',
    author: catalogItem?.author || '著者不明',
    summary: catalogItem?.summary || '青空文庫より取得したパブリックドメイン作品。',
    accentColor: catalogItem?.accentColor || '#8B3A3A',
    sourceUrl: url,
    chapters,
  };
}

/**
 * Directly searches/browses Kakuyomu (カクヨム) free web novels from iPhone/Android (no server needed!).
 */
export async function searchKakuyomuDirect(
  query = '',
  genre = 'all',
  limit = 20
): Promise<SyosetsuItem[]> {
  const safeGenres = new Set(['all', 'completed', 'sf', 'fantasy', 'love_story', 'mystery', 'drama', 'horror']);
  const chosenGenre = safeGenres.has(genre) ? genre : 'all';

  let url = '';
  if (chosenGenre === 'completed') {
    url =
      query && query.trim()
        ? `https://kakuyomu.jp/search?q=${encodeURIComponent(query.trim())}&serial_status=completed&order=weekly_ranking`
        : 'https://kakuyomu.jp/search?serial_status=completed&order=weekly_ranking';
  } else {
    url =
      query && query.trim()
        ? `https://kakuyomu.jp/search?q=${encodeURIComponent(query.trim())}`
        : `https://kakuyomu.jp/rankings/${chosenGenre}/weekly?work_variation=long`;
  }

  const res = await fetch(url, { headers: { 'User-Agent': MOBILE_UA } });
  if (!res.ok) {
    throw new Error(`カクヨム 加载失败 (HTTP ${res.status})`);
  }

  const html = await res.text();
  const nextDataMatch = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
  );
  if (!nextDataMatch) {
    throw new Error('未能解析カクヨム作品列表');
  }

  const nextJson = JSON.parse(nextDataMatch[1]);
  const apollo = nextJson?.props?.pageProps?.__APOLLO_STATE__ || {};
  const works = Object.values(apollo).filter(
    (v: any) => v && typeof v === 'object' && v.__typename === 'Work' && v.id && v.title
  ) as any[];

  const seen = new Set<string>();
  const items: SyosetsuItem[] = [];

  for (const w of works) {
    const id = String(w.id);
    if (seen.has(id)) continue;
    seen.add(id);

    const authorRef = w.author?.__ref;
    const authorObj = authorRef ? apollo[authorRef] : null;
    const author = authorObj?.activityName || authorObj?.name || 'カクヨム作者';

    items.push({
      ncode: id,
      title: String(w.title || '無題'),
      author: String(author),
      summary: String(w.introduction || w.catchphrase || '').trim(),
      keywords: Array.isArray(w.tagLabels) ? w.tagLabels.slice(0, 4) : [],
      episodeCount: Number(w.publicEpisodeCount || 0),
      length: Number(w.totalCharacterCount || 0),
      serialStatus: w.serialStatus === 'COMPLETED' ? 'completed' : 'ongoing',
      url: `https://kakuyomu.jp/works/${id}`,
    });

    if (items.length >= limit) break;
  }

  return items;
}

/**
 * Directly fetches Kakuyomu novel TOC & a slice of chapters [startIndex .. startIndex + maxChapters) on-device.
 */
export async function fetchKakuyomuDirect(
  workIdRaw: string,
  maxChapters = 5,
  startIndex = 0
): Promise<{
  title: string;
  author: string;
  summary: string;
  accentColor: string;
  sourceUrl: string;
  totalEpisodes: number;
  serialStatus: 'ongoing' | 'completed';
  chapters: Chapter[];
}> {
  const workId = String(workIdRaw || '').replace(/[^0-9]/g, '');
  if (!workId) throw new Error('无效的カクヨム作品 ID');

  const workUrl = `https://kakuyomu.jp/works/${workId}`;
  const res = await fetch(workUrl, { headers: { 'User-Agent': MOBILE_UA } });
  if (!res.ok) {
    throw new Error(`无法加载作品主页 (HTTP ${res.status})`);
  }

  const html = await res.text();
  const nextDataMatch = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
  );
  if (!nextDataMatch) {
    throw new Error('未能解析作品目录');
  }

  const nextJson = JSON.parse(nextDataMatch[1]);
  const apollo = nextJson?.props?.pageProps?.__APOLLO_STATE__ || {};
  const workObj: any =
    apollo[`Work:${workId}`] ||
    Object.values(apollo).find((v: any) => v?.__typename === 'Work');

  const title = workObj?.title || `カクヨム作品 (${workId})`;
  const authorRef = workObj?.author?.__ref;
  const author = (authorRef && apollo[authorRef]?.activityName) || 'カクヨム作者';
  const summary = String(workObj?.introduction || workObj?.catchphrase || '').trim();

  const episodeList: { id: string; title: string }[] = [];
  const tocRefs = workObj?.tableOfContents || [];
  for (const tocRef of tocRefs) {
    const tocNode = tocRef?.__ref ? apollo[tocRef.__ref] : null;
    if (!tocNode) continue;
    for (const epRef of tocNode.episodeUnions || []) {
      const ep = epRef?.__ref ? apollo[epRef.__ref] : null;
      if (ep?.id) {
        episodeList.push({ id: String(ep.id), title: String(ep.title || '無題') });
      }
    }
  }

  if (episodeList.length === 0) {
    for (const val of Object.values(apollo) as any[]) {
      if (val && val.__typename === 'Episode' && val.id) {
        episodeList.push({ id: String(val.id), title: String(val.title || '無題') });
      }
    }
  }

  const safeStart = Math.max(0, Number(startIndex) || 0);
  const safeCount = Math.min(Math.max(Number(maxChapters) || 5, 1), 10);
  const toFetch = episodeList.slice(safeStart, safeStart + safeCount);
  const chapters: Chapter[] = [];

  for (let i = 0; i < toFetch.length; i++) {
    const ep = toFetch[i];
    try {
      const epUrl = `https://kakuyomu.jp/works/${workId}/episodes/${ep.id}`;
      const epRes = await fetch(epUrl, { headers: { 'User-Agent': MOBILE_UA } });
      if (!epRes.ok) continue;
      const epHtml = await epRes.text();

      // Extract .widget-episodeBody HTML block
      const bodyStart = epHtml.search(/<div[^>]*class=["'][^"']*widget-episodeBody[^"']*["'][^>]*>/i);
      let bodyHtml = '';
      if (bodyStart >= 0) {
        const slice = epHtml.slice(bodyStart);
        // Stop before episode footer / next section
        const endIdx = slice.search(/<\/div>\s*(?:<\/div>|<div[^>]*id=["']contentMain-nextEpisode|<footer|<aside)/i);
        bodyHtml = endIdx > 0 ? slice.slice(0, endIdx) : slice.slice(0, 60000);
      }
      const content = htmlFragmentToAozora(bodyHtml);
      if (content) {
        chapters.push({
          id: `ch-${safeStart + i + 1}`,
          title: ep.title,
          content,
        });
      }
    } catch {
      // Skip transient episode fetch error
    }
  }

  if (chapters.length === 0 && safeStart === 0) {
    throw new Error('未能提取到该作品的章节正文');
  }

  return {
    title,
    author,
    summary,
    accentColor: '#3A5A78',
    sourceUrl: workUrl,
    totalEpisodes: episodeList.length,
    serialStatus: workObj?.serialStatus === 'COMPLETED' ? 'completed' : 'ongoing',
    chapters,
  };
}
