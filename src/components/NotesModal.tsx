import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { APP_COLORS } from '../constants/theme';
import { NoteTag, ReadingNote } from '../types';
import { useApp } from '../context/AppContext';
import { speakJapanese } from '../services/tts';

const NOTE_TAGS: NoteTag[] = ['感悟', '好句', '语法', '人物', '疑问'];

interface Props {
  visible: boolean;
  bookId: string;
  bookTitle: string;
  chapterIndex: number;
  chapterTitle: string;
  scrollProgress: number;
  /** If provided when opening, opens directly in compose mode with this Japanese quote */
  initialQuote?: string;
  initialCompose?: boolean;
  onJumpToPosition: (chapterIndex: number, scrollProgress: number) => void;
  onClose: () => void;
}

function formatNoteTime(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${mi}`;
}

export const NotesModal: React.FC<Props> = ({
  visible,
  bookId,
  bookTitle,
  chapterIndex,
  chapterTitle,
  scrollProgress,
  initialQuote = '',
  initialCompose = false,
  onJumpToPosition,
  onClose,
}) => {
  const { notes, settings, addNote, updateNote, deleteNote } = useApp();
  const [composing, setComposing] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [quote, setQuote] = useState('');
  const [content, setContent] = useState('');
  const [tag, setTag] = useState<NoteTag>('感悟');

  const bookNotes = useMemo(
    () =>
      notes
        .filter((n) => n.bookId === bookId)
        .sort((a, b) => b.createdAt - a.createdAt),
    [notes, bookId]
  );

  useEffect(() => {
    if (!visible) return;
    if (initialCompose || initialQuote) {
      setComposing(true);
      setEditingNoteId(null);
      setQuote(initialQuote || '');
      setContent('');
      setTag(initialQuote ? '好句' : '感悟');
    } else {
      setComposing(false);
      setEditingNoteId(null);
    }
  }, [visible, initialCompose, initialQuote]);

  const startNewNote = () => {
    setEditingNoteId(null);
    setQuote('');
    setContent('');
    setTag('感悟');
    setComposing(true);
  };

  const startEditNote = (note: ReadingNote) => {
    setEditingNoteId(note.id);
    setQuote(note.quote || '');
    setContent(note.content);
    setTag(note.tag || '感悟');
    setComposing(true);
  };

  const handleSave = () => {
    const trimmed = content.trim();
    if (!trimmed) return;

    if (editingNoteId) {
      updateNote(editingNoteId, {
        content: trimmed,
        quote: quote.trim() || undefined,
        tag,
      });
    } else {
      addNote({
        bookId,
        bookTitle,
        chapterIndex,
        chapterTitle,
        scrollProgress,
        quote: quote.trim() || undefined,
        content: trimmed,
        tag,
      });
    }
    setComposing(false);
    setEditingNoteId(null);
    setQuote('');
    setContent('');
  };

  const pct = Math.round((scrollProgress || 0) * 100);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.backdrop} onPress={onClose}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.handle} />

            {/* Header */}
            <View style={styles.headerRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>
                  {composing
                    ? editingNoteId
                      ? '编辑心得笔记'
                      : '记一条读书心得'
                    : `本书心得笔记（${bookNotes.length}）`}
                </Text>
                <Text style={styles.subtitle} numberOfLines={1}>
                  《{bookTitle}》· {chapterTitle} · {pct}%
                </Text>
              </View>

              {composing ? (
                <Pressable
                  style={styles.backToListBtn}
                  onPress={() => {
                    setComposing(false);
                    setEditingNoteId(null);
                  }}
                >
                  <Text style={styles.backToListText}>笔记列表</Text>
                </Pressable>
              ) : null}

              <Pressable style={styles.closeBtn} onPress={onClose}>
                <Ionicons name="close" size={22} color={APP_COLORS.inkSecondary} />
              </Pressable>
            </View>

            {composing ? (
              <ScrollView
                style={styles.composeArea}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ paddingBottom: 24, gap: 12 }}
              >
                {/* Optional Quoted Passage */}
                {quote ? (
                  <View style={styles.quotePreviewBox}>
                    <View style={styles.quotePreviewHeader}>
                      <Text style={styles.quoteLabel}>摘录原文</Text>
                      <Pressable onPress={() => setQuote('')}>
                        <Text style={styles.clearQuoteText}>移除摘录</Text>
                      </Pressable>
                    </View>
                    <Text style={styles.quotePreviewText}>「{quote}」</Text>
                  </View>
                ) : null}

                {/* Tag selector */}
                <View>
                  <Text style={styles.fieldLabel}>笔记标签</Text>
                  <View style={styles.tagRow}>
                    {NOTE_TAGS.map((t) => {
                      const active = tag === t;
                      return (
                        <Pressable
                          key={t}
                          style={[styles.tagChip, active && styles.tagChipActive]}
                          onPress={() => setTag(t)}
                        >
                          <Text
                            style={[
                              styles.tagChipText,
                              active && styles.tagChipTextActive,
                            ]}
                          >
                            {t}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                {/* Note text input */}
                <View>
                  <Text style={styles.fieldLabel}>心得与想法</Text>
                  <TextInput
                    style={styles.textArea}
                    placeholder="写下读到这里的感悟、情节印象、人物分析或日语表达心得…"
                    placeholderTextColor={APP_COLORS.inkTertiary}
                    value={content}
                    onChangeText={setContent}
                    multiline
                    textAlignVertical="top"
                    autoFocus
                  />
                </View>

                <Pressable
                  style={[
                    styles.saveBtn,
                    !content.trim() && styles.saveBtnDisabled,
                  ]}
                  onPress={handleSave}
                  disabled={!content.trim()}
                >
                  <Ionicons name="checkmark-circle-outline" size={18} color="#FFF" />
                  <Text style={styles.saveBtnText}>
                    {editingNoteId ? '保存修改' : '保存心得笔记'}
                  </Text>
                </Pressable>
              </ScrollView>
            ) : (
              <View style={{ maxHeight: 480 }}>
                <Pressable style={styles.newNoteBanner} onPress={startNewNote}>
                  <Ionicons name="create-outline" size={18} color="#FFF" />
                  <Text style={styles.newNoteBannerText}>
                    在当前位置写一条心得（{chapterTitle} · {pct}%）
                  </Text>
                </Pressable>

                <ScrollView
                  style={{ maxHeight: 410 }}
                  contentContainerStyle={{ paddingBottom: 24, gap: 10 }}
                >
                  {bookNotes.length === 0 ? (
                    <View style={styles.emptyBox}>
                      <Ionicons
                        name="document-text-outline"
                        size={34}
                        color={APP_COLORS.inkTertiary}
                      />
                      <Text style={styles.emptyTitle}>这本书还没有心得笔记</Text>
                      <Text style={styles.emptyDesc}>
                        可以点上方按钮记录当前阅读位置的心得，或者在正文中长按拖选句子后点「笔记」摘录感悟。
                      </Text>
                    </View>
                  ) : (
                    bookNotes.map((note) => (
                      <View key={note.id} style={styles.noteCard}>
                        <View style={styles.noteTopRow}>
                          <View style={styles.noteMetaLeft}>
                            {note.tag ? (
                              <View style={styles.noteTagBadge}>
                                <Text style={styles.noteTagText}>{note.tag}</Text>
                              </View>
                            ) : null}
                            <Text style={styles.notePosText}>
                              {note.chapterTitle} · {Math.round((note.scrollProgress || 0) * 100)}%
                            </Text>
                          </View>
                          <Text style={styles.noteTimeText}>
                            {formatNoteTime(note.updatedAt)}
                          </Text>
                        </View>

                        {note.quote ? (
                          <Pressable
                            style={styles.noteQuoteBox}
                            onPress={() =>
                              speakJapanese(note.quote || '', settings.reader.ttsRate)
                            }
                          >
                            <Text style={styles.noteQuoteText}>「{note.quote}」</Text>
                          </Pressable>
                        ) : null}

                        <Text style={styles.noteContent}>{note.content}</Text>

                        <View style={styles.noteActionsRow}>
                          <Pressable
                            style={styles.jumpBtn}
                            onPress={() => {
                              onJumpToPosition(note.chapterIndex, note.scrollProgress);
                              onClose();
                            }}
                          >
                            <Ionicons
                              name="locate-outline"
                              size={14}
                              color={APP_COLORS.accent}
                            />
                            <Text style={styles.jumpBtnText}>回到此处</Text>
                          </Pressable>

                          <View style={styles.noteRightActions}>
                            <Pressable
                              style={styles.iconActionBtn}
                              onPress={() => startEditNote(note)}
                            >
                              <Ionicons
                                name="pencil-outline"
                                size={15}
                                color={APP_COLORS.inkSecondary}
                              />
                            </Pressable>
                            <Pressable
                              style={styles.iconActionBtn}
                              onPress={() => deleteNote(note.id)}
                            >
                              <Ionicons
                                name="trash-outline"
                                size={15}
                                color={APP_COLORS.inkTertiary}
                              />
                            </Pressable>
                          </View>
                        </View>
                      </View>
                    ))
                  )}
                </ScrollView>
              </View>
            )}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 16, 12, 0.44)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: APP_COLORS.bg,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 18,
    paddingTop: 10,
    maxHeight: '85%',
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
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: APP_COLORS.ink,
  },
  subtitle: {
    fontSize: 11,
    color: APP_COLORS.inkSecondary,
    marginTop: 2,
  },
  backToListBtn: {
    backgroundColor: APP_COLORS.surfaceMuted,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  backToListText: {
    fontSize: 12,
    fontWeight: '700',
    color: APP_COLORS.inkSecondary,
  },
  closeBtn: {
    padding: 4,
  },
  composeArea: {
    maxHeight: 460,
  },
  quotePreviewBox: {
    backgroundColor: APP_COLORS.surface,
    borderRadius: 12,
    padding: 12,
    borderLeftWidth: 3,
    borderLeftColor: APP_COLORS.accent,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
  },
  quotePreviewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  quoteLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: APP_COLORS.accent,
  },
  clearQuoteText: {
    fontSize: 11,
    color: APP_COLORS.inkTertiary,
  },
  quotePreviewText: {
    fontSize: 14,
    color: APP_COLORS.ink,
    lineHeight: 21,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: APP_COLORS.inkSecondary,
    marginBottom: 7,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tagChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: APP_COLORS.surface,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
  },
  tagChipActive: {
    backgroundColor: APP_COLORS.accent,
    borderColor: APP_COLORS.accent,
  },
  tagChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: APP_COLORS.inkSecondary,
  },
  tagChipTextActive: {
    color: '#FFF',
  },
  textArea: {
    backgroundColor: APP_COLORS.surface,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    color: APP_COLORS.ink,
    minHeight: 130,
    lineHeight: 22,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: APP_COLORS.accent,
    paddingVertical: 13,
    borderRadius: 12,
  },
  saveBtnDisabled: {
    opacity: 0.4,
  },
  saveBtnText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: '700',
  },
  newNoteBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: APP_COLORS.accent,
    paddingVertical: 12,
    borderRadius: 12,
    marginBottom: 14,
  },
  newNoteBannerText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  emptyBox: {
    backgroundColor: APP_COLORS.surface,
    borderRadius: 14,
    padding: 26,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: APP_COLORS.ink,
  },
  emptyDesc: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  noteCard: {
    backgroundColor: APP_COLORS.surface,
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    gap: 8,
  },
  noteTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  noteMetaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  noteTagBadge: {
    backgroundColor: APP_COLORS.accentSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  noteTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: APP_COLORS.accent,
  },
  notePosText: {
    fontSize: 11,
    color: APP_COLORS.inkSecondary,
    fontWeight: '600',
  },
  noteTimeText: {
    fontSize: 11,
    color: APP_COLORS.inkTertiary,
  },
  noteQuoteBox: {
    backgroundColor: APP_COLORS.bg,
    borderLeftWidth: 3,
    borderLeftColor: APP_COLORS.accent,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  noteQuoteText: {
    fontSize: 13,
    color: APP_COLORS.inkSecondary,
    lineHeight: 20,
  },
  noteContent: {
    fontSize: 14,
    color: APP_COLORS.ink,
    lineHeight: 21,
  },
  noteActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  jumpBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: APP_COLORS.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  jumpBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: APP_COLORS.accent,
  },
  noteRightActions: {
    flexDirection: 'row',
    gap: 6,
  },
  iconActionBtn: {
    padding: 5,
  },
});
