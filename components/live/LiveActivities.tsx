import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { PrimaryButton, Sheet } from '@/components/profile/ui';
import { useTheme } from '@/lib/theme';
import { fetchLiveActivities, updateLiveActivities, type LiveActivitiesData } from '@/lib/liveActivities';

export function LiveActivities({ liveId, host, mode, close }: {
  liveId: string; host: boolean; mode: 'questions' | 'games'; close: () => void;
}) {
  const theme = useTheme();
  const [data, setData] = useState<LiveActivitiesData | null>(null);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [target, setTarget] = useState('');
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [correct, setCorrect] = useState<0 | 1>(0);
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      if (busy.current) return;
      try {
        const next = await fetchLiveActivities(liveId);
        if (active && !busy.current) setData(next);
      } catch {
        if (active && !busy.current) setError('Could not load live activities. Retrying…');
      }
    };
    void refresh();
    const timer = setInterval(refresh, 4000);
    return () => { active = false; clearInterval(timer); };
  }, [liveId]);

  const submit = async (action: Parameters<typeof updateLiveActivities>[1]) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError('');
    try {
      setData(await updateLiveActivities(liveId, action));
      setText(''); setTarget('');
      if (action.action === 'trivia') { setFirst(''); setSecond(''); }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update the activity.');
    } finally {
      busy.current = false; setSaving(false);
    }
  };
  const inputStyle = { color: theme.text, backgroundColor: theme.input, borderRadius: 8, minHeight: 48, paddingHorizontal: 12 };
  const round = data?.trivia;
  return (
    <Sheet visible onClose={close} title={mode === 'questions' ? 'Live Q&A' : 'Live games · Trivia'}>
      <ScrollView style={{ maxHeight: '70%' }} keyboardShouldPersistTaps="handled">
        <View style={{ gap: 10 }}>
          {!!error && <Text accessibilityRole="alert" style={{ color: theme.danger }}>{error}</Text>}
          {!data && !error && <Text style={{ color: theme.textMuted }}>Loading activities…</Text>}
          {mode === 'questions' ? <>
            {data?.questions.length === 0 && <Text style={{ color: theme.textMuted }}>No questions yet.</Text>}
            {data?.questions.map((item) => <View key={item.id} style={{ gap: 4 }}>
              <Text style={{ color: theme.text }}>@{item.username}: {item.prompt}</Text>
              {item.answer !== null && <Text style={{ color: theme.textMuted }}>Host: {item.answer}</Text>}
              {host && <PrimaryButton label={target === item.id ? 'Answer selected' : 'Answer question'} variant="secondary" onPress={() => { setTarget(item.id); setText(''); }} />}
            </View>)}
            {(!host || target) && <>
              <TextInput accessibilityLabel={host ? 'Your answer' : 'Your question'} placeholder={host ? 'Write an answer' : 'Ask the host a question'} placeholderTextColor={theme.textMuted} value={text} onChangeText={setText} maxLength={300} style={inputStyle} />
              <PrimaryButton label={host ? 'Send answer' : 'Send question'} disabled={!text.trim() || saving} onPress={() => void submit(host ? { action: 'answer', id: target, text } : { action: 'question', text })} />
            </>}
          </> : <>
            {data && !round && <Text style={{ color: theme.textMuted }}>{host ? 'Start the first trivia round.' : 'The host hasn’t started a round yet.'}</Text>}
            {round && <>
              <Text style={{ color: theme.text, fontWeight: '700' }}>{round.prompt}</Text>
              {round.options.map((option, i) => host || round.choice !== null
                ? <Text key={i} style={{ color: theme.text }}>{option} · {round.tallies.find((item) => item.choice === i)?.count ?? 0} votes{round.correct === i ? ' · Correct answer' : ''}{round.choice === i ? ' · Your answer' : ''}</Text>
                : <PrimaryButton key={i} label={option} variant="secondary" disabled={saving} onPress={() => void submit({ action: 'vote', id: round.id, choice: i })} />)}
            </>}
            {host && <>
              <TextInput accessibilityLabel="Trivia question" placeholder="Trivia question" placeholderTextColor={theme.textMuted} value={text} maxLength={300} onChangeText={setText} style={inputStyle} />
              <TextInput accessibilityLabel="First answer" placeholder="First answer" placeholderTextColor={theme.textMuted} value={first} maxLength={100} onChangeText={setFirst} style={inputStyle} />
              <TextInput accessibilityLabel="Second answer" placeholder="Second answer" placeholderTextColor={theme.textMuted} value={second} maxLength={100} onChangeText={setSecond} style={inputStyle} />
              <PrimaryButton label={correct === 0 ? 'Correct answer: first' : 'Correct answer: second'} variant="secondary" onPress={() => setCorrect(correct === 0 ? 1 : 0)} />
              <PrimaryButton label="Start trivia" disabled={saving || !text.trim() || !first.trim() || !second.trim()} onPress={() => void submit({ action: 'trivia', text, options: [first, second], correct })} />
            </>}
          </>}
        </View>
      </ScrollView>
    </Sheet>
  );
}
