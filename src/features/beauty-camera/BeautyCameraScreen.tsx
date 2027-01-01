import React, { useEffect, useMemo, useState } from "react";
import {
  LayoutChangeEvent,
  NativeEventEmitter,
  NativeModules,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  Camera,
  VisionCameraProxy,
  useCameraDevice,
  useCameraPermission,
  useSkiaFrameProcessor,
} from "react-native-vision-camera";
import {
  ClipOp,
  Skia,
  TileMode,
  type SkCanvas,
  type SkPath,
} from "@shopify/react-native-skia";
import { useSharedValue } from "react-native-worklets-core";

// Match react-native-mediapipe's Delegate.GPU and RunningMode.LIVE_STREAM
// values without importing the package root, which initializes a frame
// processor plugin at module load time and throws when it is unavailable.
const GPU_DELEGATE = 1;
const LIVE_STREAM_MODE = 2;
import {
  FACE_OVAL_INDICES,
  INNER_LIPS_INDICES,
  LEFT_CHEEK_INDICES,
  LEFT_EYEBROW_INDICES,
  LEFT_EYE_INDICES,
  OUTER_LIPS_INDICES,
  RIGHT_CHEEK_INDICES,
  RIGHT_EYEBROW_INDICES,
  RIGHT_EYE_INDICES,
  getPolygonPoints,
  getRegionBounds,
  type NormalizedLandmark,
  type Point2D,
} from "./constants/faceLandmarks";
import { getSkinSmoothingEffect } from "./shaders/skinSmoothing";

const MODEL_FILENAME = "face_landmarker.task";

const LIPSTICK_PRESETS = [
  { id: "rose", label: "Rose", color: "#D6456B" },
  { id: "berry", label: "Berry", color: "#8E244D" },
  { id: "coral", label: "Coral", color: "#E06A5B" },
  { id: "crimson", label: "Crimson", color: "#B81D3A" },
  { id: "nude", label: "Nude", color: "#C58C7D" },
] as const;

const BLUSH_COLOR = "#F08080";
const MAX_TRACKED_FACES = 4;
const MAX_SINGLE_FACE_ZOOM = 1.2;
const PAN_DEAD_ZONE_X = 0.12;
const PAN_DEAD_ZONE_Y = 0.10;
const MAX_PAN_X_FRACTION = 0.08;
const MAX_PAN_Y_FRACTION = 0.06;

function clamp(value: number, min: number, max: number): number {
  "worklet";
  return Math.max(min, Math.min(max, value));
}

function criticallyDampedStep(
  current: number,
  velocity: number,
  target: number,
  deltaSeconds: number,
  angularFrequency: number,
): { position: number; velocity: number } {
  "worklet";
  const displacement = current - target;
  const decay = Math.exp(-angularFrequency * deltaSeconds);
  const step = (velocity + angularFrequency * displacement) * deltaSeconds;
  return {
    position: target + (displacement + step) * decay,
    velocity: (velocity - angularFrequency * step) * decay,
  };
}

interface FaceLandmarkDetectionNative {
  createDetector: (
    numFaces: number,
    minFaceDetectionConfidence: number,
    minFacePresenceConfidence: number,
    minTrackingConfidence: number,
    model: string,
    delegate: number,
    runningMode: number,
  ) => Promise<number>;
  releaseDetector: (handle: number) => Promise<boolean>;
}

let faceLandmarkPlugin:
  | ReturnType<typeof VisionCameraProxy.initFrameProcessorPlugin>
  | undefined;
try {
  faceLandmarkPlugin = VisionCameraProxy.initFrameProcessorPlugin(
    "faceLandmarkDetection",
    {},
  );
} catch {
  // Frame processors are unavailable (for example in Expo Go). The camera
  // preview must still render without the AR overlay.
  faceLandmarkPlugin = undefined;
}

function buildClosedPath(points: Point2D[]): SkPath | null {
  "worklet";
  if (points.length < 3) return null;
  const path = Skia.Path.Make();
  path.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    path.lineTo(points[i].x, points[i].y);
  }
  path.close();
  return path;
}

