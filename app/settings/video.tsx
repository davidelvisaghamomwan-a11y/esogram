/**
 * Video settings — /settings/video
 *
 * Deep link: esogram://settings/video
 *
 * Three choices, all saved on the device in `store/feedVideoStore.ts`:
 *   - Autoplay: a visible feed video starts on its own. OFF shows Play.
 *   - Data saver: ask for 480p instead of 1080p.
 *   - Mute by default: every feed video starts silent. The speaker on a card
 *     changes this global choice, so the next video keeps it.
 *
 * The same switches also live under Settings → Data and storage; both screens
 * read and write the same store, so they can never disagree.
 */
import { useFeedVideoStore } from '@/store/feedVideoStore';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';

export default function VideoSettingsScreen() {
  const autoplay = useFeedVideoStore((state) => state.autoplay);
  const dataSaver = useFeedVideoStore((state) => state.dataSaver);
  const muted = useFeedVideoStore((state) => state.isMutedGlobal);
  const showVideoHeaderOverlay = useFeedVideoStore((state) => state.showVideoHeaderOverlay);
  const setAutoplay = useFeedVideoStore((state) => state.setAutoplay);
  const setDataSaver = useFeedVideoStore((state) => state.setDataSaver);
  const setMuted = useFeedVideoStore((state) => state.setMuted);
  const setShowVideoHeaderOverlay = useFeedVideoStore((state) => state.setShowVideoHeaderOverlay);

  return (
    <SettingsScreen title="Video">
      <SectionHeader title="Playback" />
      <SettingsGroup footer="Only one feed video plays at a time. It pauses when it leaves the screen or the app goes to the background.">
        <SettingsToggleRow
          title="Autoplay videos in feed"
          subtitle="Play a visible video without a tap."
          icon="play-circle-outline"
          value={autoplay}
          onChange={setAutoplay}
        />
        <SettingsToggleRow
          title="Muted by default"
          subtitle="A feed video starts silent. Tap the speaker to hear it."
          icon="volume-mute-outline"
          value={muted}
          onChange={setMuted}
        />
      </SettingsGroup>

      <SectionHeader title="Video header" />
      <SettingsGroup footer="When this is on, a video clip shows the avatar, username and audio line over the top-left of the clip. Tap the username to open the profile.">
        <SettingsToggleRow
          title="Username over videos"
          subtitle="Show the clickable account name on top of feed video clips."
          icon="person-circle-outline"
          value={showVideoHeaderOverlay}
          onChange={setShowVideoHeaderOverlay}
        />
      </SettingsGroup>

      <SectionHeader title="Data" />
      <SettingsGroup footer="Data saver asks the server for the smaller file. A file without a smaller version still plays.">
        <SettingsToggleRow
          title="Low quality video"
          subtitle="Load 480p instead of 1080p on mobile data."
          icon="cellular-outline"
          value={dataSaver}
          onChange={setDataSaver}
        />
      </SettingsGroup>

      <SettingsNote
        text="Videos longer than 60 seconds show Watch more. That opens the full-screen player."
        icon="film-outline"
      />
      <SettingsNote
        text="The progress bar is at the bottom of the video. Tap it to jump to that moment."
        icon="timer-outline"
      />
    </SettingsScreen>
  );
}
