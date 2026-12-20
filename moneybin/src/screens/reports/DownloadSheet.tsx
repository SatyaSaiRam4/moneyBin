import React, { useEffect, useState } from 'react';
import { Linking, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import type {
  ReportExportLink,
  ReportScope,
} from '../../api/reportsApi';
import {
  BigActionButton,
  Chip,
  InfoNote,
  Sheet,
  TextField,
} from '../../components';
import { useT } from '../../state/PrefsContext';
import { useApi } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { errorMessage, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { isDayKey } from '../../utils/date';
import { accountName, rangeLabel } from './ReportFilters';
import { resolveRange, type RangeSel } from './logic';

const WHEN: { sel: RangeSel; key: Parameters<ReturnType<typeof useT>>[0] }[] = [
  { sel: { key: 'month' }, key: 'rep.d.month' },
  { sel: { key: 'lastMonth' }, key: 'rep.d.lastMonth' },
  { sel: { key: 'year' }, key: 'rep.d.year' },
  { sel: { key: 'custom' }, key: 'rep.d.custom' },
];
const APPS: { id: string; label: string }[] = [
  { id: 'phonepe', label: 'PhonePe' },
  { id: 'gpay', label: 'Google Pay' },
  { id: 'paytm', label: 'Paytm' },
  { id: 'bank', label: 'Bank' },
  { id: 'cash', label: 'Cash' },
];

export function DownloadSheet({
  visible,
  onClose,
  initialRange,
}: {
  visible: boolean;
  onClose: () => void;
  initialRange: RangeSel;
}) {
  const t = useT();
  const api = useApi();
  const { show } = useToast();
  const { colors } = useTheme();
  const [when, setWhen] = useState<RangeSel>({ key: 'month' });
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [scope, setScope] = useState<ReportScope>('all');
  const [scopeId, setScopeId] = useState<string | undefined>();
  const [format, setFormat] = useState<'pdf' | 'csv'>('pdf');
  const [busy, setBusy] = useState<'open' | 'share' | null>(null);
  const [made, setMade] = useState<ReportExportLink | null>(null);
  const persons = useQuery(a => a.listPersons(), []);
  const accounts = useQuery(a => a.listAccounts(), []);

  useEffect(() => {
    if (visible) {
      const preset = WHEN.find(w => w.sel.key === initialRange.key);
      setWhen(preset ? preset.sel : { key: 'month' });
      setMade(null);
      setScope('all');
      setScopeId(undefined);
    }
  }, [visible, initialRange.key]);

  const customOk = when.key !== 'custom' || (isDayKey(from) && isDayKey(to));
  const needsId = scope !== 'all' && !scopeId;
  const ready = customOk && !needsId;

  const go = async (mode: 'open' | 'share') => {
    setBusy(mode);
    try {
      const r = resolveRange(when.key === 'custom' ? { key: 'custom', from, to } : when);
      let link = made;
      if (!link) {
        link = await api.createReportExport({
          from: r.from,
          to: r.to,
          scope,
          scope_id: scope === 'all' ? undefined : scopeId,
          format,
        });
        setMade(link);
      }
      const url = link.path ? api.absoluteUrl(link.path) : null;
      if (!url) {
        return;
      }
      if (mode === 'open') {
        await Linking.openURL(url);
      } else {
        await Share.share({
          title: link.filename,
          message: t('rep.dl.shareMsg', { url }),
        });
      }
    } catch (e) {
      show({ message: errorMessage(e), tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const reset = () => setMade(null);
  const chips = (
    <View style={styles.chips}>
      {scope === 'person' &&
        (persons.data ?? []).map(p => (
          <Chip
            key={p.id}
            label={p.display_name}
            selected={scopeId === p.id}
            onPress={() => {
              setScopeId(p.id);
              reset();
            }}
          />
        ))}
      {scope === 'account' &&
        [
          ...(accounts.data ?? [])
            .filter(a => a.type === 'bank' || a.type === 'wallet')
            .map(a => ({ id: a.id, label: accountName(a) })),
          { id: 'cash', label: t('rep.a.cash') },
        ].map(a => (
          <Chip
            key={a.id}
            label={a.label}
            selected={scopeId === a.id}
            onPress={() => {
              setScopeId(a.id);
              reset();
            }}
          />
        ))}
      {scope === 'app' &&
        APPS.map(a => (
          <Chip
            key={a.id}
            label={a.label}
            selected={scopeId === a.id}
            onPress={() => {
              setScopeId(a.id);
              reset();
            }}
          />
        ))}
    </View>
  );

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('rep.dl.title')}
      subtitle={t('rep.dl.note')}
      tall
      footer={
        <View style={styles.footer}>
          <BigActionButton
            glyph="receipt"
            label={made ? t('rep.dl.open') : t('rep.dl.make')}
            disabled={!ready}
            loading={busy === 'open'}
            onPress={() => go('open')}
            testID="rep-dl-make"
          />
          {made && made.path ? (
            <BigActionButton
              glyph="upload"
              label={t('rep.dl.share')}
              variant="secondary"
              loading={busy === 'share'}
              onPress={() => go('share')}
              testID="rep-dl-share"
            />
          ) : null}
        </View>
      }
    >
      <ScrollView>
        <Text style={[type.bodyStrong, { color: colors.text }]}>{t('rep.dl.when')}</Text>
        <View style={styles.chips}>
          {WHEN.map(w => (
            <Chip
              key={w.key}
              label={t(w.key)}
              selected={when.key === w.sel.key}
              onPress={() => {
                setWhen(w.sel);
                reset();
              }}
            />
          ))}
        </View>
        {when.key === 'custom' ? (
          <>
            <TextField label={t('rep.d.from')} value={from} onChangeText={v => { setFrom(v); reset(); }} placeholder="2026-12-01" testID="rep-dl-from" />
            <TextField label={t('rep.d.to')} value={to} onChangeText={v => { setTo(v); reset(); }} placeholder="2026-12-31" testID="rep-dl-to" />
          </>
        ) : (
          <Text style={[type.caption, { color: colors.textMuted }]}>
            {rangeLabel(when, t)}
          </Text>
        )}

        <Text style={[type.bodyStrong, styles.mt, { color: colors.text }]}>{t('rep.dl.what')}</Text>
        <View style={styles.chips}>
          {(
            [
              ['all', 'rep.dl.all'],
              ['person', 'rep.dl.person'],
              ['account', 'rep.dl.account'],
              ['app', 'rep.dl.app'],
            ] as const
          ).map(([k, label]) => (
            <Chip
              key={k}
              label={t(label)}
              selected={scope === k}
              onPress={() => {
                setScope(k);
                setScopeId(undefined);
                reset();
              }}
            />
          ))}
        </View>
        {chips}

        <Text style={[type.bodyStrong, styles.mt, { color: colors.text }]}>{t('rep.dl.how')}</Text>
        <View style={styles.chips}>
          <Chip label={t('rep.dl.pdf')} selected={format === 'pdf'} onPress={() => { setFormat('pdf'); reset(); }} />
          <Chip label={t('rep.dl.csv')} selected={format === 'csv'} onPress={() => { setFormat('csv'); reset(); }} />
        </View>

        {made ? (
          <View style={styles.mt}>
            <Text style={[type.heading, { color: colors.text }]}>{t('rep.dl.ready')}</Text>
            <Text style={[type.body, { color: colors.text }]}>
              {t('rep.dl.has', { n: made.count })}
            </Text>
            <Text style={[type.bodyStrong, styles.mtXs, { color: colors.accent }]}>
              {t('rep.dl.included')}
            </Text>
            {made.includes.map(line => (
              <Text key={line} style={[type.body, { color: colors.text }]}>
                ✓ {line}
              </Text>
            ))}
            {made.path ? (
              <Text style={[type.caption, styles.mtXs, { color: colors.textMuted }]}>
                {t('rep.dl.linkNote')}
              </Text>
            ) : (
              <View style={styles.mtXs}>
                <InfoNote tone="warning" text={t('rep.dl.demo')} />
              </View>
            )}
          </View>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginVertical: spacing.sm },
  mt: { marginTop: spacing.lg },
  mtXs: { marginTop: spacing.xs },
  footer: { gap: spacing.sm },
});
