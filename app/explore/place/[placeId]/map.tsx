/**
 * Place map — /explore/place/:placeId/map
 *
 * Deep links: esogram://explore/place/naples/map
 *             https://esogram.app/explore/place/naples/map
 *
 * The full-screen map that the Places row's map button opens. It is the same
 * screen as `/explore/location/:locationId/map`, and it reads either param.
 * The sheet keeps the name, address, "Get directions" and "View posts".
 */
export { default } from '../../location/[locationId]/map';
