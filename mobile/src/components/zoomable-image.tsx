import { Image, type ImageSource } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;
const CLOSE_DRAG = 120;

/**
 * A full-screen photo you can pinch to zoom, drag around once zoomed, and
 * double-tap to zoom in or back out. At normal size, dragging down closes it.
 */
export function ZoomableImage({ source, onClose }: { source: ImageSource; onClose?: () => void }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [ratio, setRatio] = useState(0);

  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const start = useSharedValue({ scale: 1, tx: 0, ty: 0, fx: 0, fy: 0 });

  // The size the photo is actually drawn at inside the screen (contain).
  const boxW = box.w;
  const boxH = box.h;
  const fitW = ratio && boxW && boxH ? Math.min(boxW, boxH * ratio) : boxW;
  const fitH = ratio && boxW && boxH ? Math.min(boxH, boxW / ratio) : boxH;

  const settle = () => {
    'worklet';
    const s = Math.min(Math.max(scale.value, 1), MAX_SCALE);
    const maxX = Math.max(0, (fitW * s - boxW) / 2);
    const maxY = Math.max(0, (fitH * s - boxH) / 2);
    scale.value = withTiming(s);
    tx.value = withTiming(s === 1 ? 0 : Math.min(Math.max(tx.value, -maxX), maxX));
    ty.value = withTiming(s === 1 ? 0 : Math.min(Math.max(ty.value, -maxY), maxY));
  };

  const pinch = usePinchGesture({
    onActivate: (e) => {
      'worklet';
      // Focal point is measured from the top left; keep it relative to the centre.
      const fx = e.focalX - boxW / 2;
      const fy = e.focalY - boxH / 2;
      start.value = { scale: scale.value, tx: tx.value, ty: ty.value, fx, fy };
    },
    onUpdate: (e) => {
      'worklet';
      const st = start.value;
      // Allow a little over- and under-zoom while pinching; it springs back after.
      const s = Math.min(Math.max(st.scale * e.scale, 0.8), MAX_SCALE * 1.2);
      const k = s / st.scale;
      const fx = e.focalX - boxW / 2;
      const fy = e.focalY - boxH / 2;
      // Keep the spot under the fingers under the fingers.
      tx.value = fx - (st.fx - st.tx) * k;
      ty.value = fy - (st.fy - st.ty) * k;
      scale.value = s;
    },
    onFinalize: () => {
      'worklet';
      settle();
    },
  });

  const pan = usePanGesture({
    maxPointers: 1,
    onBegin: () => {
      'worklet';
      start.value = { ...start.value, scale: scale.value, tx: tx.value, ty: ty.value };
    },
    onUpdate: (e) => {
      'worklet';
      const st = start.value;
      if (st.scale > 1.01) {
        tx.value = st.tx + e.translationX;
        ty.value = st.ty + e.translationY;
      } else {
        // Not zoomed: only follow a downward drag, to close.
        ty.value = Math.max(0, e.translationY);
      }
    },
    onFinalize: (e) => {
      'worklet';
      if (start.value.scale <= 1.01 && scale.value <= 1.01) {
        if (onClose && !e.canceled && ty.value > CLOSE_DRAG) {
          scheduleOnRN(onClose);
          return;
        }
        ty.value = withTiming(0);
        tx.value = withTiming(0);
        return;
      }
      settle();
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onDeactivate: (e) => {
      'worklet';
      if (e.canceled) return;
      if (scale.value > 1.01) {
        scale.value = withTiming(1);
        tx.value = withTiming(0);
        ty.value = withTiming(0);
        return;
      }
      const s = DOUBLE_TAP_SCALE;
      const fx = e.x - boxW / 2;
      const fy = e.y - boxH / 2;
      const maxX = Math.max(0, (fitW * s - boxW) / 2);
      const maxY = Math.max(0, (fitH * s - boxH) / 2);
      scale.value = withTiming(s);
      tx.value = withTiming(Math.min(Math.max(-fx * (s - 1), -maxX), maxX));
      ty.value = withTiming(Math.min(Math.max(-fy * (s - 1), -maxY), maxY));
    },
  });

  const gesture = useSimultaneousGestures(pinch, pan, doubleTap);

  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
    opacity: scale.value <= 1.01 ? 1 - Math.min(ty.value / (CLOSE_DRAG * 4), 0.5) : 1,
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={styles.flex}
        collapsable={false}
        onLayout={(e: LayoutChangeEvent) =>
          setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })
        }>
        <Animated.View style={[styles.flex, animated]}>
          <Image
            source={source}
            style={styles.flex}
            contentFit="contain"
            onLoad={(e) => {
              const { width, height } = e.source;
              if (width && height) setRatio(width / height);
            }}
          />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
