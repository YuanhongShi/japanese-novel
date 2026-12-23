import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File as ExpoFile } from 'expo-file-system';
import { Ionicons } from '@expo/vector-icons';
import { APP_COLORS, COVER_PALETTE } from '../constants/theme';
import { Book } from '../types';
import { useApp } from '../context/AppContext';
import { uploadFileToServer } from '../services/api';
import { decodeJapaneseBytes } from '../services/directNovels';
import { parseEpubClientSide, splitTextToChapters } from '../utils/clientParser';

interface Props {
  visible: boolean;
  onClose: () => void;
  onImported: (book: Book) => void;
}

export const ImportModal: React.FC<Props> = ({ visible, onClose, onImported }) => {
  const { settings, serverOnline } = useApp();
  const [mode, setMode] = useState<'file' | 'paste'>('file');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Paste form fields
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteAuthor, setPasteAuthor] = useState('');
  const [pasteContent, setPasteContent] = useState('');

  const pickColor = () =>
    COVER_PALETTE[Math.floor(Math.random() * COVER_PALETTE.length)];

  const handlePickFile = async () => {
    setError('');
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'application/pdf',
          'application/epub+zip',
          'text/plain',
          '*/*',
        ],
        copyToCacheDirectory: true,
      });

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const name = asset.name || 'novel.txt';
      const lower = name.toLowerCase();

      setLoading(true);

      // Try companion server first for PDF, EPUB, and Shift-JIS TXT
      if (serverOnline) {
        try {
          const parsed = await uploadFileToServer(settings.serverUrl, {
            uri: asset.uri,
            name,
            mimeType: asset.mimeType,
            file: (asset as any).file,
          });

          const newBook: Book = {
            id: `local-${Date.now()}`,
            title: parsed.title || name.replace(/\.(pdf|epub|txt)$/i, ''),
            author: parsed.author || 'ローカル',
            format: parsed.format,
            accentColor: pickColor(),
            chapters: parsed.chapters,
            currentChapterIndex: 0,
            scrollProgress: 0,
            addedAt: Date.now(),
            lastReadAt: Date.now(),
          };
          onImported(newBook);
          onClose();
          return;
        } catch (serverErr: any) {
          if (lower.endsWith('.pdf')) {
            throw serverErr;
          }
          // Fall through to client-side parser for TXT/EPUB
        }
      }

      // Offline / client-side fallback for TXT and EPUB
      if (lower.endsWith('.pdf')) {
        throw new Error(
          '解析 PDF 小说需要连接本地配套服务（运行 npm run server 后即可自动提取日语 PDF 文字）。EPUB 和 TXT 支持直接离线导入。'
        );
      }

      if (lower.endsWith('.epub')) {
        let arrayBuf: ArrayBuffer;
        if (Platform.OS === 'web') {
          const resp = await fetch(asset.uri);
          arrayBuf = await resp.arrayBuffer();
        } else {
          const localFile = new ExpoFile(asset.uri);
          arrayBuf = await localFile.arrayBuffer();
        }
        const parsed = await parseEpubClientSide(arrayBuf, name);
        const newBook: Book = {
          id: `epub-${Date.now()}`,
          title: parsed.title,
          author: parsed.author,
          format: 'epub',
          accentColor: pickColor(),
          chapters: parsed.chapters,
          currentChapterIndex: 0,
          scrollProgress: 0,
          addedAt: Date.now(),
          lastReadAt: Date.now(),
        };
        onImported(newBook);
        onClose();
        return;
      }

      // TXT client-side parse (supports UTF-8 & Shift-JIS offline on iPhone!)
      let rawText = '';
      if (Platform.OS === 'web') {
        const resp = await fetch(asset.uri);
        const buf = await resp.arrayBuffer();
        rawText = decodeJapaneseBytes(new Uint8Array(buf));
      } else {
        const localFile = new ExpoFile(asset.uri);
        const bytes = await localFile.bytes();
        rawText = decodeJapaneseBytes(bytes);
      }

      const chapters = splitTextToChapters(rawText, '第 1 章');
      const newBook: Book = {
        id: `txt-${Date.now()}`,
        title: name.replace(/\.txt$/i, ''),
        author: 'ローカル TXT',
        format: 'txt',
        accentColor: pickColor(),
        chapters,
        currentChapterIndex: 0,
        scrollProgress: 0,
        addedAt: Date.now(),
        lastReadAt: Date.now(),
      };
      onImported(newBook);
      onClose();
    } catch (err: any) {
      setError(err?.message || '文件导入失败');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateFromPaste = () => {
    setError('');
    if (!pasteContent.trim()) {
      setError('请粘贴日语小说或文章内容');
      return;
    }
    const chapters = splitTextToChapters(pasteContent, '正文');
    const newBook: Book = {
      id: `paste-${Date.now()}`,
      title: pasteTitle.trim() || '未命名日语摘录',
      author: pasteAuthor.trim() || '自定义导入',
      format: 'paste',
      accentColor: pickColor(),
      chapters,
      currentChapterIndex: 0,
      scrollProgress: 0,
      addedAt: Date.now(),
      lastReadAt: Date.now(),
    };
    setPasteTitle('');
    setPasteAuthor('');
    setPasteContent('');
    onImported(newBook);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.dialog} onPress={(e) => e.stopPropagation()}>
          <View style={styles.header}>
            <Text style={styles.title}>导入日语小说</Text>
            <Pressable onPress={onClose}>
              <Ionicons name="close" size={22} color={APP_COLORS.inkSecondary} />
            </Pressable>
          </View>

          <View style={styles.tabs}>
            <Pressable
              style={[styles.tab, mode === 'file' && styles.tabActive]}
              onPress={() => {
                setMode('file');
                setError('');
              }}
            >
              <Text style={[styles.tabText, mode === 'file' && styles.tabTextActive]}>
                本地文件 (PDF/EPUB/TXT)
              </Text>
            </Pressable>
            <Pressable
              style={[styles.tab, mode === 'paste' && styles.tabActive]}
              onPress={() => {
                setMode('paste');
                setError('');
              }}
            >
              <Text style={[styles.tabText, mode === 'paste' && styles.tabTextActive]}>
                粘贴日文文本
              </Text>
            </Pressable>
          </View>

          {mode === 'file' ? (
            <View style={styles.filePane}>
              <View style={styles.dropZone}>
                <Ionicons name="document-text-outline" size={38} color={APP_COLORS.accent} />
                <Text style={styles.dropTitle}>支持 PDF、EPUB、TXT 日语小说</Text>
                <Text style={styles.dropDesc}>
                  自动保留 EPUB / 青空文库振假名；导入后支持竖排阅读、自动标假名与 AI 划词。
                </Text>
                <Pressable
                  style={styles.pickBtn}
                  onPress={handlePickFile}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator size="small" color="#FFF" />
                  ) : (
                    <>
                      <Ionicons name="folder-open-outline" size={18} color="#FFF" />
                      <Text style={styles.pickBtnText}>选择本地文件</Text>
                    </>
                  )}
                </Pressable>
              </View>

              <View style={styles.statusRow}>
                <View
                  style={[
                    styles.dot,
                    {
                      backgroundColor:
                        serverOnline || Platform.OS !== 'web'
                          ? APP_COLORS.matcha
                          : APP_COLORS.gold,
                    },
                  ]}
                />
                <Text style={styles.statusText}>
                  {serverOnline
                    ? '已连接解析服务：PDF / EPUB / TXT 全格式支持'
                    : '手机离线直连：支持 EPUB 与 TXT（含 Shift-JIS）本机解析；解析 PDF 需在设置配置解析服务'}
                </Text>
              </View>
            </View>
          ) : (
            <ScrollView style={styles.pastePane}>
              <TextInput
                style={styles.input}
                placeholder="书名 / 篇名（例如：雪国 第一章）"
                placeholderTextColor={APP_COLORS.inkTertiary}
                value={pasteTitle}
                onChangeText={setPasteTitle}
              />
              <TextInput
                style={styles.input}
                placeholder="作者（选填）"
                placeholderTextColor={APP_COLORS.inkTertiary}
                value={pasteAuthor}
                onChangeText={setPasteAuthor}
              />
              <TextInput
                style={[styles.input, styles.textArea]}
                placeholder="在此粘贴日语小说或文章段落（支持青空文库 ｜漢字《かんじ》 格式）…"
                placeholderTextColor={APP_COLORS.inkTertiary}
                value={pasteContent}
                onChangeText={setPasteContent}
                multiline
                textAlignVertical="top"
              />
              <Pressable style={styles.pickBtn} onPress={handleCreateFromPaste}>
                <Ionicons name="add-circle-outline" size={18} color="#FFF" />
                <Text style={styles.pickBtnText}>加入书架并开始阅读</Text>
              </Pressable>
            </ScrollView>
          )}

          {error ? <Text style={styles.errorText}>{error}</Text> : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 16, 12, 0.45)',
    justifyContent: 'center',
    padding: 18,
  },
  dialog: {
    backgroundColor: APP_COLORS.bg,
    borderRadius: 18,
    padding: 18,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: APP_COLORS.ink,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: APP_COLORS.surfaceMuted,
    padding: 3,
    borderRadius: 10,
    marginBottom: 14,
  },
  tab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  tabActive: {
    backgroundColor: APP_COLORS.surface,
  },
  tabText: {
    fontSize: 12,
    fontWeight: '600',
    color: APP_COLORS.inkSecondary,
  },
  tabTextActive: {
    color: APP_COLORS.ink,
    fontWeight: '700',
  },
  filePane: {
    gap: 12,
  },
  dropZone: {
    backgroundColor: APP_COLORS.surface,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: APP_COLORS.border,
    borderRadius: 14,
    padding: 22,
    alignItems: 'center',
    gap: 8,
  },
  dropTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: APP_COLORS.ink,
    marginTop: 4,
  },
  dropDesc: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 8,
  },
  pickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: APP_COLORS.accent,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 11,
  },
  pickBtnText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '700',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: APP_COLORS.surfaceMuted,
    padding: 10,
    borderRadius: 10,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    flex: 1,
    fontSize: 11,
    color: APP_COLORS.inkSecondary,
    lineHeight: 16,
  },
  pastePane: {
    maxHeight: 360,
  },
  input: {
    backgroundColor: APP_COLORS.surface,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: APP_COLORS.ink,
    marginBottom: 10,
  },
  textArea: {
    minHeight: 140,
  },
  errorText: {
    color: APP_COLORS.danger,
    fontSize: 12,
    marginTop: 10,
    lineHeight: 18,
  },
});
