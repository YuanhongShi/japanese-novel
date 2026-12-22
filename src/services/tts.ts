import * as Speech from 'expo-speech';
import { Platform } from 'react-native';

let activeQueueToken = 0;

export function stopSpeaking(): void {
  activeQueueToken += 1;
  try {
    Speech.stop();
  } catch {
    // Ignore stop errors
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
}

/**
 * Pronounces Japanese text using native iOS/Android TTS or Web Speech API.
 */
export function speakJapanese(
  text: string,
  rate = 0.9,
  callbacks?: { onDone?: () => void; onError?: () => void }
): void {
  const clean = text.trim();
  if (!clean) {
    callbacks?.onDone?.();
    return;
  }

  // Stop any previous speech cleanly
  try {
    Speech.stop();
  } catch {
    // ignore
  }

  Speech.speak(clean, {
    language: 'ja-JP',
    rate: Math.min(Math.max(rate, 0.5), 1.6),
    pitch: 1.0,
    onDone: () => callbacks?.onDone?.(),
    onStopped: () => {},
    onError: () => callbacks?.onError?.(),
  });
}

/**
 * Plays a sequence of sentences continuously for Audiobook mode, notifying the UI
 * of the active sentence index so the reader highlights and scrolls along.
 */
export function speakSentenceQueue(params: {
  sentences: { index: number; plain: string }[];
  startIndex: number;
  rate: number;
  onSentenceStart: (sentenceIndex: number) => void;
  onFinish: () => void;
}): void {
  stopSpeaking();
  const token = ++activeQueueToken;
  const { sentences, startIndex, rate, onSentenceStart, onFinish } = params;

  const playAt = (pos: number) => {
    if (token !== activeQueueToken) return;
    if (pos >= sentences.length) {
      onFinish();
      return;
    }

    const item = sentences[pos];
    if (!item || !item.plain.trim()) {
      playAt(pos + 1);
      return;
    }

    onSentenceStart(item.index);
    Speech.speak(item.plain, {
      language: 'ja-JP',
      rate: Math.min(Math.max(rate, 0.5), 1.6),
      pitch: 1.0,
      onDone: () => {
        if (token === activeQueueToken) {
          playAt(pos + 1);
        }
      },
      onError: () => {
        if (token === activeQueueToken) {
          onFinish();
        }
      },
    });
  };

  const startPos = Math.max(
    0,
    sentences.findIndex((s) => s.index >= startIndex)
  );
  playAt(startPos === -1 ? 0 : startPos);
}
