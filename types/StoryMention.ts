export type StoryMentionStyle = 'gradient' | 'white' | 'black' | 'rainbow';

export type StoryMention = {
  userId: string;
  username: string;
  userPhotoUrl: string;
  xPercent: number;
  yPercent: number;
  scale: number;
  style: StoryMentionStyle;
};
