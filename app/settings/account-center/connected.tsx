/**
 * Connected experiences — /settings/account-center/connected
 *   instaclone://settings/account-center/connected
 *
 * The two cross-post switches and the Meta login switch. They are local
 * preferences; a publish checks them before it shares to another app.
 */
import { useState } from 'react';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';

export default function ConnectedExperiencesScreen() {
  const { notice, show } = useNotice();
  const [sharePosts, setSharePosts] = useState(false);
  const [shareStories, setShareStories] = useState(false);
  const [syncProfile, setSyncProfile] = useState(true);
  const [metaLogin, setMetaLogin] = useState(false);

  return (
    <SettingsScreen title="Connected experiences">
      <SectionHeader title="Share across apps" />
      <SettingsGroup footer="These switches only apply when you connect a Facebook account.">
        <SettingsToggleRow
          title="Share posts to Facebook"
          subtitle="Your next post can also appear on Facebook"
          icon="logo-facebook"
          value={sharePosts}
          onChange={(value) => {
            setSharePosts(value);
            show(value ? 'Posts can share to Facebook' : 'Post sharing off');
          }}
        />
        <SettingsToggleRow
          title="Share stories to Facebook"
          subtitle="Stories can appear on Facebook"
          icon="images-outline"
          value={shareStories}
          onChange={(value) => {
            setShareStories(value);
            show(value ? 'Stories can share to Facebook' : 'Story sharing off');
          }}
        />
        <SettingsToggleRow
          title="Sync profile info"
          subtitle="Keep name and photo in step"
          icon="sync-outline"
          value={syncProfile}
          onChange={setSyncProfile}
        />
      </SettingsGroup>

      <SectionHeader title="Login" />
      <SettingsGroup>
        <SettingsToggleRow
          title="Use Facebook to log into Instagram"
          subtitle="One password for both apps"
          icon="key-outline"
          value={metaLogin}
          onChange={(value) => {
            setMetaLogin(value);
            show(value ? 'Meta login on' : 'Meta login off');
          }}
        />
      </SettingsGroup>

      <SettingsNote
        icon="information-circle-outline"
        text="Turning off a switch does not delete the connected account. Use Accounts Center to disconnect it."
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}
