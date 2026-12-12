/**
 * One gift, full screen — /gift/:giftId
 *
 * Deep links:
 *   esogram://gift/gift-123
 *   https://esogram.app/gift/gift-123
 *
 * This is the page a gift row in Earnings opens. It shows the gift, what the
 * creator earned from it (70% of the price), who sent it, the piece it came
 * from, and the date. The two buttons at the bottom open a pre-filled thank-you
 * chat, or the original post, reel, live or chat.
 *
 * The gift comes from `giftStore`, so it is the same record the Earnings row,
 * the DM bubble and the gift history read. `POST /api/gifts/:id` fills it when
 * the Worker knows the row.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useGiftStore } from '@/store/giftStore';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { useReelsStore } from '@/store/reelsStore';
import { COIN_VALUE_USD, RECEIVER_SHARE } from '@/data/mockGifts';
import { Confetti } from '@/components/verified/Confetti';
import { ListRow, Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

/** A gift older than this can no longer be thanked. */
const THANK_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

const money = (usd: number) => `$${usd.toFixed(2)}`;

/** Apr 12, 2024 · 7:42 PM */
const fullDate = (iso: string) => {
  const date = new Date(iso);
  const day = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${day} · ${time}`;
};

/**
 * A one-page PDF receipt. PDF is plain text, so the file is written here with
 * no extra package: five objects, a Helvetica line per row, and the xref table
 * the viewer needs. Anything outside ASCII becomes "-", which keeps every byte
 * count equal to its character count.
 */
function receiptPdf(title: string, rows: [string, string][]): string {
  const clean = (value: string) => value.replace(/[^\x20-\x7E]/g, '-');
  const esc = (value: string) =>
    clean(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const lines: string[] = [];
  lines.push(`BT /F1 20 Tf 1 0 0 1 56 780 Tm (${esc(title)}) Tj ET`);
  rows.forEach(([label, value], index) => {
    const y = 730 - index * 28;
    lines.push(`BT /F1 12 Tf 1 0 0 1 56 ${y} Tm (${esc(`${label}:`)} ) Tj ET`);
    lines.push(`BT /F1 12 Tf 1 0 0 1 180 ${y} Tm (${esc(value)}) Tj ET`);
  });
  const stream = lines.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const startxref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((offset) => {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${startxref}\n%%EOF`;
  return pdf;
}

