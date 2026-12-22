import { ReaderThemeId } from '../types';

export const APP_COLORS = {
  bg: '#FAF6F0',          // 和紙 Washi paper
  surface: '#FFFFFF',
  surfaceMuted: '#F3ECE2',
  ink: '#221E1B',         // 墨 Sumi ink
  inkSecondary: '#665D54',
  inkTertiary: '#9A8F83',
  border: '#E7DDD0',
  accent: '#B83B2A',      // 朱色 Shu-iro vermilion seal
  accentSoft: '#F9EAE7',
  indigo: '#2D4A6A',      // 藍色 Ai-iro
  indigoSoft: '#EBF1F7',
  matcha: '#3C6E52',      // 抹茶グリーン
  matchaSoft: '#E9F3EC',
  gold: '#B68938',
  goldSoft: '#FBF4E4',
  danger: '#C0392B',
};

export interface ReaderThemePalette {
  id: ReaderThemeId;
  name: string;
  bg: string;
  panelBg: string;
  text: string;
  ruby: string;
  muted: string;
  border: string;
  accent: string;
  highlightBg: string;
  highlightBorder: string;
  speakingBg: string;
}

export const READER_THEMES: Record<ReaderThemeId, ReaderThemePalette> = {
  washi: {
    id: 'washi',
    name: '和紙',
    bg: '#FAF5EC',
    panelBg: '#F4EDE1',
    text: '#26211C',
    ruby: '#7B6E60',
    muted: '#8A7E70',
    border: '#E5DAC8',
    accent: '#B83B2A',
    highlightBg: 'rgba(184, 59, 42, 0.22)',
    highlightBorder: 'rgba(184, 59, 42, 0.62)',
    speakingBg: 'rgba(184, 59, 42, 0.11)',
  },
  light: {
    id: 'light',
    name: '純白',
    bg: '#FFFFFF',
    panelBg: '#F7F7F7',
    text: '#1C1C1E',
    ruby: '#6E6E73',
    muted: '#8E8E93',
    border: '#E5E5EA',
    accent: '#B83B2A',
    highlightBg: 'rgba(184, 59, 42, 0.20)',
    highlightBorder: 'rgba(184, 59, 42, 0.58)',
    speakingBg: 'rgba(184, 59, 42, 0.10)',
  },
  matcha: {
    id: 'matcha',
    name: '若草',
    bg: '#EDF3EA',
    panelBg: '#E2ECE0',
    text: '#1E2D24',
    ruby: '#566D5E',
    muted: '#6C8073',
    border: '#CFDDC9',
    accent: '#B83B2A',
    highlightBg: 'rgba(184, 59, 42, 0.20)',
    highlightBorder: 'rgba(184, 59, 42, 0.58)',
    speakingBg: 'rgba(47, 111, 78, 0.12)',
  },
  dark: {
    id: 'dark',
    name: '墨夜',
    bg: '#181715',
    panelBg: '#23211E',
    text: '#E6DFD5',
    ruby: '#A19688',
    muted: '#857B6E',
    border: '#34302B',
    accent: '#E06B58',
    highlightBg: 'rgba(224, 107, 88, 0.30)',
    highlightBorder: 'rgba(224, 107, 88, 0.72)',
    speakingBg: 'rgba(224, 107, 88, 0.18)',
  },
};

export const COVER_PALETTE = [
  '#8B3A3A',
  '#2D4A6A',
  '#355E3B',
  '#5D4E37',
  '#4A3B5C',
  '#B85042',
  '#3B6978',
  '#6D4C41',
];
