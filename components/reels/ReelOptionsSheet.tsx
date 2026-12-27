/**
 * The three-dot menu on a reel.
 *
 * Another account's reel offers Save, Not interested, Report, Copy link, Share,
 * the audio page, the effect page, Follow and the profile. Your own reel offers
 * Archive and Delete instead of Report and Not interested, which is the same
 * split the feed post menu uses.
 */
import { Ionicons } from '@expo/vector-icons';
import { reelTimeAgo, type Reel } from '@/lib/reels';
import { ReelSheet, ReelSheetRow } from './ReelSheet';

type Props = {
  visible: boolean;
  reel: Reel | undefined;
  saved: boolean;
  following: boolean;
  isOwn: boolean;
  canModerate: boolean;
  onClose: () => void;
  onDismiss?: () => void;
  onSave: () => void;
  onNotInterested: () => void;
  onInterested?: () => void;
  onReport: () => void;
  onCopyLink: () => void;
  onShare: () => void;
  /** Saves the reel video to the phone; shown only when the author allows it. */
  onDownload?: () => void;
  onAudio: () => void;
  onEffect: () => void;
  /** Hides the effect row on a reel that used no camera effect. */
  effectId?: string;
  onProfile: () => void;
  onFollow: () => void;
  onEdit: () => void;
  onPrivacy?: () => void;
  /** Own profile Reels viewer: pin or unpin this reel on the profile grid. */
  pinned?: boolean;
  onTogglePin?: () => void;
  onArchive: () => void;
  onDelete: () => void;
  /** The sound state, so the mute tap that left the top bar still exists. */
  muted?: boolean;
  onToggleMute?: () => void;
};

export function ReelOptionsSheet({
  visible,
  reel,
  saved,
  following,
  isOwn,
  canModerate,
  onClose,
  onDismiss,
  onSave,
  onNotInterested,
  onInterested,
  onReport,
  onCopyLink,
  onShare,
  onDownload,
  onAudio,
  onEffect,
  effectId,
  onProfile,
  onFollow,
  onEdit,
  onPrivacy,
  pinned = false,
  onTogglePin,
  onArchive,
  onDelete,
  muted,
  onToggleMute,
}: Props) {
  if (!reel) return null;

  return (
    <ReelSheet
      visible={visible}
      onClose={onClose}
      onDismiss={onDismiss}
      title={`@${reel.username}`}
      subtitle={reelTimeAgo(reel.createdAt)}>

      {isOwn ? (
        <>
          <ReelSheetRow
            icon={<Ionicons name="create-outline" size={21} color="#FFFFFF" />}
            label="Edit"
            onPress={onEdit}
          />
          {onPrivacy ? (
            <ReelSheetRow
              icon={<Ionicons name="lock-closed-outline" size={21} color="#FFFFFF" />}
              label="Privacy settings"
              onPress={onPrivacy}
            />
          ) : null}
          {onTogglePin ? (
            <ReelSheetRow
              icon={<Ionicons name="pin-outline" size={21} color="#FFFFFF" />}
              label={pinned ? 'Unpin from profile' : 'Pin to profile'}
              onPress={onTogglePin}
            />
          ) : null}
          <ReelSheetRow
            icon={<Ionicons name="archive-outline" size={21} color="#FFFFFF" />}
            label="Archive"
            onPress={onArchive}
          />
          <ReelSheetRow
            icon={<Ionicons name="trash-outline" size={21} color="#FF3040" />}
            label="Delete reel"
            destructive
            onPress={onDelete}
          />
          <ReelSheetRow
            icon={<Ionicons name="person-outline" size={21} color="#FFFFFF" />}
            label="Go to profile"
            onPress={onProfile}
          />
          <ReelSheetRow
            icon={<Ionicons name="link-outline" size={21} color="#FFFFFF" />}
            label="Copy link"
            onPress={onCopyLink}
          />
          <ReelSheetRow
            icon={<Ionicons name="share-outline" size={21} color="#FFFFFF" />}
            label="Share to…"
            onPress={onShare}
          />
          {reel.allowDownloads && onDownload ? (
            <ReelSheetRow
              icon={<Ionicons name="download-outline" size={21} color="#FFFFFF" />}
              label="Download"
              onPress={onDownload}
            />
          ) : null}
        </>
      ) : (
        <>
          <ReelSheetRow
            icon={
              <Ionicons
                name={saved ? 'bookmark' : 'bookmark-outline'}
                size={21}
                color="#FFFFFF"
              />
            }
            label={saved ? 'Remove from saved' : 'Save'}
            onPress={onSave}
          />
          {onInterested ? (
            <ReelSheetRow
              icon={<Ionicons name="heart-outline" size={21} color="#FFFFFF" />}
              label="Interested"
              onPress={onInterested}
            />
          ) : null}
          <ReelSheetRow
            icon={<Ionicons name="eye-off-outline" size={21} color="#FFFFFF" />}
            label="Not interested"
            onPress={onNotInterested}
          />
          <ReelSheetRow
            icon={<Ionicons name="flag-outline" size={21} color="#FFFFFF" />}
            label="Report"
            onPress={onReport}
          />
          {canModerate ? (
            <ReelSheetRow
              icon={<Ionicons name="trash-outline" size={21} color="#FF3040" />}
              label="Delete reel as moderator"
              destructive
              onPress={onDelete}
            />
          ) : null}
          <ReelSheetRow
            icon={<Ionicons name="link-outline" size={21} color="#FFFFFF" />}
            label="Copy link"
            onPress={onCopyLink}
          />
          <ReelSheetRow
            icon={<Ionicons name="share-outline" size={21} color="#FFFFFF" />}
            label="Share to…"
            onPress={onShare}
          />
          {reel.allowDownloads && onDownload ? (
            <ReelSheetRow
              icon={<Ionicons name="download-outline" size={21} color="#FFFFFF" />}
              label="Download"
              onPress={onDownload}
            />
          ) : null}
          <ReelSheetRow
            icon={<Ionicons name="musical-notes-outline" size={21} color="#FFFFFF" />}
            label="Audio page"
            value={reel.audio.name}
            onPress={onAudio}
          />
          {effectId ? (
            <ReelSheetRow
              icon={<Ionicons name="sparkles-outline" size={21} color="#FFFFFF" />}
              label="Effect page"
              onPress={onEffect}
            />
          ) : null}
          <ReelSheetRow
            icon={<Ionicons name="person-add-outline" size={21} color="#FFFFFF" />}
            label={following ? `Unfollow ${reel.username}` : `Follow ${reel.username}`}
            onPress={onFollow}
          />
          <ReelSheetRow
            icon={<Ionicons name="person-circle-outline" size={21} color="#FFFFFF" />}
            label="Go to profile"
            onPress={onProfile}
          />
        </>
      )}

      {onToggleMute ? (
        <ReelSheetRow
          icon={
            <Ionicons
              name={muted ? 'volume-mute-outline' : 'volume-high-outline'}
              size={21}
              color="#FFFFFF"
            />
          }
          label={muted ? 'Turn sound on' : 'Turn sound off'}
          onPress={onToggleMute}
        />
      ) : null}
    </ReelSheet>
  );
}
