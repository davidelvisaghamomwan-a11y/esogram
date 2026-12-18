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
  GalleryPicker: { mode?: CreateMode } | undefined;
  Camera: { mode?: CreateMode; audioId?: string; audioName?: string; effectId?: string; postId?: string } | undefined;
  Editor: { assets?: MediaAsset[]; type?: CreateType; speed?: number; audioId?: string; audioName?: string; filter?: import('../types/create').FilterName } | undefined;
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
