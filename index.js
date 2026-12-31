// Temporary resume probe: wrap timers before any app module loads.
import './lib/resumeTaskProbe';
// Install the app font defaults before any route module loads.
import './lib/installAppFont';
// Headless launches load background tasks and push handlers before mounting the router.
import './lib/androidHomeBackgroundTask';
import './lib/backgroundPush';
import 'expo-router/entry';
