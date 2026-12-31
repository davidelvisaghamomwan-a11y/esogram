/**
 * Video player for previewing recorded videos.
 */
import React, { useRef, useState, useEffect } from 'react';
import { StyleSheet, View, Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/lib/theme';

interface VideoPlayerProps {
  videoUrl: string;
  width: number;
  height: number;
  onPlaybackComplete?: () => void;
}

export function VideoPlayer({ videoUrl, width, height, onPlaybackComplete }: VideoPlayerProps) {
  const theme = useTheme();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleEnded = () => {
      setIsPlaying(false);
      onPlaybackComplete?.();
    };

    video.addEventListener('ended', handleEnded);
    return () => video.removeEventListener('ended', handleEnded);
  }, [onPlaybackComplete]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;

    if (isPlaying) {
      video.pause();
      setIsPlaying(false);
    } else {
      video.play();
      setIsPlaying(true);
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = !video.muted;
    setIsMuted(video.muted);
  };

  return (
    <View style={[styles.container, { width, height }]}>
      <video
        ref={videoRef}
        src={videoUrl}
        style={styles.video}
        loop={false}
        muted={isMuted}
        playsInline
      />

      {/* Play/Pause overlay */}
      <Pressable onPress={togglePlay} style={styles.overlay}>
        {!isPlaying && (
          <View style={styles.playButton}>
            <Ionicons name="play" size={48} color="#FFFFFF" />
          </View>
        )}
      </Pressable>

      {/* Bottom controls */}
      <View style={styles.controls}>
        <Pressable onPress={togglePlay} style={styles.controlButton}>
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={24}
            color="#FFFFFF"
          />
        </Pressable>

        <Pressable onPress={toggleMute} style={styles.controlButton}>
          <Ionicons
            name={isMuted ? 'volume-mute' : 'volume-high'}
            size={24}
            color="#FFFFFF"
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  video: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
  },
  playButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  controls: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  controlButton: {
    padding: 8,
  },
});