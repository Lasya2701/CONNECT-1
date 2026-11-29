import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  BellOff,
  Check,
  CheckCheck,
  Copy,
  CornerUpLeft,
  Download,
  Edit3,
  FileText,
  Forward,
  Info,
  MessageSquare,
  Mic,
  MoreVertical,
  Palette,
  Paperclip,
  Phone,
  Pin,
  Search,
  Send,
  ShieldAlert,
  Smile,
  Square,
  Star,
  Trash2,
  UserMinus,
  Video,
  X,
} from 'lucide-react';
import { apiRequest, uploadFile } from '../lib/api';
import { getChatThemePreset, normalizeAppearance } from '../lib/chatThemes';
import {
  formatBytes,
  formatDuration,
  formatLastSeen,
  formatMessageTime,
  formatShortTime,
} from '../lib/format';
import type {
  ChatAppearance,
  ChatMessage,
  ConversationSummary,
  DiscoverUser,
  UserProfile,
} from '../types/connect';
import { Avatar } from './Avatar';
import { ChatCanvasBackground } from './ChatCanvasBackground';
import { ChatThemeModal } from './ChatThemeModal';

const EMOJI_PALETTE = [
  '😀', '😂', '🥹', '😍', '🤩', '🙌', '👏', '🔥', '✨', '❤️',
  '👍', '🙏', '🎉', '💯', '🤝', '👀', '🤔', '😎', '🥳', '🚀',
  '💡', '📌', '✅', '☕',
];

