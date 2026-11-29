import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CircleDot,
  Compass,
  Inbox,
  MessageSquare,
  Moon,
  Settings,
  Sun,
  User,
  Users,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { Avatar } from './components/Avatar';
import { ActiveCallSession, CallOverlay } from './components/CallOverlay';
import { ChatWorkspace } from './components/ChatWorkspace';
import { CommunitiesView } from './components/CommunitiesView';
import { DiscoverView } from './components/DiscoverView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ProfileView } from './components/ProfileView';
import { RequestsView } from './components/RequestsView';
import { SettingsView } from './components/SettingsView';
import { UpdatesView } from './components/UpdatesView';
import { apiRequest, getAuthToken, setAuthToken } from './lib/api';
import { signOutFirebase } from './lib/firebase';
import { formatShortTime } from './lib/format';
import type {
  ChatAppearance,
  ChatMessage,
  ConnectionRequestItem,
  ConversationSummary,
  DiscoverUser,
  NotificationItem,
  UserProfile,
  WSEvent,
} from './types/connect';

type NavTab = 'chats' | 'discover' | 'requests' | 'updates' | 'groups' | 'profile' | 'settings';

function ConnectApp() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    }
    return false;
  });

  const [booting, setBooting] = useState(true);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('chats');

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messagesByConv, setMessagesByConv] = useState<Record<string, ChatMessage[]>>({});
  const [typingByConv, setTypingByConv] = useState<Record<string, Record<string, boolean>>>({});

  const [connections, setConnections] = useState<DiscoverUser[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<ConnectionRequestItem[]>([]);
  const [sentRequests, setSentRequests] = useState<ConnectionRequestItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showNotifs, setShowNotifs] = useState(false);

  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [toast, setToast] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const activeConvRef = useRef<string | null>(null);
  const callSignalHandlerRef = useRef<((msg: any) => void) | null>(null);

  useEffect(() => {
    activeConvRef.current = activeConversationId;
  }, [activeConversationId]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  const showToast = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    setToast({ text, type });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 3400);
  }, []);

  const refreshConversations = useCallback(async () => {
    try {
      const res = await apiRequest<{ conversations: ConversationSummary[] }>('/api/conversations');
      setConversations(res.conversations);
    } catch {
      // handled
    }
  }, []);

  const refreshMessages = useCallback(async (conversationId: string) => {
    try {
      const res = await apiRequest<{ messages: ChatMessage[] }>(
        `/api/conversations/${conversationId}/messages`
      );
      setMessagesByConv((prev) => ({ ...prev, [conversationId]: res.messages }));
      await apiRequest(`/api/conversations/${conversationId}/read`, { method: 'POST' }).catch(
        () => {}
      );
    } catch {
      // handled
    }
  }, []);

  const refreshConnectionsAndRequests = useCallback(async () => {
    try {
      const [connRes, reqRes, notifRes] = await Promise.all([
        apiRequest<{ connections: DiscoverUser[] }>('/api/connections'),
        apiRequest<{ incoming: ConnectionRequestItem[]; sent: ConnectionRequestItem[] }>(
          '/api/connections/requests'
        ),
        apiRequest<{ notifications: NotificationItem[] }>('/api/notifications'),
      ]);
      setConnections(connRes.connections);
      setIncomingRequests(reqRes.incoming);
      setSentRequests(reqRes.sent);
      setNotifications(notifRes.notifications);
    } catch {
      // handled
    }
  }, []);

  const refreshAll = useCallback(() => {
    refreshConversations();
    refreshConnectionsAndRequests();
  }, [refreshConversations, refreshConnectionsAndRequests]);

  const handleAppearanceUpdated = useCallback(
    (conversationId: string, appearance: ChatAppearance) => {
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, appearance } : c))
      );
    },
    []
  );

  // Restore persistent session on load
  useEffect(() => {
    apiRequest<{ user: UserProfile; token: string | null }>('/api/auth/me')
      .then((res) => {
        if (res.token) setAuthToken(res.token);
        setCurrentUser(res.user);
      })
      .catch(() => {
        setCurrentUser(null);
      })
      .finally(() => {
        setBooting(false);
      });
  }, []);

  // Load initial data when signed in
  useEffect(() => {
    if (!currentUser) return;
    refreshAll();
  }, [currentUser?.id, refreshAll]);

  // Fetch messages when selecting a conversation
  useEffect(() => {
    if (!currentUser || !activeConversationId) return;
    refreshMessages(activeConversationId).then(() => {
      refreshConversations();
    });
  }, [currentUser?.id, activeConversationId, refreshMessages, refreshConversations]);

  // WebSocket Real-Time Hub
  useEffect(() => {
    if (!currentUser) {
      wsRef.current?.close();
      wsRef.current = null;
      return;
    }

    let closedByUser = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const token = getAuthToken();
      const qs = token ? `?token=${encodeURIComponent(token)}` : '';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws${qs}`);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        let data: WSEvent;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }

        if (data.type === 'message:new') {
          setMessagesByConv((prev) => {
            const existing = prev[data.conversationId] || [];
            if (existing.some((m) => m.id === data.message.id)) return prev;
            return { ...prev, [data.conversationId]: [...existing, data.message] };
          });
          if (activeConvRef.current === data.conversationId) {
            apiRequest(`/api/conversations/${data.conversationId}/read`, { method: 'POST' }).catch(
              () => {}
            );
          }
          refreshConversations();
        } else if (data.type === 'message:update') {
          setMessagesByConv((prev) => {
            const existing = prev[data.conversationId] || [];
            return {
              ...prev,
              [data.conversationId]: existing.map((m) =>
                m.id === data.message.id ? data.message : m
              ),
            };
          });
        } else if (data.type === 'message:read') {
          setMessagesByConv((prev) => {
            const existing = prev[data.conversationId] || [];
            return {
              ...prev,
              [data.conversationId]: existing.map((m) =>
                m.readBy.includes(data.userId)
                  ? m
                  : {
                      ...m,
                      readBy: [...m.readBy, data.userId],
                      deliveredTo: [...new Set([...m.deliveredTo, data.userId])],
                    }
              ),
            };
          });
        } else if (data.type === 'message:delivered') {
          setMessagesByConv((prev) => {
            const existing = prev[data.conversationId] || [];
            return {
              ...prev,
              [data.conversationId]: existing.map((m) =>
                data.messageIds.includes(m.id) && !m.deliveredTo.includes(data.userId)
                  ? { ...m, deliveredTo: [...m.deliveredTo, data.userId] }
                  : m
              ),
            };
          });
        } else if (data.type === 'typing') {
          setTypingByConv((prev) => ({
            ...prev,
            [data.conversationId]: {
              ...(prev[data.conversationId] || {}),
              [data.userId]: data.isTyping,
            },
          }));
        } else if (data.type === 'presence') {
          setConversations((prev) =>
            prev.map((c) => ({
              ...c,
              peer:
                c.peer && c.peer.id === data.userId
                  ? { ...c.peer, isOnline: data.isOnline, lastSeen: data.lastSeen || c.peer.lastSeen }
                  : c.peer,
            }))
          );
          setConnections((prev) =>
            prev.map((u) =>
              u.id === data.userId
                ? { ...u, isOnline: data.isOnline, lastSeen: data.lastSeen || u.lastSeen }
                : u
            )
          );
        } else if (data.type === 'notification:new') {
          setNotifications((prev) => [data.notification, ...prev]);
        } else if (data.type === 'connection:update' || data.type === 'conversation:update') {
          refreshAll();
        } else if (data.type === 'call:invite') {
          setActiveCall({
            callId: data.callId,
            direction: 'incoming',
            callType: data.callType,
            status: 'ringing',
            peer: data.caller,
          });
        } else if (
          data.type === 'call:accept' ||
          data.type === 'call:reject' ||
          data.type === 'call:end' ||
          data.type === 'call:offer' ||
          data.type === 'call:answer' ||
          data.type === 'call:ice'
        ) {
          callSignalHandlerRef.current?.(data);
        }
      };

      ws.onclose = () => {
        if (!closedByUser) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();

    return () => {
      closedByUser = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [currentUser?.id, refreshAll, refreshConversations]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const handleStartCall = async (
    peer: { id: string; username: string; displayName: string; avatarUrl: string },
    callType: 'audio' | 'video'
  ) => {
    try {
      const res = await apiRequest<{ callId: string }>('/api/calls', {
        method: 'POST',
        body: { calleeId: peer.id, callType },
      });
      setActiveCall({
        callId: res.callId,
        direction: 'outgoing',
        callType,
        status: 'ringing',
        peer,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to start call.', 'error');
    }
  };

  const handleOpenChat = (conversationId: string) => {
    setActiveConversationId(conversationId);
    setActiveTab('chats');
  };

  const handleLogout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
    await signOutFirebase();
    setAuthToken(null);
    setCurrentUser(null);
    setActiveConversationId(null);
    setConversations([]);
    setMessagesByConv({});
    setConnections([]);
  };

  const handleMarkAllRead = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' }).catch(() => {});
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const totalUnreadChats = useMemo(
    () => conversations.reduce((acc, c) => acc + (c.unreadCount || 0), 0),
    [conversations]
  );

  const unreadNotifsCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F3EF] dark:bg-[#101D35]">
        <div className="flex items-center gap-3 text-sm font-medium text-[#737C8B] dark:text-[#A8B9D2]">
          <div className="w-8 h-8 rounded-xl bg-[#101D35] dark:bg-[#CFE5F7] text-white dark:text-[#101D35] flex items-center justify-center font-display font-bold text-sm">
            C
          </div>
          <span>Loading CONNECT...</span>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthScreen
        onAuthenticated={(user, token) => {
          if (token) setAuthToken(token);
          setCurrentUser(user);
        }}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode(!darkMode)}
      />
    );
  }

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'chats', label: 'Chats', icon: MessageSquare, badge: totalUnreadChats },
    { id: 'discover', label: 'Discover', icon: Compass },
    { id: 'requests', label: 'Requests', icon: Inbox, badge: incomingRequests.length },
    { id: 'updates', label: 'Updates', icon: CircleDot },
    { id: 'groups', label: 'Groups', icon: Users },
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="h-screen flex flex-col md:flex-row bg-[#F4F3EF] dark:bg-[#101D35] text-[#172033] dark:text-[#F5F8FB] overflow-hidden">
      {/* Desktop & Tablet Fixed Left Sidebar */}
      <nav
        aria-label="Primary navigation"
        className="hidden md:flex md:w-20 lg:w-60 flex-col justify-between py-5 px-2.5 lg:px-4 border-r border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] shrink-0"
      >
        <div className="flex flex-col gap-6 w-full">
          {/* Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('chats')}
            className="flex items-center justify-center lg:justify-start gap-3 px-1 lg:px-2"
            title="CONNECT"
          >
            <div className="w-9 h-9 rounded-xl bg-[#101D35] dark:bg-[#CFE5F7] text-white dark:text-[#101D35] font-display font-extrabold text-base flex items-center justify-center shrink-0">
              C
            </div>
            <span className="hidden lg:inline font-display font-extrabold text-base tracking-tight text-[#101D35] dark:text-[#F5F8FB]">
              CONNECT
            </span>
          </button>

          {/* 7 Primary Navigation Items */}
          <div className="flex flex-col gap-1 w-full">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  title={item.label}
                  className={`relative w-full py-2.5 lg:px-3 rounded-xl flex flex-col lg:flex-row items-center lg:justify-between gap-1 lg:gap-3 transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#DDF1FA] dark:bg-[#263F65] text-[#101D35] dark:text-[#CFE5F7]'
                      : 'text-[#737C8B] dark:text-[#A8B9D2] hover:bg-[#F0F8FC] dark:hover:bg-[#101D35]/60 hover:text-[#172033] dark:hover:text-white'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row items-center gap-1 lg:gap-3">
                    <Icon className="w-5 h-5 shrink-0" />
                    <span className="text-[10px] lg:text-xs font-semibold">{item.label}</span>
                  </div>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="lg:static absolute top-1 right-2 min-w-[20px] h-5 px-1.5 rounded-full bg-[#101D35] dark:bg-[#CFE5F7] text-white dark:text-[#101D35] text-[10px] font-mono tabular-nums font-bold flex items-center justify-center">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom Workspace Utilities & User Card */}
        <div className="flex flex-col gap-2 w-full">
          <div className="flex flex-col lg:flex-row items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowNotifs(!showNotifs)}
              aria-label="Notifications"
              className="relative w-full lg:flex-1 h-10 rounded-xl flex items-center justify-center lg:justify-start lg:px-3 gap-2 text-[#737C8B] dark:text-[#A8B9D2] hover:bg-[#F0F8FC] dark:hover:bg-[#101D35]/60 transition-colors"
            >
              <Bell className="w-4 h-4 shrink-0" />
              <span className="hidden lg:inline text-xs font-medium">Alerts</span>
              {unreadNotifsCount > 0 && (
                <span className="w-2 h-2 rounded-full bg-[#C45D61] lg:ml-auto" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setDarkMode(!darkMode)}
              aria-label="Toggle theme"
              title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-[#737C8B] dark:text-[#A8B9D2] hover:bg-[#F0F8FC] dark:hover:bg-[#101D35]/60 transition-colors shrink-0"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            aria-label="Open profile"
            className="w-full p-1.5 lg:p-2 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] flex items-center justify-center lg:justify-start gap-2.5 hover:border-[#A8B9D2] transition-colors"
          >
            <Avatar name={currentUser.displayName} src={currentUser.avatarUrl} size="sm" isOnline />
            <div className="hidden lg:block min-w-0 text-left">
              <div className="text-xs font-display font-bold text-[#172033] dark:text-white truncate">
                {currentUser.displayName}
              </div>
              <div className="text-[11px] text-[#737C8B] dark:text-[#A8B9D2] truncate">
                @{currentUser.username}
              </div>
            </div>
          </button>
        </div>
      </nav>

      {/* Mobile Compact Top Header (Hidden inside active chat thread for clean viewport) */}
      {!(activeTab === 'chats' && activeConversationId) && (
        <header className="md:hidden h-14 px-4 border-b border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-[#101D35] dark:bg-[#CFE5F7] text-white dark:text-[#101D35] font-display font-extrabold text-xs flex items-center justify-center">
              C
            </div>
            <span className="font-display font-extrabold text-base tracking-tight text-[#101D35] dark:text-white">
              CONNECT
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowNotifs(!showNotifs)}
              aria-label="Notifications"
              className="relative w-10 h-10 rounded-xl flex items-center justify-center text-[#172033] dark:text-[#CFE5F7]"
            >
              <Bell className="w-5 h-5" />
              {unreadNotifsCount > 0 && (
                <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-[#C45D61]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setDarkMode(!darkMode)}
              aria-label="Toggle theme"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-[#172033] dark:text-[#CFE5F7]"
            >
              {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
          </div>
        </header>
      )}

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 min-h-0 overflow-hidden pb-16 md:pb-0">
        {activeTab === 'chats' && (
          <ChatWorkspace
            currentUser={currentUser}
            conversations={conversations}
            activeConversationId={activeConversationId}
            onSelectConversation={setActiveConversationId}
            messages={activeConversationId ? messagesByConv[activeConversationId] || [] : []}
            typingUsers={activeConversationId ? typingByConv[activeConversationId] || {} : {}}
            onRefreshConversations={refreshConversations}
            onRefreshMessages={refreshMessages}
            onAppearanceUpdated={handleAppearanceUpdated}
            onStartCall={handleStartCall}
            sendWs={sendWs}
            connections={connections}
            globalDarkMode={darkMode}
            onToast={showToast}
            onNavigateDiscover={() => setActiveTab('discover')}
          />
        )}

        {activeTab === 'discover' && (
          <DiscoverView
            connections={connections}
            incomingRequests={incomingRequests}
            sentRequests={sentRequests}
            onRefreshAll={refreshAll}
            onOpenChat={handleOpenChat}
            onToast={showToast}
          />
        )}

        {activeTab === 'requests' && (
          <RequestsView
            connections={connections}
            incomingRequests={incomingRequests}
            sentRequests={sentRequests}
            onRefreshAll={refreshAll}
            onOpenChat={handleOpenChat}
            onNavigateDiscover={() => setActiveTab('discover')}
            onToast={showToast}
          />
        )}

        {activeTab === 'updates' && (
          <UpdatesView
            currentUser={currentUser}
            connections={connections}
            onStartCall={handleStartCall}
            onToast={showToast}
          />
        )}

        {activeTab === 'groups' && (
          <CommunitiesView
            conversations={conversations}
            connections={connections}
            onOpenChat={handleOpenChat}
            onRefreshAll={refreshAll}
            onToast={showToast}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            currentUser={currentUser}
            connections={connections}
            onUserUpdated={setCurrentUser}
            onOpenChat={handleOpenChat}
            onRefreshAll={refreshAll}
            onLogout={handleLogout}
            darkMode={darkMode}
            onToggleTheme={() => setDarkMode(!darkMode)}
            onToast={showToast}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            currentUser={currentUser}
            connectionsCount={connections.length}
            darkMode={darkMode}
            onToggleTheme={() => setDarkMode(!darkMode)}
            onUserUpdated={setCurrentUser}
            onRefreshAll={refreshAll}
            onOpenProfile={() => setActiveTab('profile')}
            onLogout={handleLogout}
            onToast={showToast}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar (7 Navigation Items, Compact <=15% Viewport Height) */}
      {!(activeTab === 'chats' && activeConversationId) && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-[#172A43]/95 backdrop-blur-md border-t border-[#E4E6EA] dark:border-[#263F65] grid grid-cols-7 items-center"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative h-full flex flex-col items-center justify-center gap-0.5 px-0.5 ${
                  active
                    ? 'text-[#101D35] dark:text-[#CFE5F7]'
                    : 'text-[#737C8B] dark:text-[#A8B9D2]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[9px] font-semibold truncate max-w-full">
                  {item.label}
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute top-1.5 right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-[#101D35] dark:bg-[#CFE5F7] text-white dark:text-[#101D35] text-[9px] font-mono tabular-nums font-bold flex items-center justify-center">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      )}

      {/* Notifications Drawer */}
      {showNotifs && (
        <div className="fixed inset-0 z-50 bg-[#101D35]/50 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-sm h-full bg-white dark:bg-[#172A43] border-l border-[#E4E6EA] dark:border-[#263F65] flex flex-col">
            <div className="h-16 px-4 border-b border-[#E4E6EA] dark:border-[#263F65] flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Notifications</h3>
              <div className="flex items-center gap-2">
                {unreadNotifsCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="text-xs font-semibold text-[#263F65] dark:text-[#CFE5F7] hover:underline"
                  >
                    Mark all read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowNotifs(false)}
                  className="p-1.5 rounded-lg text-[#737C8B] dark:text-[#A8B9D2] hover:text-[#172033] dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#E4E6EA] dark:divide-[#263F65]">
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#737C8B] dark:text-[#A8B9D2]">
                  No notifications yet.
                </div>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      setShowNotifs(false);
                      if (n.type === 'connection_request') setActiveTab('requests');
                      else if (n.type === 'status_view') setActiveTab('updates');
                      else if (n.entityId) handleOpenChat(n.entityId);
                    }}
                    className={`w-full p-4 text-left flex items-start gap-3 hover:bg-[#F5F8FB] dark:hover:bg-[#101D35]/60 ${
                      !n.isRead ? 'bg-[#EAF4FC]/70 dark:bg-[#263F65]/40' : ''
                    }`}
                  >
                    <Avatar
                      name={n.actor?.displayName || 'CONNECT'}
                      src={n.actor?.avatarUrl}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold truncate">{n.title}</span>
                        <span className="text-[10px] font-mono tabular-nums text-[#737C8B] dark:text-[#A8B9D2] shrink-0">
                          {formatShortTime(n.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2] mt-0.5 line-clamp-2">
                        {n.body}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Active WebRTC Call Modal */}
      {activeCall && (
        <CallOverlay
          call={activeCall}
          sendSignal={sendWs}
          incomingSignalRef={callSignalHandlerRef}
          onClose={() => {
            setActiveCall(null);
            refreshAll();
          }}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-20 md:bottom-6 right-6 z-50 px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg ${
            toast.type === 'error'
              ? 'bg-[#C45D61] text-white'
              : 'bg-[#101D35] dark:bg-[#CFE5F7] text-white dark:text-[#101D35]'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ConnectApp />
    </ErrorBoundary>
  );
}
