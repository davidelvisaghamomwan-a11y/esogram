# Quick Start: Testing Face Filters

## 🚀 Run the App

```bash
# Install dependencies (if not already)
npm install

# Start iOS (new - just implemented)
npx expo run:ios

# OR start Android (already working)
npx expo run:android

# OR start web (face detection won't work on web)
npx expo start
```

## 📱 Test Face Detection

### 1. Navigate to Test Screen
```
/face-filter/preview
```

### 2. Select Sample Image
- Tap one of the 3 sample images at top
- Image should show face overlay (green box)

### 3. Verify Detection
**On iOS (new):**
- Should see "1 face detected" badge
- Green box around face
- Landmark info (eyes, nose, mouth) displayed

**On Android (already working):**
- Same behavior as iOS

### 4. Test Filter Intensity
- Drag the intensity slider (0-100%)
- Filter should adjust in real-time
- Face detection stays accurate

## 🔧 Troubleshooting

### iOS Build Fails
```bash
# Clean and rebuild
cd ios && pod install && cd ..
npx expo run:ios --clear
```

### Face Detection Not Working
```bash
# Check native module
npx expo-modules-core
# Should show EsogramFaceAr module

# Check platform
# iOS: Should work with new implementation
# Android: Should work (already implemented)
# Web: Won't work (native module required)
```

### Filter Not Applying
- Check intensity slider isn't at 0%
- Verify image has a face
- Check console for errors

## 📊 What You Should See

### ✅ Working (iOS + Android)
- Face bounding box (green outline)
- Face count badge
- Landmark info (eyes, nose, mouth)
- Intensity slider adjusts filter
- Filter applies to entire image

### ❌ Not Yet Working
- AR masks (bunny ears, glasses, etc.)
- Beauty retouching (skin smoothing)
- GPU shader effects
- Video capture

## 🎯 Next Features

After verifying basic face detection works:

1. **AR Masks** - Add visual masks that follow face
2. **Beauty Params** - Skin smoothing, whitening sliders
3. **GPU Shaders** - WebGL2-accelerated filters
4. **Video Capture** - Record filtered video

See `docs/FACE_FILTER_STATUS.md` for full roadmap.

## 📝 Quick Commands

```bash
# Test iOS
npx expo run:ios

# Test Android  
npx expo run:android

# Type check
npx tsc --noEmit

# Lint
npm run lint

# Clean build
npx expo start --clear
```