interface BeautySliderProps {
  label: string;
  value: number;
  onChange: (next: number) => void;
}

function BeautySlider({ label, value, onChange }: BeautySliderProps) {
  const [trackWidth, setTrackWidth] = useState(1);

  const handleLayout = (e: LayoutChangeEvent) => {
    setTrackWidth(Math.max(1, e.nativeEvent.layout.width));
  };

  const updateFromX = (x: number) => {
    const clamped = Math.max(0, Math.min(1, x / trackWidth));
    onChange(Number(clamped.toFixed(2)));
  };

  return (
    <View style={styles.sliderRow}>
      <View style={styles.sliderHeader}>
        <Text style={styles.sliderLabel}>{label}</Text>
        <Text style={styles.sliderValue}>{Math.round(value * 100)}%</Text>
      </View>
      <Pressable
        style={styles.sliderTouchTarget}
        onLayout={handleLayout}
        onPress={(e) => updateFromX(e.nativeEvent.locationX)}
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      >
        <View style={styles.sliderTrack}>
          <View
            style={[styles.sliderFill, { width: `${Math.round(value * 100)}%` }]}
          />
          <View
            style={[styles.sliderThumb, { left: `${Math.round(value * 100)}%` }]}
          />
        </View>
      </Pressable>
    </View>
  );
}

export interface BeautyCameraScreenProps {
  /**
   * Optional override for 478-point face landmarks. When omitted, live
   * MediaPipe Face Landmarker results drive the AR overlays.
   */
  landmarks?: NormalizedLandmark[] | null;
}

