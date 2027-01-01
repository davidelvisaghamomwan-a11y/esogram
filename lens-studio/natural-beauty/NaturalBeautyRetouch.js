// Esogram Natural Beauty — Lens Studio retouch preset
// Attach this script to the same SceneObject as the Face Retouch component.
// In the Inspector, assign that component to the retouchVisual input.

//@input Component.RetouchVisual retouchVisual

if (!script.retouchVisual) {
    print("Esogram Natural Beauty: assign the Face Retouch component to retouchVisual.");
} else {
    var retouch = script.retouchVisual;

    // Explicit, restrained settings: preserve natural facial detail.
    retouch.softSkinEnabled = true;
    retouch.softSkinIntensity = 0.28;

    retouch.eyeSharpeningEnabled = true;
    retouch.sharpenEyeIntensity = 0.16;

    retouch.teethWhiteningEnabled = false;
    retouch.eyeWhiteningEnabled = false;
}
