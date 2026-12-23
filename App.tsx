import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppProvider, useApp } from './src/context/AppContext';
import { APP_COLORS } from './src/constants/theme';
import { MainTab } from './src/types';
import { BookshelfScreen } from './src/screens/BookshelfScreen';
import { DiscoverScreen } from './src/screens/DiscoverScreen';
import { VocabScreen } from './src/screens/VocabScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { ReaderScreen } from './src/screens/ReaderScreen';
import { isCardDue } from './src/utils/srs';

const TABS: { id: MainTab; label: string; icon: any; activeIcon: any }[] = [
  { id: 'bookshelf', label: '书架', icon: 'book-outline', activeIcon: 'book' },
  { id: 'discover', label: '发现', icon: 'compass-outline', activeIcon: 'compass' },
  { id: 'vocab', label: '生词复习', icon: 'school-outline', activeIcon: 'school' },
  { id: 'settings', label: '设置', icon: 'settings-outline', activeIcon: 'settings' },
];

const AppShell: React.FC = () => {
  const { ready, activeBook, closeBook, vocab } = useApp();
  const [tab, setTab] = useState<MainTab>('bookshelf');
  const [vocabSection, setVocabSection] = useState<'vocab' | 'notes'>('vocab');

  const dueCount = useMemo(() => vocab.filter((c) => isCardDue(c)).length, [vocab]);

  if (!ready) {
    return (
      <View style={styles.splash}>
        <ActivityIndicator size="large" color={APP_COLORS.accent} />
        <Text style={styles.splashText}>言読 KotoYomi 正在准备书架…</Text>
      </View>
    );
  }

  // Full-screen Reader View when a book is open
  if (activeBook) {
    return (
      <ReaderScreen
        book={activeBook}
        onBack={closeBook}
        onNavigateSettings={() => {
          closeBook();
          setTab('settings');
        }}
      />
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      <View style={styles.content}>
        {tab === 'bookshelf' && <BookshelfScreen onSwitchTab={setTab} />}
        {tab === 'discover' && <DiscoverScreen />}
        {tab === 'vocab' && (
          <VocabScreen
            section={vocabSection}
            onChangeSection={setVocabSection}
          />
        )}
        {tab === 'settings' && <SettingsScreen />}
      </View>

      {/* Bottom Tab Bar */}
      <View style={styles.tabBar}>
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <Pressable
              key={t.id}
              style={styles.tabItem}
              onPress={() => setTab(t.id)}
            >
              <View style={{ position: 'relative' }}>
                <Ionicons
                  name={active ? t.activeIcon : t.icon}
                  size={22}
                  color={active ? APP_COLORS.accent : APP_COLORS.inkTertiary}
                />
                {t.id === 'vocab' && dueCount > 0 ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>
                      {dueCount > 99 ? '99+' : dueCount}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
};

export default function App() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: APP_COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  splashText: {
    fontSize: 14,
    color: APP_COLORS.inkSecondary,
    fontWeight: '600',
  },
  container: {
    flex: 1,
    backgroundColor: APP_COLORS.bg,
  },
  content: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: APP_COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: APP_COLORS.border,
    paddingVertical: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: APP_COLORS.inkTertiary,
  },
  tabLabelActive: {
    color: APP_COLORS.accent,
    fontWeight: '700',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -12,
    backgroundColor: APP_COLORS.accent,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFF',
    fontSize: 9,
    fontWeight: '800',
  },
});
