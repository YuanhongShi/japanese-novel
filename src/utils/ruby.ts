import { FuriganaMode, ReaderSettings } from '../types';
import { READER_THEMES } from '../constants/theme';

export interface RubySegment {
  type: 'text' | 'ruby';
  text: string;
  reading?: string;
}

/**
 * Parses Aozora-style ruby text:
 * - Explicit base: ｜漢字《かんじ》
 * - Implicit kanji base: 漢字《かんじ》
 */
export function parseRubySegments(line: string): RubySegment[] {
  const segments: RubySegment[] = [];
  const regex = /｜([^｜《》\n]+)《([^《》\n]+)》|([\u4e00-\u9faf\u3400-\u4dbf々〆ヶ]+)《([^《》\n]+)》/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        text: line.slice(lastIndex, match.index),
      });
    }
    const base = match[1] || match[3];
    const reading = match[2] || match[4];
    segments.push({
      type: 'ruby',
      text: base,
      reading,
    });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < line.length) {
    segments.push({
      type: 'text',
      text: line.slice(lastIndex),
    });
  }

  return segments;
}

/**
 * Strips all Aozora ruby notation leaving clean plain Japanese text for TTS / lookup / sentence matching.
 */
export function stripRuby(text: string): string {
  if (!text) return '';
  return text
    .replace(/｜([^｜《》\n]+)《[^《》\n]+》/g, '$1')
    .replace(/([\u4e00-\u9faf\u3400-\u4dbf々〆ヶ]+)《[^《》\n]+》/g, '$1')
    .replace(/《[^《》\n]+》/g, '');
}

/**
 * Checks whether a text already contains ruby annotations.
 */
export function hasRubyAnnotations(text: string): boolean {
  return /《[^《》\n]+》/.test(text);
}

/**
 * Splits chapter content into clickable sentences while keeping paragraph grouping.
 * Each sentence keeps both its ruby-rich source and plain text for TTS / lookup.
 */
export interface ParsedSentence {
  index: number;
  paragraphIndex: number;
  raw: string;
  plain: string;
}

