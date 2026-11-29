import type { ChatAppearance, ChatThemeId } from '../types/connect';

export interface ChatThemePreset {
  id: ChatThemeId;
  name: string;
  subtitle: string;
  isDark: boolean;
  canvasBg: string;
  canvasBgDark: string;
  headerBg: string;
  headerBorder: string;
  headerText: string;
  headerMuted: string;
  outgoingBg: string;
  outgoingText: string;
  outgoingMeta: string;
  outgoingReplyBg: string;
  outgoingReplyBorder: string;
  incomingBg: string;
  incomingText: string;
  incomingBorder: string;
  incomingMeta: string;
  incomingReplyBg: string;
  composerBg: string;
  composerInputBg: string;
  composerInputText: string;
  sendButtonBg: string;
  sendButtonText: string;
  accentText: string;
  pinnedBg: string;
  pinnedText: string;
  systemPillBg: string;
  systemPillText: string;
  swatchPrimary: string;
  swatchSecondary: string;
  swatchCanvas: string;
}

export const CHAT_THEMES: ChatThemePreset[] = [
  {
    id: 'default',
    name: 'CONNECT Signature',
    subtitle: 'Warm Ivory & Deep Navy',
    isDark: false,
    canvasBg: '#F4F3EF',
    canvasBgDark: '#0E192E',
    headerBg: '',
    headerBorder: '',
    headerText: '',
    headerMuted: '',
    outgoingBg: '#172A43',
    outgoingText: '#FFFFFF',
    outgoingMeta: '#CFE5F7',
    outgoingReplyBg: '#263F65',
    outgoingReplyBorder: '#A8B9D2',
    incomingBg: '#FFFFFF',
    incomingText: '#172033',
    incomingBorder: '#E4E6EA',
    incomingMeta: '#737C8B',
    incomingReplyBg: '#F5F8FB',
    composerBg: '',
    composerInputBg: '',
    composerInputText: '',
    sendButtonBg: '#172A43',
    sendButtonText: '#FFFFFF',
    accentText: '#263F65',
    pinnedBg: '#EAF4FC',
    pinnedText: '#101D35',
    systemPillBg: 'rgba(255, 255, 255, 0.88)',
    systemPillText: '#263F65',
    swatchPrimary: '#172A43',
    swatchSecondary: '#CFE5F7',
    swatchCanvas: '#F4F3EF',
  },
  {
    id: 'powder-blue',
    name: 'Powder Blue',
    subtitle: 'Airy Powder Blue & Navy',
    isDark: false,
    canvasBg: '#EAF4FC',
    canvasBgDark: '#13243E',
    headerBg: '#F0F8FC',
    headerBorder: '#CFE5F7',
    headerText: '#101D35',
    headerMuted: '#263F65',
    outgoingBg: '#172A43',
    outgoingText: '#FFFFFF',
    outgoingMeta: '#CFE5F7',
    outgoingReplyBg: '#263F65',
    outgoingReplyBorder: '#A8B9D2',
    incomingBg: '#FFFFFF',
    incomingText: '#172033',
    incomingBorder: '#CFE5F7',
    incomingMeta: '#5C6B80',
    incomingReplyBg: '#F0F8FC',
    composerBg: '#F0F8FC',
    composerInputBg: '#FFFFFF',
    composerInputText: '#172033',
    sendButtonBg: '#101D35',
    sendButtonText: '#FFFFFF',
    accentText: '#172A43',
    pinnedBg: '#DDF1FA',
    pinnedText: '#101D35',
    systemPillBg: 'rgba(255, 255, 255, 0.88)',
    systemPillText: '#172A43',
    swatchPrimary: '#172A43',
    swatchSecondary: '#CFE5F7',
    swatchCanvas: '#EAF4FC',
  },
  {
    id: 'ice-blue',
    name: 'Ice Blue',
    subtitle: 'Crisp Ice & Slate Blue',
    isDark: false,
    canvasBg: '#F0F8FC',
    canvasBgDark: '#112239',
    headerBg: '#FFFFFF',
    headerBorder: '#DDF1FA',
    headerText: '#101D35',
    headerMuted: '#5C6E85',
    outgoingBg: '#263F65',
    outgoingText: '#FFFFFF',
    outgoingMeta: '#DDF1FA',
    outgoingReplyBg: '#172A43',
    outgoingReplyBorder: '#A8B9D2',
    incomingBg: '#DDF1FA',
    incomingText: '#101D35',
    incomingBorder: '#CFE5F7',
    incomingMeta: '#3D5270',
    incomingReplyBg: '#F0F8FC',
    composerBg: '#FFFFFF',
    composerInputBg: '#F0F8FC',
    composerInputText: '#101D35',
    sendButtonBg: '#263F65',
    sendButtonText: '#FFFFFF',
    accentText: '#263F65',
    pinnedBg: '#DDF1FA',
    pinnedText: '#101D35',
    systemPillBg: 'rgba(221, 241, 250, 0.92)',
    systemPillText: '#101D35',
    swatchPrimary: '#263F65',
    swatchSecondary: '#DDF1FA',
    swatchCanvas: '#F0F8FC',
  },
  {
    id: 'midnight-navy',
    name: 'Midnight Navy',
    subtitle: 'Deep Navy Nocturne',
    isDark: true,
    canvasBg: '#101D35',
    canvasBgDark: '#101D35',
    headerBg: '#172A43',
    headerBorder: '#263F65',
    headerText: '#F5F8FB',
    headerMuted: '#A8B9D2',
    outgoingBg: '#CFE5F7',
    outgoingText: '#101D35',
    outgoingMeta: '#263F65',
    outgoingReplyBg: '#DDF1FA',
    outgoingReplyBorder: '#263F65',
    incomingBg: '#172A43',
    incomingText: '#F5F8FB',
    incomingBorder: '#263F65',
    incomingMeta: '#A8B9D2',
    incomingReplyBg: '#101D35',
    composerBg: '#172A43',
    composerInputBg: '#101D35',
    composerInputText: '#F5F8FB',
    sendButtonBg: '#CFE5F7',
    sendButtonText: '#101D35',
    accentText: '#CFE5F7',
    pinnedBg: '#172A43',
    pinnedText: '#DDF1FA',
    systemPillBg: 'rgba(23, 42, 67, 0.9)',
    systemPillText: '#CFE5F7',
    swatchPrimary: '#CFE5F7',
    swatchSecondary: '#263F65',
    swatchCanvas: '#101D35',
  },
  {
    id: 'minimal-white',
    name: 'Minimal White',
    subtitle: 'Pure Architectural Paper',
    isDark: false,
    canvasBg: '#FFFFFF',
    canvasBgDark: '#161D29',
    headerBg: '#FFFFFF',
    headerBorder: '#E4E6EA',
    headerText: '#172033',
    headerMuted: '#737C8B',
    outgoingBg: '#101D35',
    outgoingText: '#FFFFFF',
    outgoingMeta: '#A8B9D2',
    outgoingReplyBg: '#172A43',
    outgoingReplyBorder: '#A8B9D2',
    incomingBg: '#F5F8FB',
    incomingText: '#172033',
    incomingBorder: '#E4E6EA',
    incomingMeta: '#737C8B',
    incomingReplyBg: '#FFFFFF',
    composerBg: '#FFFFFF',
    composerInputBg: '#F5F8FB',
    composerInputText: '#172033',
    sendButtonBg: '#101D35',
    sendButtonText: '#FFFFFF',
    accentText: '#101D35',
    pinnedBg: '#F5F8FB',
    pinnedText: '#172033',
    systemPillBg: '#F5F8FB',
    systemPillText: '#737C8B',
    swatchPrimary: '#101D35',
    swatchSecondary: '#F5F8FB',
    swatchCanvas: '#FFFFFF',
  },
  {
    id: 'soft-lavender',
    name: 'Soft Lavender',
    subtitle: 'Quiet Periwinkle Dusk',
    isDark: false,
    canvasBg: '#F4F3FA',
    canvasBgDark: '#1D1D33',
    headerBg: '#FAF9FD',
    headerBorder: '#E3E0F2',
    headerText: '#1F1E38',
    headerMuted: '#6A6887',
    outgoingBg: '#3D3B6B',
    outgoingText: '#FFFFFF',
    outgoingMeta: '#DCD9F4',
    outgoingReplyBg: '#2F2D57',
    outgoingReplyBorder: '#A9A5D6',
    incomingBg: '#FFFFFF',
    incomingText: '#1F1E38',
    incomingBorder: '#E3E0F2',
    incomingMeta: '#6A6887',
    incomingReplyBg: '#F4F3FA',
    composerBg: '#FAF9FD',
    composerInputBg: '#FFFFFF',
    composerInputText: '#1F1E38',
    sendButtonBg: '#3D3B6B',
    sendButtonText: '#FFFFFF',
    accentText: '#3D3B6B',
    pinnedBg: '#ECEAF8',
    pinnedText: '#1F1E38',
    systemPillBg: 'rgba(255, 255, 255, 0.9)',
    systemPillText: '#3D3B6B',
    swatchPrimary: '#3D3B6B',
    swatchSecondary: '#E3E0F2',
    swatchCanvas: '#F4F3FA',
  },
  {
    id: 'warm-beige',
    name: 'Warm Beige',
    subtitle: 'Editorial Linen & Espresso',
    isDark: false,
    canvasBg: '#F2ECE1',
    canvasBgDark: '#231F1B',
    headerBg: '#F8F5EE',
    headerBorder: '#E3DACB',
    headerText: '#2A241E',
    headerMuted: '#786D61',
    outgoingBg: '#3E352B',
    outgoingText: '#FFFFFF',
    outgoingMeta: '#E5DDD0',
    outgoingReplyBg: '#2E2720',
    outgoingReplyBorder: '#B9AA98',
    incomingBg: '#FFFFFF',
    incomingText: '#2A241E',
    incomingBorder: '#E3DACB',
    incomingMeta: '#786D61',
    incomingReplyBg: '#F8F5EE',
    composerBg: '#F8F5EE',
    composerInputBg: '#FFFFFF',
    composerInputText: '#2A241E',
    sendButtonBg: '#3E352B',
    sendButtonText: '#FFFFFF',
    accentText: '#3E352B',
    pinnedBg: '#EBE2D4',
    pinnedText: '#2A241E',
    systemPillBg: 'rgba(255, 255, 255, 0.88)',
    systemPillText: '#5C5145',
    swatchPrimary: '#3E352B',
    swatchSecondary: '#E3DACB',
    swatchCanvas: '#F2ECE1',
  },
  {
    id: 'dark-mode',
    name: 'Dark Mode',
    subtitle: 'Obsidian Slate & Ice',
    isDark: true,
    canvasBg: '#0D131F',
    canvasBgDark: '#0D131F',
    headerBg: '#141D2E',
    headerBorder: '#243149',
    headerText: '#F5F8FB',
    headerMuted: '#9AA8BF',
    outgoingBg: '#263F65',
    outgoingText: '#FFFFFF',
    outgoingMeta: '#CFE5F7',
    outgoingReplyBg: '#172A43',
    outgoingReplyBorder: '#A8B9D2',
    incomingBg: '#182235',
    incomingText: '#F5F8FB',
    incomingBorder: '#27354F',
    incomingMeta: '#9AA8BF',
    incomingReplyBg: '#101826',
    composerBg: '#141D2E',
    composerInputBg: '#0D131F',
    composerInputText: '#F5F8FB',
    sendButtonBg: '#CFE5F7',
    sendButtonText: '#101D35',
    accentText: '#CFE5F7',
    pinnedBg: '#182235',
    pinnedText: '#DDF1FA',
    systemPillBg: 'rgba(24, 34, 53, 0.92)',
    systemPillText: '#A8B9D2',
    swatchPrimary: '#263F65',
    swatchSecondary: '#182235',
    swatchCanvas: '#0D131F',
  },
  {
    id: 'mint-green',
    name: 'Mint Green',
    subtitle: 'Botanical Sage & Ivory',
    isDark: false,
    canvasBg: '#EDF5F1',
    canvasBgDark: '#112520',
    headerBg: '#F6FBF8',
    headerBorder: '#D2E6DC',
    headerText: '#152C24',
    headerMuted: '#4C6F63',
    outgoingBg: '#235B48',
    outgoingText: '#FFFFFF',
    outgoingMeta: '#D2EDE3',
    outgoingReplyBg: '#1A4738',
    outgoingReplyBorder: '#8FC2AE',
    incomingBg: '#FFFFFF',
    incomingText: '#152C24',
    incomingBorder: '#D2E6DC',
    incomingMeta: '#4C6F63',
    incomingReplyBg: '#EDF5F1',
    composerBg: '#F6FBF8',
    composerInputBg: '#FFFFFF',
    composerInputText: '#152C24',
    sendButtonBg: '#235B48',
    sendButtonText: '#FFFFFF',
    accentText: '#235B48',
    pinnedBg: '#DCEEE5',
    pinnedText: '#152C24',
    systemPillBg: 'rgba(255, 255, 255, 0.9)',
    systemPillText: '#235B48',
    swatchPrimary: '#235B48',
    swatchSecondary: '#D2E6DC',
    swatchCanvas: '#EDF5F1',
  },
];

