import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  Image as ImageIcon,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Plus,
  Trash2,
  Type,
  Video,
  X,
} from 'lucide-react';
import { apiRequest, uploadFile } from '../lib/api';
import { formatDuration, formatMessageTime, formatShortTime } from '../lib/format';
import type { CallRecordItem, DiscoverUser, StatusItem, StatusPrivacyMode, UserProfile } from '../types/connect';
import { Avatar } from './Avatar';

const BG_SWATCHES = ['#101D35', '#172A43', '#263F65', '#37866A', '#3D3B6B', '#3E352B'];

interface UpdatesViewProps {
  currentUser: UserProfile;
  connections: DiscoverUser[];
  onStartCall: (
    peer: { id: string; username: string; displayName: string; avatarUrl: string },
    callType: 'audio' | 'video'
  ) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const UpdatesView: React.FC<UpdatesViewProps> = ({
  currentUser,
  connections,
  onStartCall,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<'statuses' | 'calls'>('statuses');
  const [statuses, setStatuses] = useState<StatusItem[]>([]);
  const [calls, setCalls] = useState<CallRecordItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [showCreate, setShowCreate] = useState(false);
  const [statusType, setStatusType] = useState<'text' | 'image' | 'video'>('text');
  const [textContent, setTextContent] = useState('');
  const [caption, setCaption] = useState('');
  const [bgColor, setBgColor] = useState(BG_SWATCHES[0]);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState('');
  const [privacyMode, setPrivacyMode] = useState<StatusPrivacyMode>(currentUser.privacy.privacyStatus);
  const [audienceIds, setAudienceIds] = useState<string[]>(currentUser.privacy.statusAudienceIds);
  const [submitting, setSubmitting] = useState(false);

  const [viewingStatus, setViewingStatus] = useState<StatusItem | null>(null);
  const [showViewersFor, setShowViewersFor] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fetchUpdates = async () => {
    setLoading(true);
    try {
      const [stRes, callRes] = await Promise.all([
        apiRequest<{ statuses: StatusItem[] }>('/api/statuses'),
        apiRequest<{ calls: CallRecordItem[] }>('/api/calls'),
      ]);
      setStatuses(stRes.statuses);
      setCalls(callRes.calls);
    } catch {
      // handled
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUpdates();
  }, []);

  const myStatuses = useMemo(
    () => statuses.filter((s) => s.userId === currentUser.id),
    [statuses, currentUser.id]
  );

  const peerStatuses = useMemo(
    () => statuses.filter((s) => s.userId !== currentUser.id),
    [statuses, currentUser.id]
  );

  const handleOpenStatus = async (st: StatusItem) => {
    setViewingStatus(st);
    if (st.userId !== currentUser.id && !st.viewedByMe) {
      await apiRequest(`/api/statuses/${st.id}/view`, { method: 'POST' }).catch(() => {});
      setStatuses((prev) =>
        prev.map((item) => (item.id === st.id ? { ...item, viewedByMe: true } : item))
      );
    }
  };

  const handleCreateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      let mediaUrl = '';
      if (statusType !== 'text') {
        if (!mediaFile) {
          onToast('Please choose an image or video file.', 'error');
          setSubmitting(false);
          return;
        }
        const uploaded = await uploadFile(mediaFile, 'status');
        mediaUrl = uploaded.url;
      }

      await apiRequest('/api/statuses', {
        method: 'POST',
        body: {
          type: statusType,
          content: statusType === 'text' ? textContent : '',
          caption,
          mediaUrl,
          bgColor,
          privacyMode,
          audienceIds,
        },
      });

      setShowCreate(false);
      setTextContent('');
      setCaption('');
      setMediaFile(null);
      setMediaPreview('');
      onToast('Status published (expires in 24h)');
      fetchUpdates();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to post status.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteStatus = async (id: string) => {
    try {
      await apiRequest(`/api/statuses/${id}`, { method: 'DELETE' });
      if (viewingStatus?.id === id) setViewingStatus(null);
      fetchUpdates();
      onToast('Status deleted');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to delete status.', 'error');
    }
  };

  const toggleAudienceId = (uid: string) => {
    setAudienceIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  return (
    <div className="h-full overflow-y-auto bg-[#F4F3EF] dark:bg-[#101D35]">
      <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold text-[#172033] dark:text-[#F5F8FB]">
              Updates & Calls
            </h1>
            <p className="text-sm text-[#737C8B] dark:text-[#A8B9D2]">
              24-hour status updates shared only with your chosen connections, plus your call log.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="h-10 px-4 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] text-white dark:text-[#101D35] text-xs font-semibold inline-flex items-center gap-2 shrink-0 w-fit transition-colors"
          >
            <Plus className="w-4 h-4" /> Add status update
          </button>
        </div>

        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#EAF4FC] dark:bg-[#172A43] border border-[#CFE5F7] dark:border-[#263F65] w-fit">
          <button
            type="button"
            onClick={() => setSubTab('statuses')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              subTab === 'statuses'
                ? 'bg-[#101D35] text-white dark:bg-[#CFE5F7] dark:text-[#101D35] shadow-xs'
                : 'text-[#263F65] dark:text-[#A8B9D2]'
            }`}
          >
            Status Updates
          </button>
          <button
            type="button"
            onClick={() => setSubTab('calls')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              subTab === 'calls'
                ? 'bg-[#101D35] text-white dark:bg-[#CFE5F7] dark:text-[#101D35] shadow-xs'
                : 'text-[#263F65] dark:text-[#A8B9D2]'
            }`}
          >
            Call History ({calls.length})
          </button>
        </div>

        {subTab === 'statuses' ? (
          <div className="space-y-8">
            {/* My Statuses */}
            <section className="space-y-3">
              <h2 className="text-sm font-display font-bold text-[#172033] dark:text-[#F5F8FB]">
                My Status
              </h2>
              {myStatuses.length === 0 ? (
                <div className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <Avatar name={currentUser.displayName} src={currentUser.avatarUrl} size="md" />
                    <div>
                      <div className="text-sm font-display font-bold">Share a moment</div>
                      <div className="text-xs text-[#737C8B] dark:text-[#A8B9D2]">
                        Post text, photos, or video statuses that expire after 24 hours.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCreate(true)}
                    className="h-9 px-4 rounded-xl bg-[#101D35] dark:bg-[#CFE5F7] text-white dark:text-[#101D35] text-xs font-semibold"
                  >
                    Create
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {myStatuses.map((st) => (
                    <div
                      key={st.id}
                      className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] overflow-hidden flex flex-col"
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenStatus(st)}
                        className="h-40 w-full relative flex items-center justify-center p-4 text-left overflow-hidden"
                        style={st.type === 'text' ? { backgroundColor: st.bgColor } : undefined}
                      >
                        {st.type === 'image' && (
                          <img
                            src={st.mediaUrl}
                            alt={st.caption || 'Status'}
                            className="absolute inset-0 w-full h-full object-cover"
                          />
                        )}
                        {st.type === 'video' && (
                          <video
                            src={st.mediaUrl}
                            className="absolute inset-0 w-full h-full object-cover"
                          />
                        )}
                        {st.type === 'text' && (
                          <p className="text-white font-display font-semibold text-sm text-center line-clamp-4">
                            {st.content}
                          </p>
                        )}
                      </button>

                      <div className="p-3.5 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-semibold text-[#172033] dark:text-[#F5F8FB]">
                            {formatShortTime(st.createdAt)} · {formatMessageTime(st.createdAt)}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setShowViewersFor(showViewersFor === st.id ? null : st.id)
                            }
                            className="text-[#263F65] dark:text-[#CFE5F7] inline-flex items-center gap-1 mt-0.5 font-semibold"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span className="tabular-nums">{st.viewsCount}</span> views
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteStatus(st.id)}
                          aria-label="Delete status"
                          className="p-2 rounded-lg text-[#737C8B] hover:text-[#C45D61] hover:bg-[#C45D61]/10"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {showViewersFor === st.id && (
                        <div className="px-3.5 pb-3.5 pt-2 border-t border-[#E4E6EA] dark:border-[#263F65] space-y-1.5">
                          <div className="text-[11px] font-semibold text-[#737C8B] dark:text-[#A8B9D2]">
                            Viewed by
                          </div>
                          {st.viewers && st.viewers.length > 0 ? (
                            st.viewers.map((v) => (
                              <div key={v.viewerId} className="flex items-center justify-between text-xs">
                                <span className="truncate">{v.displayName}</span>
                                <span className="text-[11px] font-mono tabular-nums text-[#737C8B] dark:text-[#A8B9D2]">
                                  {formatMessageTime(v.viewedAt)}
                                </span>
                              </div>
                            ))
                          ) : (
                            <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2]">
                              No views yet
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Connections' Statuses */}
            <section className="space-y-3">
              <h2 className="text-sm font-display font-bold text-[#172033] dark:text-[#F5F8FB]">
                Recent from connections
              </h2>
              {loading ? (
                <div className="h-32 rounded-2xl bg-white dark:bg-[#172A43] border border-[#E4E6EA] dark:border-[#263F65] animate-pulse" />
              ) : peerStatuses.length === 0 ? (
                <div className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-8 text-center text-sm text-[#737C8B] dark:text-[#A8B9D2]">
                  No active status updates from your connections in the last 24 hours.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {peerStatuses.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => handleOpenStatus(st)}
                      className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] overflow-hidden text-left hover:border-[#A8B9D2] transition-colors"
                    >
                      <div
                        className="h-44 relative flex items-center justify-center p-4"
                        style={st.type === 'text' ? { backgroundColor: st.bgColor } : undefined}
                      >
                        {st.type === 'image' && (
                          <img
                            src={st.mediaUrl}
                            alt={st.caption || st.user.displayName}
                            className="absolute inset-0 w-full h-full object-cover"
                          />
                        )}
                        {st.type === 'video' && (
                          <video
                            src={st.mediaUrl}
                            className="absolute inset-0 w-full h-full object-cover"
                          />
                        )}
                        {st.type === 'text' && (
                          <p className="text-white font-display font-semibold text-sm text-center line-clamp-5">
                            {st.content}
                          </p>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-[#101D35]/85 via-transparent to-transparent" />
                        <div className="absolute bottom-3 left-3 right-3 flex items-center gap-2.5 text-white">
                          <div
                            className={`p-0.5 rounded-full ${
                              st.viewedByMe ? 'bg-[#A8B9D2]' : 'bg-[#CFE5F7]'
                            }`}
                          >
                            <Avatar name={st.user.displayName} src={st.user.avatarUrl} size="sm" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{st.user.displayName}</div>
                            <div className="text-[11px] text-[#DDF1FA]">
                              {formatMessageTime(st.createdAt)}
                            </div>
                          </div>
                        </div>
                      </div>
                      {st.caption && (
                        <div className="px-3.5 py-2.5 text-xs text-[#737C8B] dark:text-[#A8B9D2] truncate">
                          {st.caption}
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : (
          <div className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] divide-y divide-[#E4E6EA] dark:divide-[#263F65]">
            {calls.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#737C8B] dark:text-[#A8B9D2]">
                No audio or video calls recorded yet. Start a call from any connection chat.
              </div>
            ) : (
              calls.map((c) => {
                const durSec =
                  c.answeredAt && c.endedAt ? Math.round((c.endedAt - c.answeredAt) / 1000) : 0;
                return (
                  <div key={c.id} className="p-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={c.peer.displayName} src={c.peer.avatarUrl} size="md" />
                      <div className="min-w-0">
                        <div className="font-semibold text-sm truncate">{c.peer.displayName}</div>
                        <div className="text-xs text-[#737C8B] dark:text-[#A8B9D2] flex items-center gap-1.5">
                          {c.status === 'missed' || c.status === 'rejected' ? (
                            <PhoneMissed className="w-3.5 h-3.5 text-[#C45D61]" />
                          ) : c.direction === 'incoming' ? (
                            <PhoneIncoming className="w-3.5 h-3.5 text-[#37866A]" />
                          ) : (
                            <PhoneOutgoing className="w-3.5 h-3.5 text-[#263F65] dark:text-[#CFE5F7]" />
                          )}
                          <span>
                            {c.callType === 'video' ? 'Video' : 'Audio'} · {c.status}
                            {durSec > 0 ? ` (${formatDuration(durSec)})` : ''}
                          </span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            {formatShortTime(c.startedAt)} {formatMessageTime(c.startedAt)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onStartCall(c.peer, 'audio')}
                        aria-label="Audio call"
                        className="w-9 h-9 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] flex items-center justify-center text-[#172033] dark:text-[#CFE5F7] hover:bg-[#EAF4FC] dark:hover:bg-[#263F65]"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartCall(c.peer, 'video')}
                        aria-label="Video call"
                        className="w-9 h-9 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] flex items-center justify-center text-[#172033] dark:text-[#CFE5F7] hover:bg-[#EAF4FC] dark:hover:bg-[#263F65]"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Create Status Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-[#101D35]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateStatus}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#172A43] border border-[#E4E6EA] dark:border-[#263F65] p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg">Post a 24-hour status</h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-1 text-[#737C8B] dark:text-[#A8B9D2] hover:text-[#172033] dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#EAF4FC] dark:bg-[#101D35]">
              <button
                type="button"
                onClick={() => setStatusType('text')}
                className={`py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                  statusType === 'text'
                    ? 'bg-[#101D35] text-white dark:bg-[#CFE5F7] dark:text-[#101D35]'
                    : 'text-[#263F65] dark:text-[#A8B9D2]'
                }`}
              >
                <Type className="w-3.5 h-3.5" /> Text
              </button>
              <button
                type="button"
                onClick={() => setStatusType('image')}
                className={`py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                  statusType === 'image'
                    ? 'bg-[#101D35] text-white dark:bg-[#CFE5F7] dark:text-[#101D35]'
                    : 'text-[#263F65] dark:text-[#A8B9D2]'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" /> Photo
              </button>
              <button
                type="button"
                onClick={() => setStatusType('video')}
                className={`py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                  statusType === 'video'
                    ? 'bg-[#101D35] text-white dark:bg-[#CFE5F7] dark:text-[#101D35]'
                    : 'text-[#263F65] dark:text-[#A8B9D2]'
                }`}
              >
                <Video className="w-3.5 h-3.5" /> Video
              </button>
            </div>

            {statusType === 'text' ? (
              <div className="space-y-3">
                <textarea
                  rows={4}
                  required
                  maxLength={1000}
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value)}
                  placeholder="Share an update with your connections..."
                  style={{ backgroundColor: bgColor }}
                  className="w-full rounded-2xl p-4 text-white placeholder:text-white/60 text-base font-display font-semibold focus:outline-none"
                />
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#737C8B] dark:text-[#A8B9D2]">Background:</span>
                  {BG_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setBgColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-6 h-6 rounded-full ${
                        bgColor === c ? 'ring-2 ring-[#263F65] dark:ring-[#CFE5F7] ring-offset-2' : ''
                      }`}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={statusType === 'image' ? 'image/*' : 'video/*'}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setMediaFile(f);
                      setMediaPreview(URL.createObjectURL(f));
                    }
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full h-36 rounded-2xl border border-dashed border-[#A8B9D2] dark:border-[#263F65] flex flex-col items-center justify-center gap-2 text-xs text-[#737C8B] dark:text-[#A8B9D2] hover:bg-[#F5F8FB] dark:hover:bg-[#101D35] overflow-hidden"
                >
                  {mediaPreview ? (
                    statusType === 'image' ? (
                      <img src={mediaPreview} alt="Preview" className="w-full h-full object-cover" />
                    ) : (
                      <video src={mediaPreview} className="w-full h-full object-cover" />
                    )
                  ) : (
                    <span>Click to select a {statusType} file</span>
                  )}
                </button>
                <input
                  type="text"
                  maxLength={300}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Add a caption (optional)"
                  className="w-full h-10 px-3.5 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] text-sm"
                />
              </div>
            )}

            <div className="space-y-2 pt-2 border-t border-[#E4E6EA] dark:border-[#263F65]">
              <label className="block text-xs font-semibold text-[#172033] dark:text-[#CFE5F7]">
                Who can see this status
              </label>
              <select
                value={privacyMode}
                onChange={(e) => setPrivacyMode(e.target.value as StatusPrivacyMode)}
                className="w-full h-10 px-3 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] text-xs font-medium"
              >
                <option value="connections">All accepted connections</option>
                <option value="except">My connections except...</option>
                <option value="only">Only share with...</option>
              </select>

              {privacyMode !== 'connections' && connections.length > 0 && (
                <div className="max-h-32 overflow-y-auto space-y-1.5 pt-1">
                  {connections.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={audienceIds.includes(c.id)}
                        onChange={() => toggleAudienceId(c.id)}
                        className="accent-[#101D35] dark:accent-[#CFE5F7]"
                      />
                      <span>
                        {c.displayName} (@{c.username})
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] disabled:opacity-50 text-white dark:text-[#101D35] text-sm font-semibold"
            >
              {submitting ? 'Publishing...' : 'Publish status'}
            </button>
          </form>
        </div>
      )}

      {/* Fullscreen Story Viewer Modal */}
      {viewingStatus && (
        <div className="fixed inset-0 z-50 bg-[#101D35]/95 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl overflow-hidden bg-[#172A43] text-white relative border border-[#263F65]">
            <div className="absolute top-0 inset-x-0 z-10 p-4 bg-gradient-to-b from-[#101D35]/80 to-transparent flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Avatar
                  name={viewingStatus.user.displayName}
                  src={viewingStatus.user.avatarUrl}
                  size="sm"
                />
                <div>
                  <div className="text-sm font-semibold">{viewingStatus.user.displayName}</div>
                  <div className="text-[11px] text-[#CFE5F7]">
                    {formatShortTime(viewingStatus.createdAt)} ·{' '}
                    {formatMessageTime(viewingStatus.createdAt)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingStatus(null)}
                className="p-1.5 rounded-full bg-[#101D35]/60 hover:bg-[#101D35] text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div
              className="min-h-[460px] flex items-center justify-center p-6"
              style={
                viewingStatus.type === 'text' ? { backgroundColor: viewingStatus.bgColor } : undefined
              }
            >
              {viewingStatus.type === 'text' && (
                <p className="text-xl font-display font-bold text-center leading-relaxed">
                  {viewingStatus.content}
                </p>
              )}
              {viewingStatus.type === 'image' && (
                <img
                  src={viewingStatus.mediaUrl}
                  alt={viewingStatus.caption || 'Status'}
                  className="max-h-[70vh] w-full object-contain"
                />
              )}
              {viewingStatus.type === 'video' && (
                <video
                  src={viewingStatus.mediaUrl}
                  controls
                  autoPlay
                  className="max-h-[70vh] w-full"
                />
              )}
            </div>

            {viewingStatus.caption && (
              <div className="p-4 bg-[#101D35]/90 text-sm text-center text-[#F5F8FB]">
                {viewingStatus.caption}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