export function extractSentences(chapterContent: string): ParsedSentence[] {
  const paragraphs = chapterContent
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const sentences: ParsedSentence[] = [];
  let globalIdx = 0;

  paragraphs.forEach((para, pIdx) => {
    // Split Japanese sentences after 。！？ while keeping closing quotes 」』） attached
    const parts = para.match(/[^。！？\n]+[。！？]*[」』）】]?/g) || [para];
    for (const part of parts) {
      const raw = part.trim();
      if (!raw) continue;
      const plain = stripRuby(raw).trim();
      if (!plain) continue;
      sentences.push({
        index: globalIdx++,
        paragraphIndex: pIdx,
        raw,
        plain,
      });
    }
  });

  return sentences;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderRubyHtml(raw: string, counter?: { value: number }): string {
  const segments = parseRubySegments(raw);
  return segments
    .map((seg) => {
      if (seg.type === 'ruby' && seg.reading) {
        const idxAttr = counter ? ` data-i="${counter.value++}"` : '';
        return `<ruby class="u r"${idxAttr} data-t="${escapeHtml(seg.text)}">${escapeHtml(
          seg.text
        )}<rt>${escapeHtml(seg.reading)}</rt></ruby>`;
      }
      if (!counter) {
        return escapeHtml(seg.text);
      }
      // Wrap each character unit cleanly so custom red-range touch/mouse selection works down to 1 char
      return Array.from(seg.text)
        .map((ch) => {
          const idx = counter.value++;
          return `<span class="u" data-i="${idx}" data-t="${escapeHtml(ch)}">${escapeHtml(
            ch
          )}</span>`;
        })
        .join('');
    })
    .join('');
}

/**
 * Builds the complete HTML document for the cross-platform Japanese novel reader (used in Native WebView).
 * Uses a custom translucent vermilion-red range selection engine so iOS never shows default blue
 * highlights or native Copy/Look Up callout popups.
 */
export interface NoteHighlight {
  id: string;
  quote?: string;
  startUnit?: number;
  endUnit?: number;
  scrollProgress?: number;
  tag?: string;
}

export function buildReaderHtml(params: {
  chapterTitle: string;
  sentences: ParsedSentence[];
  settings: ReaderSettings;
  speakingSentenceIndex: number | null;
  initialScrollProgress?: number;
  isLastChapter?: boolean;
  isFinished?: boolean;
  canAppendChapters?: boolean;
  appendLabel?: string;
  noteHighlights?: NoteHighlight[];
}): string {
  const {
    chapterTitle,
    sentences,
    settings,
    speakingSentenceIndex,
    initialScrollProgress = 0,
    isLastChapter = true,
    isFinished = false,
    canAppendChapters = false,
    appendLabel = '＋ 追加后续 5 章',
    noteHighlights = [],
  } = params;
  const palette = READER_THEMES[settings.theme];
  const isVertical = settings.writingMode === 'vertical';

  // Group sentences back into paragraphs
  const paraMap = new Map<number, ParsedSentence[]>();
  for (const s of sentences) {
    if (!paraMap.has(s.paragraphIndex)) {
      paraMap.set(s.paragraphIndex, []);
    }
    paraMap.get(s.paragraphIndex)!.push(s);
  }

  const unitCounter = { value: 0 };
  let bodyParagraphs = '';
  for (const [, paraSentences] of paraMap.entries()) {
    const inner = paraSentences
      .map((s) => {
        const activeClass = speakingSentenceIndex === s.index ? ' speaking' : '';
        return `<span class="sent${activeClass}" data-idx="${s.index}" data-plain="${escapeHtml(
          s.plain
        )}">${renderRubyHtml(s.raw, unitCounter)}</span>`;
      })
      .join('');
    bodyParagraphs += `<p>${inner}</p>\n`;
  }

  const rubyCss =
    settings.furiganaMode === 'hide'
      ? 'rt { display: none; }'
      : settings.furiganaMode === 'tap'
      ? 'rt { opacity: 0; transition: opacity 0.18s; } ruby.revealed rt { opacity: 1; }'
      : 'rt { opacity: 1; }';

  const selEdgeStyle = isVertical
    ? `border-left: 2px solid ${palette.highlightBorder};`
    : `border-bottom: 2px solid ${palette.highlightBorder};`;

  const selStartEdge = isVertical
    ? `border-top: 2px solid ${palette.accent}; border-radius: 3px 3px 0 0;`
    : `border-left: 2px solid ${palette.accent}; border-radius: 4px 0 0 4px;`;

  const selEndEdge = isVertical
    ? `border-bottom: 2px solid ${palette.accent}; border-radius: 0 0 3px 3px;`
    : `border-right: 2px solid ${palette.accent}; border-radius: 0 4px 4px 0;`;

  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<style>
  * {
    box-sizing: border-box;
    -webkit-tap-highlight-color: transparent;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
  }
  html, body {
    margin: 0;
    padding: 0;
    background: ${palette.bg};
    color: ${palette.text};
    font-family: "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", "Songti SC", Georgia, serif;
    font-size: ${settings.fontSize}px;
    line-height: ${settings.lineHeight};
    height: 100%;
    overflow-x: ${isVertical ? 'auto' : 'hidden'};
    overflow-y: ${isVertical ? 'hidden' : 'auto'};
    -webkit-overflow-scrolling: touch;
  }
  #reader {
    position: relative;
    ${
      isVertical
        ? `writing-mode: vertical-rl;
           -webkit-writing-mode: vertical-rl;
           text-orientation: mixed;
           height: 100vh;
           padding: 38px 28px 36px 28px;
           min-width: 100vw;`
        : `writing-mode: horizontal-tb;
           max-width: 720px;
           margin: 0 auto;
           padding: 24px 30px 110px 20px;`
    }
  }
  h1.chapter-title {
    font-size: 1.35em;
    font-weight: 700;
    color: ${palette.text};
    margin: ${isVertical ? '0 0 0 1.8em' : '0 0 1.2em 0'};
    padding-bottom: ${isVertical ? '0' : '0.45em'};
    padding-left: ${isVertical ? '0.45em' : '0'};
    border-bottom: ${isVertical ? 'none' : `1px solid ${palette.border}`};
    border-left: ${isVertical ? `2px solid ${palette.accent}` : 'none'};
    letter-spacing: 0.08em;
  }
  p {
    margin: ${isVertical ? '0 0 0 1.1em' : '0 0 1.05em 0'};
    text-indent: 1em;
    text-align: justify;
    letter-spacing: 0.03em;
  }
  ruby {
    ruby-position: over;
  }
  rt {
    font-size: 0.52em;
    color: ${palette.ruby};
    font-weight: 400;
    pointer-events: none;
  }
  ${rubyCss}
  .u {
    transition: background-color 0.08s ease;
  }
  .u.noted {
    background-color: ${settings.theme === 'dark' ? 'rgba(224, 107, 88, 0.22)' : 'rgba(184, 59, 42, 0.14)'};
    ${isVertical ? `border-left: 2px solid ${palette.highlightBorder};` : `border-bottom: 2px solid ${palette.highlightBorder};`}
    cursor: pointer;
  }
  .u.noted-start {
    ${isVertical ? 'border-radius: 3px 3px 0 0;' : 'border-radius: 3px 0 0 3px;'}
  }
  .u.noted-end {
    ${isVertical ? 'border-radius: 0 0 3px 3px;' : 'border-radius: 0 3px 3px 0;'}
  }
  /* Inline vermilion bookmark badge for position-based reading notes */
  #bookmark-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 40;
    writing-mode: horizontal-tb;
  }
  .note-bookmark {
    position: absolute;
    pointer-events: auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 28px;
    padding: 0;
    border: none;
    background: transparent;
    cursor: pointer;
    transition: opacity 0.14s ease;
  }
  .note-bookmark:active {
    opacity: 0.7;
  }
  .u.sel {
    background-color: ${palette.highlightBg};
    ${selEdgeStyle}
  }
  .u.sel-start {
    ${selStartEdge}
  }
  .u.sel-end {
    ${selEndEdge}
  }
  .u.sel-start.sel-end {
    border-radius: 4px;
  }
  .sent.speaking {
    background-color: ${palette.speakingBg};
    border-radius: 4px;
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
  }
  #selection-bar {
    position: fixed;
    bottom: 18px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 999;
    display: none;
    align-items: center;
    gap: 6px;
    background: rgba(34, 30, 27, 0.95);
    color: #fff;
    padding: 7px 10px 7px 12px;
    border-radius: 999px;
    font-family: -apple-system, BlinkMacSystemFont, sans-serif;
    box-shadow: 0 8px 26px rgba(184, 59, 42, 0.22), 0 4px 14px rgba(0,0,0,0.26);
    border: 1px solid rgba(184, 59, 42, 0.42);
    writing-mode: horizontal-tb;
    max-width: 94vw;
  }
  #selection-preview {
    font-size: 13px;
    color: #FBEAE7;
    max-width: 28vw;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
  }
  .sel-btn {
    border: none;
    border-radius: 999px;
    padding: 7px 12px;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }
  #btn-lookup {
    background: ${palette.accent};
    color: #fff;
  }
  #btn-speak {
    background: rgba(255,255,255,0.14);
    color: #fff;
  }
  #btn-clear {
    background: transparent;
    color: rgba(255,255,255,0.72);
    padding: 6px 8px;
  }
  /* Draggable vermilion red selection handles with generous 44px touch targets */
  .sel-handle {
    position: fixed;
    z-index: 950;
    display: none;
    width: 44px;
    height: 44px;
    touch-action: none;
    align-items: center;
    justify-content: center;
    pointer-events: auto;
  }
  .sel-handle-knob {
    width: 15px;
    height: 15px;
    border-radius: 50%;
    background: ${palette.accent};
    border: 2.5px solid #FFFFFF;
    box-shadow: 0 2px 8px rgba(184, 59, 42, 0.45);
    position: relative;
  }
  .sel-handle-stem {
    position: absolute;
    background: ${palette.accent};
    border-radius: 2px;
  }
  .sel-handle.horizontal-start .sel-handle-knob {
    transform: translateY(-10px);
  }
  .sel-handle.horizontal-end .sel-handle-knob {
    transform: translateY(10px);
  }
  .sel-handle.vertical-start .sel-handle-knob {
    transform: translateX(10px);
  }
  .sel-handle.vertical-end .sel-handle-knob {
    transform: translateX(-10px);
  }
  /* End-of-chapter / End-of-book Colophon Card */
  .colophon {
    writing-mode: horizontal-tb;
    margin: ${isVertical ? 'auto 2.2em auto 1.2em' : '2.4em auto 1.2em auto'};
    padding: 22px 18px;
    border-radius: 16px;
    border: 1px dashed ${palette.border};
    background: ${palette.panelBg};
    text-align: center;
    font-family: -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif;
    ${isVertical ? 'min-width: 220px; align-self: center;' : 'max-width: 420px;'}
  }
  .colophon-ornament {
    font-family: "Hiragino Mincho ProN", "Yu Mincho", serif;
    font-size: 14px;
    color: ${palette.muted};
    letter-spacing: 0.3em;
    margin-bottom: 12px;
  }
  .colophon-stamp {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 48px;
    height: 48px;
    border-radius: 24px;
    border: 2px solid ${palette.accent};
    color: ${palette.accent};
    font-family: "Hiragino Mincho ProN", serif;
    font-size: 16px;
    font-weight: 800;
    margin-bottom: 10px;
  }
  .colophon-status {
    font-size: 14px;
    font-weight: 700;
    color: ${palette.text};
    margin-bottom: 12px;
  }
  .colophon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    border: none;
    border-radius: 999px;
    padding: 11px 22px;
    font-size: 14px;
    font-weight: 700;
    cursor: pointer;
    background: ${palette.accent};
    color: #FFFFFF;
    box-shadow: 0 4px 12px rgba(184, 59, 42, 0.25);
  }
  .colophon-btn-secondary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid ${palette.border};
    border-radius: 999px;
    padding: 8px 16px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    background: transparent;
    color: ${palette.muted};
    margin-top: 8px;
  }
