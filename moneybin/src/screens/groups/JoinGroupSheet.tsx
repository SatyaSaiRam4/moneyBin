import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../api/client';
import {
  Button,
  ErrorState,
  InfoNote,
  LoadingSkeleton,
  Sheet,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useSession } from '../../state/SessionContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDate } from '../../utils/date';
import { GROUP_TYPE_LABELS, GroupMark } from './common';
import { useJoinDeepLink } from './deepLinks';

/** Preview + consent for an invite token; on accept, joins and opens the group. */
export function JoinGroupSheet({
  token,
  onClose,
}: {
  token: string | null;
  onClose: () => void;
}) {
  return (
    <Sheet
      visible={!!token}
      onClose={onClose}
      title="Group invite"
      subtitle="Review before you join"
    >
      {token ? <JoinBody token={token} onClose={onClose} /> : null}
    </Sheet>
  );
}

function JoinBody({ token, onClose }: { token: string; onClose: () => void }) {
  const nav = useNav();
  const mutate = useMutate();
  const { colors } = useTheme();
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
        <Text style={[type.body, { color: colors.textMuted }]}>
          {e instanceof ApiError && e.status === 410
            ? 'This invite has expired. Ask for a new link.'
            : e instanceof ApiError && e.status === 409
            ? 'This invite has already been used.'
            : "This invite link isn't valid any more."}
        </Text>
        <Button
          label="Close"
          variant="ghost"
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
            numberOfLines={2}
          >
            {p.group_name}
          </Text>
          <Text style={[type.small, { color: colors.textMuted }]}>
            {GROUP_TYPE_LABELS[p.group_type]} · {p.member_count} member
            {p.member_count === 1 ? '' : 's'}
          </Text>
        </View>
      </View>
      <Text style={[type.body, styles.mt, { color: colors.text }]}>
        {p.invited_by} invited you
        {p.member_name ? ` to join as “${p.member_name}”` : ''}.
      </Text>
      <InfoNote text="Members of a group see the expenses, splits and payments in it. Your personal transactions stay private unless you add or share them." />
      <Text style={[type.caption, styles.mtSm, { color: colors.textFaint }]}>
        Invite valid until {formatDate(p.expires_at, true)}
      </Text>
      {p.already_member ? (
        <Button
          label="Open group"
          onPress={() => open(p.group_id)}
          style={styles.mt}
        />
      ) : (
        <Button
          label="Join group"
          loading={busy}
          style={styles.mt}
          onPress={async () => {
            setBusy(true);
            const g = await mutate(api => api.groups.join(token), {
              success: `Welcome to ${p.group_name}`,
            });
            setBusy(false);
            if (g) {
              open(g.id);
            }
          }}
        />
      )}
      <Button
        label="Not now"
        variant="ghost"
        onPress={onClose}
        style={styles.mtSm}
      />
    </View>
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
