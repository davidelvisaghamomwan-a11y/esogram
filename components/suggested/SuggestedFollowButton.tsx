/**
 * The one Follow button used by a suggested card and a suggested row.
 *
 * Public account: Follow -> Following at once.
 * Private account: Follow -> Requested, and an Accept changes it to Following.
 * Tapping Following or Requested asks first, then removes the follow/request.
 */
import { Pressable, StyleSheet, Text } from 'react-native';
import type { SuggestedUser } from '@/data/mockSuggested';
import { useSuggestedPalette } from '@/lib/suggestedTheme';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { confirm } from '@/utils/confirm';
import { useSuggestedStore } from '@/store/suggestedStore';

export function SuggestedFollowButton({
  user,
  stateOverride,
  onFollow,
  onUnfollow,
  fullWidth = false,
  busy = false,
  large = false,
}: {
  user: SuggestedUser;
  /** The section keeps Following on screen for one second before the card leaves. */
  stateOverride?: 'follow' | 'following' | 'requested';
  onFollow?: () => void;
  onUnfollow?: () => void;
  fullWidth?: boolean;
  busy?: boolean;
  large?: boolean;
}) {
  const palette = useSuggestedPalette();
  const state =
    stateOverride ?? (user.isFollowing ? 'following' : user.isRequested ? 'requested' : 'follow');
  const label = busy ? 'Following…' :
    state === 'following'
      ? 'Following'
      : state === 'requested'
        ? 'Requested'
        : user.followsYou
          ? 'Follow Back'
          : 'Follow';

  const press = async () => {
    if (!guardRestrictedAction('follow')) return;
    if (state === 'follow') {
      if (onFollow) {
        onFollow();
      } else {
        useSuggestedStore.getState().followUser(user.username);
      }
      return;
    }

    const ok = await confirm({
      title: state === 'requested' ? `Cancel the request to @${user.username}?` : `Unfollow @${user.username}?`,
      message:
        state === 'requested'
          ? 'They will not be told.'
          : 'Their posts leave your feed, and this suggestion stays on screen.',
      confirmLabel: state === 'requested' ? 'Cancel request' : 'Unfollow',
      cancelLabel: 'Keep',
      destructive: true,
    });
    if (!ok) return;
    if (onUnfollow) onUnfollow();
    else useSuggestedStore.getState().unfollowUser(user.username);
  };

  const primary = state === 'follow';

  return (
    <Pressable
      onPress={() => void press()}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${user.username}`}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: primary ? palette.follow : palette.following,
          opacity: pressed ? 0.72 : 1,
        },
        fullWidth && styles.fullWidth,
        large && styles.large,
      ]}>
      <Text style={[styles.label, { color: primary ? palette.followText : palette.followingText }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minWidth: 92,
    height: 32,
    borderRadius: 8,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullWidth: { alignSelf: 'stretch', width: '100%' },
  large: { minHeight: 48 },
  label: { fontSize: 14, fontWeight: '700' },
});
