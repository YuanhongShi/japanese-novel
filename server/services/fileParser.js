import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import JSZip from 'jszip';
import iconv from 'iconv-lite';
import * as cheerio from 'cheerio';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CMAP_URL = pathToFileURL(
  path.resolve(__dirname, '../node_modules/pdfjs-dist/cmaps/') + '/'
).href;
const STANDARD_FONT_URL = pathToFileURL(
  path.resolve(__dirname, '../node_modules/pdfjs-dist/standard_fonts/') + '/'
).href;

/**
 * Convert HTML ruby tags inside a cheerio container to Aozora ruby notation: ｜漢字《かんじ》
 */
export function htmlToAozoraText(html) {
  const $ = cheerio.load(html);
  $('script, style, head, nav, header, footer').remove();

  // Convert <ruby> tags cleanly
  $('ruby').each((_, el) => {
    const $el = $(el);
    $el.find('rp').remove();
    let result = '';
    const children = $el.contents().toArray();
    let pendingBase = '';

    for (const node of children) {
      if (node.type === 'text') {
        pendingBase += node.data || '';
      } else if (node.name === 'rb') {
        pendingBase += $(node).text();
      } else if (node.name === 'rt') {
        const rt = $(node).text().trim();
        const base = pendingBase.trim();
        if (base && rt) {
          result += `｜${base}《${rt}》`;
        } else {
          result += pendingBase;
        }
        pendingBase = '';
      } else {
        pendingBase += $(node).text();
      }
    }
    result += pendingBase;
    $el.replaceWith(result);
  });

  // Preserve paragraph breaks
  $('br').replaceWith('\n');
  $('p, div, h1, h2, h3, h4, li').each((_, el) => {
    $(el).append('\n');
  });

  const rawText = $('body').length ? $('body').text() : $.root().text();
  return normalizeNovelText(rawText);
}

export function normalizeNovelText(text = '') {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    // Remove Aozora layout notes like ［＃「...」は中見出し］
    .replace(/［＃[^］]*］/g, '')
    // Collapse excessive blank lines
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Split a long plain text into readable chapters by common Japanese chapter headings
 * or fixed-size chunks if no chapter headings exist.
 */
export function splitIntoChapters(text, fallbackTitle = '正文') {
  const cleaned = normalizeNovelText(text);
  if (!cleaned) {
    return [{ id: 'ch-1', title: fallbackTitle, content: '' }];
  }

  const lines = cleaned.split('\n');
  const headingRegex =
    /^(?:第[一二三四五六七八九十百千0-9０-９]+[章話回節部幕編夜篇段]|プロローグ|エピローグ|序章|終章|あとがき|[一二三四五六七八九十]{1,3}[\s　]*$|Chapter\s+\d+)/i;

  const chapters = [];
  let currentTitle = fallbackTitle;
  let currentLines = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length > 0 && trimmed.length <= 36 && headingRegex.test(trimmed)) {
      if (currentLines.join('\n').trim().length > 80) {
        chapters.push({
          id: `ch-${chapters.length + 1}`,
          title: currentTitle,
          content: currentLines.join('\n').trim(),
        });
        currentLines = [];
      }
      currentTitle = trimmed;
    } else {
      currentLines.push(line);
    }
  }

  if (currentLines.join('\n').trim().length > 0) {
    chapters.push({
      id: `ch-${chapters.length + 1}`,
      title: currentTitle,
      content: currentLines.join('\n').trim(),
    });
  }

  // If still just 1 huge chapter (> 12,000 chars), chunk into comfortable reading sections
  if (chapters.length === 1 && chapters[0].content.length > 12000) {
    const paragraphs = chapters[0].content.split('\n');
    const chunked = [];
    let buf = [];
    let len = 0;
    for (const p of paragraphs) {
      buf.push(p);
      len += p.length;
      if (len >= 5000) {
        chunked.push({
          id: `ch-${chunked.length + 1}`,
          title: `第 ${chunked.length + 1} 部分`,
          content: buf.join('\n').trim(),
        });
        buf = [];
        len = 0;
      }
    }
    if (buf.length > 0) {
      chunked.push({
        id: `ch-${chunked.length + 1}`,
        title: `第 ${chunked.length + 1} 部分`,
        content: buf.join('\n').trim(),
      });
    }
    return chunked;
  }

  return chapters.length > 0
    ? chapters
    : [{ id: 'ch-1', title: fallbackTitle, content: cleaned }];
}

