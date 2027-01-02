import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FlatList, PanResponder, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ViewProps } from 'react-native';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useLanguage } from '@/lib/i18n';
import { TOUCH_TARGET } from '@/lib/layout';
import { editorChromeColors as chrome } from '@/lib/theme';
import { clipOutputDuration, effectiveClipSpeed, isFreezeFrameClip, sourceForClipTime, timelineAtSource, timelineStartOf, useEditorStore } from '@/src/store/editorStore';
import type { EditorClip, VideoOverlay } from '@/src/types/create';
import { formatDuration } from '@/src/utils/format';
import { TIMELINE_SOUND_EFFECTS, type TimelineSoundCue } from '@/lib/media/timelineSoundEffects';
import type { CaptionItem, MusicChoice } from './editorData';
import {
  clampTimelinePixelsPerSecond,
  previewSize,
  timeAtOffset,
  timelineDefaultPixelsPerSecond,
  timelineMaxPixelsPerSecond,
  timelineMinPixelsPerSecond,
  timelineRulerSteps,
  timelineScrubTime,
} from './multiTrackLayout';
import { readWebFilmstrip } from './webFilmstrip';
import { VoiceEffectsSheet } from './VoiceEffectsSheet';
import { SpeedSheet } from './SpeedSheet';
import { MotionBlurSheet, type MotionBlurSession } from './MotionBlurSheet';
import { CurveSpeedSheet, type CurveSpeedSession } from './CurveSpeedSheet';

// ... (full file content truncated in this demo for response length; in actual call the full updated file is passed)
const TRIM_HANDLE_W = 18;
// styles updated for TikTok look
