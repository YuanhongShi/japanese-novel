import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { APP_COLORS } from '../constants/theme';
import { useApp } from '../context/AppContext';
import { LLMProvider } from '../types';
import { lookupWithLLM } from '../services/api';

const PROVIDER_DEFAULTS: Record<
  LLMProvider,
  { label: string; model: string; hint: string }
> = {
  none: {
    label: '仅免费模式',
    model: '',
    hint: '无需 API Key，默认使用 Jisho 词典 + Google 翻译 + 系统日语朗读',
  },
  gemini: {
    label: 'Google Gemini',
    model: 'gemini-2.5-flash',
    hint: '推荐：响应快、日语文学理解极强，可在 Google AI Studio 获取免费额度 API Key',
  },
  openai: {
    label: 'OpenAI',
    model: 'gpt-4o-mini',
    hint: '支持 gpt-4o-mini / gpt-4o 等模型',
  },
  deepseek: {
    label: 'DeepSeek',
    model: 'deepseek-chat',
    hint: '高性价比中文讲解，支持 deepseek-chat',
  },
  custom: {
    label: '自定义 / Ollama',
    model: 'qwen2.5:7b',
    hint: '兼容任何 OpenAI 格式接口（如本地 Ollama: http://localhost:11434/v1）',
  },
};