/**
 * Parse TXT buffer (supports UTF-8 and Shift-JIS, including Aozora Bunko txt files).
 */
export function parseTxtBuffer(buffer, filename = 'novel.txt') {
  let text = buffer.toString('utf8');
  // Detect Shift-JIS if UTF-8 decoding produced replacement characters
  const badChars = (text.match(/\uFFFD/g) || []).length;
  if (badChars > 5) {
    text = iconv.decode(buffer, 'Shift_JIS');
  }

  // Strip Aozora Bunko explanatory dashed header if present
  const dashedMatch = text.match(/[-ー]{20,}[\s\S]*?[-ー]{20,}/);
  let title = filename.replace(/\.txt$/i, '');
  let author = 'ローカルインポート';

  if (dashedMatch) {
    const beforeDash = text.slice(0, dashedMatch.index).trim().split(/\r?\n/).filter(Boolean);
    if (beforeDash[0]) title = beforeDash[0].trim();
    if (beforeDash[1]) author = beforeDash[1].trim();
    text = text.slice(dashedMatch.index + dashedMatch[0].length);
  }

  // Strip Aozora Bunko footer starting with 底本：
  const footerIdx = text.lastIndexOf('\n底本：');
  if (footerIdx > text.length * 0.6) {
    text = text.slice(0, footerIdx);
  }

  const chapters = splitIntoChapters(text, '第 1 章');
  return {
    title,
    author,
    format: 'txt',
    chapters,
  };
}

/**
 * Parse EPUB buffer via JSZip + cheerio, preserving <ruby> furigana tags.
 */
export async function parseEpubBuffer(buffer, filename = 'novel.epub') {
  const zip = await JSZip.loadAsync(buffer);
  let opfPath = '';

  const containerFile = zip.file('META-INF/container.xml');
  if (containerFile) {
    const containerXml = await containerFile.async('string');
    const match = containerXml.match(/full-path=["']([^"']+)["']/i);
    if (match) opfPath = match[1];
  }

  let title = filename.replace(/\.epub$/i, '');
  let author = 'EPUB';
  const chapters = [];

  if (opfPath && zip.file(opfPath)) {
    const opfXml = await zip.file(opfPath).async('string');
    const $opf = cheerio.load(opfXml, { xmlMode: true });
    const baseDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';

    const dcTitle = $opf('dc\\:title, title').first().text().trim();
    const dcCreator = $opf('dc\\:creator, creator').first().text().trim();
    if (dcTitle) title = dcTitle;
    if (dcCreator) author = dcCreator;

    const manifest = new Map();
    $opf('manifest item').each((_, el) => {
      const id = $opf(el).attr('id');
      const href = $opf(el).attr('href');
      const mediaType = $opf(el).attr('media-type') || '';
      if (id && href) {
        manifest.set(id, { href: decodeURIComponent(href), mediaType });
      }
    });

    const spineIds = [];
    $opf('spine itemref').each((_, el) => {
      const idref = $opf(el).attr('idref');
      if (idref) spineIds.push(idref);
    });

    for (const idref of spineIds) {
      const item = manifest.get(idref);
      if (!item || (!item.mediaType.includes('html') && !item.href.match(/\.x?html?$/i))) {
        continue;
      }
      const fullPath = baseDir + item.href;
      const entry = zip.file(fullPath) || zip.file(item.href);
      if (!entry) continue;

      const html = await entry.async('string');
      const $doc = cheerio.load(html);
      const heading =
        $doc('h1, h2, h3, title').first().text().trim() || `第 ${chapters.length + 1} 章`;
      const content = htmlToAozoraText(html);

      if (content.length >= 20) {
        chapters.push({
          id: `ch-${chapters.length + 1}`,
          title: heading.slice(0, 40),
          content,
        });
      }
    }
  }

  // Fallback if OPF spine was empty: scan all xhtml/html files alphabetically
  if (chapters.length === 0) {
    const htmlFiles = Object.keys(zip.files)
      .filter((name) => /\.x?html?$/i.test(name) && !name.toLowerCase().includes('nav'))
      .sort();
    for (const filePath of htmlFiles) {
      const html = await zip.file(filePath).async('string');
      const content = htmlToAozoraText(html);
      if (content.length >= 20) {
        chapters.push({
          id: `ch-${chapters.length + 1}`,
          title: `第 ${chapters.length + 1} 章`,
          content,
        });
      }
    }
  }

  return {
    title,
    author,
    format: 'epub',
    chapters:
      chapters.length > 0
        ? chapters
        : [{ id: 'ch-1', title: '正文', content: '未能从该 EPUB 中提取到正文文本。' }],
  };
}

