import { SettingsGroup, SettingsNote, SettingsRow, SettingsScreen } from '@/components/settings/ui';
import { go } from '@/utils/navigation';

export default function PayoutMethodScreen() {
  return (
    <SettingsScreen title="Payout method">
      <SettingsNote text="Withdrawals are unavailable. You can prepare a test payout account through Stripe in Creator Studio." />
      <SettingsGroup>
        <SettingsRow
          title="Open Creator Studio"
          subtitle="Set up your payout account on Stripe"
          icon="wallet-outline"
          onPress={() => go('/creator-studio')}
        />
      </SettingsGroup>
    </SettingsScreen>
  );
}
