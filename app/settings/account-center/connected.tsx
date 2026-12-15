/**
 * Connected sign-in methods.
 *
 * This screen reflects the providers actually linked to the current Firebase
 * user. It does not show local mock switches or claim an unlinked provider is
 * connected.
 */
import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsScreen,
  SettingsRow,
} from '@/components/settings/ui';
import { go } from '@/utils/navigation';

type Provider = { id: string; title: string; icon: string };

const PROVIDERS: Record<string, Omit<Provider, 'id'>> = {
  password: { title: 'Email and password', icon: 'mail-outline' },
  'google.com': { title: 'Google', icon: 'logo-google' },
  'facebook.com': { title: 'Facebook', icon: 'logo-facebook' },
  'apple.com': { title: 'Apple', icon: 'logo-apple' },
  phone: { title: 'Phone number', icon: 'call-outline' },
};

export default function ConnectedExperiencesScreen() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!auth) {
      setProviders([]);
      setReady(true);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      const linked = user?.providerData ?? [];
      setProviders(linked.map((provider) => ({
        id: provider.providerId,
        ...(PROVIDERS[provider.providerId] ?? {
          title: provider.providerId,
          icon: 'key-outline',
        }),
      })));
      setReady(true);
    });
    return unsubscribe;
  }, []);

  const hasPassword = providers.some((provider) => provider.id === 'password');

  return (
    <SettingsScreen title="Connected sign-in methods">
      <SectionHeader title="Linked to this Esogram account" />
      <SettingsGroup footer="These are the sign-in providers Firebase reports for the account currently signed in.">
        {!ready ? (
          <SettingsRow title="Loading sign-in methods…" icon="time-outline" showChevron={false} />
        ) : providers.length ? (
          providers.map((provider) => (
            <SettingsRow
              key={provider.id}
              title={provider.title}
              subtitle="Linked to this account"
              icon={provider.icon as never}
              value="Connected"
              showChevron={false}
            />
          ))
        ) : (
          <SettingsRow
            title="No linked sign-in methods available"
            subtitle="Sign in again to refresh your authentication details."
            icon="information-circle-outline"
            showChevron={false}
          />
        )}
      </SettingsGroup>

      {hasPassword ? (
        <SettingsGroup>
          <SettingsRow
            title="Change password"
            subtitle="Update the password for this account"
            icon="lock-closed-outline"
            onPress={() => go('/settings/account/password')}
          />
        </SettingsGroup>
      ) : null}

      <SectionHeader title="On this device" />
      <SettingsGroup>
        <SettingsRow title="Switch account" subtitle="Use another signed-in Esogram account" icon="swap-horizontal-outline" onPress={() => go('/settings/account/switch')} />
        <SettingsRow title="Add account" subtitle="Log in to another Esogram account" icon="person-add-outline" onPress={() => go('/settings/account/add')} />
      </SettingsGroup>

      <SettingsNote
        icon="shield-checkmark-outline"
        text="Authentication providers are managed by Firebase. Your Esogram posts, messages and account preferences remain tied to your Esogram account."
      />
    </SettingsScreen>
  );
}
