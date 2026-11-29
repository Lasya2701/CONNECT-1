import React, { useEffect, useRef, useState } from 'react';
import { Bell, Camera, Lock, LogOut, Moon, ShieldBan, Sparkles, Sun, UserCheck } from 'lucide-react';
import { apiRequest, uploadFile } from '../lib/api';
import { INTEREST_OPTIONS, type DiscoverUser, type PrivacySettings, type UserProfile } from '../types/connect';
import { Avatar } from './Avatar';

interface ProfileViewProps {
  currentUser: UserProfile;
  connections: DiscoverUser[];
  onUserUpdated: (user: UserProfile) => void;
  onOpenChat: (conversationId: string) => void;
  onRefreshAll: () => void;
  onLogout: () => void;
  darkMode: boolean;
  onToggleTheme: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  currentUser,
  connections,
  onUserUpdated,
  onOpenChat,
  onRefreshAll,
  onLogout,
  darkMode,
  onToggleTheme,
  onToast,
}) => {
  const [displayName, setDisplayName] = useState(currentUser.displayName);
  const [username, setUsername] = useState(currentUser.username);
  const [bio, setBio] = useState(currentUser.bio);
  const [interests, setInterests] = useState<string[]>(currentUser.interests || []);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingInterests, setSavingInterests] = useState(false);

  const [privacy, setPrivacy] = useState<PrivacySettings>(currentUser.privacy);
  const [blockedUsers, setBlockedUsers] = useState<
    Array<{ id: string; username: string; displayName: string; avatarUrl: string }>
  >([]);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const loadBlocked = async () => {
    try {
      const res = await apiRequest<{
        blocked: Array<{ id: string; username: string; displayName: string; avatarUrl: string }>;
      }>('/api/blocks');
      setBlockedUsers(res.blocked);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadBlocked();
  }, []);

  useEffect(() => {
    setDisplayName(currentUser.displayName);
    setUsername(currentUser.username);
    setBio(currentUser.bio);
    setInterests(currentUser.interests || []);
    setPrivacy(currentUser.privacy);
  }, [currentUser]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/profile', {
        method: 'PATCH',
        body: { displayName, username, bio, interests },
      });
      onUserUpdated(res.user);
      onToast('Profile updated');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const toggleInterest = async (interest: string) => {
    const next = interests.includes(interest)
      ? interests.filter((item) => item !== interest)
      : [...interests, interest];
    setInterests(next);
    setSavingInterests(true);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/profile/interests', {
        method: 'PATCH',
        body: { interests: next },
      });
      onUserUpdated(res.user);
      onToast('Interests updated');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update interests.', 'error');
    } finally {
      setSavingInterests(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = (await uploadFile(file, 'avatar')) as unknown as { user: UserProfile };
      if (res.user) {
        onUserUpdated(res.user);
        onToast('Profile picture updated');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Avatar upload failed.', 'error');
    }
  };

  const handlePrivacyChange = async (patch: Partial<PrivacySettings>) => {
    const next = { ...privacy, ...patch };
    setPrivacy(next);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/profile/privacy', {
        method: 'PATCH',
        body: patch,
      });
      onUserUpdated(res.user);
      onToast('Privacy & notification settings saved');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update settings.', 'error');
    }
  };

  const handleUnblock = async (userId: string) => {
    await apiRequest(`/api/blocks/${userId}`, { method: 'DELETE' });
    loadBlocked();
    onRefreshAll();
    onToast('User unblocked');
  };

  return (
    <div className="h-full overflow-y-auto bg-[#F4F3EF] dark:bg-[#101D35]">
      <div className="max-w-4xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Editorial Header Card */}
        <div className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] overflow-hidden">
          <div className="h-20 bg-gradient-to-r from-[#101D35] via-[#172A43] to-[#263F65]" />
          <div className="px-6 pb-6 -mt-10 flex flex-col sm:flex-row sm:items-end justify-between gap-5">
            <div className="flex flex-col sm:flex-row sm:items-end gap-4">
              <div className="relative w-fit">
                <Avatar
                  name={currentUser.displayName}
                  src={currentUser.avatarUrl}
                  size="xl"
                  isOnline={true}
                  className="ring-4 ring-white dark:ring-[#172A43] rounded-full"
                />
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  aria-label="Change profile picture"
                  className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] text-white dark:text-[#101D35] flex items-center justify-center shadow-md border-2 border-white dark:border-[#172A43]"
                >
                  <Camera className="w-4 h-4" />
                </button>
              </div>
              <div className="pt-2">
                <h1 className="font-display text-xl font-bold text-[#172033] dark:text-[#F5F8FB]">
                  {currentUser.displayName}
                </h1>
                <div className="text-sm text-[#737C8B] dark:text-[#A8B9D2]">
                  @{currentUser.username} ·{' '}
                  <span className="font-mono tabular-nums font-semibold text-[#172033] dark:text-[#CFE5F7]">
                    {connections.length}
                  </span>{' '}
                  connections
                </div>
                <div className="text-xs text-[#737C8B] dark:text-[#A8B9D2] mt-0.5">
                  {currentUser.email}
                </div>
                {interests.length > 0 && (
                  <div className="text-xs font-semibold text-[#263F65] dark:text-[#CFE5F7] mt-1">
                    {interests.join(' · ')}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleTheme}
                className="h-10 px-3.5 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] text-xs font-semibold inline-flex items-center gap-2 hover:bg-[#F5F8FB] dark:hover:bg-[#101D35]"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                {darkMode ? 'Light mode' : 'Dark mode'}
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="h-10 px-3.5 rounded-xl border border-[#C45D61]/40 text-[#C45D61] text-xs font-semibold inline-flex items-center gap-2 hover:bg-[#C45D61]/10"
              >
                <LogOut className="w-4 h-4" /> Log out
              </button>
            </div>
          </div>
        </div>

        {/* Edit Profile */}
        <form
          onSubmit={handleSaveProfile}
          className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-6 space-y-4"
        >
          <h2 className="font-display font-bold text-base">Edit profile</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#737C8B] dark:text-[#A8B9D2]">
                Display name
              </label>
              <input
                type="text"
                required
                maxLength={64}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full h-10 px-3.5 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] text-sm focus:outline-none focus:border-[#263F65]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#737C8B] dark:text-[#A8B9D2]">
                Unique username
              </label>
              <input
                type="text"
                required
                maxLength={32}
                value={username}
                onChange={(e) =>
                  setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))
                }
                className="w-full h-10 px-3.5 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] text-sm focus:outline-none focus:border-[#263F65]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#737C8B] dark:text-[#A8B9D2]">
              Bio
            </label>
            <textarea
              rows={2}
              maxLength={240}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell people about yourself..."
              className="w-full p-3.5 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] text-sm resize-none focus:outline-none focus:border-[#263F65]"
            />
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="h-10 px-5 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] disabled:opacity-50 text-white dark:text-[#101D35] text-xs font-semibold transition-colors"
          >
            {savingProfile ? 'Saving...' : 'Save profile'}
          </button>
        </form>

        {/* Interests Management */}
        <div className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#263F65] dark:text-[#CFE5F7]" />
              <h2 className="font-display font-bold text-base">Your interests</h2>
            </div>
            <span className="text-xs text-[#737C8B] dark:text-[#A8B9D2]">
              {savingInterests ? 'Saving...' : `${interests.length} selected`}
            </span>
          </div>
          <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2]">
            Select interests to improve People You May Know recommendations in Discover. Changes save automatically.
          </p>

          <div className="flex flex-wrap gap-2">
            {INTEREST_OPTIONS.map((interest) => {
              const active = interests.includes(interest);
              return (
                <button
                  key={interest}
                  type="button"
                  onClick={() => toggleInterest(interest)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-[#DDF1FA] border-[#A8B9D2] text-[#101D35] dark:bg-[#CFE5F7] dark:border-[#CFE5F7] dark:text-[#101D35]'
                      : 'bg-[#F5F8FB] dark:bg-[#101D35] border-[#E4E6EA] dark:border-[#263F65] text-[#737C8B] dark:text-[#A8B9D2] hover:border-[#A8B9D2]'
                  }`}
                >
                  {interest}
                </button>
              );
            })}
          </div>
        </div>

        {/* Privacy & Visibility Controls */}
        <div className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#263F65] dark:text-[#CFE5F7]" />
            <h2 className="font-display font-bold text-base">Privacy & visibility</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#737C8B] dark:text-[#A8B9D2]">
                Last seen visibility
              </label>
              <select
                value={privacy.privacyLastSeen}
                onChange={(e) =>
                  handlePrivacyChange({
                    privacyLastSeen: e.target.value as PrivacySettings['privacyLastSeen'],
                  })
                }
                className="w-full h-10 px-3 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] text-sm"
              >
                <option value="everyone">Everyone</option>
                <option value="connections">Accepted connections only</option>
                <option value="nobody">Nobody</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#737C8B] dark:text-[#A8B9D2]">
                Online status visibility
              </label>
              <select
                value={privacy.privacyOnline}
                onChange={(e) =>
                  handlePrivacyChange({
                    privacyOnline: e.target.value as PrivacySettings['privacyOnline'],
                  })
                }
                className="w-full h-10 px-3 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] text-sm"
              >
                <option value="everyone">Everyone</option>
                <option value="connections">Accepted connections only</option>
                <option value="nobody">Nobody</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#737C8B] dark:text-[#A8B9D2]">
                Profile bio visibility
              </label>
              <select
                value={privacy.privacyProfile}
                onChange={(e) =>
                  handlePrivacyChange({
                    privacyProfile: e.target.value as PrivacySettings['privacyProfile'],
                  })
                }
                className="w-full h-10 px-3 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] text-sm"
              >
                <option value="everyone">Everyone in Discover</option>
                <option value="connections">Accepted connections only</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#737C8B] dark:text-[#A8B9D2]">
                Default status audience
              </label>
              <select
                value={privacy.privacyStatus}
                onChange={(e) =>
                  handlePrivacyChange({
                    privacyStatus: e.target.value as PrivacySettings['privacyStatus'],
                  })
                }
                className="w-full h-10 px-3 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] text-sm"
              >
                <option value="connections">All accepted connections</option>
                <option value="except">Connections except selected</option>
                <option value="only">Only selected connections</option>
              </select>
            </div>
          </div>
        </div>

        {/* Notification Preferences */}
        <div className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#263F65] dark:text-[#CFE5F7]" />
            <h2 className="font-display font-bold text-base">Notification settings</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            {(
              [
                ['notifyRequests', 'Connection requests & acceptances'],
                ['notifyMessages', 'Direct messages'],
                ['notifyGroups', 'Group invites & messages'],
                ['notifyCalls', 'Incoming voice & video calls'],
                ['notifyStatus', 'Status view notifications'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between p-3 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] cursor-pointer"
              >
                <span className="text-xs font-medium">{label}</span>
                <input
                  type="checkbox"
                  checked={privacy[key]}
                  onChange={(e) => handlePrivacyChange({ [key]: e.target.checked })}
                  className="w-4 h-4 accent-[#101D35] dark:accent-[#CFE5F7]"
                />
              </label>
            ))}
          </div>
        </div>

        {/* Connections List & Blocked Users */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-6 space-y-3">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#37866A]" />
              <h2 className="font-display font-bold text-base">
                Connections ({connections.length})
              </h2>
            </div>
            {connections.length === 0 ? (
              <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2]">
                No accepted connections yet.
              </p>
            ) : (
              <div className="divide-y divide-[#E4E6EA] dark:divide-[#263F65] max-h-60 overflow-y-auto">
                {connections.map((c) => (
                  <div key={c.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={c.displayName} src={c.avatarUrl} size="sm" isOnline={c.isOnline} />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{c.displayName}</div>
                        <div className="text-[11px] text-[#737C8B] dark:text-[#A8B9D2] truncate">
                          @{c.username}
                        </div>
                      </div>
                    </div>
                    {c.conversationId && (
                      <button
                        type="button"
                        onClick={() => onOpenChat(c.conversationId!)}
                        className="text-xs font-semibold text-[#263F65] dark:text-[#CFE5F7] hover:underline"
                      >
                        Chat
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-6 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldBan className="w-4 h-4 text-[#C45D61]" />
              <h2 className="font-display font-bold text-base">
                Blocked users ({blockedUsers.length})
              </h2>
            </div>
            {blockedUsers.length === 0 ? (
              <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2]">
                You have not blocked anyone.
              </p>
            ) : (
              <div className="divide-y divide-[#E4E6EA] dark:divide-[#263F65] max-h-60 overflow-y-auto">
                {blockedUsers.map((b) => (
                  <div key={b.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={b.displayName} src={b.avatarUrl} size="sm" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{b.displayName}</div>
                        <div className="text-[11px] text-[#737C8B] dark:text-[#A8B9D2] truncate">
                          @{b.username}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUnblock(b.id)}
                      className="text-xs font-semibold text-[#263F65] dark:text-[#CFE5F7] hover:underline"
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
