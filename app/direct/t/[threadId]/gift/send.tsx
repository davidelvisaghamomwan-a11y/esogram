/**
 * Send a gift in a chat.
 *
 * Route: /direct/t/:threadId/gift/send
 * Deep links:
 *   esogram://direct/t/123/gift/send
 *   https://esogram.app/direct/t/123/gift/send
 *
 * Pick a gift, add a short message, send. The price is taken from the balance
 * and the gift appears as a pink card in the chat.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useDmStore } from '@/store/dmStore';
import { useGiftStore } from '@/store/giftStore';
import { useProfileStore } from '@/store/profileStore';
import { GIFT_ITEMS, coinsLabel, type GiftItem } from '@/data/mockGifts';
import { GiftGrid } from '@/components/gift/GiftPicker';
import { GiftGradient } from '@/components/dm/GiftBubble';
import { Notice, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

export default function GiftSendRoute() {
  const params = useLocalSearchParams<{ threadId: string; item?: string }>();
  return <GiftSend threadId={String(params.threadId)} initialItem={params.item} />;
}

function GiftSend({ threadId, initialItem }: { threadId: string; initialItem?: string }) {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const me = useProfileStore((state) => state.me);
  const thread = useDmStore((state) => state.threads.find((item) => item.id === threadId));
  const balance = useGiftStore((state) => state.balance);
  const sendGift = useGiftStore((state) => state.sendGift);
  const { notice, show } = useNotice();
  const [item, setItem] = useState<GiftItem>(
    GIFT_ITEMS.find((gift) => gift.id === initialItem) ?? GIFT_ITEMS[0]
  );
  const [message, setMessage] = useState('');

  const receiver = useMemo(() => {
    const other = thread?.members.find((member) => member !== me);
    return other ?? 'jordan_hikes';
  }, [thread, me]);

  const allowance = useGiftStore((state) => state.giftAllowance[receiver] ?? 'everyone');
  const acceptsGifts = allowance !== 'nobody';
  const canSend = acceptsGifts && balance >= item.priceCoins;

  const send = () => {
    if (receiver === me) {
      show('You cannot gift yourself');
      return;
    }
    const gift = sendGift({ item, senderId: me, receiverId: receiver, message, threadId });
    if (!gift) {
      show('Not enough coins');
      return;
    }
    useDmStore.getState().send(threadId, { kind: 'gift', interactionId: gift.id });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    show('Gift sent');
    goBack(`/direct/t/${threadId}`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack(`/direct/t/${threadId}`)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Send a gift</Text>
        <Text style={styles.balance}>{coinsLabel(balance)}</Text>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ paddingBottom: safeBottom + 30 }}>
          <View style={styles.preview}>
            <GiftGradient />
            <Text style={{ fontSize: 54 }}>{item.emoji}</Text>
            <Text style={styles.previewName}>{item.name}</Text>
            <Text style={styles.previewPrice}>{item.priceCoins} 🪙</Text>
            <Text style={styles.previewTo}>To {receiver}</Text>
          </View>

          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholder="Add a message…"
            placeholderTextColor={theme.textMuted}
            maxLength={100}
            style={[styles.input, { backgroundColor: theme.dmInput, color: theme.text }]}
          />
          <Text style={[styles.counter, { color: theme.textMuted }]}>{message.length}/100</Text>

          <GiftGrid onPick={setItem} selectedId={item.id} />

          {!acceptsGifts ? (
            <Text style={{ color: '#C13584', fontWeight: '600', fontSize: 13, textAlign: 'center', marginTop: 8 }}>
              This user doesn’t accept gifts
            </Text>
          ) : null}

          <View style={styles.footer}>
            <Pressable
              onPress={send}
              disabled={!canSend}
              style={[styles.send, { backgroundColor: canSend ? '#FF5C8A' : theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={`Send ${item.name} for ${item.priceCoins} coins`}>
              <Text style={styles.sendText}>
                {canSend ? `Send gift · ${item.priceCoins} 🪙` : `Not enough coins · ${item.priceCoins} 🪙`}
              </Text>
            </Pressable>
            {!canSend ? (
              <Pressable onPress={() => go('/gift/shop')} style={styles.buy} accessibilityRole="button">
                <Text style={{ color: '#FF5C8A', fontWeight: '700' }}>Buy coins</Text>
              </Pressable>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  balance: { fontSize: 13, fontWeight: '700', color: '#FF5C8A', paddingRight: 14 },
  preview: { margin: 16, borderRadius: 16, padding: 16, alignItems: 'center', overflow: 'hidden' },
  previewName: { color: '#FFFFFF', fontSize: 16, fontWeight: '700', marginTop: 4 },
  previewPrice: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', marginTop: 2 },
  previewTo: { color: 'rgba(255,255,255,0.9)', fontSize: 12, marginTop: 4 },
  input: { marginHorizontal: 16, minHeight: 48, borderRadius: 10, paddingHorizontal: 12, fontSize: 15 },
  counter: { fontSize: 11, alignSelf: 'flex-end', marginRight: 16, marginTop: 3 },
  footer: { padding: 16, gap: 8 },
  send: { height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  sendText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  buy: { alignItems: 'center', paddingVertical: 8 },
});
