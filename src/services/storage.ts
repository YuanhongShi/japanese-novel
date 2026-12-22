import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { NativeModules, Platform } from 'react-native';
import { AppSettings, Book, ReadingNote, VocabCard } from '../types';
import { STARTER_BOOKS } from '../constants/starterBooks';

const KEYS = {
  BOOKS: 'kotoyomi:books:v1',
  STARTER_VERSION: 'kotoyomi:starter-version',
  VOCAB: 'kotoyomi:vocab:v1',
  NOTES: 'kotoyomi:notes:v1',
  SETTINGS: 'kotoyomi:settings:v1',
};

const CURRENT_STARTER_VERSION = '3-full-aozora';

function extractHost(uri?: string | null): string | null {
  if (!uri || typeof uri !== 'string') return null;
  // Matches both "10.0.0.65:8082" and "exp://10.0.0.65:8082" / "http://10.0.0.65:8082/..."
  const stripped = uri.replace(/^[a-zA-Z0-9+.-]+:\/\//, '');
  const host = stripped.split(/[/:?#]/)[0];
  if (!host || host === 'localhost' || host === '127.0.0.1') return null;
  return host;
}

/**
 * Automatically detects the companion server URL:
 * - On Expo Go (iOS/Android, including New Architecture / Bridgeless), reads the Mac/PC LAN IP
 *   from expo-constants (`hostUri` / `debuggerHost` / `linkingUri`).
 * - On Web, uses the current browser hostname.
 */
export function detectDefaultServerUrl(): string {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.location?.hostname) {
      return `http://${window.location.hostname}:3001`;
    }
    return 'http://localhost:3001';
  }

  try {
    const candidates: (string | undefined | null)[] = [
      Constants.expoConfig?.hostUri,
      (Constants as any).expoGoConfig?.debuggerHost,
      (Constants as any).manifest2?.extra?.expoClient?.hostUri,
      (Constants as any).manifest2?.extra?.expoGo?.debuggerHost,
      (Constants as any).manifest?.debuggerHost,
      Constants.linkingUri,
      (Constants as any).experienceUrl,
      NativeModules?.SourceCode?.scriptURL,
    ];

    for (const candidate of candidates) {
      const host = extractHost(candidate);
      if (host) {
        return `http://${host}:3001`;
      }
    }
  } catch {
    // Ignore reflection error
  }
  return 'http://localhost:3001';
}

export const DEFAULT_SETTINGS: AppSettings = {
  serverUrl: detectDefaultServerUrl(),
  llmProvider: 'none',
  llmApiKey: '',
  llmModel: 'gemini-2.5-flash',
  llmBaseUrl: 'http://localhost:11434/v1',
  targetLang: 'zh-CN',
  autoRunLLM: false,
  reader: {
    theme: 'washi',
    writingMode: 'horizontal',
    furiganaMode: 'show',
    fontSize: 19,
    lineHeight: 2.05,
    ttsRate: 0.9,
  },
};

export async function loadBooks(): Promise<Book[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.BOOKS);
    const savedStarterVer = await AsyncStorage.getItem(KEYS.STARTER_VERSION);

    if (!raw) {
      await AsyncStorage.setItem(KEYS.BOOKS, JSON.stringify(STARTER_BOOKS));
      await AsyncStorage.setItem(KEYS.STARTER_VERSION, CURRENT_STARTER_VERSION);
      return STARTER_BOOKS;
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      await AsyncStorage.setItem(KEYS.BOOKS, JSON.stringify(STARTER_BOOKS));
      await AsyncStorage.setItem(KEYS.STARTER_VERSION, CURRENT_STARTER_VERSION);
      return STARTER_BOOKS;
    }

    // Automatically upgrade previously cached abridged built-in books to complete editions
    const starterMap = new Map(STARTER_BOOKS.map((b) => [b.id, b]));
    const needsUpgrade =
      savedStarterVer !== CURRENT_STARTER_VERSION ||
      parsed.some((b: Book) => {
        const fresh = starterMap.get(b.id);
        return fresh && b.chapters.length < fresh.chapters.length;
      });

    if (needsUpgrade) {
      const upgraded = parsed.map((b: Book) => {
        const fresh = starterMap.get(b.id);
        if (!fresh) return b;
        return {
          ...fresh,
          currentChapterIndex: Math.min(b.currentChapterIndex || 0, fresh.chapters.length - 1),
          scrollProgress: b.scrollProgress || 0,
          isFinished: b.isFinished,
          finishedAt: b.finishedAt,
          lastReadAt: b.lastReadAt || fresh.lastReadAt,
        };
      });
      await AsyncStorage.setItem(KEYS.BOOKS, JSON.stringify(upgraded));
      await AsyncStorage.setItem(KEYS.STARTER_VERSION, CURRENT_STARTER_VERSION);
      return upgraded;
    }

    return parsed;
  } catch {
    return STARTER_BOOKS;
  }
}

export async function saveBooks(books: Book[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.BOOKS, JSON.stringify(books));
  } catch (err) {
    console.warn('Failed to save books:', err);
  }
}

export async function loadVocab(): Promise<VocabCard[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.VOCAB);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveVocab(vocab: VocabCard[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.VOCAB, JSON.stringify(vocab));
  } catch (err) {
    console.warn('Failed to save vocab:', err);
  }
}

export async function loadNotes(): Promise<ReadingNote[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.NOTES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveNotes(notes: ReadingNote[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.NOTES, JSON.stringify(notes));
  } catch (err) {
    console.warn('Failed to save notes:', err);
  }
}

export async function loadSettings(): Promise<AppSettings> {
  const autoUrl = detectDefaultServerUrl();
  try {
    const raw = await AsyncStorage.getItem(KEYS.SETTINGS);
    if (!raw) {
      return { ...DEFAULT_SETTINGS, serverUrl: autoUrl };
    }
    const parsed = JSON.parse(raw);
    let serverUrl: string = parsed.serverUrl || autoUrl;
    let upgradedUrl = false;
    // On physical phone (Expo Go), auto-replace stale localhost URL with detected LAN IP
    if (
      Platform.OS !== 'web' &&
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(serverUrl) &&
      !autoUrl.includes('localhost')
    ) {
      serverUrl = autoUrl;
      upgradedUrl = true;
    }

    const merged: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      serverUrl,
      reader: {
        ...DEFAULT_SETTINGS.reader,
        ...(parsed.reader || {}),
      },
    };
    if (upgradedUrl) {
      await AsyncStorage.setItem(KEYS.SETTINGS, JSON.stringify(merged));
    }
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS, serverUrl: autoUrl };
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
  } catch (err) {
    console.warn('Failed to save settings:', err);
  }
}