export function getChatThemePreset(themeId?: ChatThemeId): ChatThemePreset {
  return CHAT_THEMES.find((t) => t.id === themeId) || CHAT_THEMES[0];
}

export type WallpaperCategory =
  | 'All'
  | 'Minimal abstract'
  | 'Powder blue aesthetics'
  | 'Ice blue gradients'
  | 'Nature'
  | 'Sky and clouds'
  | 'Minimal patterns'
  | 'Dark aesthetics'
  | 'Neutral aesthetics'
  | 'Solid colours';

export const WALLPAPER_CATEGORIES: WallpaperCategory[] = [
  'All',
  'Powder blue aesthetics',
  'Ice blue gradients',
  'Minimal abstract',
  'Nature',
  'Sky and clouds',
  'Minimal patterns',
  'Dark aesthetics',
  'Neutral aesthetics',
  'Solid colours',
];

export interface GalleryWallpaperItem {
  id: string;
  name: string;
  category: Exclude<WallpaperCategory, 'All'>;
  kind: 'image' | 'css';
  imageSrc?: string;
  cssBackground?: string;
  isDark?: boolean;
}

const SVG_GRID_PATTERN = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='36' height='36' viewBox='0 0 36 36'><path d='M36 0H0v36' fill='none' stroke='#263F65' stroke-opacity='0.08' stroke-width='1'/></svg>`
)}")`;