</style>
</head>
<body>
  <article id="reader">
    <div id="bookmark-layer"></div>
    <h1 class="chapter-title">${escapeHtml(chapterTitle)}</h1>
    ${bodyParagraphs}
    <div id="book-colophon" class="colophon">
      <div id="colophon-next-box" style="display:${isLastChapter ? 'none' : 'block'}">
        <div class="colophon-ornament">— 本章完 —</div>
        <button id="btn-next-ch" class="colophon-btn">继续阅读下一章 →</button>
      </div>
      <div id="colophon-last-box" style="display:${isLastChapter ? 'block' : 'none'}">
        <div class="colophon-ornament">${canAppendChapters ? '— 当前已读至最新下载章 —' : '— 完 —'}</div>
        ${
          canAppendChapters
            ? `<div style="margin-bottom:12px;">
                 <button id="btn-append-ch" class="colophon-btn" style="background:#2D4A6A;box-shadow:0 4px 12px rgba(45,74,106,0.22);">${escapeHtml(appendLabel)}</button>
               </div>`
            : ''
        }
        <div id="colophon-finished-box" style="display:${isFinished ? 'block' : 'none'}">
          <div class="colophon-stamp">読了</div>
          <div class="colophon-status">已标记为「已读完」</div>
          <button id="btn-unfinish" class="colophon-btn-secondary">取消已读完标记</button>
        </div>
        <div id="colophon-unread-box" style="display:${isFinished ? 'none' : 'block'}">
          ${canAppendChapters ? '' : '<div class="colophon-status">恭喜读到全书末尾</div>'}
          <button id="btn-finish" class="${canAppendChapters ? 'colophon-btn-secondary' : 'colophon-btn'}">✓ 标记为已读完</button>
        </div>
      </div>
    </div>
  </article>
  <div id="handle-start" class="sel-handle ${isVertical ? 'vertical-start' : 'horizontal-start'}">
    <div class="sel-handle-knob"></div>
  </div>
  <div id="handle-end" class="sel-handle ${isVertical ? 'vertical-end' : 'horizontal-end'}">
    <div class="sel-handle-knob"></div>
  </div>
  <div id="selection-bar">
    <span id="selection-preview"></span>
    <button id="btn-lookup" class="sel-btn">解释</button>
    <button id="btn-note" class="sel-btn" style="background:rgba(255,255,255,0.16);color:#fff;">笔记</button>
    <button id="btn-speak" class="sel-btn">朗读</button>
    <button id="btn-clear" class="sel-btn">✕</button>
  </div>
  <script>
    (function() {
      const isVertical = ${isVertical ? 'true' : 'false'};
      const reader = document.getElementById('reader');
      const bar = document.getElementById('selection-bar');
      const preview = document.getElementById('selection-preview');
      const btnLookup = document.getElementById('btn-lookup');
      const btnNote = document.getElementById('btn-note');
      const btnSpeak = document.getElementById('btn-speak');
      const btnClear = document.getElementById('btn-clear');
      const handleStart = document.getElementById('handle-start');
      const handleEnd = document.getElementById('handle-end');

      const units = Array.from(document.querySelectorAll('.u'));
      let selStart = null;
      let selEnd = null;
      let activeDragMode = null; // 'longpress' | 'start' | 'end' | null
      let dragAnchor = null;
      let pressTimer = null;
      let touchStartX = 0;
      let touchStartY = 0;
      let longPressFired = false;

      function post(payload) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      }

      function unitFromPoint(x, y) {
        // Temporarily hide handles so elementFromPoint hits the underlying text unit
        const prevStartPE = handleStart.style.pointerEvents;
        const prevEndPE = handleEnd.style.pointerEvents;
        handleStart.style.pointerEvents = 'none';
        handleEnd.style.pointerEvents = 'none';
        let el = document.elementFromPoint(x, y);
        // If user dragged slightly into margin/gap between lines, probe tiny radius around point
        if (!el || !el.closest || !el.closest('.u')) {
          const offsets = [[0, -6], [0, 6], [-8, 0], [8, 0], [0, -14], [0, 14]];
          for (const [ox, oy] of offsets) {
            const probe = document.elementFromPoint(x + ox, y + oy);
            if (probe && probe.closest && probe.closest('.u')) {
              el = probe;
              break;
            }
          }
        }
        handleStart.style.pointerEvents = prevStartPE || 'auto';
        handleEnd.style.pointerEvents = prevEndPE || 'auto';
        return el && el.closest ? el.closest('.u') : null;
      }

      function getUnitIndex(el) {
        if (!el) return -1;
        const v = el.getAttribute('data-i');
        return v !== null ? Number(v) : -1;
      }

      function getSelectedData() {
        if (selStart === null || selEnd === null) return null;
        const start = Math.min(selStart, selEnd);
        const end = Math.max(selStart, selEnd);
        let text = '';
        let kanaText = '';
        for (let i = start; i <= end; i++) {
          const unit = units[i];
          if (!unit) continue;
          const baseT = unit.getAttribute('data-t') || '';
          text += baseT;
          if (unit.tagName === 'RUBY') {
            const rt = unit.querySelector('rt');
            kanaText += (rt && rt.textContent ? rt.textContent : baseT);
          } else {
            kanaText += baseT;
          }
        }
        text = text.trim();
        kanaText = kanaText.trim();
        if (!text) return null;
        // For short word/phrase selections, use ruby furigana reading so literary/ateji kanji pronounce accurately;
        // for longer sentences, use natural Japanese text so iOS TTS keeps natural phrasing & pitch accent.
        const speechText = text.length <= 8 && kanaText ? kanaText : text;

        const firstSent = units[start] && units[start].closest('.sent');
        const lastSent = units[end] && units[end].closest('.sent');
        let context = text;
        let sentenceIndex = 0;
        if (firstSent) {
          sentenceIndex = Number(firstSent.getAttribute('data-idx') || 0);
          if (firstSent === lastSent) {
            context = firstSent.getAttribute('data-plain') || text;
          } else {
            const p1 = firstSent.getAttribute('data-plain') || '';
            const p2 = lastSent ? (lastSent.getAttribute('data-plain') || '') : '';
            context = (p1 + p2).trim() || text;
          }
        }
        return { text, speechText, context, sentenceIndex, startUnit: start, endUnit: end };
      }

      // Persistent highlight & position-bookmark rendering for saved reading notes
      const bookmarkLayer = document.getElementById('bookmark-layer');
      let latestNotesList = [];

      function findAnchorParagraph(progress) {
        const paras = Array.from(reader.querySelectorAll('p'));
        if (paras.length === 0) return null;
        const p = Math.min(1, Math.max(0, Number(progress) || 0));
        if (!isVertical) {
          const maxY = Math.max(reader.scrollHeight - window.innerHeight, 0);
          const targetY = p * maxY + 36;
          let best = paras[0];
          let bestDist = Infinity;
          for (const para of paras) {
            const dist = Math.abs(para.offsetTop - targetY);
            if (dist < bestDist) {
              bestDist = dist;
              best = para;
            }
          }
          return best;
        }
        const idx = Math.min(paras.length - 1, Math.round(p * (paras.length - 1)));
        return paras[idx];
      }

      function renderPositionBookmarks(positionNotes) {
        if (!bookmarkLayer) return;
        bookmarkLayer.innerHTML = '';
        if (!positionNotes || positionNotes.length === 0) return;

        const usedSlots = new Map();
        const bookmarkSvg =
          '<svg width="15" height="20" viewBox="0 0 16 22" fill="none" xmlns="http://www.w3.org/2000/svg">' +
          '<path d="M2 2C2 1.45 2.45 1 3 1H13C13.55 1 14 1.45 14 2V20.5L8 16.2L2 20.5V2Z" fill="${palette.accent}"/>' +
          '</svg>';

        for (const item of positionNotes) {
          const para = findAnchorParagraph(item.scrollProgress);
          const btn = document.createElement('button');
          btn.className = 'note-bookmark';
          btn.setAttribute('aria-label', '查看心得笔记');
          btn.innerHTML = bookmarkSvg;

          if (!isVertical) {
            const baseTop = para ? para.offsetTop + 2 : 36;
            const slotKey = String(Math.round(baseTop / 24));
            const count = usedSlots.get(slotKey) || 0;
            usedSlots.set(slotKey, count + 1);
            btn.style.top = (baseTop + count * 28) + 'px';
            btn.style.right = '2px';
          } else {
            const baseLeft = para ? para.offsetLeft + Math.max(0, para.offsetWidth - 26) : 24;
            const slotKey = String(Math.round(baseLeft / 26));
            const count = usedSlots.get(slotKey) || 0;
            usedSlots.set(slotKey, count + 1);
            btn.style.left = Math.max(4, baseLeft - count * 26) + 'px';
            btn.style.top = '5px';
          }

          btn.addEventListener('click', function(e) {
            e.preventDefault();
            e.stopPropagation();
            post({ type: 'openNote', noteId: item.id });
          });
          // Also prevent touchstart from triggering text selection long-press
          btn.addEventListener('touchstart', function(e) {
            e.stopPropagation();
          }, { passive: true });

          bookmarkLayer.appendChild(btn);
        }
      }

      function applyNoteHighlights(list) {
        latestNotesList = Array.isArray(list) ? list : [];
        for (let i = 0; i < units.length; i++) {
          units[i].classList.remove('noted', 'noted-start', 'noted-end');
          units[i].removeAttribute('data-note-id');
        }
        if (latestNotesList.length === 0) {
          renderPositionBookmarks([]);
          return;
        }

        // Precompute full plain text + unit-index mapping for quote-based fallback matching
        let fullText = '';
        const charToUnit = [];
        for (let i = 0; i < units.length; i++) {
          const t = units[i].getAttribute('data-t') || '';
          fullText += t;
          for (let k = 0; k < t.length; k++) charToUnit.push(i);
        }

        const positionNotes = [];

        for (const item of latestNotesList) {
          let s = typeof item.startUnit === 'number' ? item.startUnit : -1;
          let e = typeof item.endUnit === 'number' ? item.endUnit : -1;

          if ((s < 0 || e < s || e >= units.length) && item.quote) {
            const q = String(item.quote).trim();
            if (q) {
              const pos = fullText.indexOf(q);
              if (pos >= 0 && pos + q.length - 1 < charToUnit.length) {
                s = charToUnit[pos];
                e = charToUnit[pos + q.length - 1];
              }
            }
          }

          if (s >= 0 && e >= s && e < units.length) {
            for (let i = s; i <= e; i++) {
              units[i].classList.add('noted');
              if (i === s) units[i].classList.add('noted-start');
              if (i === e) units[i].classList.add('noted-end');
              units[i].setAttribute('data-note-id', item.id);
            }
          } else {
            // Position-only note (no quoted span): place a small vermilion bookmark icon at that spot
            positionNotes.push(item);
          }
        }

        renderPositionBookmarks(positionNotes);
      }

      window.setNoteHighlights = applyNoteHighlights;
      applyNoteHighlights(${JSON.stringify(noteHighlights).replace(/</g, '\\u003c')});
      window.addEventListener('resize', function() {
        applyNoteHighlights(latestNotesList);
      });

      function positionHandles() {
        if (selStart === null || selEnd === null) {
          handleStart.style.display = 'none';
          handleEnd.style.display = 'none';
          return;
        }
        const start = Math.min(selStart, selEnd);
        const end = Math.max(selStart, selEnd);
        const uStart = units[start];
        const uEnd = units[end];
        if (!uStart || !uEnd) {
          handleStart.style.display = 'none';
          handleEnd.style.display = 'none';
          return;
        }

        const rS = uStart.getBoundingClientRect();
        const rE = uEnd.getBoundingClientRect();

        handleStart.style.display = 'flex';
        handleEnd.style.display = 'flex';

        if (!isVertical) {
          // Top-left knob on start character, bottom-right knob on end character (never collide!)
          handleStart.style.left = (rS.left - 22) + 'px';
          handleStart.style.top = (rS.top - 22) + 'px';
          handleEnd.style.left = (rE.right - 22) + 'px';
          handleEnd.style.top = (rE.bottom - 22) + 'px';
        } else {
          // Vertical-rl: top-right knob on start, bottom-left knob on end
          handleStart.style.left = (rS.right - 22) + 'px';
          handleStart.style.top = (rS.top - 22) + 'px';
          handleEnd.style.left = (rE.left - 22) + 'px';
          handleEnd.style.top = (rE.bottom - 22) + 'px';
        }
      }

      let paintedStart = -1;
      let paintedEnd = -1;

      function renderHighlight() {
        if (paintedStart >= 0 && paintedEnd >= paintedStart) {
          for (let i = paintedStart; i <= paintedEnd; i++) {
            if (units[i]) units[i].classList.remove('sel', 'sel-start', 'sel-end');
          }
        }

        if (selStart === null || selEnd === null) {
          paintedStart = -1;
          paintedEnd = -1;
          bar.style.display = 'none';
          positionHandles();
          return;
        }

        const start = Math.min(selStart, selEnd);
        const end = Math.max(selStart, selEnd);
        for (let i = start; i <= end; i++) {
          if (units[i]) {
            units[i].classList.add('sel');
            if (i === start) units[i].classList.add('sel-start');
            if (i === end) units[i].classList.add('sel-end');
          }
        }
        paintedStart = start;
        paintedEnd = end;
        positionHandles();

        const data = getSelectedData();
        if (data && data.text) {
          preview.textContent = '「' + (data.text.length > 10 ? data.text.slice(0, 10) + '…' : data.text) + '」';
          bar.style.display = 'flex';
        } else {
          bar.style.display = 'none';
        }
      }

      function clearSelection() {
        selStart = null;
        selEnd = null;
        activeDragMode = null;
        dragAnchor = null;
        renderHighlight();
      }

      // Dedicated draggable red handles: preventDefault on touchstart stops iOS scrolling immediately!
      function bindHandleDrag(handleEl, which) {
        const onStart = function(e) {
          e.preventDefault();
          e.stopPropagation();
          if (selStart === null || selEnd === null) return;
          const s = Math.min(selStart, selEnd);
          const en = Math.max(selStart, selEnd);
          selStart = s;
          selEnd = en;
          activeDragMode = which;
          // Anchor is the OPPOSITE end so dragging freely swaps if crossed
          dragAnchor = which === 'start' ? en : s;
        };

        const onMove = function(e) {
          if (activeDragMode !== which || dragAnchor === null) return;
          e.preventDefault();
          e.stopPropagation();
          const pt = e.touches ? e.touches[0] : e;
          if (!pt) return;
          // Offset hit point back onto the text line right beside the knob
          const probeX = isVertical ? (which === 'start' ? pt.clientX - 14 : pt.clientX + 14) : pt.clientX;
          const probeY = isVertical ? pt.clientY : (which === 'start' ? pt.clientY + 14 : pt.clientY - 14);
          const u = unitFromPoint(probeX, probeY);
          const idx = getUnitIndex(u);
          if (idx >= 0) {
            selStart = Math.min(dragAnchor, idx);
            selEnd = Math.max(dragAnchor, idx);
            renderHighlight();
          }
        };

        const onEnd = function(e) {
          if (activeDragMode === which) {
            e.preventDefault();
            e.stopPropagation();
            activeDragMode = null;
            dragAnchor = null;
          }
        };

        handleEl.addEventListener('touchstart', onStart, { passive: false });
        handleEl.addEventListener('touchmove', onMove, { passive: false });
        handleEl.addEventListener('touchend', onEnd, { passive: false });
        handleEl.addEventListener('touchcancel', onEnd, { passive: false });
      }

      bindHandleDrag(handleStart, 'start');
      bindHandleDrag(handleEnd, 'end');

      // Reader touch gestures:
      // - Normal swipe scrolls smoothly
      // - Single tap on any highlighted note passage (.noted) opens that saved note immediately
      // - Long-press (320ms) selects a character and reveals the two draggable red handles
      // - While selected, tapping any other character moves the nearest red boundary to that character
      let lastOpenNoteAt = 0;

      function tryOpenNotedFromTarget(targetEl, x, y) {
        const directNoted =
          targetEl && targetEl.closest ? targetEl.closest('.noted[data-note-id]') : null;
        let notedEl = directNoted;
        if (!notedEl && typeof x === 'number' && typeof y === 'number') {
          const u = unitFromPoint(x, y);
          if (u && u.getAttribute && u.getAttribute('data-note-id')) {
            notedEl = u;
          }
        }
        const notedId = notedEl ? notedEl.getAttribute('data-note-id') : null;
        if (!notedId) return false;
        const now = Date.now();
        if (now - lastOpenNoteAt < 350) return true;
        lastOpenNoteAt = now;
        post({ type: 'openNote', noteId: notedId });
        return true;
      }

      reader.addEventListener('touchstart', function(e) {
        if (activeDragMode) return;
        if (e.touches.length !== 1) return;
        const touch = e.touches[0];
        touchStartX = touch.clientX;
        touchStartY = touch.clientY;
        longPressFired = false;

        const u = unitFromPoint(touch.clientX, touch.clientY);
        const idx = getUnitIndex(u);
        if (idx < 0) return;

        if (pressTimer) clearTimeout(pressTimer);
        pressTimer = setTimeout(function() {
          longPressFired = true;
          activeDragMode = 'longpress';
          dragAnchor = idx;
          selStart = idx;
          selEnd = idx;
          renderHighlight();
        }, 320);
      }, { passive: true });

      reader.addEventListener('touchmove', function(e) {
        if (activeDragMode === 'start' || activeDragMode === 'end') return;
        if (e.touches.length !== 1) return;
        const touch = e.touches[0];

        if (activeDragMode !== 'longpress') {
          const dx = Math.abs(touch.clientX - touchStartX);
          const dy = Math.abs(touch.clientY - touchStartY);
          if (dx > 8 || dy > 8) {
            if (pressTimer) {
              clearTimeout(pressTimer);
              pressTimer = null;
            }
          }
          return;
        }

        e.preventDefault();
        const u = unitFromPoint(touch.clientX, touch.clientY);
        const idx = getUnitIndex(u);
        if (idx >= 0 && dragAnchor !== null) {
          selStart = Math.min(dragAnchor, idx);
          selEnd = Math.max(dragAnchor, idx);
          renderHighlight();
        }
      }, { passive: false });

      reader.addEventListener('touchend', function(e) {
        if (pressTimer) {
          clearTimeout(pressTimer);
          pressTimer = null;
        }
        if (activeDragMode === 'longpress') {
          activeDragMode = null;
          dragAnchor = null;
          return;
        }
        if (activeDragMode || longPressFired) return;

        const touch = e.changedTouches[0];
        if (!touch) return;
        const dx = Math.abs(touch.clientX - touchStartX);
        const dy = Math.abs(touch.clientY - touchStartY);
        if (dx > 10 || dy > 10) return;

        const u = unitFromPoint(touch.clientX, touch.clientY);
        const idx = getUnitIndex(u);

        // If a red selection is active, tapping another character adjusts the closer boundary to it!
        if (selStart !== null && selEnd !== null) {
          if (idx >= 0) {
            if (idx < selStart) {
              selStart = idx;
            } else if (idx > selEnd) {
              selEnd = idx;
            } else {
              // Tapped inside existing range: shrink closer edge to tapped char
              if (idx - selStart <= selEnd - idx) selStart = idx;
              else selEnd = idx;
            }
            renderHighlight();
          } else {
            clearSelection();
          }
          return;
        }

        // No active selection: tapping an already-highlighted note opens that note!
        if (tryOpenNotedFromTarget(e.target, touch.clientX, touch.clientY)) {
          return;
        }

        // Otherwise only toggle furigana when furiganaMode === 'tap'
        if ('${settings.furiganaMode}' === 'tap' && u && u.tagName === 'RUBY') {
          u.classList.toggle('revealed');
        }
      }, { passive: true });

      // Fallback click listener so single-tap on highlighted passages always triggers cleanly
      reader.addEventListener('click', function(e) {
        if (activeDragMode || longPressFired) return;
        if (selStart !== null && selEnd !== null) return;
        tryOpenNotedFromTarget(e.target, e.clientX, e.clientY);
      });

      reader.addEventListener('touchcancel', function() {
        if (pressTimer) {
          clearTimeout(pressTimer);
          pressTimer = null;
        }
        if (activeDragMode === 'longpress') {
          activeDragMode = null;
          dragAnchor = null;
        }
      }, { passive: true });

      window.addEventListener('resize', positionHandles);
      window.addEventListener('scroll', positionHandles, { passive: true });
      document.body.addEventListener('scroll', positionHandles, { passive: true });

      btnLookup.addEventListener('click', function(e) {
        e.preventDefault();
        e.stopPropagation();
        const data = getSelectedData();
        if (!data) return;
        post({
          type: 'lookup',
          text: data.text,
          context: data.context,
          sentenceIndex: data.sentenceIndex
        });
        clearSelection();
      });

      if (btnNote) {
        btnNote.addEventListener('click', function(e) {
          e.preventDefault();
          e.stopPropagation();
          const data = getSelectedData();
          if (!data) return;
          post({
            type: 'note',
            text: data.text,
            context: data.context,
            startUnit: data.startUnit,
            endUnit: data.endUnit
          });
          clearSelection();
        });
      }

      btnSpeak.addEventListener('click', function(e) {
        e.preventDefault();
        e.stopPropagation();
        const data = getSelectedData();
        if (!data) return;
        const originalLabel = btnSpeak.textContent;
        btnSpeak.textContent = '朗读中…';
        setTimeout(function() {
          btnSpeak.textContent = originalLabel || '朗读';
        }, 1200);
        post({
          type: 'speak',
          text: data.speechText || data.text
        });
      });

      btnClear.addEventListener('click', function(e) {
        e.preventDefault();
        e.stopPropagation();
        clearSelection();
      });

      // End-of-novel / End-of-chapter buttons
      const btnFinish = document.getElementById('btn-finish');
      const btnUnfinish = document.getElementById('btn-unfinish');
      const btnNextCh = document.getElementById('btn-next-ch');
      const btnAppendCh = document.getElementById('btn-append-ch');

      if (btnFinish) {
        btnFinish.addEventListener('click', function(e) {
          e.preventDefault();
          e.stopPropagation();
          post({ type: 'toggleFinished', finished: true });
        });
      }
      if (btnUnfinish) {
        btnUnfinish.addEventListener('click', function(e) {
          e.preventDefault();
          e.stopPropagation();
          post({ type: 'toggleFinished', finished: false });
        });
      }
      if (btnNextCh) {
        btnNextCh.addEventListener('click', function(e) {
          e.preventDefault();
          e.stopPropagation();
          post({ type: 'nextChapter' });
        });
      }
      if (btnAppendCh) {
        btnAppendCh.addEventListener('click', function(e) {
          e.preventDefault();
          e.stopPropagation();
          post({ type: 'appendChapters' });
        });
      }

      window.setBookFinished = function(done) {
        const finBox = document.getElementById('colophon-finished-box');
        const unreadBox = document.getElementById('colophon-unread-box');
        if (finBox && unreadBox) {
          finBox.style.display = done ? 'block' : 'none';
          unreadBox.style.display = done ? 'none' : 'block';
        }
      };

      window.setColophonState = function(isLast, loading, label) {
        const nextBox = document.getElementById('colophon-next-box');
        const lastBox = document.getElementById('colophon-last-box');
        if (nextBox && lastBox) {
          nextBox.style.display = isLast ? 'none' : 'block';
          lastBox.style.display = isLast ? 'block' : 'none';
        }
        if (btnAppendCh) {
          btnAppendCh.disabled = !!loading;
          btnAppendCh.style.opacity = loading ? '0.65' : '1';
          if (label) btnAppendCh.textContent = label;
        }
      };

      // Highlight speaking sentence dynamically without reloading HTML
      window.setSpeakingSentence = function(idx) {
        document.querySelectorAll('.sent.speaking').forEach(el => el.classList.remove('speaking'));
        if (idx === null || idx === undefined || idx < 0) return;
        const target = document.querySelector('.sent[data-idx="' + idx + '"]');
        if (target) {
          target.classList.add('speaking');
          target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
        }
      };

      // Reading position tracking & restoration (supports both horizontal and vertical-rl)
      const initialProgress = Math.min(1, Math.max(0, Number(${Number(initialScrollProgress || 0)}) || 0));
      let verticalZeroIsStart = true;
      let isRestoring = true;
      let progressTimer = null;

      function getScroller() {
        if (!isVertical) {
          return document.body.scrollHeight > document.body.clientHeight + 2
            ? document.body
            : document.documentElement;
        }
        return document.body.scrollWidth > document.body.clientWidth + 2
          ? document.body
          : document.documentElement;
      }

      function computeProgress() {
        const scroller = getScroller();
        if (!isVertical) {
          const maxY = Math.max(
            scroller.scrollHeight - scroller.clientHeight,
            document.documentElement.scrollHeight - window.innerHeight,
            0
          );
          if (maxY <= 2) return 0;
          const curY = Math.max(scroller.scrollTop || 0, window.scrollY || 0, document.documentElement.scrollTop || 0);
          return Math.min(1, Math.max(0, curY / maxY));
        } else {
          const maxX = Math.max(
            scroller.scrollWidth - scroller.clientWidth,
            document.documentElement.scrollWidth - window.innerWidth,
            0
          );
          if (maxX <= 2) return 0;
          const curX = scroller.scrollLeft;
          if (verticalZeroIsStart) {
            return Math.min(1, Math.max(0, Math.abs(curX) / maxX));
          }
          return Math.min(1, Math.max(0, (maxX - curX) / maxX));
        }
      }

      function applyProgress(p) {
        const clamped = Math.min(1, Math.max(0, p));
        const scroller = getScroller();
        if (!isVertical) {
          const maxY = Math.max(
            scroller.scrollHeight - scroller.clientHeight,
            document.documentElement.scrollHeight - window.innerHeight,
            0
          );
          const targetY = Math.round(clamped * maxY);
          scroller.scrollTop = targetY;
          window.scrollTo(0, targetY);
        } else {
          const maxX = Math.max(
            scroller.scrollWidth - scroller.clientWidth,
            document.documentElement.scrollWidth - window.innerWidth,
            0
          );
          if (verticalZeroIsStart) {
            scroller.scrollLeft = -Math.round(clamped * maxX);
          } else {
            scroller.scrollLeft = Math.round((1 - clamped) * maxX);
          }
        }
      }

      function emitProgress() {
        if (isRestoring) return;
        const p = Number(computeProgress().toFixed(4));
        post({ type: 'progress', progress: p });
      }

      function onScrollChange() {
        positionHandles();
        if (isRestoring) return;
        if (progressTimer) clearTimeout(progressTimer);
        progressTimer = setTimeout(emitProgress, 220);
      }

      window.addEventListener('scroll', onScrollChange, { passive: true });
      document.body.addEventListener('scroll', onScrollChange, { passive: true });
      window.reportProgressNow = function() {
        isRestoring = false;
        emitProgress();
      };
      window.jumpToProgress = function(p) {
        isRestoring = true;
        applyProgress(Number(p) || 0);
        setTimeout(function() {
          isRestoring = false;
          emitProgress();
        }, 180);
      };

      // Detect vertical-rl scrollLeft polarity and restore saved position once layout settles
      function restoreInitialPosition() {
        if (isVertical) {
          const scroller = getScroller();
          scroller.scrollLeft = 0;
          if (units[0]) {
            const r0 = units[0].getBoundingClientRect();
            verticalZeroIsStart = r0.right <= window.innerWidth + 40 && r0.left >= -40;
          }
        }
        applyProgress(initialProgress);
      }

      requestAnimationFrame(function() {
        restoreInitialPosition();
        setTimeout(function() {
          restoreInitialPosition();
          setTimeout(function() {
            isRestoring = false;
          }, 160);
        }, 80);
      });
    })();
  </script>
</body>
</html>`;
}