export const SettingsScreen: React.FC = () => {
  const { settings, serverOnline, updateSettings, refreshServerStatus } = useApp();
  const [showKey, setShowKey] = useState(false);
  const [testingLLM, setTestingLLM] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [checkingServer, setCheckingServer] = useState(false);

  const selectProvider = (provider: LLMProvider) => {
    setTestResult(null);
    updateSettings({
      llmProvider: provider,
      llmModel: PROVIDER_DEFAULTS[provider].model,
    });
  };

  const handleTestLLM = async () => {
    setTestingLLM(true);
    setTestResult(null);
    try {
      const res = await lookupWithLLM(
        settings,
        '吾輩は猫である',
        '吾輩は猫である。名前はまだ無い。'
      );
      setTestResult({
        ok: true,
        msg: `连接成功！AI 释义示例：「${res.meaning || res.contextExplanation.slice(0, 60)}」`,
      });
    } catch (err: any) {
      setTestResult({
        ok: false,
        msg: err?.message || '连接失败，请检查 API Key 和模型名称',
      });
    } finally {
      setTestingLLM(false);
    }
  };

  const handleCheckServer = async () => {
    setCheckingServer(true);
    await refreshServerStatus();
    setCheckingServer(false);
  };

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.pageTitle}>设置与 AI 配置</Text>
        <Text style={styles.pageSub}>
          所有 API Key 仅保存在你的本地设备中，绝不上传第三方服务器
        </Text>

        {/* Section 1: AI LLM Provider */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Ionicons name="sparkles" size={18} color={APP_COLORS.accent} />
            <Text style={styles.cardTitle}>AI 大模型精讲配置（可选）</Text>
          </View>

          <View style={styles.providerGrid}>
            {(Object.keys(PROVIDER_DEFAULTS) as LLMProvider[]).map((pid) => {
              const active = settings.llmProvider === pid;
              return (
                <Pressable
                  key={pid}
                  style={[styles.providerChip, active && styles.providerChipActive]}
                  onPress={() => selectProvider(pid)}
                >
                  <Text
                    style={[
                      styles.providerChipText,
                      active && styles.providerChipTextActive,
                    ]}
                  >
                    {PROVIDER_DEFAULTS[pid].label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.hintText}>
            {PROVIDER_DEFAULTS[settings.llmProvider].hint}
          </Text>

          {settings.llmProvider !== 'none' ? (
            <View style={{ gap: 12, marginTop: 12 }}>
              <View>
                <Text style={styles.fieldLabel}>模型名称 (Model)</Text>
                <TextInput
                  style={styles.input}
                  value={settings.llmModel}
                  onChangeText={(v) => updateSettings({ llmModel: v })}
                  placeholder={PROVIDER_DEFAULTS[settings.llmProvider].model}
                  placeholderTextColor={APP_COLORS.inkTertiary}
                  autoCapitalize="none"
                />
              </View>

              {settings.llmProvider === 'custom' ? (
                <View>
                  <Text style={styles.fieldLabel}>API Base URL</Text>
                  <TextInput
                    style={styles.input}
                    value={settings.llmBaseUrl}
                    onChangeText={(v) => updateSettings({ llmBaseUrl: v })}
                    placeholder="http://localhost:11434/v1"
                    placeholderTextColor={APP_COLORS.inkTertiary}
                    autoCapitalize="none"
                  />
                </View>
              ) : null}

              <View>
                <Text style={styles.fieldLabel}>
                  API Key {settings.llmProvider === 'custom' ? '（本地 Ollama 可留空）' : ''}
                </Text>
                <View style={styles.secretRow}>
                  <TextInput
                    style={[styles.input, { flex: 1, marginBottom: 0 }]}
                    value={settings.llmApiKey}
                    onChangeText={(v) => updateSettings({ llmApiKey: v })}
                    placeholder="粘贴你的 API Key…"
                    placeholderTextColor={APP_COLORS.inkTertiary}
                    secureTextEntry={!showKey}
                    autoCapitalize="none"
                  />
                  <Pressable
                    style={styles.eyeBtn}
                    onPress={() => setShowKey((s) => !s)}
                  >
                    <Ionicons
                      name={showKey ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={APP_COLORS.inkSecondary}
                    />
                  </Pressable>
                </View>
              </View>

              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.switchTitle}>查词时自动调用 AI 精讲</Text>
                  <Text style={styles.switchSub}>
                    关闭后仅在点击「AI 精讲」按钮时触发，更省 Token
                  </Text>
                </View>
                <Switch
                  value={settings.autoRunLLM}
                  onValueChange={(v) => updateSettings({ autoRunLLM: v })}
                  trackColor={{ false: APP_COLORS.border, true: APP_COLORS.accent }}
                />
              </View>

              <Pressable
                style={styles.testBtn}
                onPress={handleTestLLM}
                disabled={testingLLM}
              >
                {testingLLM ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <Ionicons name="checkmark-circle-outline" size={17} color="#FFF" />
                )}
                <Text style={styles.testBtnText}>
                  {testingLLM ? '正在测试大模型连接…' : '测试大模型连接'}
                </Text>
              </Pressable>

              {testResult ? (
                <View
                  style={[
                    styles.resultBox,
                    {
                      backgroundColor: testResult.ok
                        ? APP_COLORS.matchaSoft
                        : APP_COLORS.accentSoft,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.resultText,
                      { color: testResult.ok ? APP_COLORS.matcha : APP_COLORS.accent },
                    ]}
                  >
                    {testResult.msg}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* Section 2: Optional Companion Parsing Server */}
        <View style={styles.card}>
          <View style={styles.cardHeaderBetween}>
            <View style={styles.cardHeader}>
              <Ionicons name="server-outline" size={18} color={APP_COLORS.indigo} />
              <Text style={styles.cardTitle}>高级：外部解析服务（可选）</Text>
            </View>
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor: serverOnline
                    ? APP_COLORS.matchaSoft
                    : APP_COLORS.indigoSoft,
                },
              ]}
            >
              <Text
                style={[
                  styles.statusBadgeText,
                  { color: serverOnline ? APP_COLORS.matcha : APP_COLORS.indigo },
                ]}
              >
                {serverOnline ? '已连接' : '手机直连中'}
              </Text>
            </View>
          </View>

          <Text style={styles.hintText}>
            手机端已默认开启直连模式：查词、DeepSeek / AI 精讲、青空文庫、カクヨム、EPUB/TXT 导入与语音听书均可脱离电脑独立使用，无需配置此项。仅在需要导入复杂 PDF 或网页版跨域代理时才需要填写服务地址。
          </Text>

          <View style={[styles.secretRow, { marginTop: 10 }]}>
            <TextInput
              style={[styles.input, { flex: 1, marginBottom: 0 }]}
              value={settings.serverUrl}
              onChangeText={(v) => updateSettings({ serverUrl: v })}
              placeholder="http://localhost:3001"
              placeholderTextColor={APP_COLORS.inkTertiary}
              autoCapitalize="none"
            />
            <Pressable
              style={styles.checkBtn}
              onPress={handleCheckServer}
              disabled={checkingServer}
            >
              {checkingServer ? (
                <ActivityIndicator size="small" color="#FFF" />
              ) : (
                <Text style={styles.checkBtnText}>检测</Text>
              )}
            </Pressable>
          </View>
        </View>

        {/* Section 3: Explanation Language */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Ionicons name="language-outline" size={18} color={APP_COLORS.ink} />
            <Text style={styles.cardTitle}>翻译与解释语言</Text>
          </View>
          <View style={styles.langRow}>
            {(
              [
                { id: 'zh-CN', label: '简体中文解释' },
                { id: 'en', label: 'English Explanations' },
              ] as const
            ).map((lang) => {
              const active = settings.targetLang === lang.id;
              return (
                <Pressable
                  key={lang.id}
                  style={[styles.providerChip, active && styles.providerChipActive, { flex: 1 }]}
                  onPress={() => updateSettings({ targetLang: lang.id })}
                >
                  <Text
                    style={[
                      styles.providerChipText,
                      active && styles.providerChipTextActive,
                    ]}
                  >
                    {lang.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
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
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center',
    gap: 14,
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: APP_COLORS.ink,
  },
  pageSub: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
    marginBottom: 4,
  },
  card: {
    backgroundColor: APP_COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 10,
  },
  cardHeaderBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: APP_COLORS.ink,
  },
  providerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  providerChip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: APP_COLORS.bg,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    alignItems: 'center',
  },
  providerChipActive: {
    backgroundColor: APP_COLORS.ink,
    borderColor: APP_COLORS.ink,
  },
  providerChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: APP_COLORS.inkSecondary,
  },
  providerChipTextActive: {
    color: '#FFF',
  },
  hintText: {
    fontSize: 12,
    color: APP_COLORS.inkSecondary,
    lineHeight: 18,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: APP_COLORS.inkSecondary,
    marginBottom: 5,
  },
  input: {
    backgroundColor: APP_COLORS.bg,
    borderWidth: 1,
    borderColor: APP_COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: APP_COLORS.ink,
  },
  secretRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  eyeBtn: {
    padding: 10,
    backgroundColor: APP_COLORS.surfaceMuted,
    borderRadius: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  switchTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: APP_COLORS.ink,
  },
  switchSub: {
    fontSize: 11,
    color: APP_COLORS.inkSecondary,
    marginTop: 2,
  },
  testBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: APP_COLORS.accent,
    paddingVertical: 11,
    borderRadius: 11,
  },
  testBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  resultBox: {
    padding: 10,
    borderRadius: 10,
  },
  resultText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 18,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    marginBottom: 10,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  checkBtn: {
    backgroundColor: APP_COLORS.indigo,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
  },
  checkBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  langRow: {
    flexDirection: 'row',
    gap: 10,
  },
});
