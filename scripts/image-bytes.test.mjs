import assert from 'node:assert/strict';
import { isImageBytes } from '../worker/src/ai-characters.js';

const bytes = (...values) => new Uint8Array(values);

// JPEG, PNG and WebP headers are accepted.
assert.equal(isImageBytes(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0)), true);
assert.equal(isImageBytes(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0)), true);
assert.equal(isImageBytes(bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50)), true);

// Empty, too short, MP4 video and HTML bytes are rejected.
assert.equal(isImageBytes(new Uint8Array(0)), false);
assert.equal(isImageBytes(bytes(0xff, 0xd8, 0xff)), false);
assert.equal(isImageBytes(bytes(0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32)), false);
assert.equal(isImageBytes(new TextEncoder().encode('<html><body>error page</body></html>')), false);

console.log('image-bytes tests passed');
