import type { TextAnimation, TextOverlay } from '@/src/types/create';

export type TextTemplateCategory = 'All' | 'Bold' | 'Elegant' | 'Playful' | 'Glow';

export type TextStylePatch = Partial<Pick<TextOverlay,
  'font' | 'color' | 'background' | 'backgroundStyle' | 'align' | 'appearance' | 'scale' | 'animation'
>>;

export type TextTemplate = {
  id: string;
  name: string;
  category: Exclude<TextTemplateCategory, 'All'>;
  sample: string;
  patch: Required<TextStylePatch>;
};

export const TEXT_TEMPLATE_CATEGORIES: TextTemplateCategory[] = ['All', 'Bold', 'Elegant', 'Playful', 'Glow'];

/** Text motion choices that keep the current font, colour and background. */
export const TEXT_ANIMATIONS: { id: TextAnimation; label: string; sample: string }[] = [
  { id: 'None', label: 'None', sample: 'Aa' },
  { id: 'Fade', label: 'Fade', sample: 'Aa' },
  { id: 'Bounce', label: 'Bounce', sample: 'Aa' },
  { id: 'Glow', label: 'Glow', sample: 'Aa' },
  { id: 'Typewriter', label: 'Typewriter', sample: 'A|' },
];

/**
 * Built-in text looks. Each one uses only fonts, colours, backgrounds and
 * animations that the live preview and export already render.
 */
export const TEXT_TEMPLATES: TextTemplate[] = [
  {
    id: 'classic', name: 'Classic', category: 'Bold', sample: 'Aa',
    patch: { font: 'Classic', color: '#FFFFFF', background: false, backgroundStyle: 'none', align: 'center', appearance: 'plain', scale: 1, animation: 'None' },
  },
  {
    id: 'bold-block', name: 'Bold block', category: 'Bold', sample: 'Aa',
    patch: { font: 'TALLHAUS', color: '#111111', background: true, backgroundStyle: 'solid', align: 'center', appearance: 'plain', scale: 1.02, animation: 'None' },
  },
  {
    id: 'outline', name: 'Outline', category: 'Bold', sample: 'Aa',
    patch: { font: 'Classic', color: '#FFFFFF', background: true, backgroundStyle: 'outline', align: 'center', appearance: 'plain', scale: 1, animation: 'None' },
  },
  {
    id: 'impact', name: 'Impact', category: 'Bold', sample: 'Aa',
    patch: { font: 'Verve', color: '#FFFFFF', background: false, backgroundStyle: 'none', align: 'center', appearance: 'plain', scale: 1.08, animation: 'None' },
  },
  {
    id: 'typewriter', name: 'Typewriter', category: 'Bold', sample: 'Aa',
    patch: { font: 'Typewriter', color: '#111111', background: true, backgroundStyle: 'solid', align: 'center', appearance: 'plain', scale: 0.92, animation: 'Typewriter' },
  },
  {
    id: 'elegance', name: 'Elegance', category: 'Elegant', sample: 'Aa',
    patch: { font: 'Elegance', color: '#F7E8A0', background: false, backgroundStyle: 'none', align: 'center', appearance: 'plain', scale: 1.08, animation: 'Fade' },
  },
  {
    id: 'signature', name: 'Signature', category: 'Elegant', sample: 'Aa',
    patch: { font: 'Signature', color: '#FFFFFF', background: false, backgroundStyle: 'none', align: 'center', appearance: 'plain', scale: 1.24, animation: 'Fade' },
  },
  {
    id: 'vintage', name: 'Vintage', category: 'Elegant', sample: 'Aa',
    patch: { font: 'Vintage', color: '#F5B8A6', background: false, backgroundStyle: 'none', align: 'center', appearance: 'plain', scale: 1.02, animation: 'None' },
  },
  {
    id: 'retro', name: 'Retro', category: 'Playful', sample: 'Aa',
    patch: { font: 'Retro', color: '#FFCC33', background: false, backgroundStyle: 'none', align: 'center', appearance: 'plain', scale: 1.05, animation: 'None' },
  },
  {
    id: 'pop', name: 'Pop', category: 'Playful', sample: 'Aa',
    patch: { font: 'Bomb', color: '#FE2C55', background: false, backgroundStyle: 'none', align: 'center', appearance: 'plain', scale: 1.08, animation: 'Bounce' },
  },
  {
    id: 'comic', name: 'Comic', category: 'Playful', sample: 'Aa',
    patch: { font: 'Comic Sans', color: '#FFCC33', background: true, backgroundStyle: 'outline', align: 'center', appearance: 'plain', scale: 1.02, animation: 'Bounce' },
  },
  {
    id: 'neon', name: 'Neon', category: 'Glow', sample: 'Aa',
    patch: { font: 'Neon', color: '#25F4EE', background: false, backgroundStyle: 'none', align: 'center', appearance: 'glow', scale: 1.05, animation: 'Glow' },
  },
  {
    id: 'soft-glow', name: 'Soft glow', category: 'Glow', sample: 'Aa',
    patch: { font: 'Classic', color: '#F0B8F5', background: false, backgroundStyle: 'none', align: 'center', appearance: 'glow', scale: 1, animation: 'Glow' },
  },
];

/** A plain overlay for drawing a template preview or applying it to real text. */
export function textTemplatePreviewItem(template: TextTemplate, text = template.sample): TextOverlay {
  return {
    id: `template-preview-${template.id}`,
    text,
    ...template.patch,
    x: 0.5,
    y: 0.5,
    start: 0,
    end: 1,
  };
}

/** The style fields used to tell which template is active for a text overlay. */
export function textTemplatePatchMatches(item: TextOverlay, template: TextTemplate): boolean {
  return item.font === template.patch.font
    && item.color.toUpperCase() === template.patch.color.toUpperCase()
    && item.background === template.patch.background
    && (item.backgroundStyle ?? (item.background ? 'translucent' : 'none')) === template.patch.backgroundStyle
    && (item.align ?? 'center') === template.patch.align
    && (item.appearance ?? 'plain') === template.patch.appearance
    && (item.animation ?? 'None') === template.patch.animation;
}
