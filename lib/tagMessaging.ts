// Web and unsupported environments do not have a native Firebase module.
export async function getAndroidFcmToken(): Promise<string | null> { return null; }
export function startTagMessaging(_onOpen: (data: Record<string, unknown>) => void, _onToken: (token: string) => void): () => void { return () => {}; }
