import { Directory, File, Paths } from 'expo-file-system';

/**
 * Editor SDK outputs live in the cache directory. Copy them into documents
 * before storing a draft so Android/iOS cache eviction cannot discard edits.
 */
export async function persistEditorExport(uri: string, fileName: string): Promise<string> {
  if (!uri.startsWith('file://')) {
    throw new Error('The editor returned a file that is not stored locally.');
  }

  // Resolve the directory lazily: this module is loaded at app start through
  // the story store, where the document directory may not exist yet (web).
  const editedMediaDirectory = new Directory(Paths.document, 'edited-media');
  if (!editedMediaDirectory.exists) {
    editedMediaDirectory.create({ idempotent: true, intermediates: true });
  }

  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const destination = new File(editedMediaDirectory, safeName);
  await new File(uri).copy(destination);
  const size = destination.size;
  if (!destination.exists || typeof size !== 'number' || size <= 0) {
    throw new Error('The edited media could not be saved to device storage.');
  }
  return destination.uri;
}
