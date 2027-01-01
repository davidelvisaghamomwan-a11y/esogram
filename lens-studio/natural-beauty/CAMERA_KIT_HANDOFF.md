# Natural Beauty — Camera Kit handoff and validation

This document defines the controlled path from the Lens Studio authoring project to Esogram. It is a release checklist, not evidence that the effect has already been uploaded or tested.

## 1. Author and preview the Lens

- Open the saved Lens Studio 5 `.esproj` project.
- Confirm the Lens Studio version is compatible with the Camera Kit SDK version used by the target app.
- Configure Face Retouch and the `NaturalBeautyRetouch.js` input as described in the parent README.
- Preview on-device from Lens Studio before uploading.
- Test multiple faces and varied skin tones, lighting, expressions, and camera angles. This first preset intentionally targets Face Index 0; multi-face support is a separate requirement and must not be assumed.

## 2. Upload for Camera Kit, not public Snapchat publishing

- The Camera Kit distribution flow requires an organization approved for Camera Kit usage.
- Submit the Lens to a Lens Folder. Do not choose public Snapchat publishing for this Esogram-only prototype.
- In the approved organization's Lens Scheduler, add the Lens Folder as a Lens Source and confirm the Lens appears in the available Lenses list.
- Record the Lens ID and the minimum Camera Kit SDK version shown by Lens Scheduler.
- Do not add a Lens ID to app configuration until those values are verified.

## 3. Esogram integration gate

Before adding native dependencies or changing the production camera:

- Confirm Esogram's Android and iOS build targets can use the selected Camera Kit SDK version.
- Select and validate a maintained React Native bridge or a small native-module integration. Do not assume a community wrapper is production-supported.
- Verify authentication/initialization, Lens selection, camera permissions, front/back camera switching, photo capture, video recording, audio, orientation, lifecycle/background handling, and cleanup.
- Verify that captured media is returned to the existing Esogram create flow without bypassing its current compression, upload, or editor pipeline.
- Confirm the effect does not break the existing camera when Lens loading fails or the user exits the AR mode.
- Test on a physical Android device and iOS device before enabling it for users.

## 4. Release acceptance criteria

- [ ] Lens Studio project opens without errors.
- [ ] Face Retouch settings match the documented preset.
- [ ] Preview is visually acceptable across the test matrix.
- [ ] Lens is uploaded to the approved Camera Kit Lens Folder.
- [ ] Lens Scheduler lists the Lens and its minimum SDK version.
- [ ] Android Camera Kit runtime test passes.
- [ ] iOS Camera Kit runtime test passes.
- [ ] Photo/video capture returns media to the existing Esogram create flow.
- [ ] Existing camera/editor regression tests pass.
- [ ] Feature is behind a remotely controllable flag until rollout is approved.

## 5. Scope guard

Until the acceptance criteria are met, this prototype must remain separate from the production camera/editor. No changes to `main`, no production deployment, and no public Lens publication are part of this work.