const SVG_DOTS_PATTERN = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='22' height='22' viewBox='0 0 22 22'><circle cx='3' cy='3' r='1.35' fill='#263F65' fill-opacity='0.14'/></svg>`
)}")`;

const SVG_ARC_PATTERN = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64' viewBox='0 0 64 64'><path d='M0 64 A64 64 0 0 1 64 0' fill='none' stroke='#172A43' stroke-opacity='0.09' stroke-width='1.2'/><path d='M16 64 A48 48 0 0 1 64 16' fill='none' stroke='#263F65' stroke-opacity='0.07' stroke-width='1'/></svg>`
)}")`;

export const GALLERY_WALLPAPERS: GalleryWallpaperItem[] = [
  {
    id: 'powder-waves',
    name: 'Powder Silk Waves',
    category: 'Powder blue aesthetics',
    kind: 'image',
    imageSrc: '/src/assets/images/wallpaper_powder_waves_1795946895322.jpg',
  },
  {
    id: 'abstract-navy',
    name: 'Architectural Curves',
    category: 'Minimal abstract',
    kind: 'image',
    imageSrc: '/src/assets/images/wallpaper_abstract_navy_1795946896802.jpg',
  },
  {
    id: 'sky-clouds',
    name: 'Dawn Ice Horizon',
    category: 'Sky and clouds',
    kind: 'image',
    imageSrc: '/src/assets/images/wallpaper_sky_clouds_1795946897056.jpg',
  },
  {
    id: 'misty-nature',
    name: 'Alpine Slate Mist',
    category: 'Nature',
    kind: 'image',
    imageSrc: '/src/assets/images/wallpaper_misty_nature_1795946896205.jpg',
  },
  {
    id: 'dark-slate',
    name: 'Midnight Stone',
    category: 'Dark aesthetics',
    kind: 'image',
    imageSrc: '/src/assets/images/wallpaper_dark_slate_1795946897544.jpg',
    isDark: true,
  },
  {
    id: 'warm-linen',
    name: 'Warm Plaster & Linen',
    category: 'Neutral aesthetics',
    kind: 'image',
    imageSrc: '/src/assets/images/wallpaper_warm_linen_1795946897004.jpg',
  },
  {
    id: 'ice-mist-gradient',
    name: 'Ice Blue Gradient',
    category: 'Ice blue gradients',
    kind: 'css',
    cssBackground:
      'linear-gradient(155deg, #F0F8FC 0%, #DDF1FA 48%, #CFE5F7 100%)',
  },
  {
    id: 'powder-horizon-gradient',
    name: 'Powder Horizon',
    category: 'Ice blue gradients',
    kind: 'css',
    cssBackground:
      'radial-gradient(circle at 18% 20%, #FFFFFF 0%, #EAF4FC 42%, #CFE5F7 100%)',
  },
  {
    id: 'midnight-abyss-gradient',
    name: 'Deep Navy Gradient',
    category: 'Dark aesthetics',
    kind: 'css',
    cssBackground:
      'linear-gradient(160deg, #101D35 0%, #172A43 58%, #263F65 100%)',
    isDark: true,
  },
  {
    id: 'pattern-architect-grid',
    name: 'Architectural Grid',
    category: 'Minimal patterns',
    kind: 'css',
    cssBackground: `${SVG_GRID_PATTERN}, #F5F8FB`,
  },
  {
    id: 'pattern-powder-dots',
    name: 'Powder Pinpoint',
    category: 'Minimal patterns',
    kind: 'css',
    cssBackground: `${SVG_DOTS_PATTERN}, #EAF4FC`,
  },
  {
    id: 'pattern-editorial-arcs',
    name: 'Editorial Arcs',
    category: 'Minimal patterns',
    kind: 'css',
    cssBackground: `${SVG_ARC_PATTERN}, #F4F3EF`,
  },
  {
    id: 'solid-powder-blue',
    name: 'Powder Blue (#CFE5F7)',
    category: 'Solid colours',
    kind: 'css',
    cssBackground: '#CFE5F7',
  },
  {
    id: 'solid-ice-blue',
    name: 'Ice Blue (#DDF1FA)',
    category: 'Solid colours',
    kind: 'css',
    cssBackground: '#DDF1FA',
  },
  {
    id: 'solid-warm-ivory',
    name: 'Warm Ivory (#F4F3EF)',
    category: 'Solid colours',
    kind: 'css',
    cssBackground: '#F4F3EF',
  },
  {
    id: 'solid-midnight-navy',
    name: 'Midnight Navy (#101D35)',
    category: 'Solid colours',
    kind: 'css',
    cssBackground: '#101D35',
    isDark: true,
  },
  {
    id: 'solid-mint-tint',
    name: 'Muted Sage Tint',
    category: 'Solid colours',
    kind: 'css',
    cssBackground: '#E7F2ED',
  },
];

export function getGalleryWallpaper(id?: string): GalleryWallpaperItem | undefined {
  if (!id) return undefined;
  return GALLERY_WALLPAPERS.find((w) => w.id === id);
}

export function normalizeAppearance(a?: ChatAppearance): ChatAppearance {
  return {
    themeId: a?.themeId || 'default',
    wallpaperKind: a?.wallpaperKind || 'none',
    wallpaperValue: a?.wallpaperValue || '',
    wallpaperBrightness: typeof a?.wallpaperBrightness === 'number' ? a.wallpaperBrightness : 1,
    wallpaperPosition: a?.wallpaperPosition || 'center',
    wallpaperOverlay: typeof a?.wallpaperOverlay === 'number' ? a.wallpaperOverlay : 0.16,
    updatedAt: a?.updatedAt || 0,
  };
}
