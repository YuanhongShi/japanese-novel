import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { ReaderSettings } from '../types';
import { READER_THEMES } from '../constants/theme';
import {
  buildReaderHtml,
  NoteHighlight,
  ParsedSentence,
  renderRubyHtml,
} from '../utils/ruby';

const NativeWebView = WebView as unknown as React.ComponentType<any>;

interface Props {
  chapterKey: string;
  chapterTitle: string;
  sentences: ParsedSentence[];
  settings: ReaderSettings;
  speakingSentenceIndex: number | null;
  initialScrollProgress: number;
  jumpTarget?: { progress: number; token: number } | null;
  noteHighlights?: NoteHighlight[];
  isLastChapter: boolean;
  isFinished: boolean;
  canAppendChapters?: boolean;
  appendingChapters?: boolean;
  appendLabel?: string;
  onAppendChapters?: () => void;
  onToggleFinished: (finished: boolean) => void;
  onNextChapter: () => void;
  onScrollProgress?: (progress: number) => void;
  onLookup: (text: string, context: string, sentenceIndex?: number) => void;
  onAddNote?: (
    quote: string,
    context: string,
    startUnit?: number,
    endUnit?: number
  ) => void;
  onOpenNote?: (noteId: string) => void;
  onSpeak?: (text: string) => void;
}

/**
 * Cross-platform Japanese novel typography canvas.
 * - Web: renders native HTML/DOM with CSS `writing-mode: vertical-rl` / `horizontal-tb`,
 *   `<ruby>` furigana, and free-range manual text selection.
 * - iOS / Android: renders identical engine inside `react-native-webview` for authentic
 *   Japanese vertical/horizontal typesetting and smooth native drag-selection.
 */
