/**
 * Hashtag page — /explore/tag/:tag
 *
 * Deep links: instaclone://explore/tag/napoli
 *             https://instaclone.app/explore/tag/napoli
 *
 * Instagram's older hashtag links use `explore/tags/:tag`, and this app has
 * rendered the page there since the Explore work. `/explore/tag/:tag` is the
 * brief's path; it points at the same component, so both links and both names
 * open one page:
 *
 *   /explore/tag/napoli     this file
 *   /explore/tags/napoli    app/explore/tags/[tag].tsx
 *   /explore/hashtag/napoli app/explore/hashtag/[tag].tsx
 *
 * The page already has the header, the post count, Follow (its posts then
 * appear in the feed), Top / Recent / Reels, the 3-column grid and the related
 * hashtag chips.
 */
export { default } from '../hashtag/[tag]';
