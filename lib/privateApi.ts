/**
 * Private account API calls.
 *
 * The Worker has no follow-request routes yet, so these mocks resolve at once.
 * The shape is the contract: the screens already call them, so only the body of
 * each function changes when the endpoints land.
 *
 *   PATCH  /users/me/private              { isPrivate }
 *   POST   /follow/:username/request
 *   DELETE /follow/request/:id/cancel
 *   POST   /follow/request/:id/accept
 *   POST   /follow/request/:id/decline
 *   GET    /notifications/follow-requests
 *
 * A private account answers GET /users/:username with isPrivate, isFollowing
 * and hasRequested, so a client never guesses whether the grid is allowed.
 * See docs/api-contract.md → "Private accounts".
 */

export type PrivateProfileResponse = {
  isPrivate: boolean;
  isFollowing: boolean;
  hasRequested: boolean;
};

/** PATCH /users/me/private */
export async function patchPrivate(isPrivate: boolean): Promise<{ isPrivate: boolean }> {
  return { isPrivate };
}

/** POST /follow/:username/request */
export async function requestFollow(username: string): Promise<{ ok: true; username: string }> {
  return { ok: true, username };
}

/** DELETE /follow/request/:id/cancel */
export async function cancelFollowRequest(username: string): Promise<{ ok: true }> {
  void username;
  return { ok: true };
}

/** POST /follow/request/:id/accept */
export async function acceptFollowRequest(id: string): Promise<{ ok: true }> {
  void id;
  return { ok: true };
}

/** POST /follow/request/:id/decline — the requester is not notified. */
export async function declineFollowRequest(id: string): Promise<{ ok: true; silent: true }> {
  void id;
  return { ok: true, silent: true };
}

/** GET /users/:username — the three booleans the lock header needs. */
export async function fetchPrivateProfile(
  isPrivate: boolean,
  isFollowing: boolean,
  hasRequested: boolean
): Promise<PrivateProfileResponse> {
  return { isPrivate, isFollowing, hasRequested };
}

/** GET /notifications/follow-requests — the queue is device state for now. */
export async function fetchFollowRequests<T>(rows: T[]): Promise<T[]> {
  return rows;
}
