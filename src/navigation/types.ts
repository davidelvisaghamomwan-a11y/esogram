import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { CreateMode, CreateType, MediaAsset } from '../types/create';

export type MainTabParamList = {
  Home: undefined;
  Reels: undefined;
  Messages: undefined;
  Search: undefined;
  Profile: undefined;
};

export type RootStackParamList = {
  Main: undefined;
  Camera: { mode?: CreateMode; effectId?: string } | undefined;
  Editor: {
    assets?: MediaAsset[];
    /** Camera effect selected before opening the editor. */
    effectId?: string | null;
    /** Frozen effect params for reproducible posts. */
    effectParamsSnapshot?: string | null;
    type?: CreateType | 'story';
    speed?: number;
    direct?: boolean;
    storyMode?: boolean;
    audience?: 'EVERYONE' | 'CLOSE_FRIENDS';
    /** Sound chosen on an audio page, attached to the new post. */
    audio?: { id: string; title: string; artist: string; isOriginal?: boolean; streamUrl?: string } | null;
  } | undefined;
};

export type RootStackScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<
  RootStackParamList,
  T
>;

export type MainTabScreenProps<T extends keyof MainTabParamList> = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, T>,
  NativeStackScreenProps<RootStackParamList>
>;

declare global {
  namespace ReactNavigation {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface RootParamList extends RootStackParamList {}
  }
}
