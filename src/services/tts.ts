import * as Speech from 'expo-speech';
import { Platform } from 'react-native';

let activeSpeechToken = 0;
let cachedJaVoiceId: string | null | undefined = undefined;

async function getBestJapaneseVoice(): Promise<string | undefined> {
  if (Platform.OS === 'web') return undefined;
  if (cachedJaVoiceId !== undefined) {
    return cachedJaVoiceId || undefined;
  }
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    const jaVoices = voices.filter((v) =>
      (v.language || '').toLowerCase().startsWith('ja')
    );
    // Prefer Enhanced quality Japanese voices (e.g. Kyoko / Hattori / O-ren Enhanced on iOS)
    const preferred =
      jaVoices.find((v) => v.quality === Speech.VoiceQuality.Enhanced) ||
      jaVoices.find((v) => /kyoko|o-ren|hattori|siri/i.test(v.name || '')) ||
      jaVoices[0];
    cachedJaVoiceId = preferred?.identifier || null;
    return cachedJaVoiceId || undefined;
  } catch {
    cachedJaVoiceId = null;
    return undefined;
  }
}

async function stopNativeSpeechSafely(): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    return;
  }

  try {
    const speaking = await Speech.isSpeakingAsync();
    if (speaking) {
      await Speech.stop();
      // Give iOS AVSpeechSynthesizer a brief tick to finish cancelling before next utterance
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
  } catch {
    try {
      await Speech.stop();
    } catch {
      // Ignore
    }
  }
}

export function stopSpeaking(): void {
  activeSpeechToken += 1;
  void stopNativeSpeechSafely();
}

/**
 * Pronounces Japanese text using native iOS/Android TTS or Web Speech API.
 * Properly awaits stopping previous speech on iOS so AVSpeechSynthesizer never drops the new utterance.
 */
export function speakJapanese(
  text: string,
  rate = 0.9,
  callbacks?: { onStart?: () => void; onDone?: () => void; onError?: () => void }
): void {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) {
    callbacks?.onDone?.();
    return;
  }

  const token = ++activeSpeechToken;

  void (async () => {
    await stopNativeSpeechSafely();
    if (token !== activeSpeechToken) return;

    const voice = await getBestJapaneseVoice();
    if (token !== activeSpeechToken) return;

    const safeRate = Math.min(Math.max(rate, 0.5), 1.5);

    Speech.speak(clean, {
      language: 'ja-JP',
      voice,
      rate: safeRate,
      pitch: 1.0,
      volume: 1.0,
      useApplicationAudioSession: false,
      onStart: () => {
        if (token === activeSpeechToken) callbacks?.onStart?.();
      },
      onDone: () => {
        if (token === activeSpeechToken) callbacks?.onDone?.();
      },
      onStopped: () => {},
      onError: () => {
        if (token === activeSpeechToken) callbacks?.onError?.();
      },
    });
  })();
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
  const token = ++activeSpeechToken;
  const { sentences, startIndex, rate, onSentenceStart, onFinish } = params;

  void (async () => {
    await stopNativeSpeechSafely();
    if (token !== activeSpeechToken) return;

    const voice = await getBestJapaneseVoice();
    if (token !== activeSpeechToken) return;

    const safeRate = Math.min(Math.max(rate, 0.5), 1.5);

    const playAt = (pos: number) => {
      if (token !== activeSpeechToken) return;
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
      Speech.speak(item.plain.trim(), {
        language: 'ja-JP',
        voice,
        rate: safeRate,
        pitch: 1.0,
        volume: 1.0,
        useApplicationAudioSession: false,
        onDone: () => {
          if (token === activeSpeechToken) {
            playAt(pos + 1);
          }
        },
        onError: () => {
          if (token === activeSpeechToken) {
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
  })();
}
