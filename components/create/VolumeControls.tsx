/**
 * Video and music volume controls used by the reel and video editors.
 *
 * Both levels run from 0 to 1. Lowering the video level and raising the music
 * level lets the added song sit clearly over the clip. The values are saved in
 * createStore and published with the post, so the same mix plays for viewers.
 */
import { StyleSheet, Text, View } from 'react-native';
import { IntensitySlider } from '@/components/filters/IntensitySlider';

type Props = {
  isVideo: boolean;
  hasMusic: boolean;
  videoVolume: number;
  musicVolume: number;
  onVideoVolume: (value: number) => void;
  onMusicVolume: (value: number) => void;
  hintColor: string;
};

export function VolumeControls({
  isVideo,
  hasMusic,
  videoVolume,
  musicVolume,
  onVideoVolume,
  onMusicVolume,
  hintColor,
}: Props) {
  return (
    <View style={styles.root}>
      {isVideo ? (
        <IntensitySlider
          label="Video volume"
          value={videoVolume}
          onChange={onVideoVolume}
          surface="story"
        />
      ) : null}
      {hasMusic ? (
        <IntensitySlider
          label="Music volume"
          value={musicVolume}
          onChange={onMusicVolume}
          surface="story"
        />
      ) : null}
      <Text style={[styles.hint, { color: hintColor }]}>
        {isVideo
          ? hasMusic
            ? 'Lower the video volume and raise the music volume until the song sounds clear.'
            : 'Drag to set the video sound. Add music to mix a song over it.'
          : hasMusic
            ? 'Drag to set the music level. The song plays while the photo is on screen.'
            : 'Add music to set its volume.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 2 },
  hint: { fontSize: 12, lineHeight: 17, paddingHorizontal: 16, paddingTop: 4 },
});
