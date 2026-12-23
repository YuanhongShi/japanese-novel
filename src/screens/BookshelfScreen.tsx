import React, { useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { APP_COLORS } from '../constants/theme';
import { useApp } from '../context/AppContext';
import { BookCover } from '../components/BookCover';
import { ImportModal } from '../components/ImportModal';
import { isCardDue } from '../utils/srs';
import { MainTab } from '../types';

interface Props {
  onSwitchTab: (tab: MainTab) => void;
}

export const BookshelfScreen: React.FC<Props> = ({ onSwitchTab }) => {
  const {
    books,
    vocab,
    serverOnline,
    openBook,
    addBook,
    deleteBook,
    toggleBookFavorite,
  } = useApp();
  const [importVisible, setImportVisible] = useState(false);
  const [shelfTab, setShelfTab] = useState<'unread' | 'favorite' | 'finished'>('unread');

  const sortedBooks = useMemo(
    () => [...books].sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0)),
    [books]
  );

  const unreadBooks = useMemo(
    () => sortedBooks.filter((b) => !b.isFinished),
    [sortedBooks]
  );
  const favoriteBooks = useMemo(
    () =>
      [...sortedBooks]
        .filter((b) => Boolean(b.isFavorite))
        .sort((a, b) => (b.favoritedAt || 0) - (a.favoritedAt || 0)),
    [sortedBooks]
  );
  const finishedBooks = useMemo(
    () => sortedBooks.filter((b) => Boolean(b.isFinished)),
    [sortedBooks]
  );

  // Prefer the most recently read unfinished book for the Continue Reading hero card
  const recentBook = unreadBooks[0] || sortedBooks[0];
  const displayedBooks =
    shelfTab === 'unread'
      ? unreadBooks
      : shelfTab === 'favorite'
      ? favoriteBooks
      : finishedBooks;
  const dueCount = useMemo(() => vocab.filter((c) => isCardDue(c)).length, [vocab]);

  const confirmDelete = (id: string, title: string) => {
    if (Platform.OS === 'web') {
      if (window.confirm(`确定要从书架移除《${title}》吗？`)) {
        deleteBook(id);
      }
      return;
    }
    Alert.alert('移除书籍', `确定要从书架移除《${title}》吗？`, [
      { text: '取消', style: 'cancel' },
      { text: '移除', style: 'destructive', onPress: () => deleteBook(id) },
    ]);
  };

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Editorial Header */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <Image
              source={require('../../assets/kotoyomi-logo.png')}
              style={styles.logoImg}
              resizeMode="contain"
            />
            <View>
              <Text style={styles.brandTitle}>言読 KotoYomi</Text>
              <Text style={styles.brandSub}>日语小说精读 · 划词学习与听书</Text>
            </View>
          </View>

          <Pressable
            style={styles.importBtn}
            onPress={() => setImportVisible(true)}
          >
            <Ionicons name="add" size={18} color="#FFF" />
            <Text style={styles.importBtnText}>导入小说</Text>
          </Pressable>
        </View>

        {/* Quick learning stats banner */}
        <View style={styles.statsRow}>
          <Pressable
            style={styles.statCard}
            onPress={() => onSwitchTab('vocab')}
          >
            <View style={[styles.statIcon, { backgroundColor: APP_COLORS.accentSoft }]}>
              <Ionicons name="flash-outline" size={18} color={APP_COLORS.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.statValue}>{dueCount} 个待复习</Text>
              <Text style={styles.statLabel}>生词本共 {vocab.length} 词</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={APP_COLORS.inkTertiary} />
          </Pressable>

          <Pressable
            style={styles.statCard}
            onPress={() => onSwitchTab('discover')}
          >
            <View style={[styles.statIcon, { backgroundColor: APP_COLORS.indigoSoft }]}>
              <Ionicons name="compass-outline" size={18} color={APP_COLORS.indigo} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.statValue}>找免费小说</Text>
              <Text style={styles.statLabel}>青空文庫 / カクヨム / 购书</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={APP_COLORS.inkTertiary} />
          </Pressable>
        </View>

        {/* Continue Reading Hero Card */}
        {recentBook ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>最近阅读</Text>
            <Pressable
              style={styles.heroCard}
              onPress={() => openBook(recentBook.id)}
            >
              <BookCover book={recentBook} width={90} height={128} />
              <View style={styles.heroInfo}>
                <View style={styles.heroTitleRow}>
                  <Text style={[styles.heroTitle, { flex: 1 }]} numberOfLines={2}>
                    {recentBook.title}
                  </Text>
                  <Pressable
                    style={styles.heroStarBtn}
                    hitSlop={8}
                    onPress={(e) => {
                      e.stopPropagation();
                      toggleBookFavorite(recentBook.id);
                    }}
                  >
                    <Ionicons
                      name={recentBook.isFavorite ? 'star' : 'star-outline'}
                      size={20}
                      color={recentBook.isFavorite ? '#D99B26' : APP_COLORS.inkTertiary}
                    />
                  </Pressable>
                </View>
                <View style={styles.heroAuthorRow}>
                  <Text style={styles.heroAuthor}>{recentBook.author}</Text>
                  {recentBook.serialStatus ? (
                    <View
                      style={[
                        styles.serialPill,
                        recentBook.serialStatus === 'completed'
                          ? styles.serialPillCompleted
                          : styles.serialPillOngoing,
                      ]}
                    >
                      <Text
                        style={[
                          styles.serialPillText,
                          recentBook.serialStatus === 'completed'
                            ? styles.serialPillTextCompleted
                            : styles.serialPillTextOngoing,
                        ]}
                      >
                        {recentBook.serialStatus === 'completed' ? '已完结' : '连载中'}
                      </Text>
                    </View>
                  ) : null}
                </View>
                {recentBook.summary ? (
                  <Text style={styles.heroSummary} numberOfLines={2}>
                    {recentBook.summary}
                  </Text>
                ) : null}
                <View style={styles.heroFooter}>
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={styles.heroProgress}>
                      第 {recentBook.currentChapterIndex + 1} / {recentBook.chapters.length} 章
                      {recentBook.scrollProgress > 0.01
                        ? ` · 本章 ${Math.round(recentBook.scrollProgress * 100)}%`
                        : ''}
                    </Text>
                    <View style={styles.progressTrack}>
                      <View
                        style={[
                          styles.progressFill,
                          {
                            width: `${Math.min(
                              100,
                              Math.max(
                                4,
                                Math.round(
                                  ((recentBook.currentChapterIndex +
                                    (recentBook.scrollProgress || 0)) /
                                    Math.max(recentBook.chapters.length, 1)) *
                                    100
                                )
                              )
                            )}%`,
                          },
                        ]}
                      />
                    </View>
                  </View>
                  <View style={styles.continuePill}>
                    <Text style={styles.continuePillText}>继续阅读</Text>
                    <Ionicons name="arrow-forward" size={13} color="#FFF" />
                  </View>
                </View>
              </View>
            </Pressable>
          </View>
        ) : null}

        {/* All Books on Shelf */}
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>我的书架（{books.length}）</Text>
            <View style={styles.serverPill}>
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
              <Text style={styles.serverPillText}>
                {serverOnline
                  ? '解析服务在线'
                  : Platform.OS !== 'web'
                  ? '手机直连模式'
                  : '离线模式'}
              </Text>
            </View>
          </View>

          {/* Unfinished / Favorite / Finished Bookshelf Tabs */}
          <View style={styles.shelfTabs}>
            <Pressable
              style={[
                styles.shelfTabBtn,
                shelfTab === 'unread' && styles.shelfTabBtnActive,
              ]}
              onPress={() => setShelfTab('unread')}
            >
              <Text
                style={[
                  styles.shelfTabText,
                  shelfTab === 'unread' && styles.shelfTabTextActive,
                ]}
              >
                未读完（{unreadBooks.length}）
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.shelfTabBtn,
                shelfTab === 'favorite' && styles.shelfTabBtnActive,
              ]}
              onPress={() => setShelfTab('favorite')}
            >
              <View style={styles.shelfTabIconRow}>
                <Ionicons
                  name={shelfTab === 'favorite' ? 'star' : 'star-outline'}
                  size={13}
                  color={shelfTab === 'favorite' ? '#D99B26' : APP_COLORS.inkSecondary}
                />
                <Text
                  style={[
                    styles.shelfTabText,
                    shelfTab === 'favorite' && styles.shelfTabTextActive,
                  ]}
                >
                  最爱（{favoriteBooks.length}）
                </Text>
              </View>
            </Pressable>
            <Pressable
              style={[
                styles.shelfTabBtn,
                shelfTab === 'finished' && styles.shelfTabBtnActive,
              ]}
              onPress={() => setShelfTab('finished')}
            >
              <Text
                style={[
                  styles.shelfTabText,
                  shelfTab === 'finished' && styles.shelfTabTextActive,
                ]}
              >
                已读完（{finishedBooks.length}）
              </Text>
            </Pressable>
          </View>

          {shelfTab === 'favorite' && favoriteBooks.length === 0 ? (
            <View style={styles.emptyFinishedCard}>
              <View style={styles.emptyStamp}>
                <Ionicons name="star-outline" size={22} color="#D99B26" />
              </View>
              <Text style={styles.emptyFinishedTitle}>还没有星标最爱的小说</Text>
              <Text style={styles.emptyFinishedDesc}>
                点击书籍标题旁的星星，或在阅读器顶部点亮星标，就能把喜欢的作品收藏到这里。
              </Text>
            </View>
          ) : shelfTab === 'finished' && finishedBooks.length === 0 ? (
            <View style={styles.emptyFinishedCard}>
              <View style={styles.emptyStamp}>
                <Text style={styles.emptyStampText}>読了</Text>
              </View>
              <Text style={styles.emptyFinishedTitle}>还没有已读完的小说</Text>
              <Text style={styles.emptyFinishedDesc}>
                阅读任意小说到最后一章最底部，点击「标记为已读完」就会收录到这里。
              </Text>
            </View>
          ) : (
            <View style={styles.grid}>
              {displayedBooks.map((book) => (
                <Pressable
                  key={book.id}
                  style={styles.bookItem}
                  onPress={() => openBook(book.id)}
                >
                  <View style={{ position: 'relative' }}>
                    <BookCover book={book} width={108} height={152} />
                    {book.isFavorite || book.isFinished ? (
                      <View style={styles.coverBottomBadges}>
                        {book.isFavorite ? (
                          <Pressable
                            style={styles.favoriteCoverBadge}
                            hitSlop={6}
                            onPress={(e) => {
                              e.stopPropagation();
                              toggleBookFavorite(book.id);
                            }}
                          >
                            <Ionicons name="star" size={11} color="#FFF" />
                          </Pressable>
                        ) : null}
                        {book.isFinished ? (
                          <View style={styles.finishedRibbon}>
                            <Text style={styles.finishedRibbonText}>読了</Text>
                          </View>
                        ) : null}
                      </View>
                    ) : null}
                    {books.length > 1 ? (
                      <Pressable
                        style={styles.deleteBadge}
                        onPress={(e) => {
                          e.stopPropagation();
                          confirmDelete(book.id, book.title);
                        }}
                      >
                        <Ionicons name="trash-outline" size={13} color="#FFF" />
                      </Pressable>
                    ) : null}
                  </View>
                  <View style={styles.gridTitleRow}>
                    <Text style={styles.gridTitle} numberOfLines={2}>
                      {book.title}
                    </Text>
                    <Pressable
                      style={styles.gridStarBtn}
                      hitSlop={6}
                      onPress={(e) => {
                        e.stopPropagation();
                        toggleBookFavorite(book.id);
                      }}
                    >
                      <Ionicons
                        name={book.isFavorite ? 'star' : 'star-outline'}
                        size={15}
                        color={book.isFavorite ? '#D99B26' : APP_COLORS.inkTertiary}
                      />
                    </Pressable>
                  </View>
                  <Text style={styles.gridMeta} numberOfLines={1}>
                    {book.isFinished
                      ? `已读完 · ${book.chapters.length}章`
                      : book.scrollProgress > 0.01
                      ? `第 ${(book.currentChapterIndex || 0) + 1} 章 · ${Math.round(
                          book.scrollProgress * 100
                        )}%`
                      : `${book.author} · ${book.chapters.length}章`}
                  </Text>
                </Pressable>
              ))}

              {/* Import placeholder card on unread tab */}
              {shelfTab === 'unread' ? (
                <Pressable
                  style={styles.addBookCard}
                  onPress={() => setImportVisible(true)}
                >
                  <Ionicons name="cloud-upload-outline" size={28} color={APP_COLORS.inkTertiary} />
                  <Text style={styles.addBookText}>导入 PDF{'\n'}EPUB / TXT</Text>
                </Pressable>
              ) : null}
            </View>
          )}
        </View>
      </ScrollView>

      <ImportModal
        visible={importVisible}
        onClose={() => setImportVisible(false)}
        onImported={(newBook) => {
          addBook(newBook);
          openBook(newBook.id);
        }}
      />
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
    paddingBottom: 40,
    maxWidth: 920,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  logoImg: {
    width: 44,
    height: 44,
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: APP_COLORS.ink,
    letterSpacing: 0.4,
  },
  brandSub: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
    marginTop: 1,
  },
  importBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: APP_COLORS.ink,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  importBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 20,
  },
  statCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: APP_COLORS.surface,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
  },
  statIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: {
    fontSize: 14,
    fontWeight: '700',
    color: APP_COLORS.ink,
  },
  statLabel: {
    fontSize: 11,
    color: APP_COLORS.inkSecondary,
    marginTop: 1,
  },
  section: {
    marginBottom: 22,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: APP_COLORS.ink,
    marginBottom: 10,
  },
  serverPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: APP_COLORS.surfaceMuted,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 10,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  serverPillText: {
    fontSize: 11,
    color: APP_COLORS.inkSecondary,
    fontWeight: '600',
  },
  heroCard: {
    flexDirection: 'row',
    gap: 14,
    backgroundColor: APP_COLORS.surface,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
  },
  heroInfo: {
    flex: 1,
    justifyContent: 'space-between',
  },
  heroTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  heroStarBtn: {
    paddingTop: 1,
    paddingLeft: 4,
  },
  heroTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: APP_COLORS.ink,
  },
  heroAuthor: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
    marginTop: 2,
  },
  heroAuthorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  serialPill: {
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 5,
  },
  serialPillOngoing: {
    backgroundColor: APP_COLORS.indigoSoft,
  },
  serialPillCompleted: {
    backgroundColor: APP_COLORS.matchaSoft,
  },
  serialPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  serialPillTextOngoing: {
    color: APP_COLORS.indigo,
  },
  serialPillTextCompleted: {
    color: APP_COLORS.matcha,
  },
  heroSummary: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
    lineHeight: 18,
    marginTop: 6,
  },
  heroFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  heroProgress: {
    fontSize: 12,
    color: APP_COLORS.inkTertiary,
    fontWeight: '600',
  },
  progressTrack: {
    height: 4,
    backgroundColor: APP_COLORS.surfaceMuted,
    borderRadius: 2,
    marginTop: 5,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: APP_COLORS.accent,
    borderRadius: 2,
  },
  continuePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: APP_COLORS.accent,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  continuePillText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '700',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
  },
  bookItem: {
    width: 108,
  },
  deleteBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(0,0,0,0.45)',
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 4,
    marginTop: 8,
  },
  gridTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: APP_COLORS.ink,
    lineHeight: 18,
  },
  gridStarBtn: {
    paddingTop: 2,
  },
  gridMeta: {
    fontSize: 11,
    color: APP_COLORS.inkSecondary,
    marginTop: 2,
  },
  addBookCard: {
    width: 108,
    height: 152,
    borderRadius: 8,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: APP_COLORS.border,
    backgroundColor: APP_COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 8,
  },
  addBookText: {
    fontSize: 11,
    fontWeight: '600',
    color: APP_COLORS.inkSecondary,
    textAlign: 'center',
    lineHeight: 16,
  },
  shelfTabs: {
    flexDirection: 'row',
    backgroundColor: APP_COLORS.surfaceMuted,
    padding: 4,
    borderRadius: 12,
    marginBottom: 14,
  },
  shelfTabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  shelfTabBtnActive: {
    backgroundColor: APP_COLORS.surface,
  },
  shelfTabIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  shelfTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: APP_COLORS.inkSecondary,
  },
  shelfTabTextActive: {
    color: APP_COLORS.ink,
    fontWeight: '700',
  },
  coverBottomBadges: {
    position: 'absolute',
    bottom: 8,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  favoriteCoverBadge: {
    backgroundColor: '#D99B26',
    width: 21,
    height: 21,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.78)',
  },
  finishedRibbon: {
    backgroundColor: APP_COLORS.accent,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.75)',
  },
  finishedRibbonText: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: '800',
  },
  emptyFinishedCard: {
    backgroundColor: APP_COLORS.surface,
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    gap: 8,
  },
  emptyStamp: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: APP_COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyStampText: {
    fontSize: 15,
    fontWeight: '700',
    color: APP_COLORS.inkTertiary,
  },
  emptyFinishedTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: APP_COLORS.ink,
  },
  emptyFinishedDesc: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
});
