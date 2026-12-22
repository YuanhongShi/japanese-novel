import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { APP_COLORS, READER_THEMES } from '../constants/theme';
import { FuriganaMode, ReaderSettings, ReaderThemeId, WritingMode } from '../types';

interface Props {
  visible: boolean;
  settings: ReaderSettings;
  furiganaGenerating: boolean;
  onUpdate: (partial: Partial<ReaderSettings>) => void;
  onGenerateFurigana: () => void;
  onClose: () => void;
}

export const ReaderSettingsSheet: React.FC<Props> = ({
  visible,
  settings,
  furiganaGenerating,
  onUpdate,
  onGenerateFurigana,
  onClose,
}) => {
  const themes: ReaderThemeId[] = ['washi', 'light', 'matcha', 'dark'];
  const furiganaModes: { id: FuriganaMode; label: string }[] = [
    { id: 'show', label: '全部显示' },
    { id: 'tap', label: '点击显示' },
    { id: 'hide', label: '隐藏假名' },
  ];
  const rates = [0.6, 0.75, 0.9, 1.0, 1.2];

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />
          <View style={styles.titleRow}>
            <Text style={styles.title}>阅读排版与注音设置</Text>
            <Pressable onPress={onClose}>
              <Ionicons name="close" size={22} color={APP_COLORS.inkSecondary} />
            </Pressable>
          </View>

          {/* Writing mode: Horizontal vs Vertical */}
          <Text style={styles.label}>排版方向</Text>
          <View style={styles.segmentRow}>
            {(
              [
                { id: 'horizontal', label: '横排阅读（横書き）', icon: 'reorder-three-outline' },
                { id: 'vertical', label: '竖排日文（縦書き）', icon: 'library-outline' },
              ] as { id: WritingMode; label: string; icon: any }[]
            ).map((m) => {
              const active = settings.writingMode === m.id;
              return (
                <Pressable
                  key={m.id}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                  onPress={() => onUpdate({ writingMode: m.id })}
                >
                  <Ionicons
                    name={m.icon}
                    size={16}
                    color={active ? '#FFF' : APP_COLORS.inkSecondary}
                  />
                  <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                    {m.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Furigana mode + Auto-annotate button */}
          <Text style={styles.label}>振假名（ふりがな）</Text>
          <View style={styles.segmentRow}>
            {furiganaModes.map((fm) => {
              const active = settings.furiganaMode === fm.id;
              return (
                <Pressable
                  key={fm.id}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                  onPress={() => onUpdate({ furiganaMode: fm.id })}
                >
                  <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                    {fm.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            style={styles.autoFuriganaBtn}
            onPress={onGenerateFurigana}
            disabled={furiganaGenerating}
          >
            {furiganaGenerating ? (
              <ActivityIndicator size="small" color={APP_COLORS.indigo} />
            ) : (
              <Ionicons name="sparkles-outline" size={16} color={APP_COLORS.indigo} />
            )}
            <Text style={styles.autoFuriganaText}>
              {furiganaGenerating
                ? '正在通过 Kuromoji 自动标注汉字假名…'
                : '为本章自动生成振假名（适合无注音 PDF/TXT）'}
            </Text>
          </Pressable>

          {/* Theme */}
          <Text style={styles.label}>纸张主题</Text>
          <View style={styles.themeRow}>
            {themes.map((tid) => {
              const palette = READER_THEMES[tid];
              const active = settings.theme === tid;
              return (
                <Pressable
                  key={tid}
                  style={[
                    styles.themeChip,
                    { backgroundColor: palette.bg, borderColor: active ? APP_COLORS.accent : palette.border },
                    active && { borderWidth: 2 },
                  ]}
                  onPress={() => onUpdate({ theme: tid })}
                >
                  <Text style={[styles.themeChipText, { color: palette.text }]}>
                    {palette.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Font size */}
          <View style={styles.inlineControl}>
            <Text style={styles.labelInline}>字号大小 ({settings.fontSize}px)</Text>
            <View style={styles.stepper}>
              <Pressable
                style={styles.stepBtn}
                onPress={() => onUpdate({ fontSize: Math.max(14, settings.fontSize - 1) })}
              >
                <Text style={styles.stepBtnText}>A-</Text>
              </Pressable>
              <Pressable
                style={styles.stepBtn}
                onPress={() => onUpdate({ fontSize: Math.min(30, settings.fontSize + 1) })}
              >
                <Text style={styles.stepBtnText}>A+</Text>
              </Pressable>
            </View>
          </View>

          {/* TTS Speed */}
          <Text style={styles.label}>朗读语速 ({settings.ttsRate}x)</Text>
          <View style={styles.segmentRow}>
            {rates.map((r) => {
              const active = Math.abs(settings.ttsRate - r) < 0.01;
              return (
                <Pressable
                  key={r}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                  onPress={() => onUpdate({ ttsRate: r })}
                >
                  <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                    {r}x
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 16, 12, 0.38)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: APP_COLORS.bg,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 32,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: APP_COLORS.border,
    alignSelf: 'center',
    marginBottom: 12,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: APP_COLORS.ink,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: APP_COLORS.inkSecondary,
    marginTop: 12,
    marginBottom: 7,
  },
  labelInline: {
    fontSize: 13,
    fontWeight: '700',
    color: APP_COLORS.inkSecondary,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: APP_COLORS.surface,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
  },
  segmentBtnActive: {
    backgroundColor: APP_COLORS.ink,
    borderColor: APP_COLORS.ink,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '600',
    color: APP_COLORS.inkSecondary,
  },
  segmentTextActive: {
    color: '#FFF',
  },
  autoFuriganaBtn: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: APP_COLORS.indigoSoft,
    paddingVertical: 10,
    borderRadius: 10,
  },
  autoFuriganaText: {
    fontSize: 12,
    fontWeight: '700',
    color: APP_COLORS.indigo,
  },
  themeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  themeChip: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
  },
  themeChipText: {
    fontSize: 13,
    fontWeight: '700',
  },
  inlineControl: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
  },
  stepper: {
    flexDirection: 'row',
    gap: 8,
  },
  stepBtn: {
    backgroundColor: APP_COLORS.surface,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    paddingHorizontal: 18,
    paddingVertical: 7,
    borderRadius: 8,
  },
  stepBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: APP_COLORS.ink,
  },
});
