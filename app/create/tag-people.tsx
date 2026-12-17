/**
 * Tag people — /create/tag-people (new Post flow, MAIN)
 *
 * The old Tag screen is gone from this route. It now renders the new black
 * TagPeople screen: gray photo placeholder, tap photo to place a tag, search
 * people, drag or remove tags, and Done returns to the Caption page showing
 * "Tagged N people".
 */
import TagPeople from '@/src/screens/TagPeople';

export default function TagPeopleRoute() {
  return <TagPeople />;
}
