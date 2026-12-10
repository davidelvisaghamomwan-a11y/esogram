/**
 * A live comment or caption that can show a translation.
 *
 * It asks for the settings once, translates the text when the matching switch
 * is on, and shows a small "See original" / "See translation" link. If the
 * request fails (no sign-in, no provider key, offline), the original text
 * stays and no error is shown: translation is a comfort, not a requirement.
 */
import { useEffect, useState } from 'react';
import { Pressable, StyleProp, StyleSheet, Text, TextStyle } from 'react-native';
import { LIVE } from '@/lib/mockLive';
import {
  deviceLanguage,
  fetchTranslationSettings,
  translateLiveText,
  type TranslationSettings,
} from '@/lib/liveTranslationApi';
import { guessLanguage } from '@/lib/languageGuess';

type Props = {
  liveId: string;
  text: string;
  commentId?: string | null;
  type?: 'COMMENT' | 'CAPTION';
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  /** False for old rows, so the screen does not send many requests at once. */
  translate?: boolean;
};

export function TranslatedText({
  liveId,
  text,
  commentId = null,
  type = 'COMMENT',
  style,
  numberOfLines,
  translate = true,
}: Props) {
  const [settings, setSettings] = useState<TranslationSettings | null>(null);
  const [translated, setTranslated] = useState<string | null>(null);
  const [shownOriginal, setShownOriginal] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetchTranslationSettings().then((value) => {
      if (alive) setSettings(value);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!translate || !settings) return;
    const enabled = type === 'CAPTION' ? settings.translateCaptions : settings.translateComments;
    if (!enabled) return;

    // The phone language is the target. The stored row can be stale (a new
    // phone, a changed system language), so it is never used for this choice.
    const target = deviceLanguage();

    // Already in that language: no request, no second line, no provider cost.
    if (guessLanguage(text) === target) {
      setTranslated(null);
      return;
    }

    let alive = true;
    void translateLiveText({
      liveId,
      text,
      type,
      commentId,
      targetLang: target,
    }).then((row) => {
      if (!alive || !row) return;
      // Same words back: no switch, no second line.
      if (row.translated_text.trim() && row.translated_text !== text) {
        setTranslated(row.translated_text);
      }
    });
    return () => {
      alive = false;
    };
  }, [translate, settings, liveId, text, type, commentId]);

  const showTranslation = Boolean(translated) && !shownOriginal;
  return (
    <>
      <Text style={style} numberOfLines={numberOfLines}>
        {showTranslation ? translated : text}
      </Text>
      {translated ? (
        <Pressable
          onPress={() => setShownOriginal((value) => !value)}
          accessibilityRole="button"
          accessibilityLabel={shownOriginal ? 'See translation' : 'See original'}
          hitSlop={6}>
          <Text style={styles.link}>{showTranslation ? 'See original' : 'See translation'}</Text>
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  link: {
    color: LIVE.blue,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
  },
});
