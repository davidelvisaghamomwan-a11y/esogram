/**
 * Advanced settings — /create/advanced-settings (new Post flow, MAIN)
 *
 * The old dark-themed settings screen is replaced completely. This route
 * renders the new white AdvancedSettings screen: toggle rows, Schedule row,
 * hint text, Done saves / Back cancels.
 */
import AdvancedSettings from '@/src/screens/AdvancedSettings';

export default function AdvancedSettingsRoute() {
  return <AdvancedSettings />;
}
