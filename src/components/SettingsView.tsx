import React, { useEffect, useState } from 'react';
import {
  Bell,
  Copy,
  Lock,
  LogOut,
  Moon,
  Palette,
  ShieldBan,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { PrivacySettings, UserProfile } from '../types/connect';
import { Avatar } from './Avatar';

interface SettingsViewProps {
  currentUser: UserProfile;
  connectionsCount: number;
  darkMode: boolean;
  onToggleTheme: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onRefreshAll: () => void;
  onOpenProfile: () => void;
  onLogout: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  currentUser,
  connectionsCount,
  darkMode,
  onToggleTheme,
  onUserUpdated,
  onRefreshAll,
  onOpenProfile,
  onLogout,
  onToast,
}) => {
  const [privacy, setPrivacy] = useState<PrivacySettings>(currentUser.privacy);
  const [blockedUsers, setBlockedUsers] = useState<
    Array<{ id: string; username: string; displayName: string; avatarUrl: string }>
  >([]);

  useEffect(() => {
    setPrivacy(currentUser.privacy);
  }, [currentUser.privacy]);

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

  const handlePrivacyChange = async (patch: Partial<PrivacySettings>) => {
    const next = { ...privacy, ...patch };
    setPrivacy(next);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/profile/privacy', {
        method: 'PATCH',
        body: patch,
      });
      onUserUpdated(res.user);
      onToast('Settings saved');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save settings.', 'error');
    }
  };

  const handleUnblock = async (userId: string) => {
    try {
      await apiRequest(`/api/blocks/${userId}`, { method: 'DELETE' });
      loadBlocked();
      onRefreshAll();
      onToast('User unblocked');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to unblock user.', 'error');
    }
  };

  const copyHandle = () => {
    navigator.clipboard.writeText(`@${currentUser.username}`).catch(() => {});
    onToast('Username handle copied');
  };

  return (
    <div className="h-full overflow-y-auto bg-[#F4F3EF] dark:bg-[#101D35]">
      <div className="max-w-4xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-[#172033] dark:text-[#F5F8FB]">
            Settings
          </h1>
          <p className="text-sm text-[#737C8B] dark:text-[#A8B9D2]">
            Manage your account, privacy boundaries, notification preferences, and workspace appearance.
          </p>
        </div>

        {/* Account & Profile Shortcut */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-5 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#263F65] dark:text-[#CFE5F7]">
              <User className="w-4 h-4" />
              <span>Account</span>
            </div>

            <div className="flex items-center gap-3.5">
              <Avatar
                name={currentUser.displayName}
                src={currentUser.avatarUrl}
                size="md"
                isOnline={true}
              />
              <div className="min-w-0 flex-1">
                <div className="font-display font-bold text-sm text-[#172033] dark:text-white truncate">
                  {currentUser.displayName}
                </div>
                <div className="text-xs text-[#737C8B] dark:text-[#A8B9D2] truncate">
                  {currentUser.email}
                </div>
                <div className="text-[11px] text-[#263F65] dark:text-[#CFE5F7] mt-0.5">
                  Signed in via {currentUser.authProvider === 'google' ? 'Google Sign-In' : 'Email & Password'}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[#E4E6EA] dark:border-[#263F65] text-xs">
              <span className="text-[#737C8B] dark:text-[#A8B9D2]">
                Handle: <span className="font-semibold text-[#172033] dark:text-white">@{currentUser.username}</span>
              </span>
              <button
                type="button"
                onClick={copyHandle}
                className="inline-flex items-center gap-1 font-semibold text-[#263F65] dark:text-[#CFE5F7] hover:underline"
              >
                <Copy className="w-3.5 h-3.5" /> Copy
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#263F65] dark:text-[#CFE5F7]">
                <Palette className="w-4 h-4" />
                <span>Appearance</span>
              </div>
              <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2] leading-relaxed">
                Switch between Warm Ivory & Soft White light mode and Midnight Navy dark mode. Individual chat themes and custom wallpapers remain independent.
              </p>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-[#F5F8FB] dark:bg-[#101D35] border border-[#E4E6EA] dark:border-[#263F65]">
              <div className="flex items-center gap-2.5 text-xs font-semibold text-[#172033] dark:text-[#F5F8FB]">
                {darkMode ? <Moon className="w-4 h-4 text-[#CFE5F7]" /> : <Sun className="w-4 h-4 text-[#263F65]" />}
                <span>{darkMode ? 'Midnight Navy Dark' : 'Warm Ivory Light'}</span>
              </div>
              <button
                type="button"
                onClick={onToggleTheme}
                className="h-8 px-3.5 rounded-lg bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] text-white dark:text-[#101D35] text-xs font-semibold transition-colors"
              >
                Switch to {darkMode ? 'Light' : 'Dark'}
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenProfile}
              className="h-9 px-4 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] text-xs font-semibold text-[#172033] dark:text-[#F5F8FB] hover:bg-[#EAF4FC] dark:hover:bg-[#263F65] w-fit transition-colors"
            >
              Edit public profile & interests ({connectionsCount} connections)
            </button>
          </div>
        </section>

        {/* Privacy Controls */}
        <section className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-6 space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#263F65] dark:text-[#CFE5F7]">
            <Lock className="w-4 h-4" />
            <span>Privacy</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#172033] dark:text-[#F5F8FB]">
                Last seen visibility
              </label>
              <select
                value={privacy.privacyLastSeen}
                onChange={(e) =>
                  handlePrivacyChange({
                    privacyLastSeen: e.target.value as PrivacySettings['privacyLastSeen'],
                  })
                }
                className="w-full h-10 px-3 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] text-sm text-[#172033] dark:text-white"
              >
                <option value="everyone">Everyone</option>
                <option value="connections">Accepted connections only</option>
                <option value="nobody">Nobody</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#172033] dark:text-[#F5F8FB]">
                Online status visibility
              </label>
              <select
                value={privacy.privacyOnline}
                onChange={(e) =>
                  handlePrivacyChange({
                    privacyOnline: e.target.value as PrivacySettings['privacyOnline'],
                  })
                }
                className="w-full h-10 px-3 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] text-sm text-[#172033] dark:text-white"
              >
                <option value="everyone">Everyone</option>
                <option value="connections">Accepted connections only</option>
                <option value="nobody">Nobody</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#172033] dark:text-[#F5F8FB]">
                Profile bio visibility
              </label>
              <select
                value={privacy.privacyProfile}
                onChange={(e) =>
                  handlePrivacyChange({
                    privacyProfile: e.target.value as PrivacySettings['privacyProfile'],
                  })
                }
                className="w-full h-10 px-3 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] text-sm text-[#172033] dark:text-white"
              >
                <option value="everyone">Everyone in Discover</option>
                <option value="connections">Accepted connections only</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#172033] dark:text-[#F5F8FB]">
                Default status audience
              </label>
              <select
                value={privacy.privacyStatus}
                onChange={(e) =>
                  handlePrivacyChange({
                    privacyStatus: e.target.value as PrivacySettings['privacyStatus'],
                  })
                }
                className="w-full h-10 px-3 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] text-sm text-[#172033] dark:text-white"
              >
                <option value="connections">All accepted connections</option>
                <option value="except">Connections except selected</option>
                <option value="only">Only selected connections</option>
              </select>
            </div>
          </div>

          {blockedUsers.length > 0 && (
            <div className="pt-4 border-t border-[#E4E6EA] dark:border-[#263F65] space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#C45D61]">
                <ShieldBan className="w-4 h-4" />
                <span>Blocked Users ({blockedUsers.length})</span>
              </div>
              <div className="divide-y divide-[#E4E6EA] dark:divide-[#263F65] rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35]">
                {blockedUsers.map((b) => (
                  <div key={b.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={b.displayName} src={b.avatarUrl} size="xs" />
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
            </div>
          )}
        </section>

        {/* Notifications */}
        <section className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-6 space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#263F65] dark:text-[#CFE5F7]">
            <Bell className="w-4 h-4" />
            <span>Notifications</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                className="flex items-center justify-between p-3.5 rounded-xl border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#101D35] cursor-pointer"
              >
                <span className="text-xs font-medium text-[#172033] dark:text-[#F5F8FB]">
                  {label}
                </span>
                <input
                  type="checkbox"
                  checked={privacy[key]}
                  onChange={(e) => handlePrivacyChange({ [key]: e.target.checked })}
                  className="w-4 h-4 accent-[#101D35] dark:accent-[#CFE5F7]"
                />
              </label>
            ))}
          </div>
        </section>

        {/* Security & Sign out */}
        <section className="rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#37866A]">
              <ShieldCheck className="w-4 h-4" />
              <span>Security</span>
            </div>
            <p className="text-xs text-[#737C8B] dark:text-[#A8B9D2] max-w-xl">
              Your account uses verified Firebase authentication, mutual-acceptance messaging gates, and private owner-only storage for custom chat wallpapers.
            </p>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="h-10 px-4 rounded-xl border border-[#C45D61]/40 text-[#C45D61] hover:bg-[#C45D61]/10 text-xs font-semibold inline-flex items-center gap-2 shrink-0 w-fit transition-colors"
          >
            <LogOut className="w-4 h-4" /> Sign out
          </button>
        </section>
      </div>
    </div>
  );
};
