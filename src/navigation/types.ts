import type { BottomTabScreenProps } from 'expo-router/js-tabs';
import type { CompositeScreenProps } from 'expo-router/react-navigation';
import type { NativeStackScreenProps } from 'expo-router/native-stack';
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
  Camera: { mode?: CreateMode } | undefined;
  Editor: { assets?: MediaAsset[]; type?: CreateType; speed?: number; direct?: boolean } | undefined;
};

export type RootStackScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<
  RootStackParamList,
  T
>;

export type MainTabScreenProps<T extends keyof MainTabParamList> = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, T>,
  NativeStackScreenProps<RootStackParamList>
>;

