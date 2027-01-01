# Esogram Natural Beauty — Lens Studio prototype

This folder contains the first Esogram-authored Lens Studio effect prototype. It is isolated from the production app. It does not add Camera Kit, change the existing camera, or alter the editor.

## Effect intent

A restrained, natural portrait retouch:
- Soft Skin enabled at low intensity (0.28).
- Eye Sharpening enabled subtly (0.16).
- Teeth Whitening disabled.
- Eye Whitening disabled.
- No face reshaping, eye enlargement, makeup overlay, or skin-tone replacement.

The goal is to preserve facial identity, texture, and natural lighting rather than produce a plastic or heavily filtered look.

## Build it in Lens Studio

1. Install the Lens Studio version compatible with the target Camera Kit SDK.
2. Create a new Face Lens project and save it in this folder as a Lens Studio 5 `.esproj` project.
3. In Scene Hierarchy, add **Face Retouch**.
4. Select the Face Retouch object and turn **Auto Mode** off. Enable **Soft Skin** and **Eye Sharpening**; leave **Teeth Whitening** and **Eye Whitening** unchecked.
5. Set the **Face Index** to 0 for the first tracked face.
6. Add a Script component to that object and import `NaturalBeautyRetouch.js`.
7. In the script input, assign the object's Face Retouch component to `retouchVisual`.
8. Preview with different faces, skin tones, lighting conditions, facial expressions, and front-camera angles.
9. Save the Lens Studio project. Do not publish it publicly; use the Camera Kit Lens Folder workflow described in [CAMERA_KIT_HANDOFF.md](./CAMERA_KIT_HANDOFF.md).

The script only writes the intensity properties. Lens Studio exposes the feature enable flags as read-only in the scripting API, so those checkboxes must be configured in the Inspector.

## Project format

Lens Studio 5 uses the Git-friendly `.esproj` format. Lens Studio 4 and earlier use `.lsproj`, and those project formats are not directly interchangeable. The project metadata file is managed by Lens Studio; do not hand-author a placeholder project file and treat it as a valid Lens.

## Camera Kit compatibility

Snap's current Face Retouch documentation marks this component fully supported on Camera Kit Mobile. That does not, by itself, prove this Lens can be loaded by Esogram: the Lens Studio version, Camera Kit SDK version, Lens delivery configuration, and recording handoff must all be validated together.

## Current limitations

- This repository change currently contains the Lens Studio script and build guide, not a compiled or previewed Lens project.
- A Lens Studio desktop build and device preview have not been run in this environment.
- Camera Kit integration was not found in the repository's default-branch code search; no SDK or native dependency has been added.
- No app code, dependency, native configuration, Worker, R2 object, database, or production camera/editor file is changed by this prototype.
