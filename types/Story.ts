import type { StoryMention } from '@/types/StoryMention';
export type Story = { id: string; posterId: string; mediaUrl: string; mentions: StoryMention[]; mentionedUserIds: string[]; createdAt: string; expiresAt: string };
