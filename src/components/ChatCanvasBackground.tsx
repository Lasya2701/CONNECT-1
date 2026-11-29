import React, { useEffect, useState } from 'react';
import { getAuthToken } from '../lib/api';
import { getChatThemePreset, getGalleryWallpaper, normalizeAppearance } from '../lib/chatThemes';
import type { ChatAppearance, WallpaperPosition } from '../types/connect';

const OBJECT_POSITION_CLASS: Record<WallpaperPosition, string> = {
  center: 'object-center',
  top: 'object-top',
  bottom: 'object-bottom',
  left: 'object-left',
  right: 'object-right',
};

interface ChatCanvasBackgroundProps {
  appearance?: ChatAppearance;
  globalDarkMode?: boolean;
  previewObjectUrl?: string | null;
}

export const ChatCanvasBackground: React.FC<ChatCanvasBackgroundProps> = ({
  appearance,
  globalDarkMode = false,
  previewObjectUrl = null,
}) => {
  const norm = normalizeAppearance(appearance);
  const theme = getChatThemePreset(norm.themeId);
  const galleryItem = norm.wallpaperKind === 'gallery' ? getGalleryWallpaper(norm.wallpaperValue) : undefined;

  const [fallbackBlobUrl, setFallbackBlobUrl] = useState<string | null>(null);

  const customRawSrc =
    norm.wallpaperKind === 'custom'
      ? previewObjectUrl || norm.wallpaperValue
      : '';

  useEffect(() => {
    setFallbackBlobUrl(null);
  }, [customRawSrc]);

  const handleCustomImgError = async () => {
    if (!customRawSrc.startsWith('/api/media/') || fallbackBlobUrl) return;
    const token = getAuthToken();
    if (!token) return;
    try {
      const res = await fetch(customRawSrc, {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      setFallbackBlobUrl(objUrl);
    } catch {
      // ignore fallback error
    }
  };

  useEffect(() => {
    return () => {
      if (fallbackBlobUrl) URL.revokeObjectURL(fallbackBlobUrl);
    };
  }, [fallbackBlobUrl]);

  const baseColor =
    norm.themeId === 'default' && globalDarkMode ? theme.canvasBgDark : theme.canvasBg;

  const isDarkScrim =
    theme.isDark ||
    (norm.themeId === 'default' && globalDarkMode) ||
    Boolean(galleryItem?.isDark);

  const posClass = OBJECT_POSITION_CLASS[norm.wallpaperPosition] || 'object-center';
  const scrimColor = isDarkScrim
    ? `rgba(16, 29, 53, ${norm.wallpaperOverlay})`
    : `rgba(244, 243, 239, ${norm.wallpaperOverlay})`;

  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none overflow-hidden transition-colors duration-200"
      style={{ backgroundColor: baseColor }}
    >
      {norm.wallpaperKind === 'gallery' && galleryItem?.kind === 'image' && galleryItem.imageSrc && (
        <img
          src={galleryItem.imageSrc}
          alt=""
          className={`w-full h-full object-cover ${posClass} transition-all duration-200`}
          style={{ filter: `brightness(${norm.wallpaperBrightness})` }}
        />
      )}

      {norm.wallpaperKind === 'gallery' && galleryItem?.kind === 'css' && galleryItem.cssBackground && (
        <div
          className="w-full h-full transition-all duration-200"
          style={{
            background: galleryItem.cssBackground,
            filter: `brightness(${norm.wallpaperBrightness})`,
          }}
        />
      )}

      {norm.wallpaperKind === 'custom' && (fallbackBlobUrl || customRawSrc) && (
        <img
          src={fallbackBlobUrl || customRawSrc}
          alt=""
          onError={handleCustomImgError}
          className={`w-full h-full object-cover ${posClass} transition-all duration-200`}
          style={{ filter: `brightness(${norm.wallpaperBrightness})` }}
        />
      )}

      {norm.wallpaperKind !== 'none' && norm.wallpaperOverlay > 0 && (
        <div
          className="absolute inset-0 transition-colors duration-200"
          style={{ backgroundColor: scrimColor }}
        />
      )}
    </div>
  );
};
