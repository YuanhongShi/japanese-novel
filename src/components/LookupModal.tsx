import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { APP_COLORS } from '../constants/theme';
import { FreeLookupResult, LLMExplanation } from '../types';
import { useApp } from '../context/AppContext';
import { lookupFreeWord, lookupWithLLM } from '../services/api';
import { speakJapanese } from '../services/tts';

interface Props {
  visible: boolean;
  text: string;
  context: string;
  bookId?: string;
  bookTitle?: string;
  onClose: () => void;
  onOpenSettings?: () => void;
}

export const LookupModal: React.FC<Props> = ({
  visible,
  text,
  context,
  bookId,
  bookTitle,
  onClose,
  onOpenSettings,
}) => {
  const { settings, addVocabCard } = useApp();
  const [activeText, setActiveText] = useState(text);
  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState(text);

  const [freeLoading, setFreeLoading] = useState(false);
  const [freeData, setFreeData] = useState<FreeLookupResult | null>(null);
  const [freeError, setFreeError] = useState('');

  const [llmLoading, setLlmLoading] = useState(false);
  const [llmData, setLlmData] = useState<LLMExplanation | null>(null);
  const [llmError, setLlmError] = useState('');

  const [saved, setSaved] = useState(false);

  // Sync activeText when modal opens with a new selection
  useEffect(() => {
    if (visible) {
      setActiveText(text);
      setDraftText(text);
      setEditing(false);
    }
  }, [visible, text]);

  const runLLM = async (targetText: string, targetContext: string) => {
    setLlmLoading(true);
    setLlmError('');
    try {
      const res = await lookupWithLLM(settings, targetText, targetContext);
      setLlmData(res);
    } catch (err: any) {
      setLlmError(err?.message || 'AI 精讲请求失败');
    } finally {
      setLlmLoading(false);
    }
  };

  useEffect(() => {
    if (!visible || !activeText.trim()) return;
    let active = true;
    setSaved(false);
    setFreeData(null);
    setFreeError('');
    setLlmData(null);
    setLlmError('');
    setFreeLoading(true);

    lookupFreeWord(settings, activeText, context)
      .then((res) => {
        if (active) setFreeData(res);
      })
      .catch((err) => {
        if (active) setFreeError(err?.message || '免费查词失败');
      })
      .finally(() => {
        if (active) setFreeLoading(false);
      });

    if (settings.autoRunLLM && settings.llmProvider !== 'none') {
      runLLM(activeText, context);
    }

    return () => {
      active = false;
    };
  }, [visible, activeText, context]);

  // Adjust selection range by 1 character within the source sentence
  const matchStart = context && activeText ? context.indexOf(activeText) : -1;
  const canExpandLeft = matchStart > 0;
  const canShrinkLeft = activeText.length > 1;
  const canShrinkRight = activeText.length > 1;
  const canExpandRight =
    matchStart >= 0 && matchStart + activeText.length < context.length;

  const adjustSelection = (deltaLeft: number, deltaRight: number) => {
    if (matchStart < 0) return;
    const newStart = Math.max(0, Math.min(context.length - 1, matchStart + deltaLeft));
    const newEnd = Math.max(
      newStart + 1,
      Math.min(context.length, matchStart + activeText.length + deltaRight)
    );
    const updated = context.slice(newStart, newEnd).trim();
    if (updated) {
      setActiveText(updated);
      setDraftText(updated);
    }
  };

  const handleSaveToVocab = () => {
    const reading = llmData?.reading || freeData?.reading || '';
    const meaning =
      llmData?.meaning ||
      freeData?.translation ||
      freeData?.jisho?.[0]?.senses?.[0]?.definitions?.join('; ') ||
      '（待补充释义）';
    const notesParts = [
      llmData?.contextExplanation,
      llmData?.grammarBreakdown ? `【语法】${llmData.grammarBreakdown}` : '',
      llmData?.nuance ? `【语感】${llmData.nuance}` : '',
    ].filter(Boolean);

    addVocabCard({
      word: activeText.trim(),
      reading,
      baseForm: llmData?.baseForm || freeData?.baseForm || '',
      partOfSpeech: llmData?.partOfSpeech || freeData?.partOfSpeech || '',
      jlpt: llmData?.jlpt || freeData?.jlpt || '',
      meaning,
      notes: notesParts.join('\n'),
      contextSentence: context.trim() || activeText.trim(),
      contextTranslation: freeData?.contextTranslation || '',
      bookId,
      bookTitle,
    });
    setSaved(true);
  };

  const displayReading = llmData?.reading || freeData?.reading || '';
  const displayJlpt = llmData?.jlpt || freeData?.jlpt || '';
  const displayPos = llmData?.partOfSpeech || freeData?.partOfSpeech || '';
  const displayBase = llmData?.baseForm || freeData?.baseForm || '';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          {/* Drag indicator */}
          <View style={styles.handle} />

          {/* Header: Selected word & readings */}
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              {editing ? (
                <View style={styles.editRow}>
                  <TextInput
                    style={styles.editInput}
                    value={draftText}
                    onChangeText={setDraftText}
                    autoFocus
                    returnKeyType="search"
                    onSubmitEditing={() => {
                      if (draftText.trim()) setActiveText(draftText.trim());
                      setEditing(false);
                    }}
                  />
                  <Pressable
                    style={styles.editConfirmBtn}
                    onPress={() => {
                      if (draftText.trim()) setActiveText(draftText.trim());
                      setEditing(false);
                    }}
                  >
                    <Text style={styles.editConfirmText}>查词</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.wordTitleRow}>
                  <Text style={styles.wordTitle} selectable>
                    {activeText}
                  </Text>
                  <Pressable
                    style={styles.editIconBtn}
                    onPress={() => {
                      setDraftText(activeText);
                      setEditing(true);
                    }}
                  >
                    <Ionicons name="pencil-outline" size={15} color={APP_COLORS.inkSecondary} />
                  </Pressable>
                  {displayJlpt ? (
                    <View style={styles.jlptBadge}>
                      <Text style={styles.jlptText}>{displayJlpt}</Text>
                    </View>
                  ) : null}
                </View>
              )}
              <View style={styles.metaRow}>
                {displayReading ? (
                  <Text style={styles.readingText}>{displayReading}</Text>
                ) : null}
                {freeData?.romaji ? (
                  <Text style={styles.romajiText}>({freeData.romaji})</Text>
                ) : null}
                {displayPos ? (
                  <Text style={styles.posText}>· {displayPos}</Text>
                ) : null}
              </View>
              {displayBase && displayBase !== activeText ? (
                <Text style={styles.baseFormText}>词典原形：{displayBase}</Text>
              ) : null}
            </View>

            <Pressable style={styles.closeBtn} onPress={onClose}>
              <Ionicons name="close" size={22} color={APP_COLORS.inkSecondary} />
            </Pressable>
          </View>

          {/* Selection range fine-tuner within sentence */}
          {matchStart >= 0 && context !== activeText ? (
            <View style={styles.adjustRow}>
              <Text style={styles.adjustLabel}>选区微调：</Text>
              <Pressable
                style={[styles.adjustBtn, !canExpandLeft && styles.adjustBtnDisabled]}
                disabled={!canExpandLeft}
                onPress={() => adjustSelection(-1, 0)}
              >
                <Text style={styles.adjustBtnText}>◀ 左扩</Text>
              </Pressable>
              <Pressable
                style={[styles.adjustBtn, !canShrinkLeft && styles.adjustBtnDisabled]}
                disabled={!canShrinkLeft}
                onPress={() => adjustSelection(1, 0)}
              >
                <Text style={styles.adjustBtnText}>左缩</Text>
              </Pressable>
              <Pressable
                style={[styles.adjustBtn, !canShrinkRight && styles.adjustBtnDisabled]}
                disabled={!canShrinkRight}
                onPress={() => adjustSelection(0, -1)}
              >
                <Text style={styles.adjustBtnText}>右缩</Text>
              </Pressable>
              <Pressable
                style={[styles.adjustBtn, !canExpandRight && styles.adjustBtnDisabled]}
                disabled={!canExpandRight}
                onPress={() => adjustSelection(0, 1)}
              >
                <Text style={styles.adjustBtnText}>右扩 ▶</Text>
              </Pressable>
            </View>
          ) : null}

          {/* Action buttons: TTS + Save to Vocab */}
          <View style={styles.actionsRow}>
            <Pressable
              style={styles.actionChip}
              onPress={() => speakJapanese(activeText, settings.reader.ttsRate)}
            >
              <Ionicons name="volume-high" size={16} color={APP_COLORS.indigo} />
              <Text style={styles.actionChipText}>发音</Text>
            </Pressable>

            <Pressable
              style={styles.actionChip}
              onPress={() => speakJapanese(activeText, 0.58)}
            >
              <Ionicons name="speedometer-outline" size={16} color={APP_COLORS.indigo} />
              <Text style={styles.actionChipText}>慢速</Text>
            </Pressable>

            {context && context !== activeText ? (
              <Pressable
                style={styles.actionChip}
                onPress={() => speakJapanese(context, settings.reader.ttsRate)}
              >
                <Ionicons name="musical-notes-outline" size={16} color={APP_COLORS.indigo} />
                <Text style={styles.actionChipText}>朗读整句</Text>
              </Pressable>
            ) : null}

            <Pressable
              style={[
                styles.saveBtn,
                saved && { backgroundColor: APP_COLORS.matcha },
              ]}
              onPress={handleSaveToVocab}
            >
              <Ionicons
                name={saved ? 'checkmark-circle' : 'bookmark-outline'}
                size={16}
                color="#FFF"
              />
              <Text style={styles.saveBtnText}>{saved ? '已加入生词本' : '收藏生词'}</Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.scrollArea}
            contentContainerStyle={{ paddingBottom: 42 }}
            showsVerticalScrollIndicator
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
            {/* Section 1: Free Translation & Dictionary */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Ionicons name="book-outline" size={16} color={APP_COLORS.indigo} />
                <Text style={styles.cardTitle}>词典释义 & 翻译（免费即用）</Text>
              </View>

              {freeLoading ? (
                <View style={styles.loadingRow}>
                  <ActivityIndicator size="small" color={APP_COLORS.accent} />
                  <Text style={styles.loadingText}>正在查询词典与翻译…</Text>
                </View>
              ) : freeError ? (
                <Text style={styles.errorText}>{freeError}</Text>
              ) : freeData ? (
                <>
                  {freeData.translation ? (
                    <Text style={styles.mainMeaning}>{freeData.translation}</Text>
                  ) : null}

                  {/* Original sentence & translation */}
                  {context && context !== activeText ? (
                    <View style={styles.contextBox}>
                      <Text style={styles.contextLabel}>原句语境</Text>
                      <Text style={styles.contextJp}>{context}</Text>
                      {freeData.contextTranslation ? (
                        <Text style={styles.contextZh}>{freeData.contextTranslation}</Text>
                      ) : null}
                    </View>
                  ) : null}

                  {/* Morphological breakdown from Kuromoji */}
                  {freeData.tokens && freeData.tokens.length > 1 ? (
                    <View style={styles.tokenWrap}>
                      {freeData.tokens.map((tok, i) => (
                        <View key={i} style={styles.tokenChip}>
                          <Text style={styles.tokenSurface}>{tok.surface}</Text>
                          <Text style={styles.tokenSub}>
                            {tok.reading !== tok.surface ? `${tok.reading} · ` : ''}
                            {tok.pos}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {/* Jisho dictionary senses */}
                  {freeData.jisho && freeData.jisho.length > 0 ? (
                    <View style={styles.jishoList}>
                      {freeData.jisho.slice(0, 3).map((entry, idx) => (
                        <View key={idx} style={styles.jishoEntry}>
                          <View style={styles.jishoHeader}>
                            <Text style={styles.jishoWord}>
                              {entry.word}
                              {entry.reading && entry.reading !== entry.word
                                ? `【${entry.reading}】`
                                : ''}
                            </Text>
                            {entry.isCommon ? (
                              <Text style={styles.commonTag}>常用词</Text>
                            ) : null}
                          </View>
                          {entry.senses.slice(0, 3).map((s, sIdx) => (
                            <Text key={sIdx} style={styles.jishoSense}>
                              {sIdx + 1}. {s.definitions.join('; ')}
                              {s.partsOfSpeech[0] ? ` (${s.partsOfSpeech[0]})` : ''}
                            </Text>
                          ))}
                        </View>
                      ))}
                    </View>
                  ) : null}
                </>
              ) : null}
            </View>

            {/* Section 2: LLM Deep Explanation */}
            <View style={[styles.card, styles.llmCard]}>
              <View style={styles.cardHeaderBetween}>
                <View style={styles.cardHeader}>
                  <Ionicons name="sparkles" size={16} color={APP_COLORS.accent} />
                  <Text style={styles.cardTitle}>AI 大模型语境与语法精讲</Text>
                </View>

                {settings.llmProvider !== 'none' ? (
                  <Pressable
                    style={styles.llmRunBtn}
                    onPress={() => runLLM(activeText, context)}
                    disabled={llmLoading}
                  >
                    <Text style={styles.llmRunBtnText}>
                      {llmLoading ? '解析中…' : llmData ? '重新解析' : 'AI 精讲'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              {settings.llmProvider === 'none' ? (
                <View style={styles.llmPromptBox}>
                  <Text style={styles.llmPromptText}>
                    尚未配置大模型 API Key。配置 Gemini / OpenAI / DeepSeek 或本地 Ollama 后，可一键获得结合小说上下文的语法拆解、动词变形与语感辨析。
                  </Text>
                  {onOpenSettings ? (
                    <Pressable
                      style={styles.gotoSettingsBtn}
                      onPress={() => {
                        onClose();
                        onOpenSettings();
                      }}
                    >
                      <Text style={styles.gotoSettingsText}>前往设置配置 AI</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : llmLoading ? (
                <View style={styles.loadingRow}>
                  <ActivityIndicator size="small" color={APP_COLORS.accent} />
                  <Text style={styles.loadingText}>
                    正在调用 {settings.llmProvider.toUpperCase()} 分析语境与语法…
                  </Text>
                </View>
              ) : llmError ? (
                <Text style={styles.errorText}>{llmError}</Text>
              ) : llmData ? (
                <View style={{ gap: 10 }}>
                  {llmData.meaning ? (
                    <View>
                      <Text style={styles.subLabel}>核心含义</Text>
                      <Text style={styles.llmBody}>{llmData.meaning}</Text>
                    </View>
                  ) : null}

                  {llmData.contextExplanation ? (
                    <View>
                      <Text style={styles.subLabel}>结合原句语境</Text>
                      <Text style={styles.llmBody}>{llmData.contextExplanation}</Text>
                    </View>
                  ) : null}

                  {llmData.grammarBreakdown ? (
                    <View>
                      <Text style={styles.subLabel}>语法与变形拆解</Text>
                      <Text style={styles.llmBody}>{llmData.grammarBreakdown}</Text>
                    </View>
                  ) : null}

                  {llmData.nuance ? (
                    <View>
                      <Text style={styles.subLabel}>语感与辨析</Text>
                      <Text style={styles.llmBody}>{llmData.nuance}</Text>
                    </View>
                  ) : null}

                  {llmData.examples && llmData.examples.length > 0 ? (
                    <View>
                      <Text style={styles.subLabel}>实用例句（点击发音）</Text>
                      {llmData.examples.map((ex, idx) => (
                        <Pressable
                          key={idx}
                          style={styles.exampleBox}
                          onPress={() => speakJapanese(ex.jp, settings.reader.ttsRate)}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={styles.exampleJp}>{ex.jp}</Text>
                            {ex.reading ? (
                              <Text style={styles.exampleReading}>{ex.reading}</Text>
                            ) : null}
                            <Text style={styles.exampleZh}>{ex.zh}</Text>
                          </View>
                          <Ionicons
                            name="volume-medium-outline"
                            size={18}
                            color={APP_COLORS.indigo}
                          />
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </View>
              ) : (
                <Text style={styles.hintText}>
                  点击右上角「AI 精讲」即可用 {settings.llmProvider.toUpperCase()} 深入分析此处的语法、动词活用与文学语感。
                </Text>
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 16, 12, 0.42)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: APP_COLORS.bg,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: '86%',
    paddingHorizontal: 18,
    paddingTop: 10,
    flexShrink: 1,
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: APP_COLORS.border,
    alignSelf: 'center',
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  wordTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  wordTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: APP_COLORS.ink,
  },
  jlptBadge: {
    backgroundColor: APP_COLORS.accentSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  jlptText: {
    color: APP_COLORS.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  readingText: {
    fontSize: 15,
    color: APP_COLORS.indigo,
    fontWeight: '600',
  },
  romajiText: {
    fontSize: 13,
    color: APP_COLORS.inkTertiary,
  },
  posText: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
  },
  baseFormText: {
    fontSize: 12,
    color: APP_COLORS.matcha,
    marginTop: 3,
    fontWeight: '600',
  },
  closeBtn: {
    padding: 6,
  },
  editIconBtn: {
    padding: 5,
    borderRadius: 6,
    backgroundColor: APP_COLORS.surfaceMuted,
  },
  editRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  editInput: {
    flex: 1,
    backgroundColor: APP_COLORS.surface,
    borderWidth: 1,
    borderColor: APP_COLORS.accent,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 16,
    color: APP_COLORS.ink,
  },
  editConfirmBtn: {
    backgroundColor: APP_COLORS.accent,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  editConfirmText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  adjustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  adjustLabel: {
    fontSize: 11,
    color: APP_COLORS.inkTertiary,
    fontWeight: '600',
  },
  adjustBtn: {
    backgroundColor: APP_COLORS.surfaceMuted,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  adjustBtnDisabled: {
    opacity: 0.35,
  },
  adjustBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: APP_COLORS.inkSecondary,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: APP_COLORS.indigoSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  actionChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: APP_COLORS.indigo,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: APP_COLORS.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    marginLeft: 'auto',
  },
  saveBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  scrollArea: {
    flexGrow: 0,
    flexShrink: 1,
  },
  card: {
    backgroundColor: APP_COLORS.surface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
  },
  llmCard: {
    borderColor: '#EBD3CE',
    backgroundColor: '#FFFDFB',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  cardHeaderBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  cardTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: APP_COLORS.inkSecondary,
  },
  mainMeaning: {
    fontSize: 18,
    fontWeight: '700',
    color: APP_COLORS.ink,
    marginBottom: 10,
    lineHeight: 26,
  },
  contextBox: {
    backgroundColor: APP_COLORS.bg,
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
    borderLeftWidth: 3,
    borderLeftColor: APP_COLORS.indigo,
  },
  contextLabel: {
    fontSize: 11,
    color: APP_COLORS.inkTertiary,
    marginBottom: 3,
    fontWeight: '600',
  },
  contextJp: {
    fontSize: 14,
    color: APP_COLORS.ink,
    lineHeight: 21,
  },
  contextZh: {
    fontSize: 13,
    color: APP_COLORS.inkSecondary,
    marginTop: 4,
    lineHeight: 19,
  },
  tokenWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  tokenChip: {
    backgroundColor: APP_COLORS.surfaceMuted,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
  },
  tokenSurface: {
    fontSize: 13,
    fontWeight: '700',
    color: APP_COLORS.ink,
  },
  tokenSub: {
    fontSize: 10,
    color: APP_COLORS.inkSecondary,
  },
  jishoList: {
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: APP_COLORS.border,
    paddingTop: 10,
  },
  jishoEntry: {
    gap: 3,
  },
  jishoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  jishoWord: {
    fontSize: 14,
    fontWeight: '700',
    color: APP_COLORS.ink,
  },
  commonTag: {
    fontSize: 10,
    fontWeight: '700',
    color: APP_COLORS.matcha,
    backgroundColor: APP_COLORS.matchaSoft,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  jishoSense: {
    fontSize: 13,
    color: APP_COLORS.inkSecondary,
    lineHeight: 19,
  },
  llmRunBtn: {
    backgroundColor: APP_COLORS.accent,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  llmRunBtnText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '700',
  },
  llmPromptBox: {
    gap: 10,
  },
  llmPromptText: {
    fontSize: 13,
    color: APP_COLORS.inkSecondary,
    lineHeight: 20,
  },
  gotoSettingsBtn: {
    alignSelf: 'flex-start',
    backgroundColor: APP_COLORS.accentSoft,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  gotoSettingsText: {
    color: APP_COLORS.accent,
    fontSize: 13,
    fontWeight: '700',
  },
  subLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: APP_COLORS.accent,
    marginBottom: 2,
  },
  llmBody: {
    fontSize: 14,
    color: APP_COLORS.ink,
    lineHeight: 21,
  },
  exampleBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: APP_COLORS.bg,
    padding: 9,
    borderRadius: 8,
    marginTop: 6,
  },
  exampleJp: {
    fontSize: 14,
    fontWeight: '600',
    color: APP_COLORS.ink,
  },
  exampleReading: {
    fontSize: 11,
    color: APP_COLORS.indigo,
  },
  exampleZh: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
    marginTop: 2,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
  },
  loadingText: {
    fontSize: 13,
    color: APP_COLORS.inkSecondary,
  },
  errorText: {
    fontSize: 13,
    color: APP_COLORS.danger,
    lineHeight: 19,
  },
  hintText: {
    fontSize: 13,
    color: APP_COLORS.inkSecondary,
    lineHeight: 20,
  },
});