export function BeautyCameraScreen({
  landmarks = null,
}: BeautyCameraScreenProps) {
  const { hasPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice("front");

  const [smoothing, setSmoothing] = useState(0.28);
  const [lipstickOpacity, setLipstickOpacity] = useState(0);
  const [lipstickColor, setLipstickColor] = useState<string>(
    LIPSTICK_PRESETS[0].color,
  );
  const [blushOpacity, setBlushOpacity] = useState(0);

  const smoothingVal = useSharedValue(smoothing);
  const lipstickOpacityVal = useSharedValue(lipstickOpacity);
  const lipstickColorVal = useSharedValue(lipstickColor);
  const blushOpacityVal = useSharedValue(blushOpacity);
  const landmarksVal = useSharedValue<NormalizedLandmark[][]>(landmarks ? [landmarks] : []);
  const detectorHandleVal = useSharedValue<number | null>(null);
  const lastDetectionAtVal = useSharedValue(0);
  const zoomVal = useSharedValue(1);
  const zoomVelocityVal = useSharedValue(0);
  const panXVal = useSharedValue(0);
  const panXVelocityVal = useSharedValue(0);
  const panYVal = useSharedValue(0);
  const panYVelocityVal = useSharedValue(0);
  const lastFrameAtVal = useSharedValue(0);
  const fpsWindowStartVal = useSharedValue(0);
  const fpsFrameCountVal = useSharedValue(0);

  smoothingVal.value = smoothing;
  lipstickOpacityVal.value = lipstickOpacity;
  lipstickColorVal.value = lipstickColor;
  blushOpacityVal.value = blushOpacity;

  useEffect(() => {
    landmarksVal.value = landmarks ? [landmarks] : [];
    lastDetectionAtVal.value = 0;
  }, [landmarks, landmarksVal, lastDetectionAtVal]);

  useEffect(() => {
    const nativeModule = NativeModules.FaceLandmarkDetection as
      | FaceLandmarkDetectionNative
      | undefined;
    if (!nativeModule) return;

    let activeHandle: number | undefined;
    let cancelled = false;
    const emitter = new NativeEventEmitter(
      NativeModules.FaceLandmarkDetection,
    );

    const handleResults = (event: {
      handle: number;
      results?: Array<{ faceLandmarks?: NormalizedLandmark[][] }>;
    }) => {
      if (activeHandle === undefined || event.handle !== activeHandle) {
        return;
      }
      const detectedFaces = event.results?.[0]?.faceLandmarks ?? [];
      lastDetectionAtVal.value = Date.now();
      landmarksVal.value = detectedFaces.slice(0, MAX_TRACKED_FACES);
    };

    const sub = emitter.addListener("onResults", handleResults);
    const errorSub = emitter.addListener(
      "onError",
      (event: { handle: number }) => {
        if (activeHandle === undefined || event.handle !== activeHandle) {
          return;
        }
        lastDetectionAtVal.value = Date.now();
        landmarksVal.value = [];
      },
    );

    nativeModule
      .createDetector(
        MAX_TRACKED_FACES,
        0.5,
        0.5,
        0.5,
        MODEL_FILENAME,
        GPU_DELEGATE,
        LIVE_STREAM_MODE,
      )
      .then((handle) => {
        if (cancelled) {
          nativeModule.releaseDetector(handle).catch(() => {});
          return;
        }
        activeHandle = handle;
        lastDetectionAtVal.value = Date.now();
        detectorHandleVal.value = handle;
      })
      .catch(() => {
        // Native model or GPU delegate unavailable on this runtime.
      });

    return () => {
      cancelled = true;
      sub.remove();
      errorSub.remove();
      detectorHandleVal.value = null;
      landmarksVal.value = [];
      lastDetectionAtVal.value = 0;
      if (activeHandle !== undefined) {
        nativeModule.releaseDetector(activeHandle).catch(() => {});
      }
    };
  }, [detectorHandleVal, landmarksVal, lastDetectionAtVal]);

  const skinEffect = useMemo(() => getSkinSmoothingEffect(), []);

  /**
   * Draws skin smoothing (inside face oval with cutouts for eyes/brows/lips),
   * radial-gradient blush on both cheeks, and lipstick (outer lips minus inner
   * mouth cutout) onto a Skia canvas/frame.
   */
  const renderBeautyEffects = (
    canvas: SkCanvas,
    width: number,
    height: number,
    renderSource: (paint?: ReturnType<typeof Skia.Paint>) => void,
  ) => {
    "worklet";
    const detectedFaces = landmarksVal.value;
    if (detectedFaces.length === 0) {
      return;
    }

    // Landmarks are normalized to the same camera frame that frame.render()
    // draws. VisionCamera mirrors iOS front frames by default, while Android
    // frame-processor buffers are not mirrored, so do not flip again here.
    const opts = {
      width,
      height,
      mirror: false,
      rotationDegrees: 0 as const,
    };

    for (let faceIndex = 0; faceIndex < detectedFaces.length; faceIndex++) {
      const faceLandmarks = detectedFaces[faceIndex];
      if (!faceLandmarks || faceLandmarks.length < 468) continue;

      const faceOvalPts = getPolygonPoints(faceLandmarks, FACE_OVAL_INDICES, opts);
      const faceOvalPath = buildClosedPath(faceOvalPts);

      const outerLipsPts = getPolygonPoints(
        faceLandmarks,
        OUTER_LIPS_INDICES,
        opts,
      );
      const innerLipsPts = getPolygonPoints(
        faceLandmarks,
        INNER_LIPS_INDICES,
        opts,
      );
      const outerLipsPath = buildClosedPath(outerLipsPts);
      const innerLipsPath = buildClosedPath(innerLipsPts);

      // 1. Skin smoothing inside face oval, keeping eyes, brows, and lips sharp
      if (skinEffect && faceOvalPath && smoothingVal.value > 0.01) {
        const leftEyePath = buildClosedPath(
          getPolygonPoints(faceLandmarks, LEFT_EYE_INDICES, opts),
        );
        const rightEyePath = buildClosedPath(
          getPolygonPoints(faceLandmarks, RIGHT_EYE_INDICES, opts),
        );
        const leftBrowPath = buildClosedPath(
          getPolygonPoints(faceLandmarks, LEFT_EYEBROW_INDICES, opts),
        );
        const rightBrowPath = buildClosedPath(
          getPolygonPoints(faceLandmarks, RIGHT_EYEBROW_INDICES, opts),
        );

        const builder = Skia.RuntimeShaderBuilder(skinEffect);
        builder.setUniform("resolution", [width, height]);
        builder.setUniform("intensity", [smoothingVal.value]);

        const paint = Skia.Paint();
        const imageFilter = Skia.ImageFilter.MakeRuntimeShader(
          builder,
          "image",
          null,
        );
        paint.setImageFilter(imageFilter);

        canvas.save();
        canvas.clipPath(faceOvalPath, ClipOp.Intersect, true);
        if (leftEyePath) canvas.clipPath(leftEyePath, ClipOp.Difference, true);
        if (rightEyePath) canvas.clipPath(rightEyePath, ClipOp.Difference, true);
        if (leftBrowPath) canvas.clipPath(leftBrowPath, ClipOp.Difference, true);
        if (rightBrowPath)
          canvas.clipPath(rightBrowPath, ClipOp.Difference, true);
        if (outerLipsPath)
          canvas.clipPath(outerLipsPath, ClipOp.Difference, true);

        renderSource(paint);
        canvas.restore();
        paint.dispose();
        imageFilter.dispose();
        builder.dispose();
        leftEyePath?.dispose();
        rightEyePath?.dispose();
        leftBrowPath?.dispose();
        rightBrowPath?.dispose();
      }

      // 2. Soft radial-gradient blush on left & right cheeks
      if (blushOpacityVal.value > 0.01) {
        const cheeks = [
          getRegionBounds(faceLandmarks, LEFT_CHEEK_INDICES, opts),
          getRegionBounds(faceLandmarks, RIGHT_CHEEK_INDICES, opts),
        ];

        for (let i = 0; i < cheeks.length; i++) {
          const cheek = cheeks[i];
          if (!cheek) continue;
          const radius = Math.max(cheek.radiusX, cheek.radiusY);
          const blushPaint = Skia.Paint();
          blushPaint.setAlphaf(blushOpacityVal.value * 0.55);
          const blushShader = Skia.Shader.MakeRadialGradient(
            cheek.center,
            radius,
            [Skia.Color(BLUSH_COLOR), Skia.Color("rgba(240,128,128,0)")],
            [0, 1],
            TileMode.Clamp,
          );
          blushPaint.setShader(blushShader);
          canvas.drawCircle(cheek.center.x, cheek.center.y, radius, blushPaint);
          blushPaint.dispose();
          blushShader.dispose();
        }
      }

      // 3. Lipstick overlay (outer lips minus inner mouth cutout)
      if (outerLipsPath && lipstickOpacityVal.value > 0.01) {
        const lipPaint = Skia.Paint();
        lipPaint.setColor(Skia.Color(lipstickColorVal.value));
        lipPaint.setAlphaf(lipstickOpacityVal.value * 0.75);
        lipPaint.setAntiAlias(true);

        canvas.save();
        canvas.clipPath(outerLipsPath, ClipOp.Intersect, true);
        if (innerLipsPath) {
          canvas.clipPath(innerLipsPath, ClipOp.Difference, true);
        }
        canvas.drawPath(outerLipsPath, lipPaint);
        canvas.restore();
        lipPaint.dispose();
      }

      faceOvalPath?.dispose();
      outerLipsPath?.dispose();
      innerLipsPath?.dispose();
    }
  };

  const frameProcessor = useSkiaFrameProcessor(
    (frame) => {
      "worklet";
      frame.render();

      const handle = detectorHandleVal.value;
      if (faceLandmarkPlugin && handle !== null) {
        faceLandmarkPlugin.call(frame, { detectorHandle: handle });
      }

      // Android's MediaPipe live stream emits no event when the face is lost,
      // so clear stale landmarks after a short timeout.
      if (
        landmarksVal.value.length > 0 &&
        lastDetectionAtVal.value > 0 &&
        Date.now() - lastDetectionAtVal.value > 500
      ) {
        landmarksVal.value = [];
      }

      const isLandscape =
        frame.orientation === "landscape-left" ||
        frame.orientation === "landscape-right";
      const width = isLandscape ? frame.height : frame.width;
      const height = isLandscape ? frame.width : frame.height;

      const now = Date.now();
      const elapsedMs = lastFrameAtVal.value > 0 ? now - lastFrameAtVal.value : 33;
      const deltaSeconds = clamp(elapsedMs / 1000, 1 / 120, 1 / 15);
      lastFrameAtVal.value = now;

      // A single face drives a restrained crop zoom. Larger face bounds mean
      // the person is closer, so the requested zoom decreases toward 1x.
      let targetZoom = 1;
      let targetPanX = 0;
      let targetPanY = 0;
      const faces = landmarksVal.value;
      if (faces.length === 1) {
        const bounds = getRegionBounds(faces[0], FACE_OVAL_INDICES, {
          width,
          height,
          mirror: false,
          rotationDegrees: 0,
        });
        if (bounds) {
          const faceHeight = (bounds.radiusY / 0.65) / height;
          targetZoom = clamp(
            MAX_SINGLE_FACE_ZOOM - Math.max(0, faceHeight - 0.18) * 0.606,
            1,
            MAX_SINGLE_FACE_ZOOM,
          );

          const offsetX = bounds.center.x / width - 0.5;
          const offsetY = bounds.center.y / height - 0.5;
          if (Math.abs(offsetX) > PAN_DEAD_ZONE_X) {
            const excess = offsetX - Math.sign(offsetX) * PAN_DEAD_ZONE_X;
            targetPanX = clamp(
              -excess * width * 0.5,
              -width * MAX_PAN_X_FRACTION,
              width * MAX_PAN_X_FRACTION,
            );
          } else {
            targetPanX = panXVal.value;
          }
          if (Math.abs(offsetY) > PAN_DEAD_ZONE_Y) {
            const excess = offsetY - Math.sign(offsetY) * PAN_DEAD_ZONE_Y;
            targetPanY = clamp(
              -excess * height * 0.5,
              -height * MAX_PAN_Y_FRACTION,
              height * MAX_PAN_Y_FRACTION,
            );
          } else {
            targetPanY = panYVal.value;
          }
        }
      }
      if (faces.length >= 2) {
        // Multi-face mode is an immediate hard switch to the untouched frame:
        // no auto zoom, no pan, and no residual single-face spring velocity.
        zoomVal.value = 1;
        zoomVelocityVal.value = 0;
        panXVal.value = 0;
        panXVelocityVal.value = 0;
        panYVal.value = 0;
        panYVelocityVal.value = 0;
      } else {
        const zoomStep = criticallyDampedStep(
          zoomVal.value,
          zoomVelocityVal.value,
          targetZoom,
          deltaSeconds,
          12,
        );
        zoomVal.value = zoomStep.position;
        zoomVelocityVal.value = zoomStep.velocity;
        const panXStep = criticallyDampedStep(
          panXVal.value,
          panXVelocityVal.value,
          targetPanX,
          deltaSeconds,
          9,
        );
        panXVal.value = panXStep.position;
        panXVelocityVal.value = panXStep.velocity;
        const panYStep = criticallyDampedStep(
          panYVal.value,
          panYVelocityVal.value,
          targetPanY,
          deltaSeconds,
          9,
        );
        panYVal.value = panYStep.position;
        panYVelocityVal.value = panYStep.velocity;
      }

      // One-second rolling processing-rate measurement. This is the camera
      // frame-processing FPS, not the display refresh rate.
      if (fpsWindowStartVal.value === 0) {
        fpsWindowStartVal.value = now;
        fpsFrameCountVal.value = 0;
      }
      fpsFrameCountVal.value += 1;
      if (now - fpsWindowStartVal.value >= 1000) {
        const measuredFps =
          (fpsFrameCountVal.value * 1000) / (now - fpsWindowStartVal.value);
        console.log(
          "[NaturalBeauty] processing FPS:",
          measuredFps.toFixed(1),
          "faces:",
          faces.length,
        );
        fpsWindowStartVal.value = now;
        fpsFrameCountVal.value = 0;
      }

      const zoom = zoomVal.value;
      frame.save();
      frame.translate(
        (1 - zoom) * width * 0.5 + panXVal.value,
        (1 - zoom) * height * 0.5 + panYVal.value,
      );
      frame.scale(zoom, zoom);
      frame.render();
      renderBeautyEffects(frame, width, height, (paint) => {
        frame.render(paint);
      });
      frame.restore();
    },
    [skinEffect],
  );

  if (!hasPermission) {
    return (
      <View style={styles.permissionContainer}>
        <Text style={styles.permissionTitle}>Camera Access Required</Text>
        <Text style={styles.permissionBody}>
          Allow camera access to preview real-time beauty and AR makeup effects.
        </Text>
        <Pressable
          style={styles.permissionButton}
          onPress={requestPermission}
          accessibilityRole="button"
        >
          <Text style={styles.permissionButtonText}>Grant Permission</Text>
        </Pressable>
      </View>
    );
  }

  if (!device) {
    return (
      <View style={styles.permissionContainer}>
        <Text style={styles.permissionTitle}>No Front Camera Found</Text>
        <Text style={styles.permissionBody}>
          Connect or enable a front-facing camera to use Beauty AR mode.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Camera
        style={StyleSheet.absoluteFill}
        device={device}
        isActive
        pixelFormat="rgb"
        frameProcessor={frameProcessor}
      />

      <View style={styles.controlsPanel}>
        <BeautySlider
          label="Skin Smoothing"
          value={smoothing}
          onChange={setSmoothing}
        />

        <BeautySlider
          label="Lipstick Opacity"
          value={lipstickOpacity}
          onChange={setLipstickOpacity}
        />

        <View style={styles.swatchRow}>
          {LIPSTICK_PRESETS.map((preset) => {
            const active = preset.color === lipstickColor;
            return (
              <Pressable
                key={preset.id}
                onPress={() => setLipstickColor(preset.color)}
                accessibilityRole="button"
                accessibilityLabel={`Lipstick color ${preset.label}`}
                style={[
                  styles.swatchButton,
                  { backgroundColor: preset.color },
                  active && styles.swatchActive,
                ]}
              />
            );
          })}
        </View>

        <BeautySlider
          label="Blush Opacity"
          value={blushOpacity}
          onChange={setBlushOpacity}
        />
      </View>
    </View>
  );
}

export default BeautyCameraScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000000",
  },
  permissionContainer: {
    flex: 1,
    backgroundColor: "#0E0E12",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    gap: 12,
  },
  permissionTitle: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
  },
  permissionBody: {
    color: "#C4C4CC",
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
  },
  permissionButton: {
    marginTop: 8,
    minHeight: 48,
    paddingHorizontal: 24,
    borderRadius: 24,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  permissionButtonText: {
    color: "#0E0E12",
    fontSize: 15,
    fontWeight: "600",
  },
  controlsPanel: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 24,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 20,
    backgroundColor: "rgba(14, 14, 18, 0.78)",
    gap: 10,
  },
  sliderRow: {
    gap: 2,
  },
  sliderHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sliderLabel: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
  },
  sliderValue: {
    color: "#D0D0D8",
    fontSize: 12,
    fontWeight: "500",
  },
  sliderTouchTarget: {
    minHeight: 36,
    justifyContent: "center",
  },
  sliderTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255, 255, 255, 0.28)",
    justifyContent: "center",
  },
  sliderFill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: "#FFFFFF",
  },
  sliderThumb: {
    position: "absolute",
    width: 16,
    height: 16,
    borderRadius: 8,
    marginLeft: -8,
    backgroundColor: "#FFFFFF",
  },
  swatchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  swatchButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: "transparent",
  },
  swatchActive: {
    borderColor: "#FFFFFF",
    transform: [{ scale: 1.1 }],
  },
});