export const ReaderCanvas: React.FC<Props> = ({
  chapterKey,
  chapterTitle,
  sentences,
  settings,
  speakingSentenceIndex,
  initialScrollProgress,
  jumpTarget,
  noteHighlights = [],
  isLastChapter,
  isFinished,
  canAppendChapters = false,
  appendingChapters = false,
  appendLabel = '＋ 追加后续 5 章',
  onAppendChapters,
  onToggleFinished,
  onNextChapter,
  onScrollProgress,
  onLookup,
  onAddNote,
  onOpenNote,
  onSpeak,
}) => {
  const palette = READER_THEMES[settings.theme];
  const webViewRef = useRef<any>(null);

  // Snapshot initial values strictly per chapterKey so live updates never reload WebView
  const snapshotRef = useRef<{
    key: string;
    progress: number;
    finished: boolean;
    isLast: boolean;
    highlights: NoteHighlight[];
  }>({
    key: chapterKey,
    progress: initialScrollProgress,
    finished: isFinished,
    isLast: isLastChapter,
    highlights: noteHighlights,
  });
  if (snapshotRef.current.key !== chapterKey) {
    snapshotRef.current = {
      key: chapterKey,
      progress: initialScrollProgress,
      finished: isFinished,
      isLast: isLastChapter,
      highlights: noteHighlights,
    };
  }
  const stableInitialProgress = snapshotRef.current.progress;
  const stableInitialFinished = snapshotRef.current.finished;
  const stableInitialIsLast = snapshotRef.current.isLast;
  const stableInitialHighlights = snapshotRef.current.highlights;

  const nativeHtml = useMemo(() => {
    if (Platform.OS === 'web') return '';
    return buildReaderHtml({
      chapterTitle,
      sentences,
      settings,
      speakingSentenceIndex: null,
      initialScrollProgress: stableInitialProgress,
      isLastChapter: stableInitialIsLast,
      isFinished: stableInitialFinished,
      canAppendChapters,
      appendLabel,
      noteHighlights: stableInitialHighlights,
    });
  }, [
    chapterKey,
    chapterTitle,
    sentences,
    settings,
    stableInitialProgress,
    stableInitialIsLast,
    stableInitialFinished,
    canAppendChapters,
    stableInitialHighlights,
  ]);

  // Sync TTS speaking sentence highlight dynamically on Native WebView
  useEffect(() => {
    if (Platform.OS !== 'web' && webViewRef.current) {
      const idx = speakingSentenceIndex === null ? -1 : speakingSentenceIndex;
      webViewRef.current.injectJavaScript(
        `window.setSpeakingSentence && window.setSpeakingSentence(${idx}); true;`
      );
    }
  }, [speakingSentenceIndex]);

  // Sync finished badge state dynamically on Native WebView without reloading HTML
  useEffect(() => {
    if (Platform.OS !== 'web' && webViewRef.current) {
      webViewRef.current.injectJavaScript(
        `window.setBookFinished && window.setBookFinished(${isFinished ? 'true' : 'false'}); true;`
      );
    }
  }, [isFinished]);

  // Sync persistent note highlights dynamically on Native WebView without reloading HTML
  useEffect(() => {
    if (Platform.OS !== 'web' && webViewRef.current) {
      const serialized = JSON.stringify(noteHighlights).replace(/</g, '\\u003c');
      webViewRef.current.injectJavaScript(
        `window.setNoteHighlights && window.setNoteHighlights(${serialized}); true;`
      );
    }
  }, [noteHighlights]);

  // Sync colophon append-chapters / isLastChapter state dynamically without reloading WebView
  useEffect(() => {
    if (Platform.OS !== 'web' && webViewRef.current) {
      const lbl = JSON.stringify(appendingChapters ? '正在获取后续章节…' : appendLabel);
      webViewRef.current.injectJavaScript(
        `window.setColophonState && window.setColophonState(${isLastChapter ? 'true' : 'false'}, ${
          appendingChapters ? 'true' : 'false'
        }, ${lbl}); true;`
      );
    }
  }, [isLastChapter, appendingChapters, appendLabel]);

  // Smoothly jump to a saved note position within the current chapter on Native WebView
  useEffect(() => {
    if (Platform.OS !== 'web' && jumpTarget && webViewRef.current) {
      webViewRef.current.injectJavaScript(
        `window.jumpToProgress && window.jumpToProgress(${Number(jumpTarget.progress) || 0}); true;`
      );
    }
  }, [jumpTarget]);

  // Native iOS / Android path
  if (Platform.OS !== 'web') {
    return (
      <View style={[styles.flex, { backgroundColor: palette.bg }]}>
        <NativeWebView
          ref={webViewRef}
          originWhitelist={['*']}
          source={{ html: nativeHtml }}
          style={{ flex: 1, backgroundColor: palette.bg }}
          scrollEnabled
          allowsLinkPreview={false}
          showsVerticalScrollIndicator={settings.writingMode === 'horizontal'}
          showsHorizontalScrollIndicator={settings.writingMode === 'vertical'}
          onMessage={(event: { nativeEvent: { data: string } }) => {
            try {
              const payload = JSON.parse(event.nativeEvent.data);
              if (payload?.type === 'lookup' && payload.text) {
                onLookup(payload.text, payload.context || payload.text, payload.sentenceIndex);
              } else if (payload?.type === 'note' && payload.text) {
                onAddNote?.(
                  payload.text,
                  payload.context || payload.text,
                  typeof payload.startUnit === 'number' ? payload.startUnit : undefined,
                  typeof payload.endUnit === 'number' ? payload.endUnit : undefined
                );
              } else if (payload?.type === 'openNote' && payload.noteId) {
                onOpenNote?.(payload.noteId);
              } else if (payload?.type === 'speak' && payload.text) {
                onSpeak?.(payload.text);
              } else if (payload?.type === 'progress' && typeof payload.progress === 'number') {
                onScrollProgress?.(payload.progress);
              } else if (payload?.type === 'toggleFinished') {
                onToggleFinished(Boolean(payload.finished));
              } else if (payload?.type === 'nextChapter') {
                onNextChapter();
              } else if (payload?.type === 'appendChapters') {
                onAppendChapters?.();
              }
            } catch {
              // ignore malformed message
            }
          }}
        />
      </View>
    );
  }

  // Web path: direct DOM rendering for authentic CSS vertical-rl & selection API
  return (
    <WebJapaneseReader
      chapterKey={chapterKey}
      chapterTitle={chapterTitle}
      sentences={sentences}
      settings={settings}
      speakingSentenceIndex={speakingSentenceIndex}
      initialScrollProgress={stableInitialProgress}
      jumpTarget={jumpTarget}
      noteHighlights={noteHighlights}
      isLastChapter={isLastChapter}
      isFinished={isFinished}
      canAppendChapters={canAppendChapters}
      appendingChapters={appendingChapters}
      appendLabel={appendLabel}
      onAppendChapters={onAppendChapters}
      onToggleFinished={onToggleFinished}
      onNextChapter={onNextChapter}
      onScrollProgress={onScrollProgress}
      onLookup={onLookup}
      onAddNote={onAddNote}
      onOpenNote={onOpenNote}
      onSpeak={onSpeak}
    />
  );
};

