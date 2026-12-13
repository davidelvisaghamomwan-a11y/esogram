export type TagAudience = 'everyone' | 'following' | 'noOne';

export type TagSettings = {
  whoCanTagYou: TagAudience;
  requireTagApproval: boolean;
  manuallyApproveTags: boolean;
};
