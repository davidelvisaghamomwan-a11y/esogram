import { copyFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const source = resolve(root, 'node_modules/@expo-google-fonts/tiktok-sans');
const destination = resolve(root, 'assets/fonts');

const faces = [
  ['400Regular/TikTokSans_400Regular.ttf', 'TikTokSans-Regular.ttf'],
  ['500Medium/TikTokSans_500Medium.ttf', 'TikTokSans-Medium.ttf'],
  ['600SemiBold/TikTokSans_600SemiBold.ttf', 'TikTokSans-SemiBold.ttf'],
  ['700Bold/TikTokSans_700Bold.ttf', 'TikTokSans-Bold.ttf'],
];

mkdirSync(destination, { recursive: true });
for (const [from, to] of faces) {
  copyFileSync(resolve(source, from), resolve(destination, to));
}
console.log('Prepared TikTok Sans Regular, Medium, SemiBold and Bold in assets/fonts.');