/**
 * Parse PDF buffer using pdfjs-dist with CJK CMaps enabled for accurate Japanese extraction.
 */
export async function parsePdfBuffer(buffer, filename = 'novel.pdf') {
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(buffer);

  const loadingTask = pdfjsLib.getDocument({
    data,
    cMapUrl: CMAP_URL,
    cMapPacked: true,
    standardFontDataUrl: STANDARD_FONT_URL,
    useSystemFonts: true,
    verbosity: 0,
  });

  const pdfDoc = await loadingTask.promise;
  let title = filename.replace(/\.pdf$/i, '');
  let author = 'PDF インポート';

  try {
    const meta = await pdfDoc.getMetadata();
    if (meta?.info?.Title && meta.info.Title.trim()) {
      title = meta.info.Title.trim();
    }
    if (meta?.info?.Author && meta.info.Author.trim()) {
      author = meta.info.Author.trim();
    }
  } catch {
    // Ignore metadata read errors
  }

  const pageTexts = [];
  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const textContent = await page.getTextContent();
    let lastY = null;
    let lastX = null;
    let pageStr = '';

    for (const item of textContent.items) {
      if (!('str' in item)) continue;
      const str = item.str;
      if (!str && !item.hasEOL) continue;

      const x = item.transform?.[4] ?? 0;
      const y = item.transform?.[5] ?? 0;

      if (lastY !== null) {
        const dy = Math.abs(y - lastY);
        const dx = Math.abs(x - lastX);
        // Heuristic: line break on horizontal text (dy > 6) or column break on vertical Japanese PDF (dx > 14 && dy > 20)
        if (dy > 10 && dx < 120) {
          pageStr += '\n';
        } else if (dx > 18 && dy > 30) {
          pageStr += '\n';
        }
      }
      pageStr += str;
      if (item.hasEOL) {
        pageStr += '\n';
      }
      lastX = x;
      lastY = y;
    }

    const cleanedPage = pageStr.replace(/\n{3,}/g, '\n\n').trim();
    if (cleanedPage) {
      pageTexts.push(cleanedPage);
    }
  }

  const fullText = pageTexts.join('\n\n');
  if (!fullText.trim()) {
    return {
      title,
      author,
      format: 'pdf',
      pageCount: pdfDoc.numPages,
      chapters: [
        {
          id: 'ch-1',
          title: '提示',
          content:
            '该 PDF 文件似乎是纯扫描图片版（不含可选中文本层），暂时无法直接提取文字。建议使用带有文本层的 PDF、EPUB 或 TXT 格式小说。',
        },
      ],
    };
  }

  // Group pages into chapters (or split by Japanese chapter headings)
  let chapters = splitIntoChapters(fullText, '第 1 章');
  if (chapters.length === 1 && pageTexts.length > 10) {
    chapters = [];
    const pagesPerChapter = 8;
    for (let i = 0; i < pageTexts.length; i += pagesPerChapter) {
      const startP = i + 1;
      const endP = Math.min(i + pagesPerChapter, pageTexts.length);
      chapters.push({
        id: `ch-${chapters.length + 1}`,
        title: `P.${startP} - P.${endP}`,
        content: pageTexts.slice(i, i + pagesPerChapter).join('\n\n'),
      });
    }
  }

  return {
    title,
    author,
    format: 'pdf',
    pageCount: pdfDoc.numPages,
    chapters,
  };
}
