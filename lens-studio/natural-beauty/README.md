# Esogram Natural Beauty — Lens Studio prototype

This folder contains the first Esogram-authored Lens Studio effect prototype. It is intentionally isolated from the production app. It does not add Camera Kit, change the existing camera, or alter the editor.

## Effect intent

A restrained, natural portrait retouch:
- Soft skin enabled at low intensity (0.28).
- Eye sharpening enabled subtly (0.16).
- Teeth whitening disabled.
- Eye whitening disabled.
- No face reshaping, eye enlargement, makeup overlay, or skin-tone replacement.

The goal is to preserve facial identity, texture, and natural lighting rather than produce a plastic or heavily filtered look.

## Build it in Lens Studio

1. Create a new Face Lens project in Lens Studio.
2. In Scene Hierarchy, add **Face Retouch**.
3. Select the Face Retouch object and turn **Auto Mode** off so the explicit values below are used.
4. Add a Script component to that object and import `NaturalBeautyRetouch.js`.
5. In the script input, assign the object's Face Retouch component to `retouchVisual`.
6. Preview with different faces, skin tones, lighting conditions, facial expressions, and front-camera angles.
7. Save the Lens Studio project separately. Do not publish it to Snapchat while the Esogram Camera Kit delivery route is still being validated.

## Camera Kit compatibility

Snap's current Face Retouch documentation marks this component fully supported on Camera Kit Mobile. That does not, by itself, prove this Lens can be loaded by Esogram's current app: the React Native wrapper, SDK version, Lens delivery configuration, and recording handoff still need a separate integration test.

## Current limitations

- This repository change is a Lens Studio script and build guide, not a compiled `.lsproj` project.
- A Lens Studio desktop build and device preview have not been run in this environment.
- No app code, dependency, native configuration, Worker, R2 object, database, or production camera/editor file is changed by this prototype.
