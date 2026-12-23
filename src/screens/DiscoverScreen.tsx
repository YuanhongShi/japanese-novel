import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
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
import {
  AOZORA_CATALOG,
  AOZORA_FEATURED_AUTHORS,
  AOZORA_GENRES,
  AozoraFilterMode,
  filterAozoraCatalog,
} from '../constants/aozoraCatalog';
import { FREE_WEB_SOURCES, PAID_BOOKSTORES } from '../constants/bookstores';
import { useApp } from '../context/AppContext';
import {
  fetchAozoraNovelContent,
  fetchKakuyomuNovelContent,
  searchKakuyomuNovels,
} from '../services/api';
import { AozoraCatalogItem, Book, SyosetsuItem } from '../types';

type DiscoverTab = 'aozora' | 'kakuyomu' | 'stores';

export const DiscoverScreen: React.FC = () => {
  const { books, settings, serverOnline, refreshServerStatus, addBook, openBook } = useApp();
  const [subTab, setSubTab] = useState<DiscoverTab>('aozora');

  const findBookOnShelf = (
    expectedId: string,
    url: string,
    title: string,
    author: string
  ): Book | undefined => {
    const normTitle = title.trim();
    const normAuthor = author.replace(/\s+/g, '');
    return books.find(
      (b) =>
        b.id === expectedId ||
        (url && b.sourceUrl && b.sourceUrl === url) ||
        (b.title.trim() === normTitle &&
          b.author.replace(/\s+/g, '') === normAuthor)
    );
  };

  // Aozora state (two-level cascading filter: mode -> sub-category)
  const [aozoraQuery, setAozoraQuery] = useState('');
  const [aozoraFilterMode, setAozoraFilterMode] = useState<AozoraFilterMode>('all');
  const [aozoraSubFilter, setAozoraSubFilter] = useState<string>('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const aozoraList = React.useMemo(
    () => filterAozoraCatalog(aozoraQuery, aozoraFilterMode, aozoraSubFilter),
    [aozoraQuery, aozoraFilterMode, aozoraSubFilter]
  );

  const switchAozoraMode = (mode: AozoraFilterMode) => {
    setAozoraFilterMode(mode);
    if (mode === 'all') {
      setAozoraSubFilter('');
    } else if (mode === 'author') {
      setAozoraSubFilter(AOZORA_FEATURED_AUTHORS[0]);
    } else if (mode === 'genre') {
      setAozoraSubFilter(AOZORA_GENRES[0]);
    }
  };

  // Kakuyomu state
  const [webNovelQuery, setWebNovelQuery] = useState('');
  const [webNovelGenre, setWebNovelGenre] = useState<
    'completed' | 'all' | 'sf' | 'fantasy' | 'love_story' | 'mystery'
  >('completed');
  const [webNovelList, setWebNovelList] = useState<SyosetsuItem[]>([]);
  const [webNovelLoading, setWebNovelLoading] = useState(false);
  const [webNovelError, setWebNovelError] = useState('');

  const notify = (title: string, msg: string) => {
    if (Platform.OS === 'web') window.alert(`${title}\n${msg}`);
    else Alert.alert(title, msg);
  };

  useEffect(() => {
    refreshServerStatus();
  }, [refreshServerStatus]);

  const runKakuyomuSearch = async (q = webNovelQuery, genre = webNovelGenre) => {
    setWebNovelLoading(true);
    setWebNovelError('');
    try {
      const items = await searchKakuyomuNovels(settings.serverUrl, q, genre);
      setWebNovelList(items);
    } catch (err: any) {
      setWebNovelError(
        err?.message ||
          `无法连接配套服务（${settings.serverUrl}），请确认电脑端 server 已运行且手机在同一 Wi-Fi。`
      );
    } finally {
      setWebNovelLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === 'kakuyomu' && webNovelList.length === 0 && !webNovelLoading) {
      runKakuyomuSearch();
    }
  }, [subTab]);

  const handleDownloadAozora = async (item: AozoraCatalogItem) => {
    setDownloadingId(item.id);
    try {
      const fetched = await fetchAozoraNovelContent(settings.serverUrl, item.id, item.url);
      const book: Book = {
        id: `aozora-${item.id}`,
        title: item.title || fetched.title,
        author: item.author || fetched.author,
        format: 'aozora',
        level: item.level,
        summary: item.summary || fetched.summary,
        accentColor: item.accentColor || fetched.accentColor,
        sourceUrl: fetched.sourceUrl || item.url,
        chapters: fetched.chapters,
        currentChapterIndex: 0,
        scrollProgress: 0,
        addedAt: Date.now(),
        lastReadAt: Date.now(),
      };
      addBook(book);
      openBook(book.id);
    } catch (err: any) {
      notify(
        '下载失败',
        `${err?.message || '网络请求失败'}\n\n当前服务地址：${settings.serverUrl}\n请确认电脑和手机在同一 Wi-Fi，或在「设置」中点「检测」查看连接状态。`
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadKakuyomu = async (item: SyosetsuItem) => {
    setDownloadingId(item.ncode);
    try {
      const fetched = await fetchKakuyomuNovelContent(settings.serverUrl, item.ncode, 5);
      const book: Book = {
        id: `kakuyomu-${item.ncode}`,
        title: fetched.title || item.title,
        author: fetched.author || item.author,
        format: 'syosetsu',
        summary: fetched.summary || item.summary,
        accentColor: fetched.accentColor || '#3A5A78',
        sourceUrl: fetched.sourceUrl || item.url,
        totalEpisodes: fetched.totalEpisodes || item.episodeCount || undefined,
        serialStatus: fetched.serialStatus || item.serialStatus,
        chapters: fetched.chapters,
        currentChapterIndex: 0,
        scrollProgress: 0,
        addedAt: Date.now(),
        lastReadAt: Date.now(),
      };
      addBook(book);
      openBook(book.id);
    } catch (err: any) {
      notify('导入失败', err?.message || '无法抓取该小说章节，可点击「原站」阅读。');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.pageTitle}>发现日语小说</Text>
        <Text style={styles.pageSub}>
          一键获取带振假名的免费公版名著、日本热门连载轻小说，或直达正版电子书城
        </Text>

        {/* Sub-tab switcher */}
        <View style={styles.segmentBar}>
          {(
            [
              { id: 'aozora', label: '青空文庫 (免费名著)' },
              { id: 'kakuyomu', label: 'カクヨム (免费轻小说)' },
              { id: 'stores', label: '正版购书 & 书源' },
            ] as { id: DiscoverTab; label: string }[]
          ).map((t) => {
            const active = subTab === t.id;
            return (
              <Pressable
                key={t.id}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                onPress={() => setSubTab(t.id)}
              >
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {Platform.OS === 'web' && !serverOnline && subTab !== 'stores' ? (
          <View style={[styles.errorCard, { marginBottom: 14, padding: 12 }]}>
            <Text style={styles.errorText}>
              网页端未连接到配套解析服务（{settings.serverUrl}）。请启动 npm run server。
            </Text>
            <Pressable style={styles.retryBtn} onPress={() => refreshServerStatus()}>
              <Text style={styles.retryBtnText}>重新检测连接</Text>
            </Pressable>
          </View>
        ) : null}

        {/* 1. Aozora Bunko */}
        {subTab === 'aozora' ? (
          <View>
            <View style={styles.searchBar}>
              <Ionicons name="search" size={18} color={APP_COLORS.inkTertiary} />
              <TextInput
                style={styles.searchInput}
                placeholder="搜索书名、作家、类型或难度（如：夏目漱石、推理、N3）"
                placeholderTextColor={APP_COLORS.inkTertiary}
                value={aozoraQuery}
                onChangeText={setAozoraQuery}
              />
              {aozoraQuery ? (
                <Pressable onPress={() => setAozoraQuery('')}>
                  <Ionicons name="close-circle" size={17} color={APP_COLORS.inkTertiary} />
                </Pressable>
              ) : null}
            </View>

            {/* Level 1 Filter Mode: 全部精选 / 推荐作家 / 作品类型 */}
            <View style={styles.aozoraModeRow}>
              {(
                [
                  { id: 'all', label: `全部精选 (${AOZORA_CATALOG.length})` },
                  { id: 'author', label: '推荐作家' },
                  { id: 'genre', label: '作品类型' },
                ] as { id: AozoraFilterMode; label: string }[]
              ).map((m) => {
                const active = aozoraFilterMode === m.id;
                return (
                  <Pressable
                    key={m.id}
                    style={[styles.modePill, active && styles.modePillActive]}
                    onPress={() => switchAozoraMode(m.id)}
                  >
                    <Text style={[styles.modePillText, active && styles.modePillTextActive]}>
                      {m.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Level 2 Sub-category Chips */}
            {aozoraFilterMode === 'author' ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.subChipScroll}
              >
                {AOZORA_FEATURED_AUTHORS.map((author) => {
                  const active = aozoraSubFilter === author;
                  return (
                    <Pressable
                      key={author}
                      style={[styles.subChip, active && styles.subChipActive]}
                      onPress={() => setAozoraSubFilter(author)}
                    >
                      <Text style={[styles.subChipText, active && styles.subChipTextActive]}>
                        {author}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : aozoraFilterMode === 'genre' ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.subChipScroll}
              >
                {AOZORA_GENRES.map((genre) => {
                  const active = aozoraSubFilter === genre;
                  return (
                    <Pressable
                      key={genre}
                      style={[styles.subChip, active && styles.subChipActive]}
                      onPress={() => setAozoraSubFilter(genre)}
                    >
                      <Text style={[styles.subChipText, active && styles.subChipTextActive]}>
                        {genre}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            <Text style={styles.aozoraResultCount}>
              {aozoraFilterMode === 'all'
                ? `共收录 ${aozoraList.length} 部青空文庫代表名作`
                : `${aozoraSubFilter} · 共 ${aozoraList.length} 部作品`}
            </Text>

            <View style={styles.listGap}>
              {aozoraList.length === 0 ? (
                <View style={styles.errorCard}>
                  <Text style={styles.errorText}>当前筛选条件下暂无匹配作品</Text>
                  <Pressable
                    style={styles.retryBtn}
                    onPress={() => {
                      setAozoraQuery('');
                      switchAozoraMode('all');
                    }}
                  >
                    <Text style={styles.retryBtnText}>查看全部精选作品</Text>
                  </Pressable>
                </View>
              ) : null}
              {aozoraList.map((item) => {
                const busy = downloadingId === item.id;
                const existingBook = findBookOnShelf(
                  `aozora-${item.id}`,
                  item.url,
                  item.title,
                  item.author
                );
                return (
                  <View key={item.id} style={styles.novelCard}>
                    <View style={[styles.colorStripe, { backgroundColor: item.accentColor }]} />
                    <View style={{ flex: 1 }}>
                      <View style={styles.cardTopRow}>
                        <Text style={styles.novelTitle}>{item.title}</Text>
                        <View style={styles.aozoraBadgeGroup}>
                          <View style={styles.genreTag}>
                            <Text style={styles.genreTagText}>{item.genre}</Text>
                          </View>
                          <View style={styles.levelTag}>
                            <Text style={styles.levelTagText}>{item.level}</Text>
                          </View>
                        </View>
                      </View>
                      <Text style={styles.novelAuthor}>
                        {item.author} · {item.length}
                        {existingBook
                          ? ` · 已在书架（第 ${(existingBook.currentChapterIndex || 0) + 1}/${existingBook.chapters.length} 章）`
                          : ''}
                      </Text>
                      <Text style={styles.novelSummary} numberOfLines={2}>
                        {item.summary}
                      </Text>
                      <View style={styles.cardBottomRow}>
                        <View style={styles.tagRow}>
                          {item.tags.slice(0, 3).map((tag, i) => (
                            <Text key={i} style={styles.miniTag}>
                              #{tag}
                            </Text>
                          ))}
                        </View>
                        {existingBook ? (
                          <Pressable
                            style={styles.continueBtn}
                            onPress={() => openBook(existingBook.id)}
                          >
                            <Ionicons name="book-outline" size={14} color="#FFF" />
                            <Text style={styles.downloadBtnText}>继续阅读</Text>
                          </Pressable>
                        ) : (
                          <Pressable
                            style={styles.downloadBtn}
                            onPress={() => handleDownloadAozora(item)}
                            disabled={busy}
                          >
                            {busy ? (
                              <ActivityIndicator size="small" color="#FFF" />
                            ) : (
                              <>
                                <Ionicons name="download-outline" size={14} color="#FFF" />
                                <Text style={styles.downloadBtnText}>导入阅读</Text>
                              </>
                            )}
                          </Pressable>
                        )}
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* 2. Kakuyomu (カクヨム 免费轻小说) */}
        {subTab === 'kakuyomu' ? (
          <View>
            <View style={styles.searchRow}>
              <View style={[styles.searchBar, { flex: 1, marginBottom: 0 }]}>
                <Ionicons name="search" size={18} color={APP_COLORS.inkTertiary} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="搜索日文关键词（如：銀河、異世界、恋愛、推理）"
                  placeholderTextColor={APP_COLORS.inkTertiary}
                  value={webNovelQuery}
                  onChangeText={setWebNovelQuery}
                  onSubmitEditing={() => runKakuyomuSearch()}
                />
              </View>
              <Pressable
                style={styles.searchGoBtn}
                onPress={() => runKakuyomuSearch()}
              >
                <Text style={styles.searchGoText}>搜索</Text>
              </Pressable>
            </View>

            <View style={[styles.filterChips, { flexWrap: 'wrap' }]}>
              {(
                [
                  { id: 'completed', label: '完结推荐' },
                  { id: 'all', label: '综合周榜' },
                  { id: 'sf', label: '科幻 SF' },
                  { id: 'fantasy', label: '奇幻' },
                  { id: 'love_story', label: '恋爱' },
                  { id: 'mystery', label: '推理' },
                ] as const
              ).map((g) => {
                const active =
                  webNovelGenre === g.id &&
                  (g.id === 'completed' || !webNovelQuery.trim());
                return (
                  <Pressable
                    key={g.id}
                    style={[
                      styles.filterChip,
                      active &&
                        (g.id === 'completed'
                          ? styles.filterChipCompletedActive
                          : styles.filterChipActive),
                    ]}
                    onPress={() => {
                      if (g.id !== 'completed') setWebNovelQuery('');
                      setWebNovelGenre(g.id);
                      runKakuyomuSearch(g.id === 'completed' ? webNovelQuery : '', g.id);
                    }}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        active && styles.filterChipTextActive,
                      ]}
                    >
                      {g.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {webNovelLoading ? (
              <View style={styles.centerBox}>
                <ActivityIndicator size="large" color={APP_COLORS.accent} />
                <Text style={styles.centerHint}>正在从「カクヨム」获取免费轻小说…</Text>
              </View>
            ) : webNovelError ? (
              <View style={styles.errorCard}>
                <Text style={styles.errorText}>{webNovelError}</Text>
                <Pressable
                  style={styles.retryBtn}
                  onPress={() => runKakuyomuSearch()}
                >
                  <Text style={styles.retryBtnText}>重试</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.listGap}>
                {webNovelList.map((item) => {
                  const busy = downloadingId === item.ncode;
                  const existingBook = findBookOnShelf(
                    `kakuyomu-${item.ncode}`,
                    item.url,
                    item.title,
                    item.author
                  );
                  return (
                    <View key={item.ncode} style={styles.novelCard}>
                      <View style={[styles.colorStripe, { backgroundColor: APP_COLORS.indigo }]} />
                      <View style={{ flex: 1 }}>
                        <View style={styles.cardTopRow}>
                          <Text style={styles.novelTitle}>{item.title}</Text>
                          {item.serialStatus ? (
                            <View
                              style={[
                                styles.serialBadge,
                                item.serialStatus === 'completed'
                                  ? styles.serialBadgeCompleted
                                  : styles.serialBadgeOngoing,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.serialBadgeText,
                                  item.serialStatus === 'completed'
                                    ? styles.serialBadgeTextCompleted
                                    : styles.serialBadgeTextOngoing,
                                ]}
                              >
                                {item.serialStatus === 'completed' ? '已完结' : '连载中'}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.novelAuthor}>
                          {item.author} · {item.episodeCount > 0 ? `共 ${item.episodeCount} 话` : '短篇'}
                          {existingBook
                            ? ` · 已在书架（第 ${(existingBook.currentChapterIndex || 0) + 1}/${existingBook.chapters.length} 章）`
                            : ''}
                        </Text>
                        <Text style={styles.novelSummary} numberOfLines={3}>
                          {item.summary}
                        </Text>
                        <View style={styles.cardBottomRow}>
                          <Pressable
                            style={styles.outlineBtn}
                            onPress={() => Linking.openURL(item.url)}
                          >
                            <Ionicons name="open-outline" size={13} color={APP_COLORS.indigo} />
                            <Text style={styles.outlineBtnText}>原站</Text>
                          </Pressable>

                          {existingBook ? (
                            <Pressable
                              style={styles.continueBtn}
                              onPress={() => openBook(existingBook.id)}
                            >
                              <Ionicons name="book-outline" size={14} color="#FFF" />
                              <Text style={styles.downloadBtnText}>继续阅读</Text>
                            </Pressable>
                          ) : (
                            <Pressable
                              style={styles.downloadBtn}
                              onPress={() => handleDownloadKakuyomu(item)}
                              disabled={busy}
                            >
                              {busy ? (
                                <ActivityIndicator size="small" color="#FFF" />
                              ) : (
                                <>
                                  <Ionicons name="download-outline" size={14} color="#FFF" />
                                  <Text style={styles.downloadBtnText}>导入前 5 话阅读</Text>
                                </>
                              )}
                            </Pressable>
                          )}
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        ) : null}

        {/* 3. Paid Bookstores & Free Learning Portals */}
        {subTab === 'stores' ? (
          <View style={{ gap: 20 }}>
            <View>
              <Text style={styles.groupTitle}>日本正版电子书购买渠道</Text>
              <Text style={styles.groupDesc}>
                购买无 DRM 的 PDF / EPUB 小说后，可回到「书架 → 导入小说」开启竖排、振假名与 AI 划词精读。
              </Text>
              <View style={styles.listGap}>
                {PAID_BOOKSTORES.map((store) => (
                  <Pressable
                    key={store.id}
                    style={styles.storeCard}
                    onPress={() => Linking.openURL(store.url)}
                  >
                    <View style={[styles.storeBadgeDot, { backgroundColor: store.accent }]}>
                      <Ionicons name="cart-outline" size={18} color="#FFF" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.cardTopRow}>
                        <Text style={styles.storeName}>{store.name}</Text>
                        <View style={[styles.badgePill, { backgroundColor: APP_COLORS.surfaceMuted }]}>
                          <Text style={styles.badgePillText}>{store.badge}</Text>
                        </View>
                      </View>
                      <Text style={styles.storeTagline}>{store.tagline}</Text>
                      <Text style={styles.storeTips}>{store.tips}</Text>
                    </View>
                    <Ionicons name="open-outline" size={18} color={APP_COLORS.inkTertiary} />
                  </Pressable>
                ))}
              </View>
            </View>

            <View>
              <Text style={styles.groupTitle}>更多免费日语读物网站</Text>
              <View style={styles.listGap}>
                {FREE_WEB_SOURCES.map((src) => (
                  <Pressable
                    key={src.id}
                    style={styles.storeCard}
                    onPress={() => Linking.openURL(src.url)}
                  >
                    <View style={[styles.storeBadgeDot, { backgroundColor: APP_COLORS.matcha }]}>
                      <Ionicons name="globe-outline" size={18} color="#FFF" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.storeName}>{src.name}</Text>
                      <Text style={styles.storeTagline}>{src.desc}</Text>
                    </View>
                    <Ionicons name="open-outline" size={18} color={APP_COLORS.inkTertiary} />
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        ) : null}
      </ScrollView>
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
  pageTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: APP_COLORS.ink,
  },
  pageSub: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
    marginTop: 4,
    marginBottom: 16,
    lineHeight: 18,
  },
  segmentBar: {
    flexDirection: 'row',
    backgroundColor: APP_COLORS.surfaceMuted,
    padding: 4,
    borderRadius: 12,
    marginBottom: 14,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: APP_COLORS.surface,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '600',
    color: APP_COLORS.inkSecondary,
  },
  segmentTextActive: {
    color: APP_COLORS.ink,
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
    marginBottom: 14,
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: APP_COLORS.ink,
    paddingVertical: 0,
  },
  searchGoBtn: {
    backgroundColor: APP_COLORS.ink,
    paddingHorizontal: 16,
    borderRadius: 12,
    justifyContent: 'center',
  },
  searchGoText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  filterChips: {
    flexDirection: 'row',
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
    backgroundColor: APP_COLORS.indigo,
    borderColor: APP_COLORS.indigo,
  },
  filterChipCompletedActive: {
    backgroundColor: APP_COLORS.matcha,
    borderColor: APP_COLORS.matcha,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: APP_COLORS.inkSecondary,
  },
  filterChipTextActive: {
    color: '#FFF',
  },
  listGap: {
    gap: 12,
  },
  novelCard: {
    flexDirection: 'row',
    backgroundColor: APP_COLORS.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    gap: 12,
  },
  colorStripe: {
    width: 5,
    borderRadius: 3,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  novelTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: APP_COLORS.ink,
    flex: 1,
  },
  levelTag: {
    backgroundColor: APP_COLORS.accentSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  levelTagText: {
    color: APP_COLORS.accent,
    fontSize: 11,
    fontWeight: '700',
  },
  aozoraModeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  modePill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: APP_COLORS.surface,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
  },
  modePillActive: {
    backgroundColor: APP_COLORS.ink,
    borderColor: APP_COLORS.ink,
  },
  modePillText: {
    fontSize: 12,
    fontWeight: '600',
    color: APP_COLORS.inkSecondary,
  },
  modePillTextActive: {
    color: '#FFF',
    fontWeight: '700',
  },
  subChipScroll: {
    gap: 7,
    paddingBottom: 10,
  },
  subChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: APP_COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  subChipActive: {
    backgroundColor: APP_COLORS.accentSoft,
    borderColor: APP_COLORS.accent,
  },
  subChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: APP_COLORS.inkSecondary,
  },
  subChipTextActive: {
    color: APP_COLORS.accent,
    fontWeight: '700',
  },
  aozoraResultCount: {
    fontSize: 11,
    color: APP_COLORS.inkTertiary,
    marginBottom: 10,
    fontWeight: '600',
  },
  aozoraBadgeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  genreTag: {
    backgroundColor: APP_COLORS.surfaceMuted,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  genreTagText: {
    color: APP_COLORS.inkSecondary,
    fontSize: 10,
    fontWeight: '700',
  },
  serialBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  serialBadgeOngoing: {
    backgroundColor: APP_COLORS.indigoSoft,
  },
  serialBadgeCompleted: {
    backgroundColor: APP_COLORS.matchaSoft,
  },
  serialBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  serialBadgeTextOngoing: {
    color: APP_COLORS.indigo,
  },
  serialBadgeTextCompleted: {
    color: APP_COLORS.matcha,
  },
  novelAuthor: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
    marginTop: 2,
  },
  novelSummary: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
    lineHeight: 18,
    marginTop: 6,
  },
  cardBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    gap: 8,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  miniTag: {
    fontSize: 11,
    color: APP_COLORS.inkTertiary,
  },
  downloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: APP_COLORS.accent,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
  },
  continueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: APP_COLORS.matcha,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
  },
  downloadBtnText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '700',
  },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: APP_COLORS.indigo,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
  },
  outlineBtnText: {
    color: APP_COLORS.indigo,
    fontSize: 12,
    fontWeight: '600',
  },
  centerBox: {
    alignItems: 'center',
    paddingVertical: 40,
    gap: 10,
  },
  centerHint: {
    fontSize: 13,
    color: APP_COLORS.inkSecondary,
  },
  errorCard: {
    backgroundColor: APP_COLORS.surface,
    padding: 18,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    alignItems: 'center',
    gap: 12,
  },
  errorText: {
    fontSize: 13,
    color: APP_COLORS.inkSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  retryBtn: {
    backgroundColor: APP_COLORS.ink,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 9,
  },
  retryBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  groupTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: APP_COLORS.ink,
    marginBottom: 4,
  },
  groupDesc: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
    marginBottom: 12,
    lineHeight: 18,
  },
  storeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: APP_COLORS.surface,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
  },
  storeBadgeDot: {
    width: 40,
    height: 40,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storeName: {
    fontSize: 15,
    fontWeight: '700',
    color: APP_COLORS.ink,
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgePillText: {
    fontSize: 10,
    fontWeight: '700',
    color: APP_COLORS.inkSecondary,
  },
  storeTagline: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
    marginTop: 2,
  },
  storeTips: {
    fontSize: 11,
    color: APP_COLORS.inkTertiary,
    marginTop: 4,
    lineHeight: 16,
  },
});