export default function GiftDetailScreen() {
  const params = useLocalSearchParams<{ giftId?: string }>();
  const giftId = typeof params.giftId === 'string' ? params.giftId : '';
  const theme = useTheme();
  const { safeBottom, contentMax } = useLayout();
  const { notice, show } = useNotice();

  const users = useProfileStore((state) => state.users);
  const posts = useProfileStore((state) => state.posts);
  const profileReels = useProfileStore((state) => state.reels);
  const feedReels = useReelsStore((state) => state.reels);
  const gift = useGiftStore((state) => state.gifts.find((item) => item.id === giftId));

  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [burst, setBurst] = useState(true);

  const pop = useRef(new Animated.Value(0.6)).current;
  const fade = useRef(new Animated.Value(0)).current;

  // The gift row is already on the device; the Worker may have a newer copy.
  useEffect(() => {
    let alive = true;
    const stop = () => {
      if (alive) setLoading(false);
    };
    void useGiftStore.getState().syncFromServer().catch(() => {}).finally(stop);
    const guard = setTimeout(stop, 700);
    return () => {
      alive = false;
      clearTimeout(guard);
    };
  }, []);

  // The unwrap moment: the gift pops in with a bounce, once per open.
  useEffect(() => {
    Animated.parallel([
      Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 11, bounciness: 12 }),
      Animated.timing(fade, { toValue: 1, duration: 320, useNativeDriver: true }),
    ]).start();
    const timer = setTimeout(() => setBurst(false), 1600);
    return () => clearTimeout(timer);
  }, [fade, pop]);

  const header = (
    <View style={[styles.header, { borderBottomColor: theme.border }]}>
      <Pressable
        onPress={() => goBack('/gift/earnings')}
        style={styles.iconButton}
        accessibilityRole="button"
        accessibilityLabel="Back">
        <Ionicons name="chevron-back" size={26} color={theme.text} />
      </Pressable>
      <Text style={[styles.title, { color: theme.text }]}>Gift Details</Text>
      <Pressable
        onPress={() => setMenuOpen(true)}
        style={styles.iconButton}
        accessibilityRole="button"
        accessibilityLabel="Gift options"
        disabled={!gift}>
        <Ionicons name="ellipsis-horizontal" size={24} color={theme.text} />
      </Pressable>
    </View>
  );

  if (loading && !gift) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        {header}
        <View style={styles.centre}>
          <ActivityIndicator color={theme.accent} />
        </View>
      </SafeAreaView>
    );
  }

  if (!gift) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        {header}
        <View style={styles.centre}>
          <Text style={[styles.goneTitle, { color: theme.text }]}>This gift is not here</Text>
          <Text style={[styles.goneText, { color: theme.textMuted }]}>
            It may have been removed. Open Earnings to see your gifts.
          </Text>
          <Pressable
            onPress={() => go('/gift/earnings')}
            style={[styles.goneButton, { backgroundColor: theme.accent }]}
            accessibilityRole="button"
            accessibilityLabel="Open earnings">
            <Text style={[styles.goneButtonText, { color: theme.onAccent }]}>Open Earnings</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const sender = gift.senderUsername || gift.senderId;
  const profile = users[sender] ?? users[gift.senderId];
  const avatar = profile?.avatar ?? `https://i.pravatar.cc/160?u=${encodeURIComponent(gift.senderId)}`;
  const earned = gift.priceCoins * RECEIVER_SHARE * COIN_VALUE_USD;

  const profileReel = profileReels.find((item) => item.id === gift.postId);
  const post = posts.find((item) => item.id === gift.postId);
  // The player's own list fills the poster when the profile tab has no row.
  const feedReel = feedReels.find((item) => item.id === gift.postId);
  const isReel = Boolean(profileReel || feedReel);
  const caption = profileReel?.caption ?? feedReel?.caption ?? post?.caption ?? '';
  const thumbnail =
    profileReel?.image ??
    (typeof feedReel?.poster === 'string' ? feedReel.poster : '') ??
    '';
  const reelDuration = feedReel?.duration;
  const pieceImage = typeof thumbnail === 'string' ? thumbnail : '';

  const whereLabel = gift.postId
    ? isReel
      ? 'On Reel'
      : 'On post'
    : gift.liveId
      ? 'On Live'
      : gift.threadId
        ? 'In chat'
        : '';

  // Thanking is one pre-written message in the chat. The creator can edit it
  // and send it, or leave it. Past 30 days the button stays "Thanked".
  const thanked = Boolean(gift.thanked) || Date.now() - new Date(gift.createdAt).getTime() > THANK_WINDOW_MS;
  const thankMessage = `Thank you so much for the ${gift.name} gift, it really means a lot`;

  const thankSender = () => {
    if (thanked) return;
    const threadId = gift.threadId ?? useDmStore.getState().ensureThreadWith(sender);
    if (!threadId) {
      show('Could not open the chat.');
      return;
    }
    useDmStore.getState().setDraft(threadId, thankMessage);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    // The gift turns "Thanked" when the message is sent, not when it is typed.
    go(`/direct/t/${threadId}?thankGift=${encodeURIComponent(gift.id)}`);
  };

  const viewContent = () => {
    if (gift.postId && isReel) {
      go(`/reel/${gift.postId}`);
      return;
    }
    if (gift.postId && post) {
      go(`/post/${gift.postId}`);
      return;
    }
    if (gift.liveId) {
      go(`/live/${gift.liveId}/replay`);
      return;
    }
    if (gift.threadId) {
      go(`/direct/t/${gift.threadId}`);
      return;
    }
    show('This gift is not linked to a post.');
  };

  const contentLabel = gift.postId
    ? isReel
      ? 'View Reel'
      : 'View post'
    : gift.threadId
      ? 'View chat'
      : gift.liveId
        ? 'View replay'
        : 'View post';

  const openSender = () => go(`/profile/${encodeURIComponent(sender)}`);

  const reportTarget = gift.postId
    ? isReel
      ? `/report/reel/${gift.postId}`
      : `/report/post/${gift.postId}`
    : `/report/user/${encodeURIComponent(sender)}`;

  const receiptRows: [string, string][] = [
    ['Transaction ID', gift.id],
    ['Gift', gift.name],
    ['Amount', `+${money(earned)}`],
    ['From', `@${sender}`],
    ['Where', whereLabel || 'Gift'],
    ['Date', fullDate(gift.createdAt)],
    ['Status', 'Received'],
  ];

  const downloadReceipt = async () => {
    const pdf = receiptPdf('Esogram gift receipt', receiptRows);
    const name = `esogram-receipt-${gift.id}.pdf`;
    try {
      if (Platform.OS === 'web') {
        const anchor = document.createElement('a');
        anchor.href = `data:application/pdf;base64,${btoa(pdf)}`;
        anchor.download = name;
        anchor.click();
        show('Receipt downloaded');
        return;
      }
      // No file-share module in this build: the PDF is written to the cache and
      // the share sheet takes the receipt text.
      const { File, Paths } = await import('expo-file-system');
      const file = new File(Paths.cache, name);
      if (file.exists) file.delete();
      file.create();
      file.write(pdf);
      await Share.share({
        title: 'Esogram gift receipt',
        url: file.uri,
        message: receiptRows.map(([label, value]) => `${label}: ${value}`).join('\n'),
      });
      show('Receipt ready');
    } catch {
      show('Could not make the receipt.');
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      {header}

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingBottom: safeBottom + 24, maxWidth: contentMax, alignSelf: 'center' },
        ]}
        showsVerticalScrollIndicator={false}>
        {/* The gift itself, with a bounce and one confetti burst */}
        <View style={styles.heroWrap}>
          <Confetti visible={burst} />
          <Animated.View style={{ opacity: fade, transform: [{ scale: pop }] }}>
            <View style={styles.hero}>
              <Text style={styles.heroEmoji}>{gift.emoji}</Text>
              <Text style={[styles.heroHeart, { color: theme.heartAccent }]}>💖</Text>
              <Text style={[styles.heroSpark, { color: theme.giftAccent }]}>✨</Text>
            </View>
          </Animated.View>
        </View>

        <Text style={[styles.amount, { color: theme.text }]}>+{money(earned)}</Text>
        <Text style={[styles.received, { color: theme.textMuted }]}>Received from gift</Text>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        {/* From */}
        <View style={styles.row}>
          <Text style={[styles.rowLabel, { color: theme.textMuted }]}>From</Text>
          <Pressable
            onPress={openSender}
            style={styles.fromBody}
            accessibilityRole="button"
            accessibilityLabel={`Open ${sender}'s profile`}>
            <Image source={{ uri: avatar }} style={styles.avatar} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.fromName, { color: theme.text }]} numberOfLines={1}>
                @{sender}
              </Text>
              <Text style={[styles.fromText, { color: theme.textMuted }]}>sent you this gift</Text>
            </View>
          </Pressable>
        </View>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        {/* Where it was sent */}
        {whereLabel ? (
          <>
            <View style={styles.row}>
              <Text style={[styles.rowLabel, { color: theme.textMuted }]}>{whereLabel}</Text>
              <View style={styles.pieceBody}>
                {pieceImage ? (
                  <View>
                    <Image source={{ uri: pieceImage }} style={styles.thumbnail} />
                    <View style={styles.playBadge}>
                      <Ionicons name="play" size={11} color="#FFFFFF" />
                    </View>
                  </View>
                ) : (
                  <View style={[styles.thumbnail, styles.thumbEmpty, { backgroundColor: theme.surface }]}>
                    <Ionicons
                      name={gift.liveId ? 'radio-outline' : 'chatbubble-outline'}
                      size={22}
                      color={theme.textMuted}
                    />
                  </View>
                )}
                <Text style={[styles.pieceCaption, { color: theme.text }]} numberOfLines={2}>
                  {caption || gift.name}
                  {reelDuration ? ` · ${Math.round(reelDuration)}s` : ''}
                </Text>
                <Pressable
                  onPress={viewContent}
                  style={styles.viewLink}
                  accessibilityRole="button"
                  accessibilityLabel={contentLabel}>
                  <Ionicons name="play-circle" size={22} color={theme.accent} />
                  <Text style={[styles.viewLinkText, { color: theme.accent }]}>{contentLabel}</Text>
                </Pressable>
              </View>
            </View>
            <View style={[styles.divider, { backgroundColor: theme.border }]} />
          </>
        ) : null}

        {/* Date */}
        <View style={[styles.row, styles.dateRow]}>
          <Text style={[styles.rowLabel, { color: theme.textMuted }]}>Date</Text>
          <Text style={[styles.dateValue, { color: theme.text }]}>{fullDate(gift.createdAt)}</Text>
        </View>
      </ScrollView>

      {/* Thank sender · View post */}
      <View
        style={[
          styles.actions,
          {
            borderTopColor: theme.border,
            backgroundColor: theme.background,
            paddingBottom: safeBottom + 12,
            maxWidth: contentMax,
          },
        ]}>
        <Pressable
          onPress={thankSender}
          disabled={thanked}
          accessibilityRole="button"
          accessibilityLabel={thanked ? 'Thanked' : 'Thank sender'}
          style={[
            styles.thankButton,
            {
              backgroundColor: thanked ? theme.surface : theme.background,
              borderColor: theme.border,
            },
          ]}>
          <Text style={[styles.thankText, { color: thanked ? theme.textMuted : theme.text }]}>
            {thanked ? 'Thanked' : 'Thank sender'}
          </Text>
        </Pressable>
        <Pressable
          onPress={viewContent}
          accessibilityRole="button"
          accessibilityLabel={contentLabel}
          style={[styles.viewButton, { backgroundColor: theme.accent }]}>
          <Text style={[styles.viewButtonText, { color: theme.onAccent }]}>{contentLabel}</Text>
        </Pressable>
      </View>

      {/* Three dots: report, copy, receipt */}
      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)}>
        <ListRow
          title="Report issue"
          icon="flag-outline"
          onPress={() => {
            setMenuOpen(false);
            go(reportTarget);
          }}
        />
        <ListRow
          title="Copy transaction ID"
          icon="copy-outline"
          onPress={() => {
            setMenuOpen(false);
            void Clipboard.setStringAsync(gift.id);
            show('Transaction ID copied');
          }}
        />
        <ListRow
          title="Download receipt"
          icon="download-outline"
          onPress={() => {
            setMenuOpen(false);
            void downloadReceipt();
          }}
        />
      </Sheet>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 22, fontWeight: '700' },

  centre: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 8 },
  goneTitle: { fontSize: 20, fontWeight: '700' },
  goneText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  goneButton: {
    height: 48,
    minWidth: 180,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  goneButtonText: { fontSize: 16, fontWeight: '700' },

  body: { width: '100%', paddingHorizontal: 20, paddingTop: 8 },
  heroWrap: { alignItems: 'center', paddingTop: 12 },
  hero: { width: 200, height: 176, alignItems: 'center', justifyContent: 'center' },
  heroEmoji: { fontSize: 104 },
  heroHeart: { position: 'absolute', left: 12, top: 30, fontSize: 24 },
  heroSpark: { position: 'absolute', right: 16, top: 18, fontSize: 22 },

  amount: { fontSize: 34, fontWeight: '700', textAlign: 'center', marginTop: 14 },
  received: { fontSize: 14, textAlign: 'center', marginTop: 4 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 16 },

  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  dateRow: { alignItems: 'center' },
  rowLabel: { fontSize: 13, minWidth: 62, paddingTop: 14 },
  fromBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 56, height: 56, borderRadius: 28 },
  fromName: { fontSize: 18, fontWeight: '700' },
  fromText: { fontSize: 14, marginTop: 2 },

  pieceBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 0 },
  thumbnail: { width: 56, height: 64, borderRadius: 8 },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  playBadge: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pieceCaption: { flex: 1, fontSize: 15, fontWeight: '700', lineHeight: 19 },
  viewLink: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  viewLinkText: { fontSize: 15, fontWeight: '500' },

  dateValue: { flex: 1, fontSize: 16, paddingTop: 10 },

  actions: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    width: '100%',
    alignSelf: 'center',
  },
  thankButton: {
    flex: 1,
    height: 52,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thankText: { fontSize: 17, fontWeight: '700' },
  viewButton: {
    flex: 1,
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewButtonText: { fontSize: 17, fontWeight: '700' },
});
