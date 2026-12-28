/**
 * Shared 2026 TikTok-style Gift bottom sheet layout:
 *   - Drag handle + optional context header
 *   - Category tabs ("Gifts", "Interactive", "Exclusive") + info toggle
 *   - 4x2 GiftTiles grid with #FF2856 selected border and inline Send strip
 *   - Bottom bar: gold coin icon + balance, "Recharge >" link, "Send" pill
 *
 * Used by `GiftSheet`, `ReelGiftSheet`, and `LiveGiftSheet` so all three
 * surfaces share one layout, palette, and interaction model.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import {
  GIFT_SHEET_ITEMS_BY_TAB,
  GIFT_SHEET_TABS,
  type GiftItem,
  type GiftSheetTab,
} from '@/data/mockGifts';
import { useTheme } from '@/lib/theme';
import { CoinBadge, GiftTiles } from './GiftTiles';

type Props = {
  sheetWidth: number;
  bottomPadding: number;
  activeTab: GiftSheetTab;
  onTabChange: (tab: GiftSheetTab) => void;
  selectedId: string | null;
  onPick: (item: GiftItem) => void;
  onSend: (item: GiftItem) => void;
  onRecharge: () => void;
  balance: number;
  disabled?: boolean;
  sending?: boolean;
  note?: string;
  onWatchAd?: () => void;
  showWatchAd?: boolean;
  headerContent?: ReactNode;
};

export function TikTokGiftSheetBody({
  sheetWidth,
  bottomPadding,
  activeTab,
  onTabChange,
  selectedId,
  onPick,
  onSend,
  onRecharge,
  balance,
  disabled = false,
  sending = false,
  note,
  onWatchAd,
  showWatchAd = false,
  headerContent,
}: Props) {
  const theme = useTheme();
  const [infoOpen, setInfoOpen] = useState(false);

  const items = GIFT_SHEET_ITEMS_BY_TAB[activeTab];
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const tileWidth = Math.floor((sheetWidth - 32 - 24) / 4);
  const sheetBg = theme.isDark ? theme.surface : theme.background;
  const infoBg = theme.isDark ? theme.elevated : theme.surfaceAlt;

  return (
    <View
      style={[
        styles.sheet,
        {
          backgroundColor: sheetBg,
          paddingBottom: bottomPadding,
          width: sheetWidth,
        },
      ]}>
      <View style={[styles.handle, { backgroundColor: theme.borderStrong }]} />

      {headerContent}

      <View style={[styles.topBar, { borderBottomColor: theme.border }]}>
        <View style={styles.tabs}>
          {GIFT_SHEET_TABS.map((tab) => {
            const active = tab.key === activeTab;
            return (
              <Pressable
                key={tab.key}
                onPress={() => onTabChange(tab.key)}
                style={styles.tabButton}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={tab.label}>
                <Text
                  style={[
                    styles.tabText,
                    { color: active ? theme.text : theme.textMuted },
                    active && styles.tabTextActive,
                  ]}>
                  {tab.label}
                </Text>
                <View
                  style={[
                    styles.tabIndicator,
                    { backgroundColor: active ? theme.giftSend : 'transparent' },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={() => setInfoOpen((open) => !open)}
          style={styles.infoButton}
          accessibilityRole="button"
          accessibilityLabel="Gift info">
          <Ionicons name="information-circle-outline" size={21} color={theme.textMuted} />
        </Pressable>
      </View>

      {infoOpen ? (
        <View style={[styles.infoCard, { backgroundColor: infoBg, borderColor: theme.border }]}>
          <Text style={[styles.infoText, { color: theme.textMuted }]}>
            Send virtual gifts using coins to support creators directly. Creators earn 70%–80% of
            each gift’s coin value.
          </Text>
        </View>
      ) : null}

      <View style={styles.gridWrap}>
        <GiftTiles
          items={items}
          selectedId={selectedId}
          onPick={onPick}
          onSendSelected={(item) => onSend(item)}
          tileWidth={tileWidth}
          disabled={disabled}
          sending={sending}
        />
      </View>

      {note ? (
        <Text style={[styles.note, { color: theme.danger }]} accessibilityLiveRegion="polite">
          {note}
        </Text>
      ) : null}

      {showWatchAd && onWatchAd ? (
        <Pressable
          onPress={onWatchAd}
          style={[styles.earnButton, { borderColor: theme.border }]}
          accessibilityRole="button"
          accessibilityLabel="Watch Ad to Earn">
          <Ionicons name="play-circle-outline" size={18} color={theme.text} />
          <Text style={[styles.earnText, { color: theme.text }]}>Watch Ad to Earn</Text>
        </Pressable>
      ) : null}

      <View style={[styles.bottomBar, { borderTopColor: theme.border }]}>
        <View style={styles.walletRow}>
          <View style={styles.balanceGroup}>
            <CoinBadge size={20} />
            <Text style={[styles.balanceText, { color: theme.text }]}>
              {balance.toLocaleString('en-US')}
            </Text>
          </View>

          <Pressable
            onPress={onRecharge}
            style={styles.rechargeButton}
            accessibilityRole="button"
            accessibilityLabel="Recharge coins">
            <Text style={[styles.rechargeText, { color: theme.giftAccent }]}>Recharge</Text>
            <Ionicons name="chevron-forward" size={15} color={theme.giftAccent} />
          </Pressable>
        </View>

        <Pressable
          onPress={() => {
            if (selected) onSend(selected);
          }}
          disabled={!selected || disabled || sending}
          style={[
            styles.sendPill,
            {
              backgroundColor:
                selected && !disabled ? theme.giftSend : theme.surfaceAlt,
            },
          ]}
          accessibilityRole="button"
          accessibilityState={{ disabled: !selected || disabled || sending, busy: sending }}
          accessibilityLabel={
            sending
              ? 'Sending gift'
              : selected
                ? `Send ${selected.name}, ${selected.priceCoins} coins`
                : 'Select a gift'
          }>
          {sending ? (
            <View style={styles.sendingRow}>
              <ActivityIndicator size="small" color={theme.onAccent} />
              <Text style={[styles.sendPillText, { color: theme.onAccent }]}>Sending...</Text>
            </View>
          ) : (
            <Text
              style={[
                styles.sendPillText,
                { color: selected && !disabled ? theme.onAccent : theme.textMuted },
              ]}>
              Send
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    alignSelf: 'center',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 8,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 4,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 16,
    paddingRight: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
  },
  tabButton: {
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 2,
  },
  tabText: {
    fontSize: 15,
    fontWeight: '600',
  },
  tabTextActive: {
    fontWeight: '700',
  },
  tabIndicator: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 2.5,
    borderRadius: 2,
  },
  infoButton: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoCard: {
    marginHorizontal: 16,
    marginTop: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  infoText: {
    fontSize: 12,
    lineHeight: 17,
  },
  gridWrap: {
    paddingTop: 12,
    paddingBottom: 6,
  },
  note: {
    fontSize: 13,
    textAlign: 'center',
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  earnButton: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    marginHorizontal: 16,
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  earnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 10,
    marginTop: 6,
  },
  walletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  balanceGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  balanceText: {
    fontSize: 16,
    fontWeight: '700',
  },
  rechargeButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 4,
  },
  rechargeText: {
    fontSize: 14,
    fontWeight: '700',
  },
  sendPill: {
    minHeight: 48,
    minWidth: 96,
    borderRadius: 24,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendPillText: {
    fontSize: 15,
    fontWeight: '700',
  },
  sendingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
