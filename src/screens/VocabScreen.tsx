import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import { APP_COLORS } from '../constants/theme';
import { useApp } from '../context/AppContext';
import { SRSRating, VocabCard } from '../types';
import {
  generateAnkiTsv,
  getCardStatus,
  isCardDue,
  previewIntervalLabel,
} from '../utils/srs';
import { speakJapanese } from '../services/tts';

type FilterType = 'all' | 'due' | 'new' | 'learning' | 'mastered';

interface Props {
  section?: 'vocab' | 'notes';
  onChangeSection?: (next: 'vocab' | 'notes') => void;
}

export const VocabScreen: React.FC<Props> = ({
  section: controlledSection,
  onChangeSection,
}) => {
  const {
    vocab,
    notes,
    settings,
    reviewVocabCard,
    deleteVocabCard,
    deleteNote,
    openBookAt,
  } = useApp();
  const [localSection, setLocalSection] = useState<'vocab' | 'notes'>('vocab');
  const section = controlledSection ?? localSection;
  const setSection = (next: 'vocab' | 'notes') => {
    setLocalSection(next);
    onChangeSection?.(next);
  };
  const [search, setSearch] = useState('');
  const [noteSearch, setNoteSearch] = useState('');
  const [filter, setFilter] = useState<FilterType>('all');

  // Flashcard SRS Review Mode
  const [reviewQueue, setReviewQueue] = useState<VocabCard[] | null>(null);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [showReadingHint, setShowReadingHint] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [goodCount, setGoodCount] = useState(0);
  const [completionSummary, setCompletionSummary] = useState<{
    total: number;
    remembered: number;
  } | null>(null);

  const dueCards = useMemo(() => vocab.filter((c) => isCardDue(c)), [vocab]);
  const masteredCount = useMemo(
    () => vocab.filter((c) => getCardStatus(c) === 'mastered').length,
    [vocab]
  );

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vocab.filter((card) => {
      if (filter === 'due' && !isCardDue(card)) return false;
      if (filter === 'new' && getCardStatus(card) !== 'new') return false;
      if (filter === 'learning' && getCardStatus(card) !== 'learning') return false;
      if (filter === 'mastered' && getCardStatus(card) !== 'mastered') return false;

      if (!q) return true;
      return (
        card.word.toLowerCase().includes(q) ||
        card.reading.toLowerCase().includes(q) ||
        card.meaning.toLowerCase().includes(q) ||
        card.contextSentence.toLowerCase().includes(q) ||
        (card.bookTitle || '').toLowerCase().includes(q)
      );
    });
  }, [vocab, search, filter]);

  const filteredNotes = useMemo(() => {
    const q = noteSearch.trim().toLowerCase();
    return [...notes]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .filter((n) => {
        if (!q) return true;
        return (
          n.content.toLowerCase().includes(q) ||
          (n.quote || '').toLowerCase().includes(q) ||
          n.bookTitle.toLowerCase().includes(q) ||
          (n.tag || '').toLowerCase().includes(q)
        );
      });
  }, [notes, noteSearch]);

  const startReview = (cards: VocabCard[]) => {
    if (cards.length === 0) return;
    setCompletionSummary(null);
    setReviewQueue([...cards]);
    setReviewIndex(0);
    setRevealed(false);
    setShowReadingHint(false);
    setReviewedCount(0);
    setGoodCount(0);
  };

  const handleRate = (rating: SRSRating) => {
    if (!reviewQueue) return;
    const current = reviewQueue[reviewIndex];
    if (!current) return;

    reviewVocabCard(current.id, rating);
    const nextReviewed = reviewedCount + 1;
    const nextGood =
      rating === 'good' || rating === 'easy' ? goodCount + 1 : goodCount;
    setReviewedCount(nextReviewed);
    setGoodCount(nextGood);

    // If rated "again", re-queue at the end of current session for immediate reinforcement
    let nextQueue = reviewQueue;
    if (rating === 'again') {
      nextQueue = [...reviewQueue, current];
      setReviewQueue(nextQueue);
    }

    if (reviewIndex + 1 < nextQueue.length) {
      setReviewIndex(reviewIndex + 1);
      setRevealed(false);
      setShowReadingHint(false);
    } else {
      setReviewQueue(null);
      setCompletionSummary({
        total: nextReviewed,
        remembered: nextGood,
      });
    }
  };

  const handleExportAnki = async () => {
    if (vocab.length === 0) {
      const msg = '生词本还没有单词，先去阅读并收藏一些生词吧！';
      if (Platform.OS === 'web') window.alert(msg);
      else Alert.alert('提示', msg);
      return;
    }

    const tsv = generateAnkiTsv(vocab);
    const filename = `kotoyomi-anki-${new Date().toISOString().slice(0, 10)}.txt`;

    if (Platform.OS === 'web') {
      const blob = new Blob(['\uFEFF' + tsv], { type: 'text/tab-separated-values;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return;
    }

    try {
      const file = new File(Paths.cache, filename);
      file.create({ overwrite: true });
      await file.write('\uFEFF' + tsv);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'text/plain',
          UTI: 'public.plain-text',
          dialogTitle: '导出 Anki 词库文件',
        });
      } else {
        Alert.alert('已导出', `文件已保存至：${file.uri}`);
      }
    } catch (err: any) {
      Alert.alert('导出失败', err?.message || '无法生成 Anki 文件');
    }
  };

  // Active SRS Flashcard Review View
  if (reviewQueue && reviewQueue[reviewIndex]) {
    const card = reviewQueue[reviewIndex];
    return (
      <View style={styles.root}>
        <View style={styles.reviewHeader}>
          <Pressable style={styles.reviewBack} onPress={() => setReviewQueue(null)}>
            <Ionicons name="close" size={22} color={APP_COLORS.ink} />
            <Text style={styles.reviewBackText}>退出复习</Text>
          </Pressable>
          <Text style={styles.reviewProgress}>
            {reviewIndex + 1} / {reviewQueue.length}
          </Text>
        </View>

        <ScrollView contentContainerStyle={styles.reviewContainer}>
          <View style={styles.flashcard}>
            <View style={styles.fcTopRow}>
              {card.jlpt ? (
                <View style={styles.jlptBadge}>
                  <Text style={styles.jlptText}>{card.jlpt}</Text>
                </View>
              ) : (
                <View />
              )}
              <Pressable
                style={styles.speakCircle}
                onPress={() => speakJapanese(card.word, settings.reader.ttsRate)}
              >
                <Ionicons name="volume-high" size={20} color={APP_COLORS.indigo} />
              </Pressable>
            </View>

            <Text style={styles.fcWord}>{card.word}</Text>

            {showReadingHint || revealed ? (
              <Text style={styles.fcReading}>{card.reading || '（无假名标注）'}</Text>
            ) : (
              <Pressable
                style={styles.hintPill}
                onPress={() => setShowReadingHint(true)}
              >
                <Text style={styles.hintPillText}>点此偷看读音</Text>
              </Pressable>
            )}

            {/* Original Novel Context Sentence */}
            {card.contextSentence ? (
              <Pressable
                style={styles.fcContextBox}
                onPress={() => speakJapanese(card.contextSentence, settings.reader.ttsRate)}
              >
                <Text style={styles.fcContextLabel}>
                  原句语境{card.bookTitle ? ` · 《${card.bookTitle}》` : ''}（点击听原句）
                </Text>
                <Text style={styles.fcContextText}>{card.contextSentence}</Text>
              </Pressable>
            ) : null}

            {/* Revealed Back Side */}
            {revealed ? (
              <View style={styles.fcAnswerBox}>
                <Text style={styles.fcMeaning}>{card.meaning}</Text>
                {card.baseForm && card.baseForm !== card.word ? (
                  <Text style={styles.fcMetaLine}>原形：{card.baseForm}</Text>
                ) : null}
                {card.contextTranslation ? (
                  <Text style={styles.fcContextTrans}>句意：{card.contextTranslation}</Text>
                ) : null}
                {card.notes ? (
                  <Text style={styles.fcNotes}>{card.notes}</Text>
                ) : null}
              </View>
            ) : null}
          </View>

          {!revealed ? (
            <Pressable
              style={styles.revealBtn}
              onPress={() => setRevealed(true)}
            >
              <Text style={styles.revealBtnText}>显示释义与解析</Text>
            </Pressable>
          ) : (
            <View style={styles.srsRow}>
              {(
                [
                  { id: 'again', label: '再来', color: '#C0392B' },
                  { id: 'hard', label: '困难', color: '#C97A2B' },
                  { id: 'good', label: '良好', color: '#3C6E52' },
                  { id: 'easy', label: '简单', color: '#2D4A6A' },
                ] as { id: SRSRating; label: string; color: string }[]
              ).map((btn) => (
                <Pressable
                  key={btn.id}
                  style={[styles.srsBtn, { backgroundColor: btn.color }]}
                  onPress={() => handleRate(btn.id)}
                >
                  <Text style={styles.srsBtnLabel}>{btn.label}</Text>
                  <Text style={styles.srsBtnInterval}>
                    {previewIntervalLabel(card, btn.id)}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </ScrollView>
      </View>
    );
  }

  // Default Vocabulary Notebook & Dashboard View
  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.pageTitle}>
              {section === 'vocab' ? '生词本与复习' : '读书心得笔记'}
            </Text>
            <Text style={styles.pageSub}>
              {section === 'vocab'
                ? '基于 SM-2 记忆曲线间隔重复 · 支持导出 Anki'
                : '记录每段阅读感悟 · 点击「回到此处」直达原文位置'}
            </Text>
          </View>
          {section === 'vocab' ? (
            <Pressable style={styles.ankiBtn} onPress={handleExportAnki}>
              <Ionicons name="download-outline" size={16} color={APP_COLORS.indigo} />
              <Text style={styles.ankiBtnText}>导出 Anki</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Top Section Switcher: Vocabulary vs Reading Notes */}
        <View style={styles.topSegment}>
          <Pressable
            style={[
              styles.topSegmentBtn,
              section === 'vocab' && styles.topSegmentBtnActive,
            ]}
            onPress={() => setSection('vocab')}
          >
            <Text
              style={[
                styles.topSegmentText,
                section === 'vocab' && styles.topSegmentTextActive,
              ]}
            >
              生词复习（{vocab.length}）
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.topSegmentBtn,
              section === 'notes' && styles.topSegmentBtnActive,
            ]}
            onPress={() => setSection('notes')}
          >
            <Text
              style={[
                styles.topSegmentText,
                section === 'notes' && styles.topSegmentTextActive,
              ]}
            >
              读书笔记（{notes.length}）
            </Text>
          </Pressable>
        </View>

        {section === 'notes' ? (
          <View>
            <View style={styles.searchBar}>
              <Ionicons name="search" size={17} color={APP_COLORS.inkTertiary} />
              <TextInput
                style={styles.searchInput}
                placeholder="搜索笔记内容、摘录原文、书名或标签…"
                placeholderTextColor={APP_COLORS.inkTertiary}
                value={noteSearch}
                onChangeText={setNoteSearch}
              />
            </View>

            {filteredNotes.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="create-outline" size={38} color={APP_COLORS.inkTertiary} />
                <Text style={styles.emptyTitle}>
                  {notes.length === 0 ? '还没有读书心得笔记' : '没有匹配的笔记'}
                </Text>
                <Text style={styles.emptyDesc}>
                  阅读小说时，点右上角「笔记」图标可在当前位置记录心得，或长按拖选句子后点「笔记」摘录感悟。
                </Text>
              </View>
            ) : (
              <View style={{ gap: 10 }}>
                {filteredNotes.map((note) => (
                  <View key={note.id} style={styles.wordCard}>
                    <View style={styles.wordCardTop}>
                      <View style={styles.wordLeft}>
                        {note.tag ? (
                          <View style={styles.jlptBadge}>
                            <Text style={styles.jlptText}>{note.tag}</Text>
                          </View>
                        ) : null}
                        <Text style={styles.noteBookBadge} numberOfLines={1}>
                          《{note.bookTitle}》· {note.chapterTitle} ·{' '}
                          {Math.round((note.scrollProgress || 0) * 100)}%
                        </Text>
                      </View>
                      <Pressable
                        style={styles.smallIconBtn}
                        onPress={() => deleteNote(note.id)}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={16}
                          color={APP_COLORS.inkTertiary}
                        />
                      </Pressable>
                    </View>

                    {note.quote ? (
                      <Pressable
                        onPress={() =>
                          speakJapanese(note.quote || '', settings.reader.ttsRate)
                        }
                      >
                        <Text style={styles.wordContext}>「{note.quote}」</Text>
                      </Pressable>
                    ) : null}

                    <Text style={styles.noteBodyText}>{note.content}</Text>

                    <View style={styles.wordFooter}>
                      <Text style={styles.wordSource}>
                        {new Date(note.updatedAt).toLocaleString()}
                      </Text>
                      <Pressable
                        style={styles.jumpNotePill}
                        onPress={() =>
                          openBookAt(note.bookId, note.chapterIndex, note.scrollProgress)
                        }
                      >
                        <Ionicons name="locate-outline" size={13} color={APP_COLORS.accent} />
                        <Text style={styles.jumpNotePillText}>回到此处</Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        ) : (
          <View>
            {/* SRS Overview Banner */}
        <View style={styles.srsBanner}>
          <View style={styles.srsStats}>
            <View style={styles.srsStatItem}>
              <Text style={[styles.srsNum, { color: APP_COLORS.accent }]}>
                {dueCards.length}
              </Text>
              <Text style={styles.srsLbl}>今日待复习</Text>
            </View>
            <View style={styles.srsDivider} />
            <View style={styles.srsStatItem}>
              <Text style={styles.srsNum}>{vocab.length}</Text>
              <Text style={styles.srsLbl}>累计生词</Text>
            </View>
            <View style={styles.srsDivider} />
            <View style={styles.srsStatItem}>
              <Text style={[styles.srsNum, { color: APP_COLORS.matcha }]}>
                {masteredCount}
              </Text>
              <Text style={styles.srsLbl}>已掌握</Text>
            </View>
          </View>

          <View style={styles.reviewActionRow}>
            <Pressable
              style={[
                styles.startReviewBtn,
                dueCards.length === 0 && styles.startReviewBtnDisabled,
              ]}
              onPress={() => startReview(dueCards)}
              disabled={dueCards.length === 0}
            >
              <Ionicons name="layers-outline" size={17} color="#FFF" />
              <Text style={styles.startReviewText}>
                {dueCards.length > 0
                  ? `开始复习 (${dueCards.length} 词)`
                  : '今日待复习已清空'}
              </Text>
            </Pressable>

            {vocab.length > 0 ? (
              <Pressable
                style={styles.freePracticeBtn}
                onPress={() => startReview(vocab)}
              >
                <Text style={styles.freePracticeText}>全部刷一遍</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Search & Filters */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={17} color={APP_COLORS.inkTertiary} />
          <TextInput
            style={styles.searchInput}
            placeholder="搜索单词、读音、释义或例句…"
            placeholderTextColor={APP_COLORS.inkTertiary}
            value={search}
            onChangeText={setSearch}
          />
        </View>

        <View style={styles.filterRow}>
          {(
            [
              { id: 'all', label: '全部' },
              { id: 'due', label: '待复习' },
              { id: 'new', label: '新词' },
              { id: 'learning', label: '学习中' },
              { id: 'mastered', label: '已掌握' },
            ] as { id: FilterType; label: string }[]
          ).map((f) => {
            const active = filter === f.id;
            return (
              <Pressable
                key={f.id}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setFilter(f.id)}
              >
                <Text
                  style={[styles.filterChipText, active && styles.filterChipTextActive]}
                >
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Word Cards List */}
        {filteredCards.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="bookmarks-outline" size={38} color={APP_COLORS.inkTertiary} />
            <Text style={styles.emptyTitle}>
              {vocab.length === 0 ? '生词本还是空的' : '没有匹配的生词'}
            </Text>
            <Text style={styles.emptyDesc}>
              在书架打开任意日语小说，轻点不认识的单词或划选句子，点击「收藏生词」即可自动收录读音、释义与原句！
            </Text>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {filteredCards.map((card) => {
              const status = getCardStatus(card);
              return (
                <View key={card.id} style={styles.wordCard}>
                  <View style={styles.wordCardTop}>
                    <View style={styles.wordLeft}>
                      <Text style={styles.wordMain}>{card.word}</Text>
                      {card.reading ? (
                        <Text style={styles.wordReading}>{card.reading}</Text>
                      ) : null}
                      {card.jlpt ? (
                        <View style={styles.jlptBadge}>
                          <Text style={styles.jlptText}>{card.jlpt}</Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={styles.wordRight}>
                      <Pressable
                        style={styles.smallIconBtn}
                        onPress={() => speakJapanese(card.word, settings.reader.ttsRate)}
                      >
                        <Ionicons name="volume-medium" size={18} color={APP_COLORS.indigo} />
                      </Pressable>
                      <Pressable
                        style={styles.smallIconBtn}
                        onPress={() => deleteVocabCard(card.id)}
                      >
                        <Ionicons name="trash-outline" size={16} color={APP_COLORS.inkTertiary} />
                      </Pressable>
                    </View>
                  </View>

                  <Text style={styles.wordMeaning}>{card.meaning}</Text>

                  {card.contextSentence ? (
                    <Pressable
                      onPress={() =>
                        speakJapanese(card.contextSentence, settings.reader.ttsRate)
                      }
                    >
                      <Text style={styles.wordContext} numberOfLines={2}>
                        「{card.contextSentence}」
                      </Text>
                    </Pressable>
                  ) : null}

                  <View style={styles.wordFooter}>
                    <Text style={styles.wordSource}>
                      {card.bookTitle ? `《${card.bookTitle}》` : '手动收录'}
                    </Text>
                    <Text style={styles.wordStatus}>
                      {status === 'mastered'
                        ? '已掌握'
                        : status === 'learning'
                        ? `复习间隔 ${card.interval} 天`
                        : '新词'}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        )}
          </View>
        )}
      </ScrollView>

      {/* Custom Japanese Washi + Vermilion Seal Review Completion Modal */}
      <Modal
        visible={Boolean(completionSummary)}
        transparent
        animationType="fade"
        onRequestClose={() => setCompletionSummary(null)}
      >
        <Pressable
          style={styles.completeBackdrop}
          onPress={() => setCompletionSummary(null)}
        >
          <Pressable
            style={styles.completeCard}
            onPress={(e) => e.stopPropagation()}
          >
            {/* Traditional Japanese vermilion hanko stamp */}
            <View style={styles.stampOuter}>
              <View style={styles.stampInner}>
                <Text style={styles.stampText}>済</Text>
              </View>
            </View>

            <Text style={styles.completeTitle}>本轮复习完成</Text>
            <Text style={styles.completeJpSub}>お疲れさまでした</Text>

            <View style={styles.completeStatsBox}>
              <View style={styles.completeStatCol}>
                <Text style={[styles.completeStatNum, { color: APP_COLORS.accent }]}>
                  {completionSummary?.total ?? 0}
                </Text>
                <Text style={styles.completeStatLbl}>复习闪卡</Text>
              </View>
              <View style={styles.completeStatDiv} />
              <View style={styles.completeStatCol}>
                <Text style={[styles.completeStatNum, { color: APP_COLORS.matcha }]}>
                  {completionSummary?.remembered ?? 0}
                </Text>
                <Text style={styles.completeStatLbl}>掌握良好</Text>
              </View>
              <View style={styles.completeStatDiv} />
              <View style={styles.completeStatCol}>
                <Text style={styles.completeStatNum}>{dueCards.length}</Text>
                <Text style={styles.completeStatLbl}>剩余待复习</Text>
              </View>
            </View>

            <Text style={styles.completeNote}>
              已按 SM-2 记忆曲线自动安排下次复习时间，坚持每天读一点日语进步最快。
            </Text>

            <View style={styles.completeBtnGroup}>
              <Pressable
                style={styles.completePrimaryBtn}
                onPress={() => setCompletionSummary(null)}
              >
                <Text style={styles.completePrimaryText}>返回生词本</Text>
              </Pressable>

              {vocab.length > 0 ? (
                <Pressable
                  style={styles.completeSecondaryBtn}
                  onPress={() => startReview(dueCards.length > 0 ? dueCards : vocab)}
                >
                  <Text style={styles.completeSecondaryText}>
                    {dueCards.length > 0 ? '继续复习剩余词' : '再刷一遍全部'}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: APP_COLORS.bg,
  },
  scrollContent: {
    padding: 18,
    paddingBottom: 42,
    maxWidth: 920,
    width: '100%',
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: APP_COLORS.ink,
  },
  pageSub: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
    marginTop: 2,
  },
  ankiBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: APP_COLORS.indigoSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  ankiBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: APP_COLORS.indigo,
  },
  srsBanner: {
    backgroundColor: APP_COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    marginBottom: 16,
    gap: 14,
  },
  srsStats: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  srsStatItem: {
    alignItems: 'center',
  },
  srsNum: {
    fontSize: 24,
    fontWeight: '800',
    color: APP_COLORS.ink,
  },
  srsLbl: {
    fontSize: 11,
    color: APP_COLORS.inkSecondary,
    marginTop: 2,
  },
  srsDivider: {
    width: 1,
    height: 30,
    backgroundColor: APP_COLORS.border,
  },
  reviewActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  startReviewBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: APP_COLORS.accent,
    paddingVertical: 12,
    borderRadius: 11,
  },
  startReviewBtnDisabled: {
    backgroundColor: APP_COLORS.inkTertiary,
  },
  startReviewText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '700',
  },
  freePracticeBtn: {
    backgroundColor: APP_COLORS.surfaceMuted,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 11,
  },
  freePracticeText: {
    color: APP_COLORS.ink,
    fontSize: 12,
    fontWeight: '700',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: APP_COLORS.surface,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: APP_COLORS.ink,
    paddingVertical: 0,
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  filterChip: {
    backgroundColor: APP_COLORS.surface,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  filterChipActive: {
    backgroundColor: APP_COLORS.ink,
    borderColor: APP_COLORS.ink,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: APP_COLORS.inkSecondary,
  },
  filterChipTextActive: {
    color: '#FFF',
  },
  emptyCard: {
    backgroundColor: APP_COLORS.surface,
    borderRadius: 16,
    padding: 32,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: APP_COLORS.ink,
  },
  emptyDesc: {
    fontSize: 13,
    color: APP_COLORS.inkSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  wordCard: {
    backgroundColor: APP_COLORS.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    gap: 6,
  },
  wordCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  wordLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    flex: 1,
  },
  wordMain: {
    fontSize: 18,
    fontWeight: '700',
    color: APP_COLORS.ink,
  },
  wordReading: {
    fontSize: 13,
    color: APP_COLORS.indigo,
    fontWeight: '600',
  },
  jlptBadge: {
    backgroundColor: APP_COLORS.accentSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  jlptText: {
    fontSize: 11,
    fontWeight: '700',
    color: APP_COLORS.accent,
  },
  wordRight: {
    flexDirection: 'row',
    gap: 4,
  },
  smallIconBtn: {
    padding: 6,
  },
  wordMeaning: {
    fontSize: 14,
    fontWeight: '600',
    color: APP_COLORS.ink,
  },
  wordContext: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
    backgroundColor: APP_COLORS.bg,
    padding: 8,
    borderRadius: 8,
    lineHeight: 18,
  },
  wordFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  wordSource: {
    fontSize: 11,
    color: APP_COLORS.inkTertiary,
  },
  wordStatus: {
    fontSize: 11,
    color: APP_COLORS.matcha,
    fontWeight: '600',
  },
  // Flashcard Review styles
  reviewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: APP_COLORS.border,
  },
  reviewBack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  reviewBackText: {
    fontSize: 14,
    fontWeight: '600',
    color: APP_COLORS.ink,
  },
  reviewProgress: {
    fontSize: 14,
    fontWeight: '700',
    color: APP_COLORS.inkSecondary,
  },
  reviewContainer: {
    padding: 20,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
    gap: 18,
  },
  flashcard: {
    backgroundColor: APP_COLORS.surface,
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    alignItems: 'center',
    gap: 14,
    shadowColor: '#221E1B',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 3,
  },
  fcTopRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  speakCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: APP_COLORS.indigoSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fcWord: {
    fontSize: 34,
    fontWeight: '800',
    color: APP_COLORS.ink,
    textAlign: 'center',
    marginTop: 6,
  },
  fcReading: {
    fontSize: 18,
    color: APP_COLORS.indigo,
    fontWeight: '600',
  },
  hintPill: {
    backgroundColor: APP_COLORS.surfaceMuted,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  hintPillText: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
    fontWeight: '600',
  },
  fcContextBox: {
    width: '100%',
    backgroundColor: APP_COLORS.bg,
    padding: 14,
    borderRadius: 12,
    borderLeftWidth: 3,
    borderLeftColor: APP_COLORS.accent,
  },
  fcContextLabel: {
    fontSize: 11,
    color: APP_COLORS.inkTertiary,
    marginBottom: 4,
  },
  fcContextText: {
    fontSize: 15,
    color: APP_COLORS.ink,
    lineHeight: 23,
  },
  fcAnswerBox: {
    width: '100%',
    borderTopWidth: 1,
    borderTopColor: APP_COLORS.border,
    paddingTop: 14,
    gap: 6,
  },
  fcMeaning: {
    fontSize: 20,
    fontWeight: '700',
    color: APP_COLORS.ink,
    textAlign: 'center',
  },
  fcMetaLine: {
    fontSize: 13,
    color: APP_COLORS.matcha,
    textAlign: 'center',
    fontWeight: '600',
  },
  fcContextTrans: {
    fontSize: 13,
    color: APP_COLORS.inkSecondary,
    lineHeight: 20,
    marginTop: 4,
  },
  fcNotes: {
    fontSize: 13,
    color: APP_COLORS.ink,
    lineHeight: 20,
    backgroundColor: '#FFFDFB',
    padding: 10,
    borderRadius: 8,
    marginTop: 4,
  },
  revealBtn: {
    backgroundColor: APP_COLORS.ink,
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
  },
  revealBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
  },
  srsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  srsBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    gap: 2,
  },
  srsBtnLabel: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '700',
  },
  srsBtnInterval: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 11,
    fontWeight: '600',
  },
  // Custom Washi + Vermilion Seal Completion Modal
  completeBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(26, 21, 17, 0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  completeCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: APP_COLORS.bg,
    borderRadius: 24,
    paddingVertical: 26,
    paddingHorizontal: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    shadowColor: '#1E1610',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.24,
    shadowRadius: 24,
    elevation: 10,
  },
  stampOuter: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
    borderColor: APP_COLORS.accent,
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: APP_COLORS.accentSoft,
    marginBottom: 14,
  },
  stampInner: {
    width: '100%',
    height: '100%',
    borderRadius: 30,
    backgroundColor: APP_COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stampText: {
    color: '#FFFDF9',
    fontSize: 28,
    fontWeight: '800',
  },
  completeTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: APP_COLORS.ink,
    letterSpacing: 0.5,
  },
  completeJpSub: {
    fontSize: 13,
    color: APP_COLORS.accent,
    fontWeight: '600',
    marginTop: 4,
    marginBottom: 16,
    letterSpacing: 1.2,
  },
  completeStatsBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: APP_COLORS.surface,
    borderRadius: 14,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    marginBottom: 14,
  },
  completeStatCol: {
    alignItems: 'center',
    flex: 1,
  },
  completeStatNum: {
    fontSize: 22,
    fontWeight: '800',
    color: APP_COLORS.ink,
  },
  completeStatLbl: {
    fontSize: 11,
    color: APP_COLORS.inkSecondary,
    marginTop: 2,
  },
  completeStatDiv: {
    width: 1,
    height: 28,
    backgroundColor: APP_COLORS.border,
  },
  completeNote: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 18,
  },
  completeBtnGroup: {
    width: '100%',
    gap: 10,
  },
  completePrimaryBtn: {
    backgroundColor: APP_COLORS.accent,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  completePrimaryText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: '700',
  },
  completeSecondaryBtn: {
    backgroundColor: APP_COLORS.surfaceMuted,
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
  },
  completeSecondaryText: {
    color: APP_COLORS.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  topSegment: {
    flexDirection: 'row',
    backgroundColor: APP_COLORS.surfaceMuted,
    padding: 4,
    borderRadius: 12,
    marginBottom: 14,
  },
  topSegmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  topSegmentBtnActive: {
    backgroundColor: APP_COLORS.surface,
  },
  topSegmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: APP_COLORS.inkSecondary,
  },
  topSegmentTextActive: {
    color: APP_COLORS.ink,
    fontWeight: '700',
  },
  noteBookBadge: {
    fontSize: 12,
    fontWeight: '700',
    color: APP_COLORS.indigo,
    flexShrink: 1,
  },
  noteBodyText: {
    fontSize: 14,
    color: APP_COLORS.ink,
    lineHeight: 21,
  },
  jumpNotePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: APP_COLORS.accentSoft,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  jumpNotePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: APP_COLORS.accent,
  },
});
