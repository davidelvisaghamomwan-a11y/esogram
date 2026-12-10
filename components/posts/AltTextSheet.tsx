/**
 * Alt Text sheet, opened by a long press on a feed photo.
 *
 * A long press is the Instagram gesture for accessibility text. The sheet
 * shows the description in plain language and, on your own post, offers Edit
 * Alt Text. A photo without alt text says so instead of showing an empty box.
 */
import { Text } from 'react-native';
import { useTheme } from '@/lib/theme';
import { ListRow, Sheet } from '@/components/profile/ui';

export function AltTextSheet({
  visible,
  altText,
  isOwn = false,
  onClose,
  onEdit,
}: {
  visible: boolean;
  altText?: string;
  isOwn?: boolean;
  onClose: () => void;
  onEdit?: () => void;
}) {
  const theme = useTheme();
  const text = altText?.trim();

  return (
    <Sheet visible={visible} onClose={onClose} title="Alt text">
      <Text
        style={{
          color: text ? theme.text : theme.textMuted,
          fontSize: 14,
          lineHeight: 20,
          paddingHorizontal: 16,
          paddingBottom: 12,
        }}>
        {text || 'This photo has no alt text yet.'}
      </Text>
      {isOwn ? <ListRow title="Edit Alt Text" icon="create-outline" onPress={onEdit} /> : null}
      <ListRow title="Close" onPress={onClose} />
    </Sheet>
  );
}
