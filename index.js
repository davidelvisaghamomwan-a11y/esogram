// Install the app font defaults before any route module loads.
import './lib/installAppFont';
// Headless launches load the task before mounting the router or any screen.
import './lib/androidHomeBackgroundTask';
import 'expo-router/entry';
