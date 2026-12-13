export type RecentSearch = {
  id: string;
  type: 'person' | 'hashtag';
  username?: string;
  name: string;
  photoUrl?: string;
  hashtagName?: string;
  timestamp: number;
};
