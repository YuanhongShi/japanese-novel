import { SRSRating, VocabCard } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/**
 * SM-2 Spaced Repetition calculation.
 * Returns updated interval, repetitions, easeFactor, and nextReviewAt timestamp.
 */
export function calculateNextReview(card: VocabCard, rating: SRSRating, now = Date.now()): VocabCard {
  let { interval, repetitions, easeFactor } = card;
  if (!easeFactor || easeFactor < 1.3) easeFactor = 2.5;

  let nextReviewAt = now;

  if (rating === 'again') {
    repetitions = 0;
    interval = 0;
    easeFactor = Math.max(1.3, easeFactor - 0.2);
    // Review again in 10 minutes
    nextReviewAt = now + 10 * MINUTE_MS;
  } else if (rating === 'hard') {
    if (repetitions === 0) {
      interval = 0.5; // 12 hours
      nextReviewAt = now + 12 * 60 * MINUTE_MS;
    } else {
      interval = Math.max(1, Math.round(interval * 1.2));
      nextReviewAt = now + interval * DAY_MS;
    }
    repetitions += 1;
    easeFactor = Math.max(1.3, easeFactor - 0.15);
  } else if (rating === 'good') {
    if (repetitions === 0) {
      interval = 1;
    } else if (repetitions === 1) {
      interval = 3;
    } else {
      interval = Math.round(interval * easeFactor);
    }
    repetitions += 1;
    nextReviewAt = now + interval * DAY_MS;
  } else {
    // easy
    if (repetitions === 0) {
      interval = 4;
    } else if (repetitions === 1) {
      interval = 6;
    } else {
      interval = Math.round(interval * easeFactor * 1.3);
    }
    repetitions += 1;
    easeFactor = Math.min(3.0, easeFactor + 0.15);
    nextReviewAt = now + interval * DAY_MS;
  }

  return {
    ...card,
    interval,
    repetitions,
    easeFactor: Number(easeFactor.toFixed(2)),
    nextReviewAt,
    lastReviewedAt: now,
  };
}

export function previewIntervalLabel(card: VocabCard, rating: SRSRating): string {
  const next = calculateNextReview(card, rating, 0);
  const diffMin = Math.round(next.nextReviewAt / MINUTE_MS);
  if (diffMin < 60) return `${diffMin}分钟`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) return `${diffHours}小时`;
  const days = Math.round(diffHours / 24);
  if (days < 30) return `${days}天`;
  const months = (days / 30).toFixed(1).replace(/\.0$/, '');
  return `${months}个月`;
}

export function getCardStatus(card: VocabCard): 'new' | 'learning' | 'mastered' {
  if (card.repetitions === 0) return 'new';
  if (card.interval >= 14) return 'mastered';
  return 'learning';
}

export function isCardDue(card: VocabCard, now = Date.now()): boolean {
  return card.nextReviewAt <= now;
}

/**
 * Generates an Anki-ready UTF-8 TSV file (Tab-Separated Values) that imports cleanly into Anki Desktop / AnkiMobile.
 * Columns: Word | Reading | Meaning | Example Sentence | Sentence Translation | Notes | Source Book | Tags
 */
export function generateAnkiTsv(cards: VocabCard[]): string {
  const cleanField = (str?: string) =>
    (str || '').replace(/\t/g, ' ').replace(/\r?\n/g, '<br>').trim();

  const header = '#separator:tab\n#html:true\n#tags column:8\n';
  const rows = cards.map((c) => {
    const tags = ['KotoYomi', c.jlpt ? `JLPT_${c.jlpt}` : '', c.bookTitle ? c.bookTitle.replace(/\s+/g, '_') : '']
      .filter(Boolean)
      .join(' ');
    return [
      cleanField(c.word),
      cleanField(c.reading),
      cleanField(c.meaning),
      cleanField(c.contextSentence),
      cleanField(c.contextTranslation),
      cleanField(c.notes),
      cleanField(c.bookTitle),
      cleanField(tags),
    ].join('\t');
  });

  return header + rows.join('\n');
}
