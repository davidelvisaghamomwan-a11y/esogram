/**
 * Place page — /explore/place/:placeId
 *
 * Deep links: instaclone://explore/place/naples
 *             instaclone://explore/place/123
 *             https://instaclone.app/explore/place/naples
 *
 * The same page as `/explore/location/:locationId`, which this app has used
 * since the Explore work. The location screen reads either param, so both
 * links open one screen with:
 *
 *   the map card (tap → /explore/place/:placeId/map)
 *   name, address, city and post count
 *   Follow, Share, Save and Get directions
 *   Top / Recent and the 3-column grid
 *   nearby places
 *
 * A place id that is not known on this device falls back to a real place
 * rather than a blank page; `/explore/place/123` therefore still draws a page.
 */
export { default } from '../../location/[locationId]';