interface ChatWorkspaceProps {
  currentUser: UserProfile;
  conversations: ConversationSummary[];
  activeConversationId: string | null;
  onSelectConversation: (id: string | null) => void;
  messages: ChatMessage[];
  typingUsers: Record<string, boolean>;
  onRefreshConversations: () => void;
  onRefreshMessages: (conversationId: string) => void;
  onAppearanceUpdated: (conversationId: string, appearance: ChatAppearance) => void;
  onStartCall: (
    peer: { id: string; username: string; displayName: string; avatarUrl: string },
    callType: 'audio' | 'video'
  ) => void;
  sendWs: (payload: Record<string, unknown>) => void;
  connections: DiscoverUser[];
  globalDarkMode: boolean;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  onNavigateDiscover: () => void;
}

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  currentUser,
  conversations,
  activeConversationId,
  onSelectConversation,
  messages,
  typingUsers,
  onRefreshConversations,
  onRefreshMessages,
  onAppearanceUpdated,
  onStartCall,
  sendWs,
  connections,
  globalDarkMode,
  onToast,
  onNavigateDiscover,
}) => {
  const [chatFilter, setChatFilter] = useState<'active' | 'archived'>('active');
  const [chatSearch, setChatSearch] = useState('');
  const [msgSearch, setMsgSearch] = useState('');
  const [showMsgSearch, setShowMsgSearch] = useState(false);
  const [showInfoDrawer, setShowInfoDrawer] = useState(false);
  const [showThemeModal, setShowThemeModal] = useState(false);
  const [showStarredOnly, setShowStarredOnly] = useState(false);

  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<ChatMessage | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const [uploading, setUploading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [addMemberId, setAddMemberId] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || null,
    [conversations, activeConversationId]
  );

  const activeAppearance = useMemo(
    () => normalizeAppearance(activeConversation?.appearance),
    [activeConversation?.appearance]
  );

  const activeTheme = useMemo(
    () => getChatThemePreset(activeAppearance.themeId),
    [activeAppearance.themeId]
  );

  const filteredConversations = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    return conversations.filter((c) => {
      if (chatFilter === 'archived' && !c.isArchived) return false;
      if (chatFilter === 'active' && c.isArchived) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.lastMessagePreview.toLowerCase().includes(q) ||
        (c.peer?.username || '').toLowerCase().includes(q)
      );
    });
  }, [conversations, chatFilter, chatSearch]);

  const pinnedMessages = useMemo(
    () => messages.filter((m) => m.isPinned && !m.deletedForEveryone),
    [messages]
  );

  const visibleMessages = useMemo(() => {
    let list = messages;
    if (showStarredOnly) {
      list = list.filter((m) => m.isStarred);
    }
    if (msgSearch.trim()) {
      const q = msgSearch.trim().toLowerCase();
      list = list.filter(
        (m) =>
          m.content.toLowerCase().includes(q) || m.mediaName.toLowerCase().includes(q)
      );
    }
    return list;
  }, [messages, showStarredOnly, msgSearch]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeConversationId]);

  useEffect(() => {
    setShowMsgSearch(false);
    setMsgSearch('');
    setShowStarredOnly(false);
    setReplyTo(null);
    setEditingMsg(null);
    setOpenMenuId(null);
    setShowThemeModal(false);
  }, [activeConversationId]);

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (!activeConversationId) return;
    sendWs({ type: 'typing', conversationId: activeConversationId, isTyping: val.length > 0 });
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      sendWs({ type: 'typing', conversationId: activeConversationId, isTyping: false });
    }, 1800);
  };

  const handleSendText = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeConversationId) return;
    const text = draft.trim();
    if (!text) return;

    try {
      if (editingMsg) {
        await apiRequest(`/api/messages/${editingMsg.id}`, {
          method: 'PATCH',
          body: { content: text },
        });
        setEditingMsg(null);
      } else {
        await apiRequest(`/api/conversations/${activeConversationId}/messages`, {
          method: 'POST',
          body: {
            type: 'text',
            content: text,
            replyToId: replyTo?.id || null,
          },
        });
        setReplyTo(null);
      }
      setDraft('');
      setShowEmojiPicker(false);
      sendWs({ type: 'typing', conversationId: activeConversationId, isTyping: false });
      onRefreshMessages(activeConversationId);
      onRefreshConversations();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to send message.', 'error');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeConversationId) return;

    setUploading(true);
    try {
      const uploaded = await uploadFile(file, 'chat', activeConversationId);
      const msgType = uploaded.mime.startsWith('image/')
        ? 'image'
        : uploaded.mime.startsWith('video/')
        ? 'video'
        : uploaded.mime.startsWith('audio/')
        ? 'audio'
        : 'document';

      await apiRequest(`/api/conversations/${activeConversationId}/messages`, {
        method: 'POST',
        body: {
          type: msgType,
          content: draft.trim(),
          mediaUrl: uploaded.url,
          mediaName: uploaded.name,
          mediaMime: uploaded.mime,
          mediaSize: uploaded.size,
          replyToId: replyTo?.id || null,
        },
      });
      setDraft('');
      setReplyTo(null);
      onRefreshMessages(activeConversationId);
      onRefreshConversations();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'File upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const startVoiceRecording = async () => {
    if (!activeConversationId) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/ogg';
      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;
      recordChunksRef.current = [];
      setRecordSeconds(0);
      setRecording(true);

      const startedAt = Date.now();
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
        const duration = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        const blob = new Blob(recordChunksRef.current, { type: mimeType });
        if (blob.size < 200) return;

        setUploading(true);
        try {
          const ext = mimeType.includes('ogg') ? 'ogg' : 'webm';
          const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: mimeType });
          const uploaded = await uploadFile(file, 'chat', activeConversationId);
          await apiRequest(`/api/conversations/${activeConversationId}/messages`, {
            method: 'POST',
            body: {
              type: 'audio',
              mediaUrl: uploaded.url,
              mediaName: uploaded.name,
              mediaMime: uploaded.mime,
              mediaSize: uploaded.size,
              mediaDuration: duration,
              replyToId: replyTo?.id || null,
            },
          });
          setReplyTo(null);
          onRefreshMessages(activeConversationId);
          onRefreshConversations();
        } catch (err) {
          onToast(err instanceof Error ? err.message : 'Failed to send voice note.', 'error');
        } finally {
          setUploading(false);
        }
      };

      recorder.start();
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      onToast('Microphone access is required for voice messages.', 'error');
    }
  };

  const stopVoiceRecording = () => {
    setRecording(false);
    mediaRecorderRef.current?.stop();
  };

  const cancelVoiceRecording = () => {
    setRecording(false);
    if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.onstop = () => {
        mediaRecorderRef.current?.stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorderRef.current.stop();
    }
  };

  const handleTogglePin = async (msg: ChatMessage) => {
    setOpenMenuId(null);
    await apiRequest(`/api/messages/${msg.id}/pin`, { method: 'POST' });
    if (activeConversationId) onRefreshMessages(activeConversationId);
  };

  const handleToggleStar = async (msg: ChatMessage) => {
    setOpenMenuId(null);
    await apiRequest(`/api/messages/${msg.id}/star`, { method: 'POST' });
    if (activeConversationId) onRefreshMessages(activeConversationId);
  };

  const handleDeleteMessage = async (msg: ChatMessage, scope: 'self' | 'everyone') => {
    setOpenMenuId(null);
    try {
      await apiRequest(`/api/messages/${msg.id}?scope=${scope}`, { method: 'DELETE' });
      if (activeConversationId) onRefreshMessages(activeConversationId);
      onRefreshConversations();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to delete message.', 'error');
    }
  };

  const handleCopyMessage = (msg: ChatMessage) => {
    setOpenMenuId(null);
    navigator.clipboard.writeText(msg.content || msg.mediaName || '').catch(() => {});
    onToast('Message copied');
  };

  const handleForwardTo = async (targetConversationId: string) => {
    if (!forwardingMsg) return;
    try {
      await apiRequest(`/api/messages/${forwardingMsg.id}/forward`, {
        method: 'POST',
        body: { targetConversationId },
      });
      setForwardingMsg(null);
      onRefreshConversations();
      onToast('Message forwarded');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Forwarding failed.', 'error');
    }
  };

  const handleToggleConversationSetting = async (field: 'isMuted' | 'isArchived') => {
    if (!activeConversation) return;
    const nextVal = !activeConversation[field];
    await apiRequest(`/api/conversations/${activeConversation.id}/settings`, {
      method: 'PATCH',
      body: { [field]: nextVal },
    });
    onRefreshConversations();
    onToast(
      field === 'isMuted'
        ? nextVal
          ? 'Conversation muted'
          : 'Notifications unmuted'
        : nextVal
        ? 'Chat archived'
        : 'Chat unarchived'
    );
  };

  const handleClearHistory = async () => {
    if (!activeConversation) return;
    await apiRequest(`/api/conversations/${activeConversation.id}/clear`, { method: 'POST' });
    onRefreshMessages(activeConversation.id);
    onRefreshConversations();
    setShowInfoDrawer(false);
    onToast('Chat history cleared for you');
  };

  const handleBlockPeer = async () => {
    if (!activeConversation?.peer) return;
    await apiRequest(`/api/blocks/${activeConversation.peer.id}`, { method: 'POST' });
    setShowInfoDrawer(false);
    onSelectConversation(null);
    onRefreshConversations();
    onToast(`Blocked ${activeConversation.peer.displayName}`);
  };

  const handleRemoveConnection = async () => {
    if (!activeConversation?.peer) return;
    await apiRequest(`/api/connections/${activeConversation.peer.id}`, { method: 'DELETE' });
    setShowInfoDrawer(false);
    onSelectConversation(null);
    onRefreshConversations();
    onToast('Connection removed. Messaging closed.');
  };

  const handleAddGroupMember = async () => {
    if (!activeConversation || !addMemberId) return;
    try {
      await apiRequest(`/api/groups/${activeConversation.id}/members`, {
        method: 'POST',
        body: { userId: addMemberId },
      });
      setAddMemberId('');
      onRefreshConversations();
      onRefreshMessages(activeConversation.id);
      onToast('Member added to group');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to add member.', 'error');
    }
  };

  const handleRemoveGroupMember = async (uid: string) => {
    if (!activeConversation) return;
    try {
      await apiRequest(`/api/groups/${activeConversation.id}/members/${uid}`, { method: 'DELETE' });
      onRefreshConversations();
      onToast('Member removed');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to remove member.', 'error');
    }
  };

  const handleLeaveGroup = async () => {
    if (!activeConversation) return;
    await apiRequest(`/api/groups/${activeConversation.id}/leave`, { method: 'POST' });
    setShowInfoDrawer(false);
    onSelectConversation(null);
    onRefreshConversations();
    onToast('Left group');
  };

  const isMyGroupAdmin = useMemo(() => {
    if (!activeConversation || activeConversation.type !== 'group') return false;
    return activeConversation.participants.some((p) => p.id === currentUser.id && p.role === 'admin');
  }, [activeConversation, currentUser.id]);

  const activeTyping = useMemo(() => {
    if (!activeConversation) return false;
    return Object.entries(typingUsers).some(([uid, isT]) => isT && uid !== currentUser.id);
  }, [typingUsers, activeConversation, currentUser.id]);

  const useCustomHeaderPalette = activeAppearance.themeId !== 'default';

  return (
    <div className="h-full flex overflow-hidden bg-[#F4F3EF] dark:bg-[#101D35]">
      {/* Conversation List Column */}
      <aside
        className={`${
          activeConversationId ? 'hidden md:flex' : 'flex'
        } w-full md:w-80 lg:w-96 flex-col border-r border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] shrink-0`}
      >
        <div className="p-4 space-y-3 border-b border-[#E4E6EA] dark:border-[#263F65]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#172033] dark:text-[#F5F8FB]">
              Chats
            </h2>
            <div className="flex items-center gap-1 p-0.5 rounded-xl bg-[#F5F8FB] dark:bg-[#101D35] border border-[#E4E6EA] dark:border-[#263F65]">
              <button
                type="button"
                onClick={() => setChatFilter('active')}
                className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  chatFilter === 'active'
                    ? 'bg-[#DDF1FA] text-[#101D35] dark:bg-[#263F65] dark:text-[#CFE5F7]'
                    : 'text-[#737C8B] dark:text-[#A8B9D2]'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setChatFilter('archived')}
                className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  chatFilter === 'archived'
                    ? 'bg-[#DDF1FA] text-[#101D35] dark:bg-[#263F65] dark:text-[#CFE5F7]'
                    : 'text-[#737C8B] dark:text-[#A8B9D2]'
                }`}
              >
                Archived
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#737C8B] dark:text-[#A8B9D2] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={chatSearch}
              onChange={(e) => setChatSearch(e.target.value)}
              placeholder="Search conversations"
              className="w-full h-10 pl-10 pr-3.5 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] text-sm text-[#172033] dark:text-[#F5F8FB] placeholder:text-[#737C8B] dark:placeholder:text-[#A8B9D2] focus:outline-none focus:border-[#263F65] dark:focus:border-[#CFE5F7]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#E4E6EA]/70 dark:divide-[#263F65]/60">
          {filteredConversations.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#EAF4FC] dark:bg-[#101D35] flex items-center justify-center mx-auto text-[#263F65] dark:text-[#CFE5F7]">
                <MessageSquare className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-display font-bold text-[#172033] dark:text-[#F5F8FB]">
                  {chatFilter === 'archived' ? 'No archived chats' : 'No conversations yet'}
                </p>
                <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2]">
                  {chatFilter === 'archived'
                    ? 'Muted or archived conversations appear here.'
                    : 'Connect with people in Discover to start messaging privately.'}
                </p>
              </div>
              {chatFilter === 'active' && (
                <button
                  type="button"
                  onClick={onNavigateDiscover}
                  className="px-4 py-2 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] text-white dark:text-[#101D35] text-xs font-semibold transition-colors"
                >
                  Open Discover
                </button>
              )}
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const selected = conv.id === activeConversationId;
              const customized =
                conv.appearance &&
                (conv.appearance.themeId !== 'default' || conv.appearance.wallpaperKind !== 'none');
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => onSelectConversation(conv.id)}
                  className={`w-full px-4 py-3.5 flex items-center gap-3 text-left transition-colors ${
                    selected
                      ? 'bg-[#EAF4FC] dark:bg-[#263F65]/70'
                      : 'hover:bg-[#F5F8FB] dark:hover:bg-[#101D35]/50'
                  }`}
                >
                  <Avatar
                    name={conv.name}
                    src={conv.avatarUrl}
                    isOnline={conv.type === 'direct' ? conv.peer?.isOnline : null}
                    isGroup={conv.type === 'group'}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-semibold text-sm text-[#172033] dark:text-[#F5F8FB] truncate">
                        {conv.name}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-[#737C8B] dark:text-[#A8B9D2] shrink-0">
                        {formatShortTime(conv.lastMessageAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2] truncate">
                        {conv.lastMessagePreview || 'No messages yet'}
                      </p>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {customized && (
                          <Palette
                            className="w-3 h-3 text-[#263F65] dark:text-[#CFE5F7]"
                            aria-label="Custom chat theme"
                          />
                        )}
                        {conv.isMuted && (
                          <BellOff className="w-3.5 h-3.5 text-[#737C8B] dark:text-[#A8B9D2]" />
                        )}
                        {conv.unreadCount > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#101D35] dark:bg-[#CFE5F7] text-white dark:text-[#101D35] text-[11px] font-mono tabular-nums font-semibold flex items-center justify-center">
                            {conv.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Active Conversation Thread */}
      <section
        className={`${
          activeConversationId ? 'flex' : 'hidden md:flex'
        } flex-1 flex-col min-w-0 bg-[#F4F3EF] dark:bg-[#101D35] relative overflow-hidden`}
      >
        {!activeConversation ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-[#EAF4FC] dark:bg-[#172A43] border border-[#CFE5F7] dark:border-[#263F65] flex items-center justify-center text-[#101D35] dark:text-[#CFE5F7]">
              <MessageSquare className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-display text-xl font-bold text-[#172033] dark:text-[#F5F8FB]">
                Select a connection to chat
              </h3>
              <p className="text-sm text-[#737C8B] dark:text-[#A8B9D2] max-w-sm">
                Every conversation on CONNECT is strictly reserved for mutually accepted connections, with customizable private themes and wallpapers.
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Theme & Wallpaper Background Layer (only inside thread + composer container) */}
            <ChatCanvasBackground
              appearance={activeAppearance}
              globalDarkMode={globalDarkMode}
            />

            {/* Conversation Header */}
            <header
              className={`relative z-10 h-16 px-4 border-b flex items-center justify-between gap-3 shrink-0 backdrop-blur-md ${
                useCustomHeaderPalette
                  ? ''
                  : 'border-[#E4E6EA] dark:border-[#263F65] bg-white/95 dark:bg-[#172A43]/95 text-[#172033] dark:text-[#F5F8FB]'
              }`}
              style={
                useCustomHeaderPalette
                  ? {
                      backgroundColor: activeTheme.headerBg,
                      borderColor: activeTheme.headerBorder,
                      color: activeTheme.headerText,
                    }
                  : undefined
              }
            >
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => onSelectConversation(null)}
                  className="md:hidden p-2 -ml-2 rounded-lg opacity-80 hover:opacity-100"
                  aria-label="Back to chats"
                >
                  <CornerUpLeft className="w-5 h-5" />
                </button>
                <Avatar
                  name={activeConversation.name}
                  src={activeConversation.avatarUrl}
                  size="sm"
                  isOnline={
                    activeConversation.type === 'direct' ? activeConversation.peer?.isOnline : null
                  }
                  isGroup={activeConversation.type === 'group'}
                />
                <div className="min-w-0">
                  <div className="font-display font-semibold text-sm truncate">
                    {activeConversation.name}
                  </div>
                  <div
                    className="text-xs truncate"
                    style={
                      useCustomHeaderPalette ? { color: activeTheme.headerMuted } : undefined
                    }
                  >
                    {activeTyping ? (
                      <span
                        className="font-semibold"
                        style={{ color: activeTheme.accentText }}
                      >
                        typing...
                      </span>
                    ) : activeConversation.type === 'direct' && activeConversation.peer ? (
                      <span className={!useCustomHeaderPalette ? 'text-[#737C8B] dark:text-[#A8B9D2]' : ''}>
                        {formatLastSeen(
                          activeConversation.peer.lastSeen,
                          activeConversation.peer.isOnline
                        )}
                      </span>
                    ) : (
                      <span className={!useCustomHeaderPalette ? 'text-[#737C8B] dark:text-[#A8B9D2]' : ''}>
                        {activeConversation.participants.length} members
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowThemeModal(true)}
                  title="Chat Theme & Wallpaper"
                  aria-label="Chat Theme & Wallpaper"
                  className={`h-9 px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold transition-colors ${
                    useCustomHeaderPalette
                      ? 'hover:bg-black/10 dark:hover:bg-white/10'
                      : 'bg-[#F0F8FC] dark:bg-[#101D35] text-[#172A43] dark:text-[#CFE5F7] border border-[#DDF1FA] dark:border-[#263F65] hover:bg-[#DDF1FA] dark:hover:bg-[#263F65]'
                  }`}
                >
                  <Palette className="w-4 h-4" />
                  <span className="hidden sm:inline">Theme</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowMsgSearch(!showMsgSearch)}
                  aria-label="Search messages"
                  className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
                    showMsgSearch
                      ? 'bg-[#DDF1FA] dark:bg-[#263F65] text-[#101D35] dark:text-[#CFE5F7]'
                      : 'opacity-80 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10'
                  }`}
                >
                  <Search className="w-4 h-4" />
                </button>

                {activeConversation.type === 'direct' && activeConversation.peer && (
                  <>
                    <button
                      type="button"
                      onClick={() => onStartCall(activeConversation.peer!, 'audio')}
                      aria-label="Start audio call"
                      className="w-9 h-9 rounded-xl flex items-center justify-center opacity-80 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartCall(activeConversation.peer!, 'video')}
                      aria-label="Start video call"
                      className="w-9 h-9 rounded-xl flex items-center justify-center opacity-80 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setShowInfoDrawer(!showInfoDrawer)}
                  aria-label="Conversation info"
                  className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
                    showInfoDrawer
                      ? 'bg-[#DDF1FA] dark:bg-[#263F65] text-[#101D35] dark:text-[#CFE5F7]'
                      : 'opacity-80 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10'
                  }`}
                >
                  <Info className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* In-chat search / Starred filter bar */}
            {showMsgSearch && (
              <div className="relative z-10 px-4 py-2 bg-white/95 dark:bg-[#172A43]/95 border-b border-[#E4E6EA] dark:border-[#263F65] flex items-center gap-2 backdrop-blur-md">
                <Search className="w-4 h-4 text-[#737C8B] dark:text-[#A8B9D2] shrink-0" />
                <input
                  type="text"
                  value={msgSearch}
                  onChange={(e) => setMsgSearch(e.target.value)}
                  placeholder="Search inside this conversation..."
                  className="flex-1 text-sm bg-transparent focus:outline-none text-[#172033] dark:text-[#F5F8FB]"
                />
                <button
                  type="button"
                  onClick={() => setShowStarredOnly(!showStarredOnly)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 ${
                    showStarredOnly
                      ? 'bg-[#CFE5F7] text-[#101D35]'
                      : 'bg-[#F5F8FB] dark:bg-[#101D35] text-[#737C8B] dark:text-[#A8B9D2]'
                  }`}
                >
                  <Star className="w-3.5 h-3.5" />
                  Starred
                </button>
              </div>
            )}

            {/* Pinned Message Banner */}
            {pinnedMessages.length > 0 && (
              <div
                className="relative z-10 px-4 py-2 border-b flex items-center justify-between gap-3 text-xs backdrop-blur-md"
                style={{
                  backgroundColor: activeTheme.pinnedBg,
                  color: activeTheme.pinnedText,
                  borderColor: activeTheme.headerBorder || '#DDF1FA',
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Pin className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-semibold shrink-0">Pinned:</span>
                  <span className="truncate">
                    {pinnedMessages[pinnedMessages.length - 1].content || 'Media message'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleTogglePin(pinnedMessages[pinnedMessages.length - 1])}
                  className="font-semibold hover:underline shrink-0"
                >
                  Unpin
                </button>
              </div>
            )}

            {/* Messages Scroll Container */}
            <div className="relative z-10 flex-1 overflow-y-auto px-4 py-5 space-y-3">
              {visibleMessages.length === 0 ? (
                <div className="flex justify-center py-12">
                  <span
                    className="px-3.5 py-1.5 rounded-xl text-xs font-medium shadow-xs"
                    style={{
                      backgroundColor: activeTheme.systemPillBg,
                      color: activeTheme.systemPillText,
                    }}
                  >
                    {msgSearch || showStarredOnly
                      ? 'No matching messages found.'
                      : 'This is the start of your private conversation.'}
                  </span>
                </div>
              ) : (
                visibleMessages.map((msg) => {
                  if (msg.type === 'system') {
                    return (
                      <div key={msg.id} className="flex justify-center py-1">
                        <span
                          className="text-xs px-3 py-1 rounded-lg font-medium shadow-xs"
                          style={{
                            backgroundColor: activeTheme.systemPillBg,
                            color: activeTheme.systemPillText,
                          }}
                        >
                          {msg.content}
                        </span>
                      </div>
                    );
                  }

                  const mine = msg.senderId === currentUser.id;
                  const readByPeer = msg.readBy.some((id) => id !== currentUser.id);
                  const deliveredToPeer = msg.deliveredTo.some((id) => id !== currentUser.id);

                  return (
                    <div
                      key={msg.id}
                      className={`group flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                    >
                      <div className="relative max-w-[82%] sm:max-w-[70%] flex items-end gap-2">
                        {!mine && activeConversation.type === 'group' && (
                          <Avatar name={msg.senderName} src={msg.senderAvatar} size="xs" />
                        )}

                        <div
                          className={`rounded-2xl px-3.5 py-2.5 text-sm shadow-xs ${
                            mine ? 'rounded-br-sm' : 'rounded-bl-sm border'
                          }`}
                          style={
                            mine
                              ? {
                                  backgroundColor: activeTheme.outgoingBg,
                                  color: activeTheme.outgoingText,
                                }
                              : {
                                  backgroundColor: activeTheme.incomingBg,
                                  color: activeTheme.incomingText,
                                  borderColor: activeTheme.incomingBorder,
                                }
                          }
                        >
                          {!mine && activeConversation.type === 'group' && (
                            <div
                              className="text-[11px] font-semibold mb-0.5"
                              style={{ color: activeTheme.accentText }}
                            >
                              {msg.senderName}
                            </div>
                          )}

                          {msg.forwardedFromId && !msg.deletedForEveryone && (
                            <div
                              className="text-[11px] italic mb-1 flex items-center gap-1"
                              style={{
                                color: mine ? activeTheme.outgoingMeta : activeTheme.incomingMeta,
                              }}
                            >
                              <Forward className="w-3 h-3" /> Forwarded
                            </div>
                          )}

                          {msg.replyPreview && !msg.deletedForEveryone && (
                            <div
                              className="mb-2 px-2.5 py-1.5 rounded-lg text-xs border"
                              style={
                                mine
                                  ? {
                                      backgroundColor: activeTheme.outgoingReplyBg,
                                      borderColor: activeTheme.outgoingReplyBorder,
                                      color: activeTheme.outgoingText,
                                    }
                                  : {
                                      backgroundColor: activeTheme.incomingReplyBg,
                                      borderColor: activeTheme.incomingBorder,
                                      color: activeTheme.incomingText,
                                    }
                              }
                            >
                              <div className="font-semibold">{msg.replyPreview.senderName}</div>
                              <div className="truncate opacity-85">
                                {msg.replyPreview.content || msg.replyPreview.type}
                              </div>
                            </div>
                          )}

                          {msg.deletedForEveryone ? (
                            <p
                              className="italic text-xs"
                              style={{
                                color: mine ? activeTheme.outgoingMeta : activeTheme.incomingMeta,
                              }}
                            >
                              This message was deleted
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {msg.type === 'image' && msg.mediaUrl && (
                                <img
                                  src={msg.mediaUrl}
                                  alt={msg.mediaName || 'Shared photo'}
                                  className="max-h-72 rounded-xl object-cover"
                                />
                              )}
                              {msg.type === 'video' && msg.mediaUrl && (
                                <video
                                  src={msg.mediaUrl}
                                  controls
                                  className="max-h-72 rounded-xl bg-black"
                                />
                              )}
                              {msg.type === 'audio' && msg.mediaUrl && (
                                <div className="space-y-1">
                                  <audio src={msg.mediaUrl} controls className="h-9 max-w-[240px]" />
                                  {msg.mediaDuration > 0 && (
                                    <div className="text-[11px] font-mono tabular-nums opacity-80">
                                      Voice message · {formatDuration(msg.mediaDuration)}
                                    </div>
                                  )}
                                </div>
                              )}
                              {msg.type === 'document' && msg.mediaUrl && (
                                <a
                                  href={msg.mediaUrl}
                                  download={msg.mediaName}
                                  className="flex items-center gap-2.5 p-2.5 rounded-xl border"
                                  style={
                                    mine
                                      ? {
                                          backgroundColor: activeTheme.outgoingReplyBg,
                                          borderColor: activeTheme.outgoingReplyBorder,
                                          color: activeTheme.outgoingText,
                                        }
                                      : {
                                          backgroundColor: activeTheme.incomingReplyBg,
                                          borderColor: activeTheme.incomingBorder,
                                          color: activeTheme.incomingText,
                                        }
                                  }
                                >
                                  <FileText className="w-5 h-5 shrink-0" />
                                  <div className="min-w-0 flex-1">
                                    <div className="text-xs font-semibold truncate">{msg.mediaName}</div>
                                    <div className="text-[11px] opacity-75">
                                      {formatBytes(msg.mediaSize)}
                                    </div>
                                  </div>
                                  <Download className="w-4 h-4 shrink-0" />
                                </a>
                              )}
                              {msg.content && (
                                <p className="whitespace-pre-wrap break-words leading-relaxed">
                                  {msg.content}
                                </p>
                              )}
                            </div>
                          )}

                          <div
                            className="mt-1 flex items-center justify-end gap-1.5 text-[10px] font-mono tabular-nums"
                            style={{
                              color: mine ? activeTheme.outgoingMeta : activeTheme.incomingMeta,
                            }}
                          >
                            {msg.isPinned && <Pin className="w-3 h-3" />}
                            {msg.isStarred && <Star className="w-3 h-3 fill-current" />}
                            {msg.isEdited && !msg.deletedForEveryone && <span>edited</span>}
                            <span>{formatMessageTime(msg.createdAt)}</span>
                            {mine &&
                              (readByPeer ? (
                                <CheckCheck className="w-3.5 h-3.5" />
                              ) : deliveredToPeer ? (
                                <CheckCheck className="w-3.5 h-3.5 opacity-75" />
                              ) : (
                                <Check className="w-3.5 h-3.5 opacity-75" />
                              ))}
                          </div>
                        </div>

                        {/* Message Actions Menu Trigger */}
                        {!msg.deletedForEveryone && (
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => setOpenMenuId(openMenuId === msg.id ? null : msg.id)}
                              aria-label="Message actions"
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-lg bg-white/80 dark:bg-[#101D35]/80 text-[#737C8B] dark:text-[#A8B9D2] hover:text-[#172033] dark:hover:text-white transition-opacity"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>

                            {openMenuId === msg.id && (
                              <div
                                className={`absolute bottom-8 ${
                                  mine ? 'right-0' : 'left-0'
                                } z-30 w-44 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] shadow-xl py-1 text-xs text-[#172033] dark:text-[#F5F8FB]`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyTo(msg);
                                    setOpenMenuId(null);
                                  }}
                                  className="w-full px-3 py-2 text-left hover:bg-[#EAF4FC] dark:hover:bg-[#263F65] flex items-center gap-2"
                                >
                                  <CornerUpLeft className="w-3.5 h-3.5" /> Reply
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setForwardingMsg(msg);
                                    setOpenMenuId(null);
                                  }}
                                  className="w-full px-3 py-2 text-left hover:bg-[#EAF4FC] dark:hover:bg-[#263F65] flex items-center gap-2"
                                >
                                  <Forward className="w-3.5 h-3.5" /> Forward
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCopyMessage(msg)}
                                  className="w-full px-3 py-2 text-left hover:bg-[#EAF4FC] dark:hover:bg-[#263F65] flex items-center gap-2"
                                >
                                  <Copy className="w-3.5 h-3.5" /> Copy
                                </button>
                                {mine && msg.type === 'text' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingMsg(msg);
                                      setDraft(msg.content);
                                      setOpenMenuId(null);
                                    }}
                                    className="w-full px-3 py-2 text-left hover:bg-[#EAF4FC] dark:hover:bg-[#263F65] flex items-center gap-2"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" /> Edit
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleTogglePin(msg)}
                                  className="w-full px-3 py-2 text-left hover:bg-[#EAF4FC] dark:hover:bg-[#263F65] flex items-center gap-2"
                                >
                                  <Pin className="w-3.5 h-3.5" /> {msg.isPinned ? 'Unpin' : 'Pin'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleStar(msg)}
                                  className="w-full px-3 py-2 text-left hover:bg-[#EAF4FC] dark:hover:bg-[#263F65] flex items-center gap-2"
                                >
                                  <Star className="w-3.5 h-3.5" /> {msg.isStarred ? 'Unstar' : 'Star'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMessage(msg, 'self')}
                                  className="w-full px-3 py-2 text-left hover:bg-[#EAF4FC] dark:hover:bg-[#263F65] flex items-center gap-2 text-[#C45D61]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" /> Delete for me
                                </button>
                                {mine && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteMessage(msg, 'everyone')}
                                    className="w-full px-3 py-2 text-left hover:bg-[#EAF4FC] dark:hover:bg-[#263F65] flex items-center gap-2 text-[#C45D61]"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" /> Delete for everyone
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Reply / Edit Context Strip */}
            {(replyTo || editingMsg) && (
              <div className="relative z-10 px-4 py-2 bg-white/95 dark:bg-[#172A43]/95 border-t border-[#E4E6EA] dark:border-[#263F65] flex items-center justify-between gap-3 backdrop-blur-md">
                <div className="min-w-0 text-xs">
                  <div className="font-semibold text-[#263F65] dark:text-[#CFE5F7]">
                    {editingMsg
                      ? 'Editing message'
                      : `Replying to ${replyTo?.senderName}`}
                  </div>
                  <div className="text-[#737C8B] dark:text-[#A8B9D2] truncate">
                    {(editingMsg || replyTo)?.content ||
                      (editingMsg || replyTo)?.mediaName ||
                      'Media'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReplyTo(null);
                    setEditingMsg(null);
                    if (editingMsg) setDraft('');
                  }}
                  className="p-1 text-[#737C8B] hover:text-[#172033] dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Emoji Picker Popover */}
            {showEmojiPicker && (
              <div className="relative z-10 px-4 py-2.5 bg-white dark:bg-[#172A43] border-t border-[#E4E6EA] dark:border-[#263F65] flex flex-wrap gap-1.5">
                {EMOJI_PALETTE.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setDraft((d) => d + em)}
                    className="w-8 h-8 rounded-lg hover:bg-[#EAF4FC] dark:hover:bg-[#263F65] text-lg flex items-center justify-center"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            {/* Message Composer */}
            <form
              onSubmit={handleSendText}
              className={`relative z-10 p-3 border-t flex items-end gap-2 shrink-0 backdrop-blur-md ${
                useCustomHeaderPalette
                  ? ''
                  : 'bg-white/95 dark:bg-[#172A43]/95 border-[#E4E6EA] dark:border-[#263F65]'
              }`}
              style={
                useCustomHeaderPalette
                  ? {
                      backgroundColor: activeTheme.composerBg,
                      borderColor: activeTheme.headerBorder,
                    }
                  : undefined
              }
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*,audio/*,.pdf,.txt,.zip,.docx,.xlsx"
                onChange={handleFileUpload}
                className="hidden"
              />

              {recording ? (
                <div className="flex-1 h-11 px-4 rounded-xl bg-[#C45D61]/10 border border-[#C45D61]/40 flex items-center justify-between">
                  <div className="flex items-center gap-2.5 text-sm text-[#C45D61] font-medium">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#C45D61] animate-pulse" />
                    Recording voice note ·{' '}
                    <span className="font-mono tabular-nums">{formatDuration(recordSeconds)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={cancelVoiceRecording}
                      className="text-xs font-medium text-[#737C8B] dark:text-[#A8B9D2] hover:underline"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={stopVoiceRecording}
                      className="h-8 px-3 rounded-lg bg-[#C45D61] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Square className="w-3 h-3 fill-current" /> Send
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                    aria-label="Emoji picker"
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-[#737C8B] dark:text-[#A8B9D2] hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                  >
                    <Smile className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Attach media or document"
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-[#737C8B] dark:text-[#A8B9D2] hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                  >
                    <Paperclip className="w-5 h-5" />
                  </button>
                  <textarea
                    rows={1}
                    value={draft}
                    onChange={(e) => handleDraftChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendText();
                      }
                    }}
                    placeholder={uploading ? 'Uploading attachment...' : 'Write a message'}
                    className={`flex-1 max-h-32 py-2.5 px-3.5 rounded-xl text-sm focus:outline-none resize-none ${
                      useCustomHeaderPalette
                        ? ''
                        : 'bg-[#F5F8FB] dark:bg-[#101D35] text-[#172033] dark:text-[#F5F8FB] placeholder:text-[#737C8B] dark:placeholder:text-[#A8B9D2]'
                    }`}
                    style={
                      useCustomHeaderPalette
                        ? {
                            backgroundColor: activeTheme.composerInputBg,
                            color: activeTheme.composerInputText,
                          }
                        : undefined
                    }
                  />
                  {draft.trim() ? (
                    <button
                      type="submit"
                      aria-label="Send message"
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-opacity hover:opacity-95"
                      style={{
                        backgroundColor: activeTheme.sendButtonBg,
                        color: activeTheme.sendButtonText,
                      }}
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={startVoiceRecording}
                      aria-label="Record voice message"
                      className="w-10 h-10 rounded-xl bg-[#F5F8FB] dark:bg-[#101D35] border border-[#E4E6EA] dark:border-[#263F65] text-[#172033] dark:text-[#CFE5F7] hover:bg-[#EAF4FC] dark:hover:bg-[#263F65] flex items-center justify-center shrink-0 transition-colors"
                    >
                      <Mic className="w-5 h-5" />
                    </button>
                  )}
                </>
              )}
            </form>
          </>
        )}
      </section>

      {/* Right Conversation Info & Customization Drawer */}
      {showInfoDrawer && activeConversation && (
        <aside className="w-80 border-l border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] flex flex-col overflow-y-auto shrink-0 z-20">
          <div className="h-16 px-4 border-b border-[#E4E6EA] dark:border-[#263F65] flex items-center justify-between">
            <span className="font-display font-bold text-sm text-[#172033] dark:text-[#F5F8FB]">
              {activeConversation.type === 'group' ? 'Group Details' : 'Chat Settings'}
            </span>
            <button
              type="button"
              onClick={() => setShowInfoDrawer(false)}
              className="p-1.5 rounded-lg text-[#737C8B] dark:text-[#A8B9D2] hover:text-[#172033] dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 flex flex-col items-center text-center border-b border-[#E4E6EA] dark:border-[#263F65] space-y-2">
            <Avatar
              name={activeConversation.name}
              src={activeConversation.avatarUrl}
              size="lg"
              isGroup={activeConversation.type === 'group'}
            />
            <div className="font-display font-bold text-base text-[#172033] dark:text-white">
              {activeConversation.name}
            </div>
            {activeConversation.type === 'direct' && activeConversation.peer ? (
              <>
                <div className="text-xs text-[#737C8B] dark:text-[#A8B9D2]">
                  @{activeConversation.peer.username}
                </div>
                {activeConversation.peer.bio && (
                  <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2] pt-1">
                    {activeConversation.peer.bio}
                  </p>
                )}
              </>
            ) : (
              <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2]">
                {activeConversation.description || 'Private group chat'}
              </p>
            )}
          </div>

          {/* Chat Theme & Wallpaper Entry */}
          <div className="p-4 border-b border-[#E4E6EA] dark:border-[#263F65]">
            <button
              type="button"
              onClick={() => setShowThemeModal(true)}
              className="w-full p-3.5 rounded-xl border border-[#CFE5F7] dark:border-[#263F65] bg-[#EAF4FC] dark:bg-[#101D35] hover:bg-[#DDF1FA] dark:hover:bg-[#263F65] text-left flex items-center justify-between gap-3 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#101D35] dark:bg-[#CFE5F7] text-white dark:text-[#101D35] flex items-center justify-center shrink-0">
                  <Palette className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-display font-bold text-[#101D35] dark:text-white">
                    Chat Theme & Wallpaper
                  </div>
                  <div className="text-[11px] text-[#263F65] dark:text-[#A8B9D2] truncate">
                    {activeTheme.name}
                  </div>
                </div>
              </div>
              <span className="text-[11px] font-semibold text-[#101D35] dark:text-[#CFE5F7]">
                Edit
              </span>
            </button>
          </div>

          {/* Chat Controls */}
          <div className="p-4 space-y-1.5 border-b border-[#E4E6EA] dark:border-[#263F65]">
            <button
              type="button"
              onClick={() => handleToggleConversationSetting('isMuted')}
              className="w-full px-3 py-2.5 rounded-xl text-xs font-medium text-left hover:bg-[#F5F8FB] dark:hover:bg-[#101D35] flex items-center justify-between"
            >
              <span className="flex items-center gap-2.5">
                <BellOff className="w-4 h-4 text-[#737C8B] dark:text-[#A8B9D2]" />
                {activeConversation.isMuted ? 'Unmute notifications' : 'Mute notifications'}
              </span>
              <span className="text-[#737C8B] dark:text-[#A8B9D2]">
                {activeConversation.isMuted ? 'Muted' : 'On'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleToggleConversationSetting('isArchived')}
              className="w-full px-3 py-2.5 rounded-xl text-xs font-medium text-left hover:bg-[#F5F8FB] dark:hover:bg-[#101D35] flex items-center gap-2.5"
            >
              {activeConversation.isArchived ? (
                <ArchiveRestore className="w-4 h-4 text-[#737C8B] dark:text-[#A8B9D2]" />
              ) : (
                <Archive className="w-4 h-4 text-[#737C8B] dark:text-[#A8B9D2]" />
              )}
              {activeConversation.isArchived ? 'Unarchive conversation' : 'Archive conversation'}
            </button>

            <button
              type="button"
              onClick={handleClearHistory}
              className="w-full px-3 py-2.5 rounded-xl text-xs font-medium text-left hover:bg-[#F5F8FB] dark:hover:bg-[#101D35] flex items-center gap-2.5 text-[#C45D61]"
            >
              <Trash2 className="w-4 h-4" />
              Clear chat history
            </button>
          </div>

          {/* Group Members or Direct Connection Actions */}
          {activeConversation.type === 'group' ? (
            <div className="p-4 space-y-3">
              <div className="text-xs font-semibold text-[#737C8B] dark:text-[#A8B9D2] uppercase tracking-wider">
                Members ({activeConversation.participants.length})
              </div>
              {isMyGroupAdmin && (
                <div className="flex gap-1.5">
                  <select
                    value={addMemberId}
                    onChange={(e) => setAddMemberId(e.target.value)}
                    className="flex-1 h-9 px-2.5 rounded-lg border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] text-xs"
                  >
                    <option value="">Add connection...</option>
                    {connections
                      .filter((c) => !activeConversation.participants.some((p) => p.id === c.id))
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.displayName} (@{c.username})
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    disabled={!addMemberId}
                    onClick={handleAddGroupMember}
                    className="px-3 h-9 rounded-lg bg-[#101D35] dark:bg-[#CFE5F7] disabled:opacity-40 text-white dark:text-[#101D35] text-xs font-semibold"
                  >
                    Add
                  </button>
                </div>
              )}

              <div className="space-y-2">
                {activeConversation.participants.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar name={p.displayName} src={p.avatarUrl} size="xs" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{p.displayName}</div>
                        <div className="text-[11px] text-[#737C8B] dark:text-[#A8B9D2]">
                          @{p.username} · {p.role}
                        </div>
                      </div>
                    </div>
                    {isMyGroupAdmin && p.id !== currentUser.id && (
                      <button
                        type="button"
                        onClick={() => handleRemoveGroupMember(p.id)}
                        className="text-[11px] text-[#C45D61] hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleLeaveGroup}
                className="w-full py-2.5 rounded-xl border border-[#C45D61]/40 text-[#C45D61] text-xs font-semibold hover:bg-[#C45D61]/10"
              >
                Leave group
              </button>
            </div>
          ) : (
            <div className="p-4 space-y-2">
              <button
                type="button"
                onClick={handleRemoveConnection}
                className="w-full px-3 py-2.5 rounded-xl text-xs font-semibold text-left hover:bg-[#F5F8FB] dark:hover:bg-[#101D35] flex items-center gap-2.5 text-[#172033] dark:text-[#F5F8FB]"
              >
                <UserMinus className="w-4 h-4" />
                Remove connection
              </button>
              <button
                type="button"
                onClick={handleBlockPeer}
                className="w-full px-3 py-2.5 rounded-xl text-xs font-semibold text-left hover:bg-[#C45D61]/10 flex items-center gap-2.5 text-[#C45D61]"
              >
                <ShieldAlert className="w-4 h-4" />
                Block user
              </button>
            </div>
          )}
        </aside>
      )}

      {/* Chat Theme & Wallpaper Customization Modal */}
      {showThemeModal && activeConversation && (
        <ChatThemeModal
          conversation={activeConversation}
          globalDarkMode={globalDarkMode}
          onSaved={(appearance) => {
            onAppearanceUpdated(activeConversation.id, appearance);
            onRefreshConversations();
          }}
          onClose={() => setShowThemeModal(false)}
          onToast={onToast}
        />
      )}

      {/* Forward Message Modal */}
      {forwardingMsg && (
        <div className="fixed inset-0 z-50 bg-[#101D35]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#172A43] border border-[#E4E6EA] dark:border-[#263F65] p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Forward message to</h3>
              <button
                type="button"
                onClick={() => setForwardingMsg(null)}
                className="p-1 text-[#737C8B] dark:text-[#A8B9D2] hover:text-[#172033] dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-[#E4E6EA] dark:divide-[#263F65]">
              {conversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleForwardTo(c.id)}
                  className="w-full py-2.5 px-2 flex items-center gap-3 hover:bg-[#EAF4FC] dark:hover:bg-[#263F65] rounded-xl text-left"
                >
                  <Avatar name={c.name} src={c.avatarUrl} size="sm" isGroup={c.type === 'group'} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold truncate">{c.name}</div>
                    <div className="text-xs text-[#737C8B] dark:text-[#A8B9D2]">
                      {c.type === 'group' ? `${c.participants.length} members` : `@${c.peer?.username}`}
                    </div>
                  </div>
                  <Forward className="w-4 h-4 text-[#263F65] dark:text-[#CFE5F7]" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
