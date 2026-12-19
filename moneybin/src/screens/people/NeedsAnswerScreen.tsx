import React, { useState } from 'react';
import { Text } from 'react-native';
import type { QuestionAnswer as Answer } from '../../api/peopleTypes';
import {
  PlainEmptyState,
  ProgressBar,
  QueryView,
  Screen,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import type { ScreenProps } from '../../navigation/routes';
import { useT } from '../../state/PrefsContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { useToast } from '../../state/ToastContext';
import { type, useTheme } from '../../theme';
import { QuestionAnswer } from './QuestionAnswer';

/** "Review pending": one question at a time, oldest first. Each answer goes to that question's own payment. */
export function NeedsAnswerScreen({ params }: ScreenProps<'NeedsAnswer'>) {
  const t = useT();
  const nav = useNav();
  const { colors } = useTheme();
  const { show } = useToast();
  const mutate = useMutate();
  const queue = useQuery(api => api.getQuestionQueue(), []);
  const [done, setDone] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const all = queue.data ?? [];
  const pending = all.filter(q => !done.includes(q.id));
  const only = params?.questionId
    ? pending.filter(q => q.id === params.questionId)
    : pending;
  const current = only[0];
  const total = (queue.data?.length ?? 0) || 1;
  const n = Math.min(done.length + 1, total);

  const finish = (id: string) => setDone(d => [...d, id]);

  const submit = async (a: Answer) => {
    if (!current) {
      return;
    }
    setBusy(true);
    const r = await mutate(api => api.answerQuestion(current.id, a), {
      silentError: true,
    });
    setBusy(false);
    if (!r) {
      show({ message: t('na.error'), tone: 'error' });
      return;
    }
    const name = r.result.person_name;
    show({
      message:
        typeof name === 'string' ? t('na.learned', { name }) : t('na.saved'),
    });
    finish(current.id);
    queue.refetch();
  };
  const skip = async () => {
    if (!current) {
      return;
    }
    await mutate(api => api.skipQuestion(current.id));
    finish(current.id);
  };

  return (
    <Screen
      back
      title={t('na.title')}
      subtitle={t('na.sub')}
      guide={{
        key: 'needsAnswer',
        steps: [
          { glyph: '1️⃣', text: t('na.guide.1') },
          { glyph: '👆', text: t('na.guide.2') },
          { glyph: '⏭️', text: t('na.guide.3') },
        ],
      }}
    >
      <QueryView query={queue}>
        {() =>
          current ? (
            <>
              <Text style={[type.bodyStrong, { color: colors.gold }]}>
                {t('na.step', { n, total })}
              </Text>
              <ProgressBar progress={(n - 1) / total} />
              <QuestionAnswer
                key={current.id}
                q={current}
                busy={busy}
                onSubmit={submit}
                onSkip={skip}
              />
            </>
          ) : (
            <PlainEmptyState
              glyph="🎉"
              title={t('na.allDone.title')}
              body={t('na.allDone.body')}
              actionLabel={t('common.back')}
              onAction={nav.pop}
            />
          )
        }
      </QueryView>
    </Screen>
  );
}
