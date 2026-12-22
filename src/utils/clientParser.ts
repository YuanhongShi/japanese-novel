import JSZip from 'jszip';
import { Chapter } from '../types';

function stripHtmlToAozora(html: string): string {
  // Convert <ruby>漢字<rt>かんじ</rt></ruby> (with optional <rb>/<rp>) to ｜漢字《かんじ》
  let out = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<rp>[\s\S]*?<\/rp>/gi, '')
    .replace(
      /<ruby[^>]*>([\s\S]*?)<\/ruby>/gi,
      (_, inner: string) => {
        const cleaned = inner
          .replace(/<rb[^>]*>/gi, '')
          .replace(/<\/rb>/gi, '')
          .replace(/([^<>]+)<rt[^>]*>([^<>]+)<\/rt>/gi, '｜$1《$2》');
        return cleaned.replace(/<[^>]+>/g, '');
      }
    )
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/［＃[^］]*］/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return out;
}

export function splitTextToChapters(text: string, fallbackTitle = '第 1 章'): Chapter[] {
  const cleaned = text
    .replace(/\r\n/g, '\n')
    .replace(/［＃[^］]*］/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!cleaned) {
    return [{ id: 'ch-1', title: fallbackTitle, content: '' }];
  }

  const lines = cleaned.split('\n');
  const headingRegex =
    /^(?:第[一二三四五六七八九十百千0-9０-９]+[章話回節部幕編夜篇段]|プロローグ|エピローグ|序章|終章|[一二三四五六七八九十]{1,3}[\s　]*$|Chapter\s+\d+)/i;

  const chapters: Chapter[] = [];
  let title = fallbackTitle;
  let buf: string[] = [];

  for (const line of lines) {
    const t = line.trim();
    if (t.length > 0 && t.length <= 32 && headingRegex.test(t)) {
      if (buf.join('\n').trim().length > 80) {
        chapters.push({
          id: `ch-${chapters.length + 1}`,
          title,
          content: buf.join('\n').trim(),
        });
        buf = [];
      }
      title = t;
    } else {
      buf.push(line);
    }
  }

  if (buf.join('\n').trim().length > 0) {
    chapters.push({
      id: `ch-${chapters.length + 1}`,
      title,
      content: buf.join('\n').trim(),
    });
  }

  return chapters.length > 0 ? chapters : [{ id: 'ch-1', title: fallbackTitle, content: cleaned }];
}

/**
 * Pure client-side EPUB parser using JSZip (works offline without the companion server).
 */
export async function parseEpubClientSide(
  arrayBuffer: ArrayBuffer,
  filename: string
): Promise<{ title: string; author: string; chapters: Chapter[] }> {
  const zip = await JSZip.loadAsync(arrayBuffer);
  let title = filename.replace(/\.epub$/i, '');
  let author = 'EPUB';
  const chapters: Chapter[] = [];

  let opfPath = '';
  const containerEntry = zip.file('META-INF/container.xml');
  if (containerEntry) {
    const xml = await containerEntry.async('string');
    const m = xml.match(/full-path=["']([^"']+)["']/i);
    if (m) opfPath = m[1];
  }

  const orderedPaths: string[] = [];
  if (opfPath && zip.file(opfPath)) {
    const opf = await zip.file(opfPath)!.async('string');
    const baseDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
    const titleMatch = opf.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i);
    const authorMatch = opf.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i);
    if (titleMatch?.[1]) title = titleMatch[1].trim();
    if (authorMatch?.[1]) author = authorMatch[1].trim();

    const manifest = new Map<string, string>();
    const itemRegex = /<item\s+[^>]*>/gi;
    let m: RegExpExecArray | null;
    while ((m = itemRegex.exec(opf)) !== null) {
      const tag = m[0];
      const idM = tag.match(/id=["']([^"']+)["']/i);
      const hrefM = tag.match(/href=["']([^"']+)["']/i);
      if (idM && hrefM) {
        manifest.set(idM[1], decodeURIComponent(hrefM[1]));
      }
    }

    const refRegex = /<itemref\s+[^>]*idref=["']([^"']+)["']/gi;
    while ((m = refRegex.exec(opf)) !== null) {
      const href = manifest.get(m[1]);
      if (href && /\.x?html?$/i.test(href)) {
        orderedPaths.push(baseDir + href);
      }
    }
  }

  const filesToRead =
    orderedPaths.length > 0
      ? orderedPaths
      : Object.keys(zip.files)
          .filter((n) => /\.x?html?$/i.test(n) && !n.toLowerCase().includes('nav'))
          .sort();

  for (const p of filesToRead) {
    const entry = zip.file(p);
    if (!entry) continue;
    const html = await entry.async('string');
    const hMatch = html.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
    const chTitle = hMatch
      ? hMatch[1].replace(/<[^>]+>/g, '').trim().slice(0, 36)
      : `第 ${chapters.length + 1} 章`;
    const content = stripHtmlToAozora(html);
    if (content.length >= 20) {
      chapters.push({
        id: `ch-${chapters.length + 1}`,
        title: chTitle || `第 ${chapters.length + 1} 章`,
        content,
      });
    }
  }

  return {
    title,
    author,
    chapters:
      chapters.length > 0
        ? chapters
        : [{ id: 'ch-1', title: '正文', content: '未能解析到 EPUB 章节内容。' }],
  };
}
