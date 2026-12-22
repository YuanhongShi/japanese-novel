export type BookFormat = 'builtin' | 'pdf' | 'epub' | 'txt' | 'aozora' | 'syosetsu' | 'paste';

export interface Chapter {
  id: string;
  title: string;
  /** Text with optional Aozora ruby notation: ｜漢字《ふりがな》 */
  content: string;
  furiganaApplied?: boolean;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  format: BookFormat;
  level?: string;
  summary?: string;
  accentColor: string;
  sourceUrl?: string;
  chapters: Chapter[];
  currentChapterIndex: number;
  /** 0..1 reading progress within current chapter */
  scrollProgress: number;
  isFinished?: boolean;
  finishedAt?: number;
  addedAt: number;
  lastReadAt: number;
}

export type ReaderThemeId = 'washi' | 'light' | 'dark' | 'matcha';
export type WritingMode = 'horizontal' | 'vertical';
export type FuriganaMode = 'show' | 'hide' | 'tap';

export interface ReaderSettings {
  theme: ReaderThemeId;
  writingMode: WritingMode;
  furiganaMode: FuriganaMode;
  fontSize: number;
  lineHeight: number;
  ttsRate: number;
}

export type LLMProvider = 'none' | 'gemini' | 'openai' | 'deepseek' | 'custom';

export interface AppSettings {
  serverUrl: string;
  llmProvider: LLMProvider;
  llmApiKey: string;
  llmModel: string;
  llmBaseUrl: string;
  targetLang: 'zh-CN' | 'en';
  autoRunLLM: boolean;
  reader: ReaderSettings;
}

export interface TokenInfo {
  surface: string;
  reading: string;
  baseForm: string;
  pos: string;
  posDetail?: string;
  conjugatedForm?: string;
  isKanji?: boolean;
}

export interface JishoEntry {
  word: string;
  reading: string;
  isCommon: boolean;
  jlpt: string[];
  senses: {
    definitions: string[];
    partsOfSpeech: string[];
    tags: string[];
  }[];
}

export interface FreeLookupResult {
  text: string;
  reading: string;
  romaji: string;
  baseForm: string;
  partOfSpeech: string;
  jlpt: string;
  translation: string;
  contextTranslation: string;
  tokens: TokenInfo[];
  jisho: JishoEntry[];
}

export interface LLMExample {
  jp: string;
  reading?: string;
  zh: string;
}

export interface LLMExplanation {
  reading: string;
  baseForm: string;
  partOfSpeech: string;
  jlpt: string;
  meaning: string;
  contextExplanation: string;
  grammarBreakdown: string;
  nuance: string;
  examples: LLMExample[];
  raw?: string;
}

export type SRSRating = 'again' | 'hard' | 'good' | 'easy';

export interface VocabCard {
  id: string;
  word: string;
  reading: string;
  baseForm?: string;
  partOfSpeech?: string;
  jlpt?: string;
  meaning: string;
  notes?: string;
  contextSentence: string;
  contextTranslation?: string;
  bookId?: string;
  bookTitle?: string;
  createdAt: number;
  // SM-2 SRS fields
  interval: number; // days
  repetitions: number;
  easeFactor: number;
  nextReviewAt: number;
  lastReviewedAt?: number;
}

export interface AozoraCatalogItem {
  id: string;
  title: string;
  author: string;
  level: string;
  length: string;
  tags: string[];
  summary: string;
  url: string;
  accentColor: string;
}

export interface SyosetsuItem {
  ncode: string;
  title: string;
  author: string;
  summary: string;
  keywords: string[];
  episodeCount: number;
  length: number;
  url: string;
}

export type NoteTag = '感悟' | '好句' | '语法' | '人物' | '疑问';

export interface ReadingNote {
  id: string;
  bookId: string;
  bookTitle: string;
  chapterIndex: number;
  chapterTitle: string;
  scrollProgress: number;
  quote?: string;
  content: string;
  tag?: NoteTag;
  createdAt: number;
  updatedAt: number;
}

export type MainTab = 'bookshelf' | 'discover' | 'vocab' | 'settings';
