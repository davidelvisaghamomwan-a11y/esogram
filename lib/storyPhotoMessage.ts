/** Send a private photo attachment without publishing a story. */
export async function sendStoryPhotoMessage(
  input: { uri: string; recipientId: string; requestId: string },
  deps: {
    supportsBlocks: () => Promise<boolean>;
    prepare: (uri: string) => Promise<string>;
    openThread: (recipientId: string) => Promise<string | null>;
    upload: (uri: string) => Promise<{ key: string }>;
    send: (threadId: string, key: string, requestId: string) => Promise<unknown | null>;
  }
): Promise<string> {
  if (!input.uri || !input.recipientId) throw new Error('Choose a photo and a recipient.');
  if (!(await deps.supportsBlocks())) throw new Error('Private messaging is unavailable until the server is updated.');
  const photo = await deps.prepare(input.uri);
  const threadId = await deps.openThread(input.recipientId);
  if (!threadId) throw new Error('Could not open that chat. Try again.');
  const uploaded = await deps.upload(photo);
  const sent = await deps.send(threadId, uploaded.key, input.requestId);
  if (!sent) throw new Error('Could not send the photo. Try again.');
  return threadId;
}
