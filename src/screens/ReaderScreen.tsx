import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Book } from '../types';
import { APP_COLORS, READER_THEMES } from '../constants/theme';
import { useApp } from '../context/AppContext';
import { extractSentences, hasRubyAnnotations } from '../utils/ruby';
import { ReaderCanvas } from '../components/ReaderCanvas';
import { LookupModal } from '../components/LookupModal';
import { NotesModal } from '../components/NotesModal';
import { ReaderSettingsSheet } from '../components/ReaderSettingsSheet';
import { speakJapanese, speakSentenceQueue, stopSpeaking } from '../services/tts';
import { fetchKakuyomuNovelContent, generateFurigana } from '../services/api';

interface Props {
  book: Book;
  onBack: () => void;
  onNavigateSettings: () => void;
}

export const ReaderScreen: React.FC<Props> = ({
  book,
  onBack,
  onNavigateSettings,
}) => {
  const {
    notes,
    settings,
    serverOnline,
    updateBookProgress,
    toggleBookFinished,
    toggleBookFavorite,
    appendBookChapters,
    updateChapterContent,
    updateReaderSettings,
  } = useApp();

  const readerSettings = settings.reader;
  const palette = READER_THEMES[readerSettings.theme];
  const chapterIndex = Math.min(
    Math.max(book.currentChapterIndex || 0, 0),
    Math.max(book.chapters.length - 1, 0)
  );
  const currentChapter = book.chapters[chapterIndex] || book.chapters[0];

  const sentences = useMemo(
    () => extractSentences(currentChapter?.content || ''),
    [currentChapter?.content]
  );

  const [lookupState, setLookupState] = useState<{
    visible: boolean;
    text: string;
    context: string;
  }>({ visible: false, text: '', context: '' });

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [furiganaLoading, setFuriganaLoading] = useState(false);
  const [appendingChapters, setAppendingChapters] = useState(false);
  const [notesModalState, setNotesModalState] = useState<{
    visible: boolean;
    initialQuote: string;
    initialStartUnit?: number;
    initialEndUnit?: number;
    initialCompose: boolean;
    initialEditNoteId: string | null;
  }>({
    visible: false,
    initialQuote: '',
    initialCompose: false,
    initialEditNoteId: null,
  });
  const [jumpTarget, setJumpTarget] = useState<{
    progress: number;
    token: number;
  } | null>(null);

  const bookNoteCount = useMemo(
    () => notes.filter((n) => n.bookId === book.id).length,
    [notes, book.id]
  );

  const chapterNoteHighlights = useMemo(
    () =>
      notes
        .filter((n) => n.bookId === book.id && n.chapterIndex === chapterIndex)
        .map((n) => ({
          id: n.id,
          quote: n.quote,
          startUnit: n.startUnit,
          endUnit: n.endUnit,
          scrollProgress: n.scrollProgress,
          tag: n.tag,
        })),
    [notes, book.id, chapterIndex]
  );

  // Audiobook TTS state
  const [isPlaying, setIsPlaying] = useState(false);
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const [lastTappedSentenceIdx, setLastTappedSentenceIdx] = useState<number>(0);

  // Reading position bookmarking & restore per chapter
  const chapterKey = `${book.id}:${chapterIndex}`;
  const liveProgressRef = useRef<number>(book.scrollProgress || 0);
  const [displayPercent, setDisplayPercent] = useState<number>(
    Math.round((book.scrollProgress || 0) * 100)
  );
  const [resumeToast, setResumeToast] = useState<string | null>(null);

  // Snapshot initial scroll progress whenever entering a book/chapter
  const initialChapterProgress = useMemo(() => {
    const saved = Math.min(1, Math.max(0, book.scrollProgress || 0));
    liveProgressRef.current = saved;
    return saved;
  }, [chapterKey]);

  useEffect(() => {
    setDisplayPercent(Math.round(initialChapterProgress * 100));
    if (initialChapterProgress >= 0.02) {
      setResumeToast(`已回到上次阅读位置（${Math.round(initialChapterProgress * 100)}%）`);
      const timer = setTimeout(() => setResumeToast(null), 2400);
      return () => clearTimeout(timer);
    } else {
      setResumeToast(null);
    }
  }, [chapterKey, initialChapterProgress]);

  const handleScrollProgress = useCallback(
    (progress: number) => {
      const clamped = Math.min(1, Math.max(0, progress));
      liveProgressRef.current = clamped;
      setDisplayPercent(Math.round(clamped * 100));
      updateBookProgress(book.id, chapterIndex, clamped);
    },
    [book.id, chapterIndex, updateBookProgress]
  );

  // Auto-save reading marker on app backgrounding or reader unmount (never overwrites chapter switch!)
  const bookIdRef = useRef(book.id);
  const chapterIndexRef = useRef(chapterIndex);
  bookIdRef.current = book.id;
  chapterIndexRef.current = chapterIndex;

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') {
        updateBookProgress(
          bookIdRef.current,
          chapterIndexRef.current,
          liveProgressRef.current
        );
      }
    });
    return () => {
      sub.remove();
      updateBookProgress(
        bookIdRef.current,
        chapterIndexRef.current,
        liveProgressRef.current
      );
    };
  }, [updateBookProgress]);

  const handleBack = () => {
    updateBookProgress(book.id, chapterIndex, liveProgressRef.current);
    onBack();
  };

  // Clean up speech on unmount or chapter change
  useEffect(() => {
    stopSpeaking();
    setIsPlaying(false);
    setSpeakingIdx(null);
    setLastTappedSentenceIdx(0);
    return () => {
      stopSpeaking();
    };
  }, [book.id, chapterIndex]);

  const startAudiobookFrom = (startSentenceIndex: number) => {
    if (sentences.length === 0) return;
    setIsPlaying(true);
    speakSentenceQueue({
      sentences,
      startIndex: startSentenceIndex,
      rate: readerSettings.ttsRate,
      onSentenceStart: (idx) => {
        setSpeakingIdx(idx);
        setLastTappedSentenceIdx(idx);
      },
      onFinish: () => {
        setIsPlaying(false);
        setSpeakingIdx(null);
      },
    });
  };

  const toggleAudiobook = () => {
    if (isPlaying) {
      stopSpeaking();
      setIsPlaying(false);
      setSpeakingIdx(null);
    } else {
      startAudiobookFrom(speakingIdx ?? lastTappedSentenceIdx);
    }
  };

  const stepSentence = (delta: number) => {
    const base = speakingIdx ?? lastTappedSentenceIdx;
    const next = Math.min(Math.max(base + delta, 0), Math.max(sentences.length - 1, 0));
    setLastTappedSentenceIdx(next);
    startAudiobookFrom(next);
  };

  const goToChapter = (idx: number) => {
    if (idx < 0 || idx >= book.chapters.length) return;
    stopSpeaking();
    setIsPlaying(false);
    setSpeakingIdx(null);
    liveProgressRef.current = 0;
    setDisplayPercent(0);
    updateBookProgress(book.id, idx, 0);
    setTocOpen(false);
  };

  const handleAutoFurigana = async () => {
    if (!currentChapter) return;
    if (!serverOnline && settings.llmProvider === 'none') {
      const msg =
        '请先在「设置」中配置 AI 大模型（如 DeepSeek / Gemini / OpenAI），即可在手机直连模式下自动为章节标注振假名。';
      if (Platform.OS === 'web') window.alert(msg);
      else Alert.alert('需要配置 AI 大模型', msg);
      return;
    }

    setFuriganaLoading(true);
    try {
      const annotated = await generateFurigana(
        settings,
        serverOnline,
        currentChapter.content
      );
      updateChapterContent(book.id, currentChapter.id, annotated, true);
      updateReaderSettings({ furiganaMode: 'show' });
    } catch (err: any) {
      const msg = err?.message || '自动振假名失败';
      if (Platform.OS === 'web') window.alert(msg);
      else Alert.alert('提示', msg);
    } finally {
      setFuriganaLoading(false);
    }
  };

  const chapterHasRuby = hasRubyAnnotations(currentChapter?.content || '');
  const isLastChapter = chapterIndex >= book.chapters.length - 1;

  // Detect Kakuyomu work ID from sourceUrl so even previously imported web novels can append chapters
  const kakuyomuWorkId = useMemo(() => {
    const match = book.sourceUrl?.match(/kakuyomu\.jp\/works\/(\d+)/i);
    return match?.[1] || null;
  }, [book.sourceUrl]);

  const allDownloadedAndCompleted =
    book.serialStatus === 'completed' &&
    typeof book.totalEpisodes === 'number' &&
    book.totalEpisodes > 0 &&
    book.chapters.length >= book.totalEpisodes;

  const canAppendMore = Boolean(kakuyomuWorkId) && !allDownloadedAndCompleted;

  const appendLabel = useMemo(() => {
    if (book.totalEpisodes && book.chapters.length < book.totalEpisodes) {
      const remaining = book.totalEpisodes - book.chapters.length;
      const batch = Math.min(5, remaining);
      return `＋ 追加后续 ${batch} 章（已下 ${book.chapters.length}/${book.totalEpisodes} 话）`;
    }
    return `＋ 检查并追加最新章节（当前 ${book.chapters.length} 话）`;
  }, [book.chapters.length, book.totalEpisodes]);

  const handleAppendChapters = useCallback(async () => {
    if (!kakuyomuWorkId || appendingChapters) return;
    setAppendingChapters(true);
    try {
      const startIndex = book.chapters.length;
      const fetched = await fetchKakuyomuNovelContent(
        settings.serverUrl,
        kakuyomuWorkId,
        5,
        startIndex
      );
      if (fetched.chapters.length > 0) {
        appendBookChapters(
          book.id,
          fetched.chapters,
          fetched.totalEpisodes,
          fetched.serialStatus
        );
        setResumeToast(
          `已追加 ${fetched.chapters.length} 章（第 ${startIndex + 1}～${
            startIndex + fetched.chapters.length
          } 话）`
        );
      } else {
        // Still update totalEpisodes & serialStatus even if no new chapters exist
        appendBookChapters(book.id, [], fetched.totalEpisodes, fetched.serialStatus);
        setResumeToast(
          fetched.serialStatus === 'completed'
            ? '全书已完结，已同步全部章节'
            : '已是最新章节，暂无更多更新'
        );
      }
      setTimeout(() => setResumeToast(null), 2600);
    } catch (err: any) {
      const msg = err?.message || '获取后续章节失败，请检查网络连接';
      if (Platform.OS === 'web') window.alert(msg);
      else Alert.alert('追加失败', msg);
    } finally {
      setAppendingChapters(false);
    }
  }, [
    kakuyomuWorkId,
    appendingChapters,
    book.id,
    book.chapters.length,
    settings.serverUrl,
    appendBookChapters,
  ]);

  const handleToggleFinished = useCallback(
    (finished: boolean) => {
      toggleBookFinished(book.id, finished);
      setResumeToast(
        finished ? '已标记为「已读完」，归入书架已读完分类' : '已取消「已读完」标记'
      );
      setTimeout(() => setResumeToast(null), 2400);
    },
    [book.id, toggleBookFinished]
  );

  const handleToggleFavorite = useCallback(() => {
    const nextVal = !book.isFavorite;
    toggleBookFavorite(book.id, nextVal);
    setResumeToast(nextVal ? '已加星标，收录到书架「最爱」' : '已取消最爱星标');
    setTimeout(() => setResumeToast(null), 2200);
  }, [book.id, book.isFavorite, toggleBookFavorite]);

  const handleJumpToNote = useCallback(
    (targetChapterIndex: number, targetProgress: number) => {
      const clampedCh = Math.min(
        Math.max(targetChapterIndex, 0),
        Math.max(book.chapters.length - 1, 0)
      );
      const clampedProg = Math.min(1, Math.max(0, targetProgress || 0));
      liveProgressRef.current = clampedProg;
      setDisplayPercent(Math.round(clampedProg * 100));
      updateBookProgress(book.id, clampedCh, clampedProg);

      if (clampedCh === chapterIndex) {
        setJumpTarget({ progress: clampedProg, token: Date.now() });
      }
    },
    [book.id, book.chapters.length, chapterIndex, updateBookProgress]
  );

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.bg }]} edges={['top', 'bottom']}>
      {/* Top Reader Toolbar */}
      <View
        style={[
          styles.topBar,
          { backgroundColor: palette.panelBg, borderBottomColor: palette.border },
        ]}
      >
        <Pressable style={styles.iconBtn} onPress={handleBack}>
          <Ionicons name="chevron-back" size={22} color={palette.text} />
        </Pressable>

        <Pressable style={styles.titleBlock} onPress={() => setTocOpen(true)}>
          <Text style={[styles.bookTitle, { color: palette.text }]} numberOfLines={1}>
            {book.title}
          </Text>
          <Text style={[styles.chapterSubtitle, { color: palette.muted }]} numberOfLines={1}>
            {currentChapter?.title || '正文'} · {chapterIndex + 1}/{book.chapters.length} · 本章 {displayPercent}%
          </Text>
        </Pressable>

        {/* Quick Vertical / Horizontal Toggle */}
        <Pressable
          style={[styles.pillBtn, { borderColor: palette.border }]}
          onPress={() =>
            updateReaderSettings({
              writingMode:
                readerSettings.writingMode === 'horizontal' ? 'vertical' : 'horizontal',
            })
          }
        >
          <Text style={[styles.pillBtnText, { color: palette.text }]}>
            {readerSettings.writingMode === 'horizontal' ? '竖排' : '横排'}
          </Text>
        </Pressable>

        {/* Quick Auto-Furigana button when chapter lacks ruby */}
        {!chapterHasRuby ? (
          <Pressable
            style={[styles.pillBtn, { borderColor: palette.accent }]}
            onPress={handleAutoFurigana}
            disabled={furiganaLoading}
          >
            {furiganaLoading ? (
              <ActivityIndicator size="small" color={palette.accent} />
            ) : (
              <Text style={[styles.pillBtnText, { color: palette.accent }]}>标假名</Text>
            )}
          </Pressable>
        ) : null}

        <Pressable style={styles.iconBtn} onPress={handleToggleFavorite}>
          <Ionicons
            name={book.isFavorite ? 'star' : 'star-outline'}
            size={20}
            color={book.isFavorite ? '#D99B26' : palette.text}
          />
        </Pressable>

        <Pressable
          style={styles.iconBtn}
          onPress={() =>
            setNotesModalState({
              visible: true,
              initialQuote: '',
              initialStartUnit: undefined,
              initialEndUnit: undefined,
              initialCompose: false,
              initialEditNoteId: null,
            })
          }
        >
          <View style={{ position: 'relative' }}>
            <Ionicons name="create-outline" size={21} color={palette.text} />
            {bookNoteCount > 0 ? (
              <View style={styles.noteCountBadge}>
                <Text style={styles.noteCountText}>
                  {bookNoteCount > 9 ? '9+' : bookNoteCount}
                </Text>
              </View>
            ) : null}
          </View>
        </Pressable>

        <Pressable style={styles.iconBtn} onPress={() => setTocOpen(true)}>
          <Ionicons name="list-outline" size={21} color={palette.text} />
        </Pressable>

        <Pressable style={styles.iconBtn} onPress={() => setSettingsOpen(true)}>
          <Ionicons name="text-outline" size={21} color={palette.text} />
        </Pressable>
      </View>

      {/* Hint bar */}
      <View
        style={[
          styles.hintStrip,
          { backgroundColor: palette.bg, borderBottomColor: palette.border },
        ]}
      >
        <Text style={[styles.hintText, { color: palette.muted }]} numberOfLines={1}>
          长按任意字并拖动（或点终点）用朱红框选区间，点底部「解释所选」查词发音
        </Text>
      </View>

      {/* Main Japanese Typography Canvas */}
      <View style={{ flex: 1, position: 'relative' }}>
        <ReaderCanvas
          chapterKey={chapterKey}
          chapterTitle={currentChapter?.title || book.title}
          sentences={sentences}
          settings={readerSettings}
          speakingSentenceIndex={speakingIdx}
          initialScrollProgress={initialChapterProgress}
          jumpTarget={jumpTarget}
          noteHighlights={chapterNoteHighlights}
          isLastChapter={isLastChapter}
          isFinished={Boolean(book.isFinished)}
          canAppendChapters={canAppendMore}
          appendingChapters={appendingChapters}
          appendLabel={appendLabel}
          onAppendChapters={handleAppendChapters}
          onToggleFinished={handleToggleFinished}
          onNextChapter={() => goToChapter(chapterIndex + 1)}
          onScrollProgress={handleScrollProgress}
          onSpeak={(txt) => {
            if (isPlaying) {
              setIsPlaying(false);
              setSpeakingIdx(null);
            }
            speakJapanese(txt, readerSettings.ttsRate);
          }}
          onAddNote={(quote, _ctx, startUnit, endUnit) =>
            setNotesModalState({
              visible: true,
              initialQuote: quote,
              initialStartUnit: startUnit,
              initialEndUnit: endUnit,
              initialCompose: true,
              initialEditNoteId: null,
            })
          }
          onOpenNote={(noteId) =>
            setNotesModalState({
              visible: true,
              initialQuote: '',
              initialStartUnit: undefined,
              initialEndUnit: undefined,
              initialCompose: false,
              initialEditNoteId: noteId,
            })
          }
          onLookup={(selectedText, ctx, sentIdx) => {
            if (typeof sentIdx === 'number') {
              setLastTappedSentenceIdx(sentIdx);
            }
            setLookupState({ visible: true, text: selectedText, context: ctx });
          }}
        />

        {resumeToast ? (
          <View style={styles.resumeToast} pointerEvents="none">
            <Ionicons name="bookmark" size={14} color={APP_COLORS.accent} />
            <Text style={styles.resumeToastText}>{resumeToast}</Text>
          </View>
        ) : null}
      </View>

      {/* Bottom Audiobook TTS & Chapter Navigation Bar */}
      <View
        style={[
          styles.bottomBar,
          { backgroundColor: palette.panelBg, borderTopColor: palette.border },
        ]}
      >
        <Pressable
          style={[styles.navBtn, chapterIndex === 0 && styles.navBtnDisabled]}
          onPress={() => goToChapter(chapterIndex - 1)}
          disabled={chapterIndex === 0}
        >
          <Ionicons name="play-skip-back-outline" size={16} color={palette.text} />
          <Text style={[styles.navBtnText, { color: palette.text }]}>上一章</Text>
        </Pressable>

        {/* Audiobook controls */}
        <View style={styles.ttsGroup}>
          <Pressable style={styles.ttsSmallBtn} onPress={() => stepSentence(-1)}>
            <Ionicons name="chevron-back-circle-outline" size={22} color={palette.muted} />
          </Pressable>

          <Pressable
            style={[
              styles.ttsPlayBtn,
              { backgroundColor: isPlaying ? palette.accent : APP_COLORS.ink },
            ]}
            onPress={toggleAudiobook}
          >
            <Ionicons
              name={isPlaying ? 'pause' : 'headset-outline'}
              size={16}
              color="#FFF"
            />
            <Text style={styles.ttsPlayText}>
              {isPlaying
                ? `听书中 ${(speakingIdx ?? 0) + 1}/${sentences.length}`
                : '有声听书'}
            </Text>
          </Pressable>

          <Pressable style={styles.ttsSmallBtn} onPress={() => stepSentence(1)}>
            <Ionicons name="chevron-forward-circle-outline" size={22} color={palette.muted} />
          </Pressable>
        </View>

        <Pressable
          style={[
            styles.navBtn,
            chapterIndex >= book.chapters.length - 1 && styles.navBtnDisabled,
          ]}
          onPress={() => goToChapter(chapterIndex + 1)}
          disabled={chapterIndex >= book.chapters.length - 1}
        >
          <Text style={[styles.navBtnText, { color: palette.text }]}>下一章</Text>
          <Ionicons name="play-skip-forward-outline" size={16} color={palette.text} />
        </Pressable>
      </View>

      {/* Word / Sentence Lookup & AI Explanation Modal */}
      <LookupModal
        visible={lookupState.visible}
        text={lookupState.text}
        context={lookupState.context}
        bookId={book.id}
        bookTitle={book.title}
        onClose={() => setLookupState((s) => ({ ...s, visible: false }))}
        onOpenSettings={onNavigateSettings}
      />

      {/* Reading Notes Modal */}
      <NotesModal
        visible={notesModalState.visible}
        bookId={book.id}
        bookTitle={book.title}
        chapterIndex={chapterIndex}
        chapterTitle={currentChapter?.title || `第 ${chapterIndex + 1} 章`}
        scrollProgress={liveProgressRef.current}
        initialQuote={notesModalState.initialQuote}
        initialStartUnit={notesModalState.initialStartUnit}
        initialEndUnit={notesModalState.initialEndUnit}
        initialCompose={notesModalState.initialCompose}
        initialEditNoteId={notesModalState.initialEditNoteId}
        onJumpToPosition={handleJumpToNote}
        onClose={() =>
          setNotesModalState({
            visible: false,
            initialCompose: false,
            initialQuote: '',
            initialStartUnit: undefined,
            initialEndUnit: undefined,
            initialEditNoteId: null,
          })
        }
      />

      {/* Reader Typography & Furigana Settings Sheet */}
      <ReaderSettingsSheet
        visible={settingsOpen}
        settings={readerSettings}
        furiganaGenerating={furiganaLoading}
        onUpdate={updateReaderSettings}
        onGenerateFurigana={handleAutoFurigana}
        onClose={() => setSettingsOpen(false)}
      />

      {/* Table of Contents Modal */}
      <Modal
        visible={tocOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setTocOpen(false)}
      >
        <View style={styles.tocBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setTocOpen(false)} />
          <View style={styles.tocSheet}>
            <View style={styles.tocHeader}>
              <Text style={styles.tocTitle}>
                目录 ({book.chapters.length}
                {book.totalEpisodes ? `/${book.totalEpisodes}` : ''} 章
                {book.serialStatus
                  ? ` · ${book.serialStatus === 'completed' ? '已完结' : '连载中'}`
                  : ''}
                )
              </Text>
              <Pressable onPress={() => setTocOpen(false)}>
                <Ionicons name="close" size={22} color={APP_COLORS.inkSecondary} />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 420 }}>
              {book.chapters.map((ch, idx) => {
                const active = idx === chapterIndex;
                return (
                  <Pressable
                    key={ch.id}
                    style={[styles.tocItem, active && styles.tocItemActive]}
                    onPress={() => goToChapter(idx)}
                  >
                    <Text
                      style={[styles.tocItemText, active && styles.tocItemTextActive]}
                      numberOfLines={1}
                    >
                      {idx + 1}. {ch.title}
                    </Text>
                    {active ? (
                      <Ionicons name="bookmark" size={16} color={APP_COLORS.accent} />
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
            {canAppendMore ? (
              <Pressable
                style={[styles.tocAppendBtn, appendingChapters && { opacity: 0.65 }]}
                onPress={handleAppendChapters}
                disabled={appendingChapters}
              >
                {appendingChapters ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <Ionicons name="cloud-download-outline" size={16} color="#FFF" />
                )}
                <Text style={styles.tocAppendBtnText}>
                  {appendingChapters ? '正在获取后续章节…' : appendLabel}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    gap: 6,
  },
  iconBtn: {
    padding: 6,
    borderRadius: 8,
  },
  noteCountBadge: {
    position: 'absolute',
    top: -4,
    right: -6,
    minWidth: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: APP_COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  noteCountText: {
    color: '#FFF',
    fontSize: 9,
    fontWeight: '800',
  },
  titleBlock: {
    flex: 1,
    paddingHorizontal: 4,
  },
  bookTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  chapterSubtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  pillBtn: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  pillBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  hintStrip: {
    paddingHorizontal: 16,
    paddingVertical: 5,
    borderBottomWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  hintText: {
    fontSize: 11,
  },
  resumeToast: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(250, 245, 236, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(184, 59, 42, 0.35)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    shadowColor: '#221E1B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 4,
  },
  resumeToastText: {
    fontSize: 12,
    fontWeight: '700',
    color: APP_COLORS.ink,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  navBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  navBtnDisabled: {
    opacity: 0.35,
  },
  navBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  ttsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  ttsSmallBtn: {
    padding: 2,
  },
  ttsPlayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  ttsPlayText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '700',
  },
  tocBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20,16,12,0.4)',
    justifyContent: 'flex-end',
  },
  tocSheet: {
    backgroundColor: APP_COLORS.bg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
  },
  tocHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  tocTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: APP_COLORS.ink,
  },
  tocItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: APP_COLORS.border,
    borderRadius: 8,
  },
  tocItemActive: {
    backgroundColor: APP_COLORS.accentSoft,
  },
  tocItemText: {
    fontSize: 14,
    color: APP_COLORS.ink,
    flex: 1,
  },
  tocItemTextActive: {
    color: APP_COLORS.accent,
    fontWeight: '700',
  },
  tocAppendBtn: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: APP_COLORS.indigo,
    paddingVertical: 12,
    borderRadius: 12,
  },
  tocAppendBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
