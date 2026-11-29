import React, { useMemo, useState } from 'react';
import { MessageSquare, Plus, ShieldCheck, Users, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatShortTime } from '../lib/format';
import type { ConversationSummary, DiscoverUser } from '../types/connect';
import { Avatar } from './Avatar';

interface CommunitiesViewProps {
  conversations: ConversationSummary[];
  connections: DiscoverUser[];
  onOpenChat: (conversationId: string) => void;
  onRefreshAll: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const CommunitiesView: React.FC<CommunitiesViewProps> = ({
  conversations,
  connections,
  onOpenChat,
  onRefreshAll,
  onToast,
}) => {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  const groups = useMemo(
    () => conversations.filter((c) => c.type === 'group'),
    [conversations]
  );

  const toggleMember = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      const res = await apiRequest<{ groupId: string }>('/api/groups', {
        method: 'POST',
        body: {
          name: name.trim(),
          description: description.trim(),
          memberIds: selectedIds,
        },
      });
      setShowCreate(false);
      setName('');
      setDescription('');
      setSelectedIds([]);
      onRefreshAll();
      onToast('Group created');
      onOpenChat(res.groupId);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to create group.', 'error');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[#F4F3EF] dark:bg-[#101D35]">
      <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold text-[#172033] dark:text-[#F5F8FB]">
              Groups
            </h1>
            <p className="text-sm text-[#737C8B] dark:text-[#A8B9D2]">
              Private group spaces built strictly from your accepted connections.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="h-10 px-4 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] text-white dark:text-[#101D35] text-xs font-semibold inline-flex items-center gap-2 shrink-0 w-fit transition-colors"
          >
            <Plus className="w-4 h-4" /> Create group
          </button>
        </div>

        {groups.length === 0 ? (
          <div className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#EAF4FC] dark:bg-[#101D35] flex items-center justify-center mx-auto text-[#263F65] dark:text-[#CFE5F7]">
              <Users className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-display font-bold">No group chats yet</h3>
              <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2] max-w-md mx-auto">
                Start a group with your accepted connections to share updates, media, and documents together.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="px-4 py-2 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] text-white dark:text-[#101D35] text-xs font-semibold"
            >
              Create first group
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {groups.map((grp) => (
              <div
                key={grp.id}
                className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-3.5">
                  <Avatar name={grp.name} src={grp.avatarUrl} size="lg" isGroup />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display font-bold text-base truncate">{grp.name}</h3>
                      <span className="text-[11px] font-mono tabular-nums text-[#737C8B] dark:text-[#A8B9D2]">
                        {formatShortTime(grp.lastMessageAt)}
                      </span>
                    </div>
                    <div className="text-xs text-[#737C8B] dark:text-[#A8B9D2] mt-0.5">
                      <span className="tabular-nums">{grp.participants.length}</span> members
                    </div>
                    {grp.description && (
                      <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2] mt-1.5 line-clamp-2">
                        {grp.description}
                      </p>
                    )}
                    <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2] mt-2 truncate">
                      {grp.lastMessagePreview}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#E4E6EA] dark:border-[#263F65]">
                  <div className="flex -space-x-2">
                    {grp.participants.slice(0, 5).map((p) => (
                      <Avatar key={p.id} name={p.displayName} src={p.avatarUrl} size="xs" />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenChat(grp.id)}
                    className="h-9 px-4 rounded-xl bg-[#EAF4FC] hover:bg-[#DDF1FA] dark:bg-[#263F65] dark:hover:bg-[#2F4E7C] text-[#101D35] dark:text-[#CFE5F7] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> Open chat
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Group Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-[#101D35]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateGroup}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#172A43] border border-[#E4E6EA] dark:border-[#263F65] p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg">Create private group</h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-1 text-[#737C8B] dark:text-[#A8B9D2] hover:text-[#172033] dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#172033] dark:text-[#CFE5F7]">
                Group name
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Design Sync, Weekend Trip..."
                className="w-full h-11 px-3.5 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#172033] dark:text-[#CFE5F7]">
                Description (optional)
              </label>
              <input
                type="text"
                maxLength={300}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What is this group about?"
                className="w-full h-11 px-3.5 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] text-sm"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[#172033] dark:text-[#CFE5F7]">
                  Add accepted connections
                </label>
                <span className="text-[11px] text-[#737C8B] dark:text-[#A8B9D2] inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#37866A]" /> Connections only
                </span>
              </div>

              {connections.length === 0 ? (
                <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2] py-3">
                  You don't have any accepted connections yet. You can still create the group and add connections later.
                </p>
              ) : (
                <div className="max-h-48 overflow-y-auto divide-y divide-[#E4E6EA] dark:divide-[#263F65] border border-[#E4E6EA] dark:border-[#263F65] rounded-xl">
                  {connections.map((c) => (
                    <label
                      key={c.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-[#F5F8FB] dark:hover:bg-[#101D35]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={c.displayName} src={c.avatarUrl} size="xs" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{c.displayName}</div>
                          <div className="text-[11px] text-[#737C8B] dark:text-[#A8B9D2] truncate">
                            @{c.username}
                          </div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(c.id)}
                        onChange={() => toggleMember(c.id)}
                        className="accent-[#101D35] dark:accent-[#CFE5F7]"
                      />
                    </label>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={creating || !name.trim()}
              className="w-full h-11 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] disabled:opacity-50 text-white dark:text-[#101D35] text-sm font-semibold"
            >
              {creating ? 'Creating group...' : 'Create group'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
