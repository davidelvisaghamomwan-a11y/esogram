// Expose MediaStore DATE_ADDED to the SDK 54 picker without changing the
// meaning of Expo's existing creationTime / modificationTime sorts.
import { readFileSync, writeFileSync } from 'node:fs';

const target = 'node_modules/expo-media-library/android/src/main/java/expo/modules/medialibrary/MediaLibraryEnums.kt';
const source = readFileSync(target, 'utf8');
const anchor = '  MODIFICATION_TIME("modificationTime", MediaStore.Images.Media.DATE_MODIFIED),';
const added = '  ADDED_TIME("addedTime", MediaStore.MediaColumns.DATE_ADDED),';
if (!source.includes(added)) {
  if (!source.includes(anchor)) throw new Error('Expo MediaLibrary sort mapping changed. Recheck the Android gallery patch.');
  writeFileSync(target, source.replace(anchor, anchor + '\n' + added));
}

// Keep date added available to the Post picker's date grouping as well.
const androidDir = target.slice(0, target.lastIndexOf('/'));
function patch(path, anchor, replacement) {
  const file = `${androidDir}/${path}`;
  const text = readFileSync(file, 'utf8');
  if (text.includes(replacement)) return;
  if (!text.includes(anchor)) throw new Error(`Expo MediaLibrary changed: ${file}`);
  writeFileSync(file, text.replace(anchor, replacement));
}
const modified = '  MediaStore.Images.Media.DATE_MODIFIED,';
patch('MediaLibraryConstants.kt', modified, modified + '\n  MediaStore.MediaColumns.DATE_ADDED,');
const timestamp = '      putDouble("modificationTime", cursor.getLong(modificationDateIndex) * 1000.0)';
patch('assets/AssetUtils.kt', timestamp, timestamp + '\n      putDouble("addedTime", cursor.getLong(cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.DATE_ADDED)) * 1000.0)');
const dimensions = '      getAssetDimensionsFromCursor(contentResolver, exifInterface, cursor, mediaType, localUriIndex)';
patch('assets/AssetUtils.kt', dimensions, `      try {
        getAssetDimensionsFromCursor(contentResolver, exifInterface, cursor, mediaType, localUriIndex)
      } catch (e: IOException) {
        // A single bad metadata read must not discard the rest of the page.
        Log.w("expo-media-library", "Gallery asset $assetId: metadata unavailable (${'$'}{e.javaClass.simpleName}); keeping MediaStore dimensions")
        Pair(cursor.getInt(cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.WIDTH)),
          cursor.getInt(cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.HEIGHT)))
      }`);

// Only discard confirmed empty rows during gallery pagination, not assets
// with missing dimensions, an unusual extension, or incomplete metadata.
const dateAdded = '  MediaStore.MediaColumns.DATE_ADDED,';
patch('MediaLibraryConstants.kt', dateAdded, dateAdded + '\n  MediaStore.MediaColumns.SIZE,');
const opt = '  resolveWithFullInfo: Boolean\n) {';
patch('assets/AssetUtils.kt', opt, '  resolveWithFullInfo: Boolean,\n  skipEmptyFiles: Boolean = false\n) {');
const rowId = '    val assetId = cursor.getString(idIndex)';
patch('assets/AssetUtils.kt', rowId, rowId + `
    val sizeIndex = cursor.getColumnIndex(MediaStore.MediaColumns.SIZE)
    if (skipEmptyFiles && sizeIndex >= 0 && !cursor.isNull(sizeIndex) && cursor.getLong(sizeIndex) == 0L) {
      Log.w("expo-media-library", "Skipping gallery asset $assetId: MediaStore reports an empty file")
      cursor.moveToNext()
      continue
    }`);
patch('assets/GetAssets.kt', '        assetOptions.resolveWithFullInfo ?: false',
  '        assetOptions.resolveWithFullInfo ?: false,\n        skipEmptyFiles = true');
