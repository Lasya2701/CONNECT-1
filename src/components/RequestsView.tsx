import React, { useState } from 'react';
import { Check, Clock, Inbox, Send, Sparkles, UserCheck, UserMinus, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatShortTime } from '../lib/format';
import type { ConnectionRequestItem, DiscoverUser } from '../types/connect';
import { Avatar } from './Avatar';

interface RequestsViewProps {
  connections: DiscoverUser[];
  incomingRequests: ConnectionRequestItem[];
  sentRequests: ConnectionRequestItem[];
  onRefreshAll: () => void;
  onOpenChat: (conversationId: string) => void;
  onNavigateDiscover: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const RequestsView: React.FC<RequestsViewProps> = ({
  connections,
  incomingRequests,
  sentRequests,
  onRefreshAll,
  onOpenChat,
  onNavigateDiscover,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<'received' | 'sent' | 'connections'>('received');
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleRespond = async (requestId: string, action: 'accept' | 'reject') => {
    setBusyId(requestId);
    try {
      await apiRequest<{ conversationId?: string }>(
        `/api/connections/requests/${requestId}/respond`,
        {
          method: 'POST',
          body: { action },
        }
      );
      onToast(
        action === 'accept'
          ? 'Connection accepted! Private messaging is now unlocked.'
          : 'Connection request rejected.'
      );
      onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to process request.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (requestId: string) => {
    setBusyId(requestId);
    try {
      await apiRequest(`/api/connections/requests/${requestId}/cancel`, { method: 'POST' });
      onToast('Sent invitation cancelled.');
      onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to cancel invitation.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveConnection = async (userId: string) => {
    setBusyId(userId);
    try {
      await apiRequest(`/api/connections/${userId}`, { method: 'DELETE' });
      onToast('Connection removed');
      onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to remove connection.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[#F4F3EF] dark:bg-[#101D35]">
      <div className="max-w-4xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold text-[#172033] dark:text-[#F5F8FB]">
              Connection Requests
            </h1>
            <p className="text-sm text-[#737C8B] dark:text-[#A8B9D2]">
              Review incoming invitations, manage sent requests, or message your accepted connections.
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateDiscover}
            className="h-10 px-4 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] text-white dark:text-[#101D35] text-xs font-semibold shrink-0 w-fit transition-colors"
          >
            Find people in Discover
          </button>
        </div>

        {/* Sub-navigation */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#EAF4FC] dark:bg-[#172A43] border border-[#CFE5F7] dark:border-[#263F65] w-fit">
          <button
            type="button"
            onClick={() => setSubTab('received')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
              subTab === 'received'
                ? 'bg-[#101D35] text-white dark:bg-[#CFE5F7] dark:text-[#101D35] shadow-xs'
                : 'text-[#263F65] dark:text-[#A8B9D2]'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            <span>Received</span>
            <span className="font-mono tabular-nums opacity-85">({incomingRequests.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('sent')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
              subTab === 'sent'
                ? 'bg-[#101D35] text-white dark:bg-[#CFE5F7] dark:text-[#101D35] shadow-xs'
                : 'text-[#263F65] dark:text-[#A8B9D2]'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>Sent</span>
            <span className="font-mono tabular-nums opacity-85">({sentRequests.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('connections')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
              subTab === 'connections'
                ? 'bg-[#101D35] text-white dark:bg-[#CFE5F7] dark:text-[#101D35] shadow-xs'
                : 'text-[#263F65] dark:text-[#A8B9D2]'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Accepted Connections</span>
            <span className="font-mono tabular-nums opacity-85">({connections.length})</span>
          </button>
        </div>

        {subTab === 'received' && (
          <div className="space-y-3">
            {incomingRequests.length === 0 ? (
              <div className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-10 text-center space-y-2">
                <p className="text-sm font-display font-bold text-[#172033] dark:text-[#F5F8FB]">
                  No pending incoming requests
                </p>
                <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2]">
                  When someone invites you to connect, their request appears here for approval.
                </p>
              </div>
            ) : (
              incomingRequests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <Avatar name={req.user.displayName} src={req.user.avatarUrl} size="md" />
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-bold text-sm text-[#172033] dark:text-[#F5F8FB] truncate">
                          {req.user.displayName}
                        </span>
                        <span className="text-xs text-[#737C8B] dark:text-[#A8B9D2] font-mono tabular-nums shrink-0">
                          {formatShortTime(req.createdAt)}
                        </span>
                      </div>
                      <div className="text-xs text-[#737C8B] dark:text-[#A8B9D2] truncate">
                        @{req.user.username}
                      </div>
                      {req.user.bio && (
                        <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2] line-clamp-2">
                          {req.user.bio}
                        </p>
                      )}
                      {req.user.sharedInterests.length > 0 && (
                        <div className="text-xs text-[#263F65] dark:text-[#CFE5F7] font-semibold inline-flex items-center gap-1.5 pt-0.5">
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span>Shared: {req.user.sharedInterests.join(' · ')}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleRespond(req.id, 'accept')}
                      className="h-9 px-4 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] disabled:opacity-50 text-white dark:text-[#101D35] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" /> Accept
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleRespond(req.id, 'reject')}
                      className="h-9 px-4 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] text-[#737C8B] dark:text-[#A8B9D2] hover:bg-[#F5F8FB] dark:hover:bg-[#101D35] disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {subTab === 'sent' && (
          <div className="space-y-3">
            {sentRequests.length === 0 ? (
              <div className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-10 text-center space-y-2">
                <p className="text-sm font-display font-bold text-[#172033] dark:text-[#F5F8FB]">
                  No pending sent requests
                </p>
                <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2]">
                  Browse Discover to send invitations to people with shared interests.
                </p>
              </div>
            ) : (
              sentRequests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <Avatar name={req.user.displayName} src={req.user.avatarUrl} size="md" />
                    <div className="min-w-0 space-y-1">
                      <div className="font-display font-bold text-sm text-[#172033] dark:text-[#F5F8FB] truncate">
                        {req.user.displayName}
                      </div>
                      <div className="text-xs text-[#737C8B] dark:text-[#A8B9D2] flex items-center gap-1.5">
                        <span>@{req.user.username}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 text-[#263F65] dark:text-[#CFE5F7] font-semibold">
                          <Clock className="w-3 h-3" /> Pending approval
                        </span>
                      </div>
                      {req.user.sharedInterests.length > 0 && (
                        <div className="text-xs text-[#263F65] dark:text-[#CFE5F7] font-medium">
                          Shared: {req.user.sharedInterests.join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => handleCancel(req.id)}
                    className="h-9 px-4 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] text-xs font-semibold text-[#737C8B] dark:text-[#A8B9D2] hover:bg-[#F5F8FB] dark:hover:bg-[#101D35] disabled:opacity-50 shrink-0 w-fit"
                  >
                    Cancel invitation
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {subTab === 'connections' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {connections.length === 0 ? (
              <div className="col-span-full rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-10 text-center space-y-2">
                <p className="text-sm font-display font-bold text-[#172033] dark:text-[#F5F8FB]">
                  No accepted connections yet
                </p>
                <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2]">
                  Accept incoming requests or connect with people from Discover to start chatting.
                </p>
              </div>
            ) : (
              connections.map((c) => (
                <div
                  key={c.id}
                  className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={c.displayName} src={c.avatarUrl} size="md" isOnline={c.isOnline} />
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm truncate">{c.displayName}</div>
                      <div className="text-xs text-[#737C8B] dark:text-[#A8B9D2] truncate">
                        @{c.username}
                      </div>
                      {c.sharedInterests.length > 0 && (
                        <div className="text-[11px] text-[#263F65] dark:text-[#CFE5F7] truncate mt-0.5 font-medium">
                          {c.sharedInterests.join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {c.conversationId && (
                      <button
                        type="button"
                        onClick={() => onOpenChat(c.conversationId!)}
                        className="h-9 px-3.5 rounded-xl bg-[#EAF4FC] hover:bg-[#DDF1FA] dark:bg-[#263F65] dark:hover:bg-[#2F4E7C] text-[#101D35] dark:text-[#CFE5F7] text-xs font-semibold transition-colors"
                      >
                        Message
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => handleRemoveConnection(c.id)}
                      title="Remove connection"
                      aria-label={`Remove ${c.displayName}`}
                      className="w-9 h-9 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] text-[#737C8B] hover:text-[#C45D61] flex items-center justify-center"
                    >
                      <UserMinus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
