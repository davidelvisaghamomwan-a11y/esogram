/**
 * A row that slides left to delete.
 *
 * Two implementations behind one API:
 *   web     raw pointer events on the row's DOM node, with a capture-phase
 *           click guard so the row's Pressable does not open the item when the
 *           pointer was actually a drag
 *   native  a Pan gesture from react-native-gesture-handler
 *
 * A plain JS responder loses to the Pressable on the web build (the tap fires
 * first), which is why the web path listens to `pointerdown/move/up` directly.
 * The delete button is also visible while the row is open, and the row has its
 * own X, so a thumb that cannot swipe loses nothing.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useTheme } from '@/lib/theme';

const DELETE_WIDTH = 84;

export function SwipeToDelete({
  children,
  onDelete,
  accessibilityLabel,
}: {
  children: React.ReactNode;
  onDelete: () => void;
  /** Spoken label of the hidden delete button. */
  accessibilityLabel: string;
}) {
  const theme = useTheme();
  const translateX = useRef(new Animated.Value(0)).current;
  const open = useRef(false);
  const container = useRef<View>(null);

  const slideTo = (value: number) => {
    open.current = value !== 0;
    Animated.timing(translateX, {
      toValue: value,
      duration: 160,
      useNativeDriver: true,
    }).start();
  };

  // Web: pointer drag plus a click guard, or the Pressable inside navigates.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = container.current as unknown as HTMLElement | null;
    if (!node) return;

    const drag = { active: false, startX: 0, dx: 0, dragged: false };

    const onPointerDown = (event: PointerEvent) => {
      drag.active = true;
      drag.startX = event.clientX;
      drag.dx = 0;
      drag.dragged = false;
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!drag.active) return;
      drag.dx = event.clientX - drag.startX;
      if (Math.abs(drag.dx) > 8) drag.dragged = true;
      if (!drag.dragged) return;
      // Stop the browser from turning the gesture into a text selection.
      event.preventDefault();
      translateX.setValue(Math.min(0, Math.max(drag.dx, -DELETE_WIDTH * 1.4)));
    };
    const onPointerUp = () => {
      if (!drag.active) return;
      drag.active = false;
      if (!drag.dragged) return;
      if (drag.dx < -DELETE_WIDTH / 2) {
        Animated.timing(translateX, {
          toValue: -DELETE_WIDTH,
          duration: 160,
          useNativeDriver: true,
        }).start();
      } else {
        Animated.timing(translateX, {
          toValue: 0,
          duration: 160,
          useNativeDriver: true,
        }).start();
      }
    };
    const onClickCapture = (event: MouseEvent) => {
      if (!drag.dragged) return;
      event.stopPropagation();
      event.preventDefault();
      drag.dragged = false;
    };

    node.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    node.addEventListener('click', onClickCapture, true);
    return () => {
      node.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      node.removeEventListener('click', onClickCapture, true);
    };
  }, [translateX]);

  // Native: one Pan gesture, with the row's own tap still working.
  const pan = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-12, 12])
    .failOffsetY([-14, 14])
    .onUpdate((event) => {
      translateX.setValue(Math.min(0, Math.max(event.translationX, -DELETE_WIDTH * 1.4)));
    })
    .onEnd((event) => {
      slideTo(event.translationX < -DELETE_WIDTH / 2 ? -DELETE_WIDTH : 0);
    });

  const row = (
    <Animated.View style={{ transform: [{ translateX }], backgroundColor: theme.background }}>
      {children}
    </Animated.View>
  );

  return (
    <View ref={container} style={styles.wrap}>
      <View style={[styles.deleteLayer, { backgroundColor: theme.danger }]}>
        <Pressable
          onPress={() => {
            slideTo(0);
            onDelete();
          }}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          style={styles.deleteButton}>
          <Ionicons name="trash-outline" size={19} color="#FFFFFF" />
        </Pressable>
      </View>
      {Platform.OS === 'web' ? row : <GestureDetector gesture={pan}>{row}</GestureDetector>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden' },
  deleteLayer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  deleteButton: {
    width: DELETE_WIDTH,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
