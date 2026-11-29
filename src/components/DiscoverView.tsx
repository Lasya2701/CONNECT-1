import React, { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Flag,
  MessageSquare,
  Search,
  ShieldBan,
  Sparkles,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { INTEREST_OPTIONS, type ConnectionRequestItem, type DiscoverUser } from '../types/connect';
import { Avatar } from './Avatar';

interface DiscoverViewProps {
  connections: DiscoverUser[];
  incomingRequests: ConnectionRequestItem[];
  sentRequests: ConnectionRequestItem[];
  onRefreshAll: () => void;
  onOpenChat: (conversationId: string) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  connections,
  incomingRequests,
  sentRequests,
  onRefreshAll,
  onOpenChat,
  onToast,
}) => {
  const [query, setQuery] = useState('');
  const [selectedInterest, setSelectedInterest] = useState<string>('');
  const [users, setUsers] = useState<DiscoverUser[]>([]);
  const [peopleYouMayKnow, setPeopleYouMayKnow] = useState<DiscoverUser[]>([]);
  const [loading, setLoading] = useState(false);

  const [selectedUser, setSelectedUser] = useState<DiscoverUser | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [showReportBox, setShowReportBox] = useState(false);

  const fetchDiscover = async (q: string, interest: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (interest) params.set('interest', interest);
      const res = await apiRequest<{ users: DiscoverUser[]; peopleYouMayKnow: DiscoverUser[] }>(
        `/api/discover?${params.toString()}`
      );
      setUsers(res.users);
      setPeopleYouMayKnow(res.peopleYouMayKnow || []);
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchDiscover(query, selectedInterest);
    }, 180);
    return () => clearTimeout(timer);
  }, [query, selectedInterest, connections.length, incomingRequests.length, sentRequests.length]);

  const handleSendRequest = async (targetUserId: string) => {
    try {
      await apiRequest('/api/connections/request', {
        method: 'POST',
        body: { targetUserId },
      });
      onToast('Connection invitation sent');
      onRefreshAll();
      fetchDiscover(query, selectedInterest);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to send request.', 'error');
    }
  };

  const handleCancelRequest = async (requestId: string) => {
    try {
      await apiRequest(`/api/connections/requests/${requestId}/cancel`, { method: 'POST' });
      onToast('Invitation cancelled');
      onRefreshAll();
      fetchDiscover(query, selectedInterest);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to cancel invitation.', 'error');
    }
  };

  const handleRespond = async (requestId: string, action: 'accept' | 'reject') => {
    try {
      const res = await apiRequest<{ conversationId?: string }>(
        `/api/connections/requests/${requestId}/respond`,
        {
          method: 'POST',
          body: { action },
        }
      );
      onToast(
        action === 'accept'
          ? 'Connection accepted! Private chat unlocked.'
          : 'Connection request declined.'
      );
      onRefreshAll();
      fetchDiscover(query, selectedInterest);
      if (action === 'accept' && res.conversationId) {
        setSelectedUser(null);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Action failed.', 'error');
    }
  };

  const handleRemoveConnection = async (userId: string) => {
    try {
      await apiRequest(`/api/connections/${userId}`, { method: 'DELETE' });
      setSelectedUser(null);
      onRefreshAll();
      fetchDiscover(query, selectedInterest);
      onToast('Connection removed');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to remove connection.', 'error');
    }
  };

  const handleBlockUser = async (userId: string) => {
    try {
      await apiRequest(`/api/blocks/${userId}`, { method: 'POST' });
      setSelectedUser(null);
      onRefreshAll();
      fetchDiscover(query, selectedInterest);
      onToast('User blocked');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to block user.', 'error');
    }
  };

  const handleReportUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser || !reportReason.trim()) return;
    try {
      await apiRequest('/api/reports', {
        method: 'POST',
        body: { reportedUserId: selectedUser.id, reason: reportReason.trim() },
      });
      setReportReason('');
      setShowReportBox(false);
      onToast('Report submitted');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to submit report.', 'error');
    }
  };

  const renderRelationshipActions = (u: DiscoverUser) => {
    if (u.relationship === 'ACCEPTED' && u.conversationId) {
      return (
        <button
          type="button"
          onClick={() => onOpenChat(u.conversationId!)}
          className="flex-1 h-9 rounded-xl bg-[#EAF4FC] hover:bg-[#DDF1FA] dark:bg-[#263F65] dark:hover:bg-[#2F4E7C] text-[#101D35] dark:text-[#CFE5F7] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <MessageSquare className="w-3.5 h-3.5" /> Message
        </button>
      );
    }

    if (u.relationship === 'PENDING_SENT' && u.requestId) {
      return (
        <button
          type="button"
          onClick={() => handleCancelRequest(u.requestId!)}
          className="flex-1 h-9 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] text-[#737C8B] dark:text-[#A8B9D2] hover:bg-[#F5F8FB] dark:hover:bg-[#101D35] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
        >
          <Clock className="w-3.5 h-3.5 text-[#263F65] dark:text-[#CFE5F7]" /> Requested · Cancel
        </button>
      );
    }

    if (u.relationship === 'PENDING_RECEIVED' && u.requestId) {
      return (
        <>
          <button
            type="button"
            onClick={() => handleRespond(u.requestId!, 'accept')}
            className="flex-1 h-9 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] text-white dark:text-[#101D35] text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors"
          >
            <Check className="w-3.5 h-3.5" /> Accept
          </button>
          <button
            type="button"
            onClick={() => handleRespond(u.requestId!, 'reject')}
            className="h-9 px-3 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] text-xs font-semibold text-[#737C8B] dark:text-[#A8B9D2] hover:bg-[#F5F8FB] dark:hover:bg-[#101D35]"
          >
            Reject
          </button>
        </>
      );
    }

    return (
      <button
        type="button"
        onClick={() => handleSendRequest(u.id)}
        className="flex-1 h-9 rounded-xl bg-[#172A43] hover:bg-[#101D35] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] text-white dark:text-[#101D35] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
      >
        <UserPlus className="w-3.5 h-3.5" /> Connect
      </button>
    );
  };

  const statusLabel = (rel: DiscoverUser['relationship']) => {
    if (rel === 'ACCEPTED') return 'Connected';
    if (rel === 'PENDING_SENT') return 'Invitation sent';
    if (rel === 'PENDING_RECEIVED') return 'Requested you';
    if (rel === 'REJECTED') return 'Previously declined';
    return 'Not connected';
  };

  return (
    <div className="h-full overflow-y-auto bg-[#F4F3EF] dark:bg-[#101D35]">
      <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 space-y-8">
        {/* Header & Search */}
        <div className="space-y-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold text-[#172033] dark:text-[#F5F8FB]">
              Discover People
            </h1>
            <p className="text-sm text-[#737C8B] dark:text-[#A8B9D2]">
              Search by @username, display name, or shared interests. Private messaging opens only after mutual acceptance.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#737C8B] dark:text-[#A8B9D2] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search @username, name, or interest..."
                className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] text-sm text-[#172033] dark:text-[#F5F8FB] focus:outline-none focus:border-[#263F65] dark:focus:border-[#CFE5F7]"
              />
            </div>

            {selectedInterest && (
              <button
                type="button"
                onClick={() => setSelectedInterest('')}
                className="h-11 px-4 rounded-xl border border-[#CFE5F7] dark:border-[#263F65] bg-[#EAF4FC] dark:bg-[#263F65] text-[#101D35] dark:text-[#CFE5F7] text-xs font-semibold inline-flex items-center gap-2 w-fit"
              >
                <span>Filter: {selectedInterest}</span>
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Interactive Interest Filter Bar */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedInterest('')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                selectedInterest === ''
                  ? 'bg-[#DDF1FA] border-[#A8B9D2] text-[#101D35] dark:bg-[#CFE5F7] dark:border-[#CFE5F7] dark:text-[#101D35]'
                  : 'bg-white dark:bg-[#172A43] border-[#E4E6EA] dark:border-[#263F65] text-[#737C8B] dark:text-[#A8B9D2] hover:border-[#A8B9D2]'
              }`}
            >
              All interests
            </button>
            {INTEREST_OPTIONS.map((interest) => {
              const active = selectedInterest === interest;
              return (
                <button
                  key={interest}
                  type="button"
                  onClick={() => setSelectedInterest(active ? '' : interest)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#DDF1FA] border-[#A8B9D2] text-[#101D35] dark:bg-[#CFE5F7] dark:border-[#CFE5F7] dark:text-[#101D35]'
                      : 'bg-white dark:bg-[#172A43] border-[#E4E6EA] dark:border-[#263F65] text-[#737C8B] dark:text-[#A8B9D2] hover:border-[#A8B9D2]'
                  }`}
                >
                  {interest}
                </button>
              );
            })}
          </div>
        </div>

        {/* Dedicated "People You May Know" Section */}
        {!query.trim() && !selectedInterest && peopleYouMayKnow.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#263F65] dark:text-[#CFE5F7]" />
                <h2 className="font-display text-base font-bold text-[#172033] dark:text-[#F5F8FB]">
                  People You May Know
                </h2>
              </div>
              <span className="text-xs text-[#737C8B] dark:text-[#A8B9D2]">
                Ranked by shared interests
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {peopleYouMayKnow.slice(0, 6).map((u) => (
                <div
                  key={`pymk-${u.id}`}
                  className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-5 flex flex-col justify-between gap-4"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedUser(u)}
                    className="flex items-start gap-3.5 text-left"
                  >
                    <Avatar name={u.displayName} src={u.avatarUrl} size="lg" isOnline={u.isOnline} />
                    <div className="min-w-0 flex-1">
                      <div className="font-display font-bold text-sm text-[#172033] dark:text-[#F5F8FB] truncate">
                        {u.displayName}
                      </div>
                      <div className="text-xs text-[#737C8B] dark:text-[#A8B9D2] truncate">
                        @{u.username} · <span className="tabular-nums">{u.connectionsCount}</span> connections
                      </div>
                      {u.sharedInterests.length > 0 ? (
                        <div className="text-xs font-semibold text-[#263F65] dark:text-[#CFE5F7] mt-1.5 line-clamp-2">
                          Shared: {u.sharedInterests.join(' · ')}
                        </div>
                      ) : u.interests.length > 0 ? (
                        <div className="text-xs text-[#737C8B] dark:text-[#A8B9D2] mt-1.5 line-clamp-2">
                          Interests: {u.interests.slice(0, 3).join(' · ')}
                        </div>
                      ) : null}
                      {u.bio && (
                        <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2] mt-1 line-clamp-2">
                          {u.bio}
                        </p>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-2">{renderRelationshipActions(u)}</div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Full Registered Directory */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#172033] dark:text-[#F5F8FB]">
              {selectedInterest
                ? `${selectedInterest} Community`
                : query.trim()
                ? 'Search Results'
                : 'All People on CONNECT'}
            </h2>
            <span className="text-xs font-mono tabular-nums text-[#737C8B] dark:text-[#A8B9D2]">
              {users.length} {users.length === 1 ? 'person' : 'people'}
            </span>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-44 rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] animate-pulse"
                />
              ))}
            </div>
          ) : users.length === 0 ? (
            <div className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-10 text-center space-y-2">
              <p className="text-sm font-semibold">No registered users match this filter</p>
              <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2]">
                Try clearing your search or selecting another interest.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-5 flex flex-col justify-between gap-4"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedUser(u)}
                    className="flex items-start gap-3.5 text-left"
                  >
                    <Avatar name={u.displayName} src={u.avatarUrl} size="lg" isOnline={u.isOnline} />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="font-display font-bold text-sm text-[#172033] dark:text-[#F5F8FB] truncate">
                        {u.displayName}
                      </div>
                      <div className="text-xs text-[#737C8B] dark:text-[#A8B9D2] truncate">
                        @{u.username} · <span className="tabular-nums">{u.connectionsCount}</span> connections
                      </div>
                      <div
                        className={`text-[11px] font-semibold ${
                          u.relationship === 'ACCEPTED'
                            ? 'text-[#37866A]'
                            : 'text-[#263F65] dark:text-[#CFE5F7]'
                        }`}
                      >
                        {statusLabel(u.relationship)}
                      </div>
                      {u.sharedInterests.length > 0 ? (
                        <div className="text-xs font-medium text-[#172033] dark:text-[#DDF1FA] line-clamp-2">
                          Shared: {u.sharedInterests.join(' · ')}
                        </div>
                      ) : u.interests.length > 0 ? (
                        <div className="text-xs text-[#737C8B] dark:text-[#A8B9D2] line-clamp-2">
                          {u.interests.slice(0, 4).join(' · ')}
                        </div>
                      ) : null}
                      {u.bio && (
                        <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2] line-clamp-2">
                          {u.bio}
                        </p>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-2">{renderRelationshipActions(u)}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* User Profile Detail Modal */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 bg-[#101D35]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#172A43] border border-[#E4E6EA] dark:border-[#263F65] p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3.5">
                <Avatar
                  name={selectedUser.displayName}
                  src={selectedUser.avatarUrl}
                  size="lg"
                  isOnline={selectedUser.isOnline}
                />
                <div>
                  <h3 className="font-display text-lg font-bold">{selectedUser.displayName}</h3>
                  <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2]">
                    @{selectedUser.username} ·{' '}
                    <span className="tabular-nums">{selectedUser.connectionsCount}</span> connections
                  </p>
                  <p className="text-xs font-semibold text-[#263F65] dark:text-[#CFE5F7] mt-0.5">
                    {statusLabel(selectedUser.relationship)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedUser(null);
                  setShowReportBox(false);
                }}
                className="p-1 text-[#737C8B] dark:text-[#A8B9D2] hover:text-[#172033] dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {selectedUser.bio && (
              <p className="text-sm text-[#737C8B] dark:text-[#A8B9D2] leading-relaxed">
                {selectedUser.bio}
              </p>
            )}

            {selectedUser.interests.length > 0 && (
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[#737C8B] dark:text-[#A8B9D2]">
                  Interests
                </div>
                <p className="text-xs text-[#172033] dark:text-[#F5F8FB] leading-relaxed">
                  {selectedUser.interests.join(' · ')}
                </p>
                {selectedUser.sharedInterests.length > 0 && (
                  <p className="text-xs font-semibold text-[#263F65] dark:text-[#CFE5F7]">
                    Common with you: {selectedUser.sharedInterests.join(' · ')}
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {selectedUser.relationship === 'ACCEPTED' && selectedUser.conversationId && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const cid = selectedUser.conversationId!;
                      setSelectedUser(null);
                      onOpenChat(cid);
                    }}
                    className="flex-1 h-10 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] text-white dark:text-[#101D35] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <MessageSquare className="w-4 h-4" /> Open Private Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveConnection(selectedUser.id)}
                    className="h-10 px-3.5 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <UserMinus className="w-4 h-4" /> Disconnect
                  </button>
                </>
              )}

              {(selectedUser.relationship === 'NONE' || selectedUser.relationship === 'REJECTED') && (
                <button
                  type="button"
                  onClick={() => handleSendRequest(selectedUser.id)}
                  className="flex-1 h-10 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] text-white dark:text-[#101D35] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <UserCheck className="w-4 h-4" /> Send Connection Invite
                </button>
              )}

              {selectedUser.relationship === 'PENDING_SENT' && selectedUser.requestId && (
                <button
                  type="button"
                  onClick={() => handleCancelRequest(selectedUser.requestId!)}
                  className="flex-1 h-10 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Clock className="w-4 h-4" /> Cancel Sent Invitation
                </button>
              )}

              {selectedUser.relationship === 'PENDING_RECEIVED' && selectedUser.requestId && (
                <>
                  <button
                    type="button"
                    onClick={() => handleRespond(selectedUser.requestId!, 'accept')}
                    className="flex-1 h-10 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] text-white dark:text-[#101D35] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Check className="w-4 h-4" /> Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRespond(selectedUser.requestId!, 'reject')}
                    className="h-10 px-4 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] text-xs font-semibold"
                  >
                    Reject
                  </button>
                </>
              )}
            </div>

            <div className="pt-3 border-t border-[#E4E6EA] dark:border-[#263F65] flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => handleBlockUser(selectedUser.id)}
                className="text-[#C45D61] font-semibold inline-flex items-center gap-1.5 hover:underline"
              >
                <ShieldBan className="w-3.5 h-3.5" /> Block user
              </button>
              <button
                type="button"
                onClick={() => setShowReportBox(!showReportBox)}
                className="text-[#737C8B] dark:text-[#A8B9D2] hover:text-[#172033] dark:hover:text-white inline-flex items-center gap-1.5"
              >
                <Flag className="w-3.5 h-3.5" /> Report
              </button>
            </div>

            {showReportBox && (
              <form onSubmit={handleReportUser} className="space-y-2 pt-2">
                <input
                  type="text"
                  required
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  placeholder="Reason for report (spam, harassment, etc.)"
                  className="w-full h-9 px-3 rounded-lg border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] text-xs"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-[#C45D61] text-white text-xs font-semibold"
                >
                  Submit report
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
