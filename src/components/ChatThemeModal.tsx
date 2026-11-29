import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  Image as ImageIcon,
  Palette,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest, uploadFile } from '../lib/api';
import {
  CHAT_THEMES,
  GALLERY_WALLPAPERS,
  getChatThemePreset,
  normalizeAppearance,
  WALLPAPER_CATEGORIES,
  type WallpaperCategory,
} from '../lib/chatThemes';
import type { ChatAppearance, ConversationSummary, WallpaperPosition } from '../types/connect';
import { Avatar } from './Avatar';
import { ChatCanvasBackground } from './ChatCanvasBackground';

interface ChatThemeModalProps {
  conversation: ConversationSummary;
  globalDarkMode: boolean;
  onSaved: (appearance: ChatAppearance) => void;
  onClose: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

type ModalTab = 'themes' | 'gallery' | 'upload';

const POSITION_OPTIONS: Array<{ value: WallpaperPosition; label: string }> = [
  { value: 'center', label: 'Center' },
  { value: 'top', label: 'Top' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
];

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BYTES = 10 * 1024 * 1024;

export const ChatThemeModal: React.FC<ChatThemeModalProps> = ({
  conversation,
  globalDarkMode,
  onSaved,
  onClose,
  onToast,
}) => {
  const initialAppearance = useMemo(
    () => normalizeAppearance(conversation.appearance),
    [conversation.appearance]
  );

  const [tab, setTab] = useState<ModalTab>(
    initialAppearance.wallpaperKind === 'custom'
      ? 'upload'
      : initialAppearance.wallpaperKind === 'gallery'
      ? 'gallery'
      : 'themes'
  );
  const [category, setCategory] = useState<WallpaperCategory>('All');
  const [staged, setStaged] = useState<ChatAppearance>(initialAppearance);

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    };
  }, [previewObjectUrl]);

  const activeTheme = useMemo(() => getChatThemePreset(staged.themeId), [staged.themeId]);

  const filteredGallery = useMemo(() => {
    if (category === 'All') return GALLERY_WALLPAPERS;
    return GALLERY_WALLPAPERS.filter((w) => w.category === category);
  }, [category]);

  const handleSelectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_MIME.has(file.type)) {
      onToast('Please select a JPG, PNG, or WEBP image.', 'error');
      return;
    }
    if (file.size > MAX_BYTES) {
      onToast('Wallpaper file must be 10 MB or smaller.', 'error');
      return;
    }

    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    const url = URL.createObjectURL(file);
    setPendingFile(file);
    setPreviewObjectUrl(url);
    setStaged((prev) => ({
      ...prev,
      wallpaperKind: 'custom',
      wallpaperValue: prev.wallpaperValue,
    }));
  };

  const handleRemoveCustomWallpaper = () => {
    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    setPreviewObjectUrl(null);
    setPendingFile(null);
    setStaged((prev) => ({
      ...prev,
      wallpaperKind: 'none',
      wallpaperValue: '',
      wallpaperBrightness: 1,
      wallpaperOverlay: 0.16,
      wallpaperPosition: 'center',
    }));
  };

  const handleApply = async () => {
    setSaving(true);
    try {
      let finalKind = staged.wallpaperKind;
      let finalValue = staged.wallpaperValue;

      if (finalKind === 'custom' && pendingFile) {
        const uploaded = await uploadFile(pendingFile, 'wallpaper', conversation.id);
        finalValue = uploaded.url;
      }

      if (finalKind === 'custom' && !finalValue) {
        finalKind = 'none';
      }

      const res = await apiRequest<{ appearance: ChatAppearance }>(
        `/api/conversations/${conversation.id}/appearance`,
        {
          method: 'PATCH',
          body: {
            themeId: staged.themeId,
            wallpaperKind: finalKind,
            wallpaperValue: finalValue,
            wallpaperBrightness: staged.wallpaperBrightness,
            wallpaperPosition: staged.wallpaperPosition,
            wallpaperOverlay: staged.wallpaperOverlay,
          },
        }
      );

      onSaved(res.appearance);
      onToast(`Updated chat appearance for ${conversation.name}`);
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save chat theme.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    setSaving(true);
    try {
      const res = await apiRequest<{ appearance: ChatAppearance }>(
        `/api/conversations/${conversation.id}/appearance`,
        { method: 'DELETE' }
      );
      onSaved(res.appearance);
      onToast('Chat reset to default theme and wallpaper');
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to reset chat appearance.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const showImageAdjustments =
    staged.wallpaperKind === 'custom' ||
    (staged.wallpaperKind === 'gallery' &&
      GALLERY_WALLPAPERS.find((w) => w.id === staged.wallpaperValue)?.kind === 'image');

  return (
    <div
      className="fixed inset-0 z-50 bg-[#101D35]/60 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Chat Theme and Wallpaper"
    >
      <div className="w-full max-w-5xl h-full sm:h-auto sm:max-h-[90vh] bg-white dark:bg-[#172A43] sm:rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E4E6EA] dark:border-[#263F65] flex items-center justify-between gap-3 shrink-0 bg-[#F5F8FB] dark:bg-[#101D35]">
          <div className="min-w-0">
            <h2 className="font-display font-bold text-base text-[#172033] dark:text-[#F5F8FB] truncate">
              Chat Theme & Wallpaper
            </h2>
            <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2] truncate">
              Personalizing your view of <span className="font-semibold text-[#172033] dark:text-white">{conversation.name}</span> · Private to you
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#737C8B] dark:text-[#A8B9D2] hover:bg-[#EAF4FC] dark:hover:bg-[#263F65] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Live Realistic Preview Pane */}
          <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-[#E4E6EA] dark:border-[#263F65] p-4 sm:p-5 bg-[#F4F3EF] dark:bg-[#101D35] flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#737C8B] dark:text-[#A8B9D2]">
                Live Preview
              </span>
              <span className="text-[11px] font-medium text-[#263F65] dark:text-[#CFE5F7]">
                {activeTheme.name}
              </span>
            </div>

            <div className="relative rounded-2xl overflow-hidden border border-[#E4E6EA] dark:border-[#263F65] shadow-sm flex flex-col h-72 sm:h-80 lg:flex-1">
              <ChatCanvasBackground
                appearance={staged}
                globalDarkMode={globalDarkMode}
                previewObjectUrl={previewObjectUrl}
              />

              {/* Mini Header */}
              <div
                className="relative z-10 px-3.5 py-2.5 border-b flex items-center gap-2.5 backdrop-blur-md"
                style={{
                  backgroundColor:
                    activeTheme.headerBg ||
                    (globalDarkMode ? 'rgba(16, 29, 53, 0.92)' : 'rgba(255, 255, 255, 0.92)'),
                  borderColor:
                    activeTheme.headerBorder || (globalDarkMode ? '#263F65' : '#E4E6EA'),
                  color: activeTheme.headerText || (globalDarkMode ? '#F5F8FB' : '#172033'),
                }}
              >
                <Avatar
                  name={conversation.name}
                  src={conversation.avatarUrl}
                  size="xs"
                  isGroup={conversation.type === 'group'}
                />
                <div className="min-w-0">
                  <div className="text-xs font-display font-bold truncate">
                    {conversation.name}
                  </div>
                  <div
                    className="text-[10px]"
                    style={{
                      color: activeTheme.headerMuted || (globalDarkMode ? '#A8B9D2' : '#737C8B'),
                    }}
                  >
                    Private connection
                  </div>
                </div>
              </div>

              {/* Mini Bubbles */}
              <div className="relative z-10 flex-1 p-3.5 flex flex-col justify-end gap-2.5 overflow-hidden">
                <div className="flex justify-center">
                  <span
                    className="px-2.5 py-0.5 rounded-md text-[10px] font-medium"
                    style={{
                      backgroundColor: activeTheme.systemPillBg,
                      color: activeTheme.systemPillText,
                    }}
                  >
                    Today
                  </span>
                </div>

                {/* Incoming bubble */}
                <div className="flex justify-start">
                  <div
                    className="max-w-[80%] rounded-2xl rounded-bl-sm px-3 py-2 text-xs border shadow-xs"
                    style={{
                      backgroundColor: activeTheme.incomingBg,
                      color: activeTheme.incomingText,
                      borderColor: activeTheme.incomingBorder,
                    }}
                  >
                    <p className="leading-relaxed">
                      Have you seen the updated architectural notes for Friday?
                    </p>
                    <div
                      className="text-[9px] font-mono tabular-nums mt-1 text-right"
                      style={{ color: activeTheme.incomingMeta }}
                    >
                      10:24 AM
                    </div>
                  </div>
                </div>

                {/* Outgoing bubble */}
                <div className="flex justify-end">
                  <div
                    className="max-w-[80%] rounded-2xl rounded-br-sm px-3 py-2 text-xs shadow-xs"
                    style={{
                      backgroundColor: activeTheme.outgoingBg,
                      color: activeTheme.outgoingText,
                    }}
                  >
                    <p className="leading-relaxed">
                      Yes! Just reviewed them — looks crisp and ready to share.
                    </p>
                    <div
                      className="text-[9px] font-mono tabular-nums mt-1 flex items-center justify-end gap-1"
                      style={{ color: activeTheme.outgoingMeta }}
                    >
                      <span>10:25 AM</span>
                      <CheckCheck className="w-3 h-3" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Mini Composer */}
              <div
                className="relative z-10 px-3 py-2 border-t flex items-center gap-2"
                style={{
                  backgroundColor:
                    activeTheme.composerBg || (globalDarkMode ? '#101D35' : '#FFFFFF'),
                  borderColor:
                    activeTheme.headerBorder || (globalDarkMode ? '#263F65' : '#E4E6EA'),
                }}
              >
                <div
                  className="flex-1 h-7 rounded-lg px-2.5 flex items-center text-[11px] opacity-75"
                  style={{
                    backgroundColor:
                      activeTheme.composerInputBg || (globalDarkMode ? '#172A43' : '#F5F8FB'),
                    color:
                      activeTheme.composerInputText || (globalDarkMode ? '#A8B9D2' : '#737C8B'),
                  }}
                >
                  Write a message...
                </div>
                <div
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[10px] font-bold"
                  style={{
                    backgroundColor: activeTheme.sendButtonBg,
                    color: activeTheme.sendButtonText,
                  }}
                >
                  <Check className="w-3.5 h-3.5" />
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2 text-[11px] text-[#737C8B] dark:text-[#A8B9D2]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#37866A] shrink-0 mt-0.5" />
              <span>
                Only visible on your device for this conversation. Your other chats and {conversation.name} keep their own settings.
              </span>
            </div>
          </div>

          {/* Right Selection & Controls Pane */}
          <div className="lg:col-span-7 flex flex-col min-h-0 overflow-hidden bg-white dark:bg-[#172A43]">
            {/* Tab Switcher */}
            <div className="px-5 pt-4 pb-3 border-b border-[#E4E6EA] dark:border-[#263F65] flex flex-wrap gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setTab('themes')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  tab === 'themes'
                    ? 'bg-[#101D35] text-white dark:bg-[#CFE5F7] dark:text-[#101D35]'
                    : 'bg-[#F5F8FB] dark:bg-[#101D35] text-[#737C8B] dark:text-[#A8B9D2] hover:text-[#172033] dark:hover:text-white'
                }`}
              >
                <Palette className="w-3.5 h-3.5" /> Chat Themes
              </button>
              <button
                type="button"
                onClick={() => setTab('gallery')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  tab === 'gallery'
                    ? 'bg-[#101D35] text-white dark:bg-[#CFE5F7] dark:text-[#101D35]'
                    : 'bg-[#F5F8FB] dark:bg-[#101D35] text-[#737C8B] dark:text-[#A8B9D2] hover:text-[#172033] dark:hover:text-white'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" /> Wallpaper Gallery
              </button>
              <button
                type="button"
                onClick={() => setTab('upload')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  tab === 'upload'
                    ? 'bg-[#101D35] text-white dark:bg-[#CFE5F7] dark:text-[#101D35]'
                    : 'bg-[#F5F8FB] dark:bg-[#101D35] text-[#737C8B] dark:text-[#A8B9D2] hover:text-[#172033] dark:hover:text-white'
                }`}
              >
                <Upload className="w-3.5 h-3.5" /> Upload from Gallery
              </button>
            </div>

            {/* Scrollable Tab Content */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {tab === 'themes' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {CHAT_THEMES.map((t) => {
                    const selected = staged.themeId === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setStaged((prev) => ({ ...prev, themeId: t.id }))}
                        className={`p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                          selected
                            ? 'border-[#101D35] dark:border-[#CFE5F7] bg-[#EAF4FC] dark:bg-[#263F65]'
                            : 'border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] hover:border-[#A8B9D2]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-11 h-11 rounded-lg border border-[#E4E6EA] dark:border-[#263F65] p-1.5 flex flex-col justify-between shrink-0"
                            style={{ backgroundColor: t.swatchCanvas }}
                          >
                            <div
                              className="w-6 h-2 rounded-sm self-start"
                              style={{ backgroundColor: t.swatchSecondary }}
                            />
                            <div
                              className="w-7 h-2.5 rounded-sm self-end"
                              style={{ backgroundColor: t.swatchPrimary }}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-display font-bold text-[#172033] dark:text-[#F5F8FB] truncate">
                              {t.name}
                            </div>
                            <div className="text-[11px] text-[#737C8B] dark:text-[#A8B9D2] truncate">
                              {t.subtitle}
                            </div>
                          </div>
                        </div>
                        {selected && (
                          <div className="w-5 h-5 rounded-full bg-[#101D35] dark:bg-[#CFE5F7] text-white dark:text-[#101D35] flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3" />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {tab === 'gallery' && (
                <div className="space-y-4">
                  {/* Category Chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {WALLPAPER_CATEGORIES.map((cat) => {
                      const active = category === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setCategory(cat)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#DDF1FA] border-[#A8B9D2] text-[#101D35] dark:bg-[#263F65] dark:border-[#CFE5F7] dark:text-[#CFE5F7]'
                              : 'bg-white dark:bg-[#101D35] border-[#E4E6EA] dark:border-[#263F65] text-[#737C8B] dark:text-[#A8B9D2] hover:text-[#172033] dark:hover:text-white'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>

                  {/* Gallery Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setStaged((prev) => ({
                          ...prev,
                          wallpaperKind: 'none',
                          wallpaperValue: '',
                        }))
                      }
                      className={`h-28 rounded-xl border p-3 flex flex-col items-center justify-center gap-1.5 text-center transition-colors ${
                        staged.wallpaperKind === 'none'
                          ? 'border-[#101D35] dark:border-[#CFE5F7] bg-[#EAF4FC] dark:bg-[#263F65]'
                          : 'border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35]'
                      }`}
                    >
                      <span className="text-xs font-display font-bold text-[#172033] dark:text-white">
                        No Wallpaper
                      </span>
                      <span className="text-[11px] text-[#737C8B] dark:text-[#A8B9D2]">
                        Solid theme surface
                      </span>
                    </button>

                    {filteredGallery.map((w) => {
                      const active =
                        staged.wallpaperKind === 'gallery' && staged.wallpaperValue === w.id;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() =>
                            setStaged((prev) => ({
                              ...prev,
                              wallpaperKind: 'gallery',
                              wallpaperValue: w.id,
                            }))
                          }
                          className={`group relative h-28 rounded-xl border overflow-hidden text-left transition-all ${
                            active
                              ? 'border-[#101D35] dark:border-[#CFE5F7] ring-2 ring-[#101D35]/20 dark:ring-[#CFE5F7]/30'
                              : 'border-[#E4E6EA] dark:border-[#263F65] hover:border-[#A8B9D2]'
                          }`}
                        >
                          {w.kind === 'image' && w.imageSrc ? (
                            <img
                              src={w.imageSrc}
                              alt={w.name}
                              className="absolute inset-0 w-full h-full object-cover"
                            />
                          ) : (
                            <div
                              className="absolute inset-0 w-full h-full"
                              style={{ background: w.cssBackground }}
                            />
                          )}
                          <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-[#101D35]/80 via-[#101D35]/40 to-transparent">
                            <div className="text-[11px] font-semibold text-white truncate">
                              {w.name}
                            </div>
                          </div>
                          {active && (
                            <div className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#101D35] text-white flex items-center justify-center shadow-sm">
                              <Check className="w-3 h-3" />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {tab === 'upload' && (
                <div className="space-y-4">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    onChange={handleSelectFile}
                    className="hidden"
                  />

                  <div className="rounded-xl border border-dashed border-[#A8B9D2] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] p-5 text-center space-y-3">
                    <div className="w-11 h-11 rounded-xl bg-[#DDF1FA] dark:bg-[#263F65] text-[#101D35] dark:text-[#CFE5F7] flex items-center justify-center mx-auto">
                      <Upload className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <div className="text-sm font-display font-bold text-[#172033] dark:text-[#F5F8FB]">
                        Upload from your device gallery
                      </div>
                      <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2]">
                        JPG, JPEG, PNG, or WEBP up to 10 MB. Stored privately for your view only.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="h-9 px-4 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] text-white dark:text-[#101D35] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        {staged.wallpaperKind === 'custom' ? 'Choose different photo' : 'Choose photo'}
                      </button>

                      {staged.wallpaperKind === 'custom' && (
                        <button
                          type="button"
                          onClick={handleRemoveCustomWallpaper}
                          className="h-9 px-3.5 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] text-[#C45D61] hover:bg-[#F5F8FB] dark:hover:bg-[#172A43] text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove Custom Wallpaper
                        </button>
                      )}
                    </div>
                    {pendingFile && (
                      <div className="text-[11px] font-medium text-[#37866A]">
                        Selected: {pendingFile.name} — previewed live on the left
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Readability & Positioning Controls (when a photo or gallery image wallpaper is active) */}
              {showImageAdjustments && (
                <div className="rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] p-4 space-y-4">
                  <div className="flex items-center gap-2 text-xs font-display font-bold text-[#172033] dark:text-[#F5F8FB]">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#263F65] dark:text-[#CFE5F7]" />
                    <span>Wallpaper Positioning & Readability</span>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold text-[#737C8B] dark:text-[#A8B9D2]">
                      Crop Alignment (Cover)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {POSITION_OPTIONS.map((pos) => (
                        <button
                          key={pos.value}
                          type="button"
                          onClick={() =>
                            setStaged((prev) => ({ ...prev, wallpaperPosition: pos.value }))
                          }
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                            staged.wallpaperPosition === pos.value
                              ? 'bg-[#101D35] border-[#101D35] text-white dark:bg-[#CFE5F7] dark:border-[#CFE5F7] dark:text-[#101D35]'
                              : 'bg-white dark:bg-[#172A43] border-[#E4E6EA] dark:border-[#263F65] text-[#737C8B] dark:text-[#A8B9D2]'
                          }`}
                        >
                          {pos.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#737C8B] dark:text-[#A8B9D2]">
                          Brightness
                        </span>
                        <span className="font-mono tabular-nums text-[#172033] dark:text-white">
                          {Math.round(staged.wallpaperBrightness * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.4}
                        max={1.3}
                        step={0.05}
                        value={staged.wallpaperBrightness}
                        onChange={(e) =>
                          setStaged((prev) => ({
                            ...prev,
                            wallpaperBrightness: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-[#172A43] dark:accent-[#CFE5F7]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#737C8B] dark:text-[#A8B9D2]">
                          Readability Scrim
                        </span>
                        <span className="font-mono tabular-nums text-[#172033] dark:text-white">
                          {Math.round(staged.wallpaperOverlay * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={0.65}
                        step={0.05}
                        value={staged.wallpaperOverlay}
                        onChange={(e) =>
                          setStaged((prev) => ({
                            ...prev,
                            wallpaperOverlay: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-[#172A43] dark:accent-[#CFE5F7]"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={handleResetDefault}
            className="h-9 px-3.5 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] text-xs font-semibold text-[#737C8B] dark:text-[#A8B9D2] hover:text-[#172033] dark:hover:text-white inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset to Default
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="h-9 px-4 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] text-xs font-semibold text-[#172033] dark:text-[#F5F8FB] hover:bg-[#EAF4FC] dark:hover:bg-[#263F65]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleApply}
              className="h-9 px-5 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] text-white dark:text-[#101D35] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              {saving ? 'Applying...' : 'Apply Wallpaper'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
