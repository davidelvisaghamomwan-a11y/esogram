/**
 * New group — esogram://direct/group/create
 *
 * Reached from New message with `?members=a,b,c`. Name the group, pick a photo
 * and create it; the new thread opens at `/direct/t/:threadId`.
 */
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { PersonAvatar } from '@/components/dm/ui';
import { goBack, goReplace } from '@/utils/navigation';

export default function GroupCreateScreen() {
  const params = useLocalSearchParams<{ members?: string }>();
  const theme = useTheme();
  const { gutter, safeBottom } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const createGroup = useDmStore((state) => state.createGroup);

  const members = useMemo(() => {
    const raw = typeof params.members === 'string' ? params.members : '';
    return Array.from(
      new Set(raw.split(',').map((item) => item.trim()).filter((item) => item && users[item] && item !== me))
    );
  }, [me, params.members, users]);

  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<string | undefined>();

  const pickAvatar = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsEditing: true, aspect: [1, 1] });
    if (!result.canceled && result.assets[0]) setAvatar(result.assets[0].uri);
  };

  const create = () => {
    if (members.length === 0) return;
    const id = createGroup(name, members, avatar);
    goReplace(`/direct/t/${id}`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => goBack('/direct/new')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>New group</Text>
        <Pressable
          onPress={create}
          disabled={members.length === 0}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Create group">
          <Text style={[styles.create, { color: members.length ? theme.accent : theme.textMuted }]}>
            Create
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: safeBottom + 30 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={styles.top}>
          <Pressable
            onPress={() => void pickAvatar()}
            accessibilityRole="button"
            accessibilityLabel="Choose a group photo">
            {avatar ? (
              <Image source={{ uri: avatar }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarEmpty, { backgroundColor: theme.dmInput }]}>
                <Ionicons name="camera" size={26} color={theme.text} />
              </View>
            )}
            <View style={[styles.addBadge, { backgroundColor: theme.accent, borderColor: theme.background }]}>
              <Ionicons name="add" size={14} color={theme.onAccent} />
            </View>
          </Pressable>
          <View style={[styles.nameWrap, { backgroundColor: theme.dmInput }]}>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Group name"
              placeholderTextColor={theme.textMuted}
              style={[styles.nameInput, { color: theme.text }]}
              maxLength={40}
              returnKeyType="done"
            />
            <Text style={[styles.count, { color: theme.textMuted }]}>{name.length}/40</Text>
          </View>
        </View>

        <Text style={[styles.section, { color: theme.textMuted }]}>
          Members · {members.length + 1}
        </Text>

        <View style={[styles.memberRow, { borderBottomColor: theme.border }]}>
          <PersonAvatar username={me} size={46} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.memberName, { color: theme.text }]}>{me}</Text>
            <Text style={[styles.memberSub, { color: theme.textMuted }]}>You · Admin</Text>
          </View>
        </View>

        {members.map((username) => (
          <View key={username} style={[styles.memberRow, { borderBottomColor: theme.border }]}>
            <PersonAvatar username={username} size={46} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.memberName, { color: theme.text }]}>{username}</Text>
              <Text style={[styles.memberSub, { color: theme.textMuted }]}>
                {users[username]?.displayName}
              </Text>
            </View>
          </View>
        ))}

        <Text style={[styles.hint, { color: theme.textMuted }]}>
          Anyone in the group can add people and change the name.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 4 },
  iconButton: { minWidth: 64, height: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  create: { fontSize: 14, fontWeight: '700' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 18 },
  avatar: { width: 72, height: 72, borderRadius: 36 },
  avatarEmpty: { alignItems: 'center', justifyContent: 'center' },
  addBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', borderRadius: 12, paddingHorizontal: 12 },
  nameInput: { flex: 1, fontSize: 15, minHeight: 48 },
  count: { fontSize: 11 },
  section: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 8 },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 62,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  memberName: { fontSize: 14, fontWeight: '600' },
  memberSub: { fontSize: 12, marginTop: 2 },
  hint: { fontSize: 12, marginTop: 18, lineHeight: 18 },
});
