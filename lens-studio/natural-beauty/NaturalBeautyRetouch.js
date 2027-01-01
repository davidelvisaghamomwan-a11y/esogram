// Esogram Natural Beauty — Lens Studio retouch preset
// Attach this script to the same SceneObject as the Face Retouch component.
// Assign that component to the retouchVisual input in the Inspector.
//
// Enable/disable the retouch features in the Face Retouch Inspector.
// The corresponding *Enabled properties are read-only in the scripting API.

//@input Component.RetouchVisual retouchVisual

if (!script.retouchVisual) {
    print("Esogram Natural Beauty: assign the Face Retouch component to retouchVisual.");
} else {
    // These intensity properties are writable. Keep the treatment restrained.
    script.retouchVisual.softSkinIntensity = 0.28;
    script.retouchVisual.sharpenEyeIntensity = 0.16;

    // Whitening remains disabled in the Face Retouch Inspector.
    script.retouchVisual.teethWhiteningIntensity = 0.0;
    script.retouchVisual.eyeWhiteningIntensity = 0.0;
}
