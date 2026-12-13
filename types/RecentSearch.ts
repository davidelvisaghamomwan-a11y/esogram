export type RecentSearch = {
  id: string;
  type: 'person' | 'hashtag' | 'place';
  username?: string;
  name: string;
  photoUrl?: string;
  hashtagName?: string;
  timestamp: number;
};
