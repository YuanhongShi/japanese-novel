import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  AppSettings,
  Book,
  NoteTag,
  ReaderSettings,
  ReadingNote,
  SRSRating,
  VocabCard,
} from '../types';
import {
  DEFAULT_SETTINGS,
  loadBooks,
  loadNotes,
  loadSettings,
  loadVocab,
  saveBooks,
  saveNotes,
  saveSettings,
  saveVocab,
} from '../services/storage';
import { checkServerHealth } from '../services/api';
import { calculateNextReview } from '../utils/srs';

interface AppContextValue {
  ready: boolean;
  books: Book[];
  vocab: VocabCard[];
  notes: ReadingNote[];
  settings: AppSettings;
  serverOnline: boolean;
  activeBook: Book | null;
  openBook: (bookId: string) => void;
  openBookAt: (bookId: string, chapterIndex: number, scrollProgress: number) => void;
  closeBook: () => void;
  addBook: (book: Book) => void;
  deleteBook: (bookId: string) => void;
  updateBookProgress: (bookId: string, chapterIndex: number, scrollProgress?: number) => void;
  toggleBookFinished: (bookId: string, finished?: boolean) => void;
  toggleBookFavorite: (bookId: string, favorite?: boolean) => void;
  appendBookChapters: (
    bookId: string,
    newChapters: Book['chapters'],
    totalEpisodes?: number,
    serialStatus?: Book['serialStatus']
  ) => void;
  updateChapterContent: (
    bookId: string,
    chapterId: string,
    newContent: string,
    furiganaApplied?: boolean
  ) => void;
  addVocabCard: (
    card: Omit<
      VocabCard,
      'id' | 'createdAt' | 'interval' | 'repetitions' | 'easeFactor' | 'nextReviewAt'
    >
  ) => VocabCard;
  reviewVocabCard: (cardId: string, rating: SRSRating) => void;
  deleteVocabCard: (cardId: string) => void;
  addNote: (input: {
    bookId: string;
    bookTitle: string;
    chapterIndex: number;
    chapterTitle: string;
    scrollProgress: number;
    quote?: string;
    startUnit?: number;
    endUnit?: number;
    content: string;
    tag?: NoteTag;
  }) => ReadingNote;
  updateNote: (
    noteId: string,
    partial: { content?: string; tag?: NoteTag; quote?: string }
  ) => void;
  deleteNote: (noteId: string) => void;
  updateSettings: (partial: Partial<AppSettings>) => void;
  updateReaderSettings: (partial: Partial<ReaderSettings>) => void;
  refreshServerStatus: () => Promise<boolean>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [books, setBooks] = useState<Book[]>([]);
  const [vocab, setVocab] = useState<VocabCard[]>([]);
  const [notes, setNotes] = useState<ReadingNote[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [serverOnline, setServerOnline] = useState(false);
  const [activeBookId, setActiveBookId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [loadedBooks, loadedVocab, loadedNotes, loadedSettings] = await Promise.all([
        loadBooks(),
        loadVocab(),
        loadNotes(),
        loadSettings(),
      ]);
      if (!mounted) return;
      setBooks(loadedBooks);
      setVocab(loadedVocab);
      setNotes(loadedNotes);
      setSettings(loadedSettings);
      setReady(true);

      const online = await checkServerHealth(loadedSettings.serverUrl);
      if (mounted) setServerOnline(online);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const refreshServerStatus = useCallback(async () => {
    const ok = await checkServerHealth(settings.serverUrl);
    setServerOnline(ok);
    return ok;
  }, [settings.serverUrl]);

  // Re-check server status automatically whenever settings become ready or serverUrl updates
  useEffect(() => {
    if (!ready) return;
    let mounted = true;
    checkServerHealth(settings.serverUrl).then((ok) => {
      if (mounted) setServerOnline(ok);
    });
    return () => {
      mounted = false;
    };
  }, [ready, settings.serverUrl]);

  const openBook = useCallback((bookId: string) => {
    setActiveBookId(bookId);
    setBooks((prev) => {
      const next = prev.map((b) =>
        b.id === bookId ? { ...b, lastReadAt: Date.now() } : b
      );
      saveBooks(next);
      return next;
    });
  }, []);

  const openBookAt = useCallback(
    (bookId: string, chapterIndex: number, scrollProgress: number) => {
      setBooks((prev) => {
        const next = prev.map((b) =>
          b.id === bookId
            ? {
                ...b,
                currentChapterIndex: Math.min(
                  Math.max(chapterIndex, 0),
                  Math.max(b.chapters.length - 1, 0)
                ),
                scrollProgress: Math.min(1, Math.max(0, scrollProgress)),
                lastReadAt: Date.now(),
              }
            : b
        );
        saveBooks(next);
        return next;
      });
      setActiveBookId(bookId);
    },
    []
  );

  const closeBook = useCallback(() => {
    setActiveBookId(null);
  }, []);

  const addBook = useCallback((book: Book) => {
    setBooks((prev) => {
      const filtered = prev.filter((b) => b.id !== book.id);
      const next = [book, ...filtered];
      saveBooks(next);
      return next;
    });
  }, []);

  const deleteBook = useCallback((bookId: string) => {
    setBooks((prev) => {
      const next = prev.filter((b) => b.id !== bookId);
      saveBooks(next);
      return next;
    });
    setActiveBookId((curr) => (curr === bookId ? null : curr));
  }, []);

  const updateBookProgress = useCallback(
    (bookId: string, chapterIndex: number, scrollProgress = 0) => {
      setBooks((prev) => {
        const next = prev.map((b) =>
          b.id === bookId
            ? {
                ...b,
                currentChapterIndex: chapterIndex,
                scrollProgress,
                lastReadAt: Date.now(),
              }
            : b
        );
        saveBooks(next);
        return next;
      });
    },
    []
  );

  const toggleBookFinished = useCallback((bookId: string, finished?: boolean) => {
    setBooks((prev) => {
      const next = prev.map((b) => {
        if (b.id !== bookId) return b;
        const nextVal = typeof finished === 'boolean' ? finished : !b.isFinished;
        return {
          ...b,
          isFinished: nextVal,
          finishedAt: nextVal ? Date.now() : undefined,
          scrollProgress: nextVal ? 1 : b.scrollProgress,
          lastReadAt: Date.now(),
        };
      });
      saveBooks(next);
      return next;
    });
  }, []);

  const toggleBookFavorite = useCallback((bookId: string, favorite?: boolean) => {
    setBooks((prev) => {
      const next = prev.map((b) => {
        if (b.id !== bookId) return b;
        const nextVal = typeof favorite === 'boolean' ? favorite : !b.isFavorite;
        return {
          ...b,
          isFavorite: nextVal,
          favoritedAt: nextVal ? Date.now() : undefined,
        };
      });
      saveBooks(next);
      return next;
    });
  }, []);

  const appendBookChapters = useCallback(
    (
      bookId: string,
      newChapters: Book['chapters'],
      totalEpisodes?: number,
      serialStatus?: Book['serialStatus']
    ) => {
      setBooks((prev) => {
        const next = prev.map((b) => {
          if (b.id !== bookId) return b;
          const baseLen = b.chapters.length;
          const normalized = newChapters.map((ch, idx) => ({
            ...ch,
            id: `ch-${baseLen + idx + 1}`,
          }));
          return {
            ...b,
            chapters: [...b.chapters, ...normalized],
            totalEpisodes:
              typeof totalEpisodes === 'number'
                ? Math.max(totalEpisodes, baseLen + normalized.length)
                : b.totalEpisodes,
            serialStatus: serialStatus || b.serialStatus,
            isFinished: normalized.length > 0 ? false : b.isFinished,
          };
        });
        saveBooks(next);
        return next;
      });
    },
    []
  );

  const updateChapterContent = useCallback(
    (bookId: string, chapterId: string, newContent: string, furiganaApplied = true) => {
      setBooks((prev) => {
        const next = prev.map((b) => {
          if (b.id !== bookId) return b;
          return {
            ...b,
            chapters: b.chapters.map((ch) =>
              ch.id === chapterId
                ? { ...ch, content: newContent, furiganaApplied }
                : ch
            ),
          };
        });
        saveBooks(next);
        return next;
      });
    },
    []
  );

  const addVocabCard = useCallback(
    (
      cardInput: Omit<
        VocabCard,
        'id' | 'createdAt' | 'interval' | 'repetitions' | 'easeFactor' | 'nextReviewAt'
      >
    ): VocabCard => {
      const now = Date.now();
      const newCard: VocabCard = {
        ...cardInput,
        id: `vocab-${now}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: now,
        interval: 0,
        repetitions: 0,
        easeFactor: 2.5,
        nextReviewAt: now, // Due immediately for first review
      };
      setVocab((prev) => {
        // Avoid exact duplicate of same word + sentence
        const exists = prev.find(
          (v) => v.word === newCard.word && v.contextSentence === newCard.contextSentence
        );
        const next = exists
          ? prev.map((v) => (v.id === exists.id ? { ...v, ...cardInput } : v))
          : [newCard, ...prev];
        saveVocab(next);
        return next;
      });
      return newCard;
    },
    []
  );

  const reviewVocabCard = useCallback((cardId: string, rating: SRSRating) => {
    setVocab((prev) => {
      const next = prev.map((c) =>
        c.id === cardId ? calculateNextReview(c, rating) : c
      );
      saveVocab(next);
      return next;
    });
  }, []);

  const deleteVocabCard = useCallback((cardId: string) => {
    setVocab((prev) => {
      const next = prev.filter((c) => c.id !== cardId);
      saveVocab(next);
      return next;
    });
  }, []);

  const addNote = useCallback(
    (input: {
      bookId: string;
      bookTitle: string;
      chapterIndex: number;
      chapterTitle: string;
      scrollProgress: number;
      quote?: string;
      startUnit?: number;
      endUnit?: number;
      content: string;
      tag?: NoteTag;
    }): ReadingNote => {
      const now = Date.now();
      const newNote: ReadingNote = {
        ...input,
        id: `note-${now}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: now,
        updatedAt: now,
      };
      setNotes((prev) => {
        const next = [newNote, ...prev];
        saveNotes(next);
        return next;
      });
      return newNote;
    },
    []
  );

  const updateNote = useCallback(
    (
      noteId: string,
      partial: { content?: string; tag?: NoteTag; quote?: string }
    ) => {
      setNotes((prev) => {
        const next = prev.map((n) =>
          n.id === noteId ? { ...n, ...partial, updatedAt: Date.now() } : n
        );
        saveNotes(next);
        return next;
      });
    },
    []
  );

  const deleteNote = useCallback((noteId: string) => {
    setNotes((prev) => {
      const next = prev.filter((n) => n.id !== noteId);
      saveNotes(next);
      return next;
    });
  }, []);

  const updateSettings = useCallback((partial: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      saveSettings(next);
      return next;
    });
  }, []);

  const updateReaderSettings = useCallback((partial: Partial<ReaderSettings>) => {
    setSettings((prev) => {
      const next: AppSettings = {
        ...prev,
        reader: { ...prev.reader, ...partial },
      };
      saveSettings(next);
      return next;
    });
  }, []);

  const activeBook = books.find((b) => b.id === activeBookId) || null;

  return (
    <AppContext.Provider
      value={{
        ready,
        books,
        vocab,
        notes,
        settings,
        serverOnline,
        activeBook,
        openBook,
        openBookAt,
        closeBook,
        addBook,
        deleteBook,
        updateBookProgress,
        toggleBookFinished,
        toggleBookFavorite,
        appendBookChapters,
        updateChapterContent,
        addVocabCard,
        reviewVocabCard,
        deleteVocabCard,
        addNote,
        updateNote,
        deleteNote,
        updateSettings,
        updateReaderSettings,
        refreshServerStatus,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
