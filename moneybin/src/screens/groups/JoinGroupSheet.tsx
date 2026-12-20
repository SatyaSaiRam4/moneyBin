import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../api/client';
import {
  BigActionButton,
  ErrorState,
  InfoNote,
  LoadingSkeleton,
  Sheet,
  TextField,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useSession } from '../../state/SessionContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDate } from '../../utils/date';
import { GroupMark, useGroupWords } from './common';
import { parseJoinToken, useJoinDeepLink } from './deepLinks';

/** Look at an invite before joining; on "Join this group", joins and opens the group. */
export function JoinGroupSheet({
  token,
  onClose,
}: {
  token: string | null;
  onClose: () => void;
}) {
  const { t } = useGroupWords();
  return (
    <Sheet
      visible={!!token}
      onClose={onClose}
      title={t('grp.join.title')}
      subtitle={t('grp.join.sub')}
    >
      {token ? <JoinBody token={token} onClose={onClose} /> : null}
    </Sheet>
  );
}

function JoinBody({ token, onClose }: { token: string; onClose: () => void }) {
  const nav = useNav();
  const mutate = useMutate();
  const { colors } = useTheme();
  const w = useGroupWords();
  const t = w.t;
  const [busy, setBusy] = useState(false);
  const preview = useQuery(api => api.groups.previewInvite(token), [token]);
  if (preview.loading) {
    return <LoadingSkeleton hero={false} rows={2} />;
  }
  if (preview.error || !preview.data) {
    const e = preview.error;
    const gone =
      e instanceof ApiError &&
      (e.status === 404 || e.status === 410 || e.status === 409);
    return gone ? (
      <View>
        <Text style={[type.lead, { color: colors.text }]}>
          {e instanceof ApiError && e.status === 410
            ? t('grp.join.expired')
            : e instanceof ApiError && e.status === 409
            ? t('grp.join.used')
            : t('grp.join.invalid')}
        </Text>
        <BigActionButton
          label={t('grp.join.close')}
          variant="secondary"
          onPress={onClose}
          style={styles.mt}
        />
      </View>
    ) : (
      <ErrorState error={e} onRetry={preview.reload} compact />
    );
  }
  const p = preview.data;
  const open = (id: string) => {
    onClose();
    nav.pushInTab('people', 'GroupDetail', { id });
  };
  return (
    <View>
      <View style={styles.head}>
        <GroupMark letter={p.icon_letter} size={56} />
        <View style={styles.headText}>
          <Text
            style={[type.heading, { color: colors.text }]}
            numberOfLines={3}
          >
            {p.group_name}
          </Text>
          <Text style={[type.body, { color: colors.textMuted }]}>
            {w.typeLabel(p.group_type)} · {w.people(p.member_count)}
          </Text>
        </View>
      </View>
      <Text style={[type.lead, styles.mt, { color: colors.text }]}>
        {p.member_name
          ? t('grp.join.invitedAs', { by: p.invited_by, name: p.member_name })
          : t('grp.join.invited', { by: p.invited_by })}
      </Text>
      <InfoNote text={t('grp.join.privacy')} />
      <Text style={[type.caption, styles.mtSm, { color: colors.textMuted }]}>
        {t('grp.join.until', { date: formatDate(p.expires_at, true) })}
      </Text>
      {p.already_member ? (
        <BigActionButton
          glyph="group"
          label={t('grp.join.open')}
          onPress={() => open(p.group_id)}
          style={styles.mt}
          testID="join-open"
        />
      ) : (
        <BigActionButton
          glyph="check"
          label={t('grp.join.join')}
          loading={busy}
          style={styles.mt}
          testID="join-accept"
          onPress={async () => {
            setBusy(true);
            const g = await mutate(api => api.groups.join(token), {
              success: t('grp.join.welcome', { group: p.group_name }),
            });
            setBusy(false);
            if (g) {
              open(g.id);
            }
          }}
        />
      )}
      <BigActionButton
        label={t('grp.join.notNow')}
        variant="secondary"
        onPress={onClose}
        style={styles.mtSm}
        testID="join-not-now"
      />
    </View>
  );
}

/** Paste an invite link (when the deep link didn't open the app directly). */
export function PasteLinkSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { t } = useGroupWords();
  const [text, setText] = useState('');
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    if (visible) {
      setText('');
    }
  }, [visible]);
  const parsed = parseJoinToken(text.trim()) ?? null;
  return (
    <>
      <Sheet
        visible={visible && !token}
        onClose={onClose}
        title={t('grp.paste.title')}
        subtitle={t('grp.paste.sub')}
        footer={
          <BigActionButton
            glyph="chevronRight"
            label={t('grp.paste.next')}
            disabled={!parsed}
            onPress={() => setToken(parsed)}
            testID="join-paste-next"
          />
        }
      >
        <TextField
          label={t('grp.paste.label')}
          value={text}
          onChangeText={setText}
          placeholder="moneytrack://join/…"
          autoCapitalize="none"
          error={text.trim() && !parsed ? t('grp.paste.bad') : null}
          testID="join-paste"
        />
      </Sheet>
      <JoinGroupSheet
        token={token}
        onClose={() => {
          setToken(null);
          onClose();
        }}
      />
    </>
  );
}

/** Mounted once inside the main app: opens the join sheet for invite deep links. */
export function GroupJoinHandler() {
  const { api } = useSession();
  const [token, clear] = useJoinDeepLink();
  return api ? <JoinGroupSheet token={token} onClose={clear} /> : null;
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center' },
  headText: { flex: 1, marginLeft: spacing.md },
  mt: { marginTop: spacing.lg },
  mtSm: { marginTop: spacing.sm },
});