const WebJapaneseReader: React.FC<Props> = ({
  chapterKey,
  chapterTitle,
  sentences,
  settings,
  speakingSentenceIndex,
  initialScrollProgress,
  jumpTarget,
  noteHighlights = [],
  isLastChapter,
  isFinished,
  canAppendChapters = false,
  appendingChapters = false,
  appendLabel = '＋ 追加后续 5 章',
  onAppendChapters,
  onToggleFinished,
  onNextChapter,
  onScrollProgress,
  onLookup,
  onAddNote,
  onOpenNote,
  onSpeak,
}) => {
  const palette = READER_THEMES[settings.theme];
  const isVertical = settings.writingMode === 'vertical';
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const restoringRef = useRef(true);
  const scrollTimerRef = useRef<any>(null);
  const [selectionInfo, setSelectionInfo] = useState<{
    text: string;
    context: string;
    sentenceIndex?: number;
  } | null>(null);

  // Group sentences into paragraphs
  const paragraphs = useMemo(() => {
    const map = new Map<number, ParsedSentence[]>();
    for (const s of sentences) {
      if (!map.has(s.paragraphIndex)) map.set(s.paragraphIndex, []);
      map.get(s.paragraphIndex)!.push(s);
    }
    return Array.from(map.entries());
  }, [sentences]);

  // Restore saved scroll position when chapter or writing mode changes
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    restoringRef.current = true;
    const p = Math.min(1, Math.max(0, initialScrollProgress || 0));

    const restore = () => {
      if (!scrollContainerRef.current) return;
      const node = scrollContainerRef.current;
      if (isVertical) {
        const maxX = Math.max(node.scrollWidth - node.clientWidth, 0);
        // Modern browsers in vertical-rl start at scrollLeft = 0 (right edge) and go negative
        node.scrollLeft = -Math.round(p * maxX);
      } else {
        const maxY = Math.max(node.scrollHeight - node.clientHeight, 0);
        node.scrollTop = Math.round(p * maxY);
      }
    };

    requestAnimationFrame(() => {
      restore();
      setTimeout(() => {
        restore();
        restoringRef.current = false;
      }, 80);
    });
  }, [chapterKey, isVertical, initialScrollProgress]);

  // Smooth jump within same chapter on Web
  useEffect(() => {
    if (!jumpTarget || !scrollContainerRef.current) return;
    const node = scrollContainerRef.current;
    const p = Math.min(1, Math.max(0, jumpTarget.progress || 0));
    if (isVertical) {
      const maxX = Math.max(node.scrollWidth - node.clientWidth, 0);
      node.scrollLeft = -Math.round(p * maxX);
    } else {
      const maxY = Math.max(node.scrollHeight - node.clientHeight, 0);
      node.scrollTop = Math.round(p * maxY);
    }
  }, [jumpTarget, isVertical]);

  const handleWebScroll = () => {
    if (restoringRef.current || !scrollContainerRef.current) return;
    if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = setTimeout(() => {
      const node = scrollContainerRef.current;
      if (!node) return;
      let progress = 0;
      if (isVertical) {
        const maxX = Math.max(node.scrollWidth - node.clientWidth, 0);
        if (maxX > 2) {
          progress = Math.min(1, Math.max(0, Math.abs(node.scrollLeft) / maxX));
        }
      } else {
        const maxY = Math.max(node.scrollHeight - node.clientHeight, 0);
        if (maxY > 2) {
          progress = Math.min(1, Math.max(0, node.scrollTop / maxY));
        }
      }
      onScrollProgress?.(Number(progress.toFixed(4)));
    }, 200);
  };

  // Auto-scroll active speaking sentence into view
  useEffect(() => {
    if (speakingSentenceIndex === null) return;
    const container = scrollContainerRef.current;
    if (!container) return;
    const el = container.querySelector(`[data-idx="${speakingSentenceIndex}"]`);
    if (el && 'scrollIntoView' in el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
    }
  }, [speakingSentenceIndex]);

  // Track user drag selection across words/sentences
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleSelectionChange = () => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
        setSelectionInfo(null);
        return;
      }
      const container = scrollContainerRef.current;
      if (!container || !container.contains(sel.anchorNode)) {
        setSelectionInfo(null);
        return;
      }
      const frag = sel.getRangeAt(0).cloneContents();
      frag.querySelectorAll('rt').forEach((rt) => rt.remove());
      const selected = (frag.textContent || '').trim();
      if (!selected) {
        setSelectionInfo(null);
        return;
      }
      let node: Node | null = sel.anchorNode;
      while (node && node.nodeType !== 1) node = node.parentNode;
      const sentEl = (node as HTMLElement | null)?.closest?.('.sent');
      const sentPlain = sentEl?.getAttribute('data-plain') || '';
      const context = sentPlain && sentPlain.includes(selected) ? sentPlain : selected;
      const idxAttr = sentEl?.getAttribute('data-idx');
      const sentenceIndex = idxAttr ? Number(idxAttr) : undefined;
      setSelectionInfo({ text: selected, context, sentenceIndex });
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, []);

  const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const sel = window.getSelection();
    if (sel && sel.toString().trim().length > 0) return;

    const target = e.target as HTMLElement | null;
    const notedEl = target?.closest?.('[data-note-id]') as HTMLElement | null;
    if (notedEl) {
      const noteId = notedEl.getAttribute('data-note-id');
      if (noteId) {
        onOpenNote?.(noteId);
        return;
      }
    }

    // Only toggle furigana when furiganaMode === 'tap'; never auto-trigger word lookup on single tap
    if (settings.furiganaMode !== 'tap') return;
    const rubyEl = target?.closest?.('ruby') as HTMLElement | null;
    if (rubyEl) {
      rubyEl.classList.toggle('revealed');
    }
  };

  // Map position-only notes (notes without quote) to paragraph indices for Web bookmark icons
  const webPositionBookmarks = useMemo(() => {
    const map = new Map<number, NoteHighlight[]>();
    const posNotes = noteHighlights.filter((n) => !n.quote || !n.quote.trim());
    if (posNotes.length === 0 || paragraphs.length === 0) return map;
    for (const n of posNotes) {
      const p = Math.min(1, Math.max(0, n.scrollProgress || 0));
      const idx = Math.min(paragraphs.length - 1, Math.round(p * (paragraphs.length - 1)));
      const paraKey = paragraphs[idx][0];
      if (!map.has(paraKey)) map.set(paraKey, []);
      map.get(paraKey)!.push(n);
    }
    return map;
  }, [noteHighlights, paragraphs]);

  // Highlight saved note passages in Web DOM too
  const webSentenceHtml = useMemo(() => {
    const map = new Map<number, string>();
    const quotes = noteHighlights.filter((n) => n.quote && n.quote.trim().length > 0);
    for (const s of sentences) {
      let html = renderRubyHtml(s.raw);
      const matched = quotes.find((n) => n.quote && s.plain.includes(n.quote.trim()));
      if (matched) {
        html = `<span class="web-noted" data-note-id="${matched.id}">${html}</span>`;
      }
      map.set(s.index, html);
    }
    return map;
  }, [sentences, noteHighlights]);

  const scopedCss = `
    .kotoyomi-reader ruby { ruby-position: over; }
    .kotoyomi-reader rt {
      font-size: 0.52em;
      color: ${palette.ruby};
      font-weight: 400;
      user-select: none;
      pointer-events: none;
    }
    ${
      settings.furiganaMode === 'hide'
        ? '.kotoyomi-reader rt { display: none; }'
        : settings.furiganaMode === 'tap'
        ? '.kotoyomi-reader rt { opacity: 0; transition: opacity 0.18s; } .kotoyomi-reader ruby.revealed rt { opacity: 1; }'
        : '.kotoyomi-reader rt { opacity: 1; }'
    }
    .kotoyomi-reader .web-noted {
      background-color: ${settings.theme === 'dark' ? 'rgba(224, 107, 88, 0.22)' : 'rgba(184, 59, 42, 0.14)'};
      border-bottom: 2px solid ${palette.highlightBorder};
      border-radius: 3px;
      cursor: pointer;
    }
    .kotoyomi-reader .sent.speaking {
      background-color: ${palette.speakingBg};
      border-radius: 4px;
      padding: 2px 0;
    }
    .kotoyomi-reader ::selection {
      background: ${palette.highlightBg};
      color: ${palette.text};
    }
    .kotoyomi-reader ::-moz-selection {
      background: ${palette.highlightBg};
      color: ${palette.text};
    }
  `;

  return (
    <View style={[styles.flex, { backgroundColor: palette.bg, position: 'relative' }]}>
      <style dangerouslySetInnerHTML={{ __html: scopedCss }} />
      <div
        ref={scrollContainerRef}
        onClick={handleContainerClick}
        onScroll={handleWebScroll}
        className="kotoyomi-reader"
        style={{
          flex: 1,
          height: '100%',
          overflowX: isVertical ? 'auto' : 'hidden',
          overflowY: isVertical ? 'hidden' : 'auto',
          backgroundColor: palette.bg,
          color: palette.text,
          fontFamily:
            '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", "Songti SC", Georgia, serif',
          fontSize: settings.fontSize,
          lineHeight: settings.lineHeight,
        }}
      >
        <article
          style={
            isVertical
              ? {
                  writingMode: 'vertical-rl',
                  textOrientation: 'mixed',
                  height: '100%',
                  minWidth: '100%',
                  padding: '28px 32px 36px 32px',
                  boxSizing: 'border-box',
                }
              : {
                  writingMode: 'horizontal-tb',
                  maxWidth: 740,
                  margin: '0 auto',
                  padding: '28px 24px 120px 24px',
                  boxSizing: 'border-box',
                }
          }
        >
          <h1
            style={{
              fontSize: '1.35em',
              fontWeight: 700,
              color: palette.text,
              margin: isVertical ? '0 0 0 1.8em' : '0 0 1.2em 0',
              paddingBottom: isVertical ? 0 : '0.45em',
              paddingLeft: isVertical ? '0.45em' : 0,
              borderBottom: isVertical ? 'none' : `1px solid ${palette.border}`,
              borderLeft: isVertical ? `3px solid ${palette.accent}` : 'none',
              letterSpacing: '0.08em',
            }}
          >
            {chapterTitle}
          </h1>

          {paragraphs.map(([pIdx, paraSentences]) => {
            const paraBookmarks = webPositionBookmarks.get(pIdx) || [];
            return (
              <p
                key={pIdx}
                style={{
                  position: 'relative',
                  margin: isVertical ? '0 0 0 1.15em' : '0 0 1.1em 0',
                  textIndent: '1em',
                  textAlign: 'justify',
                  letterSpacing: '0.03em',
                }}
              >
                {paraBookmarks.length > 0 ? (
                  <span
                    style={{
                      writingMode: 'horizontal-tb',
                      position: 'absolute',
                      right: isVertical ? undefined : -24,
                      top: isVertical ? -26 : 2,
                      display: 'inline-flex',
                      gap: 2,
                      textIndent: 0,
                    }}
                  >
                    {paraBookmarks.map((bm) => (
                      <button
                        key={bm.id}
                        title="查看心得笔记"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onOpenNote?.(bm.id);
                        }}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          padding: 0,
                          cursor: 'pointer',
                          lineHeight: 1,
                        }}
                      >
                        <svg width="14" height="19" viewBox="0 0 16 22" fill="none">
                          <path
                            d="M2 2C2 1.45 2.45 1 3 1H13C13.55 1 14 1.45 14 2V20.5L8 16.2L2 20.5V2Z"
                            fill={palette.accent}
                          />
                        </svg>
                      </button>
                    ))}
                  </span>
                ) : null}
                {paraSentences.map((s) => (
                  <span
                    key={s.index}
                    className={`sent${speakingSentenceIndex === s.index ? ' speaking' : ''}`}
                    data-idx={s.index}
                    data-plain={s.plain}
                    dangerouslySetInnerHTML={{
                      __html: webSentenceHtml.get(s.index) || renderRubyHtml(s.raw),
                    }}
                  />
                ))}
              </p>
            );
          })}

          {/* End-of-novel / End-of-chapter Colophon Card */}
          <div
            style={{
              writingMode: 'horizontal-tb',
              margin: isVertical ? 'auto 2.2em auto 1.2em' : '2.4em auto 1.2em auto',
              padding: '22px 18px',
              borderRadius: 16,
              border: `1px dashed ${palette.border}`,
              backgroundColor: palette.panelBg,
              textAlign: 'center',
              fontFamily: '-apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif',
              maxWidth: 420,
              minWidth: isVertical ? 220 : undefined,
              userSelect: 'none',
            }}
          >
            <div
              style={{
                fontSize: 14,
                color: palette.muted,
                letterSpacing: '0.3em',
                marginBottom: 12,
              }}
            >
              {isLastChapter ? '— 完 —' : '— 本章完 —'}
            </div>

            {isLastChapter ? (
              <div>
                {canAppendChapters ? (
                  <div style={{ marginBottom: 12 }}>
                    <button
                      onClick={() => onAppendChapters?.()}
                      disabled={appendingChapters}
                      style={{
                        border: 'none',
                        borderRadius: 999,
                        padding: '11px 22px',
                        fontSize: 14,
                        fontWeight: 700,
                        background: '#2D4A6A',
                        color: '#FFFFFF',
                        cursor: 'pointer',
                        opacity: appendingChapters ? 0.65 : 1,
                      }}
                    >
                      {appendingChapters ? '正在获取后续章节…' : appendLabel}
                    </button>
                  </div>
                ) : null}
                {isFinished ? (
                  <div>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: 48,
                        height: 48,
                        borderRadius: 24,
                        border: `2px solid ${palette.accent}`,
                        color: palette.accent,
                        fontSize: 16,
                        fontWeight: 800,
                        marginBottom: 10,
                      }}
                    >
                      読了
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>
                      已标记为「已读完」
                    </div>
                    <button
                      onClick={() => onToggleFinished(false)}
                      style={{
                        border: `1px solid ${palette.border}`,
                        borderRadius: 999,
                        padding: '8px 16px',
                        fontSize: 12,
                        fontWeight: 600,
                        background: 'transparent',
                        color: palette.muted,
                        cursor: 'pointer',
                      }}
                    >
                      取消已读完标记
                    </button>
                  </div>
                ) : (
                  <div>
                    {!canAppendChapters ? (
                      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>
                        恭喜读到全书末尾
                      </div>
                    ) : null}
                    <button
                      onClick={() => onToggleFinished(true)}
                      style={
                        canAppendChapters
                          ? {
                              border: `1px solid ${palette.border}`,
                              borderRadius: 999,
                              padding: '8px 16px',
                              fontSize: 12,
                              fontWeight: 600,
                              background: 'transparent',
                              color: palette.muted,
                              cursor: 'pointer',
                            }
                          : {
                              border: 'none',
                              borderRadius: 999,
                              padding: '11px 22px',
                              fontSize: 14,
                              fontWeight: 700,
                              background: palette.accent,
                              color: '#FFFFFF',
                              cursor: 'pointer',
                            }
                      }
                    >
                      ✓ 标记为已读完
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={onNextChapter}
                style={{
                  border: 'none',
                  borderRadius: 999,
                  padding: '11px 22px',
                  fontSize: 14,
                  fontWeight: 700,
                  background: palette.accent,
                  color: '#FFFFFF',
                  cursor: 'pointer',
                }}
              >
                继续阅读下一章 →
              </button>
            )}
          </div>
        </article>
      </div>

      {/* Floating selection bar on Web */}
      {selectionInfo ? (
        <View style={styles.selectionBar}>
          <Text style={styles.selectionPreview} numberOfLines={1}>
            「
            {selectionInfo.text.length > 12
              ? `${selectionInfo.text.slice(0, 12)}…`
              : selectionInfo.text}
            」
          </Text>
          <Pressable
            style={[styles.selectionPrimaryBtn, { backgroundColor: palette.accent }]}
            onPress={() => {
              onLookup(
                selectionInfo.text,
                selectionInfo.context,
                selectionInfo.sentenceIndex
              );
              window.getSelection()?.removeAllRanges();
              setSelectionInfo(null);
            }}
          >
            <Text style={styles.selectionFabText}>解释</Text>
          </Pressable>
          {onAddNote ? (
            <Pressable
              style={styles.selectionSecondaryBtn}
              onPress={() => {
                onAddNote(selectionInfo.text, selectionInfo.context);
                window.getSelection()?.removeAllRanges();
                setSelectionInfo(null);
              }}
            >
              <Text style={styles.selectionFabText}>笔记</Text>
            </Pressable>
          ) : null}
          {onSpeak ? (
            <Pressable
              style={styles.selectionSecondaryBtn}
              onPress={() => onSpeak(selectionInfo.text)}
            >
              <Text style={styles.selectionFabText}>朗读</Text>
            </Pressable>
          ) : null}
          <Pressable
            style={styles.selectionCloseBtn}
            onPress={() => {
              window.getSelection()?.removeAllRanges();
              setSelectionInfo(null);
            }}
          >
            <Text style={styles.selectionCloseText}>✕</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  selectionBar: {
    position: 'absolute',
    bottom: 22,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(34, 30, 27, 0.94)',
    paddingVertical: 8,
    paddingLeft: 14,
    paddingRight: 10,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 8,
    maxWidth: '92%',
  },
  selectionPreview: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 13,
    maxWidth: 160,
  },
  selectionPrimaryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  selectionSecondaryBtn: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  selectionCloseBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  selectionCloseText: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 14,
    fontWeight: '700',
  },
  selectionFabText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
