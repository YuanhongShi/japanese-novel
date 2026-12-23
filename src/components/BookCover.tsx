import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Book } from '../types';

const FORMAT_LABELS: Record<Book['format'], string> = {
  builtin: '名作',
  pdf: 'PDF',
  epub: 'EPUB',
  txt: 'TXT',
  aozora: '青空',
  syosetsu: '连载',
  paste: '摘录',
};

interface Props {
  book: Book;
  width?: number;
  height?: number;
}

export const BookCover: React.FC<Props> = ({ book, width = 104, height = 148 }) => {
  return (
    <View style={[styles.cover, { width, height, backgroundColor: book.accentColor }]}>
      {/* Traditional Japanese paper spine accent */}
      <View style={styles.spine} />

      {/* Format & level / serial status badge */}
      <View style={styles.topRow}>
        <View style={styles.formatBadge}>
          <Text style={styles.formatText}>{FORMAT_LABELS[book.format] || '本'}</Text>
        </View>
        {book.serialStatus ? (
          <View
            style={[
              styles.levelBadge,
              book.serialStatus === 'completed' && styles.completedBadge,
            ]}
          >
            <Text style={styles.levelText}>
              {book.serialStatus === 'completed' ? '已完结' : '连载中'}
            </Text>
          </View>
        ) : book.level ? (
          <View style={styles.levelBadge}>
            <Text style={styles.levelText}>{book.level}</Text>
          </View>
        ) : null}
      </View>

      {/* Cream Japanese title label slip (題箋) */}
      <View style={styles.titleSlip}>
        <Text style={styles.titleText} numberOfLines={3}>
          {book.title}
        </Text>
      </View>

      {/* Author */}
      <Text style={styles.authorText} numberOfLines={1}>
        {book.author}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  cover: {
    borderRadius: 8,
    padding: 10,
    justifyContent: 'space-between',
    overflow: 'hidden',
    shadowColor: '#1E1610',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 4,
  },
  spine: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 7,
    backgroundColor: 'rgba(0,0,0,0.22)',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingLeft: 4,
  },
  formatBadge: {
    backgroundColor: 'rgba(255,255,255,0.22)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  formatText: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  levelBadge: {
    backgroundColor: 'rgba(0,0,0,0.28)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
  },
  completedBadge: {
    backgroundColor: 'rgba(60, 110, 82, 0.85)',
  },
  levelText: {
    color: '#FBEFD9',
    fontSize: 9,
    fontWeight: '600',
  },
  titleSlip: {
    backgroundColor: 'rgba(252, 248, 240, 0.94)',
    borderRadius: 4,
    paddingVertical: 8,
    paddingHorizontal: 7,
    marginLeft: 4,
    borderLeftWidth: 2,
    borderLeftColor: 'rgba(184, 59, 42, 0.7)',
  },
  titleText: {
    color: '#221E1B',
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  authorText: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 11,
    fontWeight: '500',
    paddingLeft: 4,
  },
});
