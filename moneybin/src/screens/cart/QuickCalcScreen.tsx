/**
 * Smart Shopping "Quick calculator": a big keypad for fast sums like 120 + 250 + 45 × 3 + 80, with
 * the running total always on top. Lines can be edited / removed (Undo), saved on the phone, and
 * turned into a shopping trip. Works offline; exact paise maths (utils/calcParse.ts, no eval).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  BigActionButton,
  Card,
  InfoNote,
  MoreOptions,
  PlainEmptyState,
  Screen,
  SectionHeader,
  Sheet,
  TextField,
} from '../../components';
import type { StringKey } from '../../i18n';
import { secureStore } from '../../native/secureStore';
import { useNav } from '../../navigation/NavContext';
import type { ScreenProps } from '../../navigation/routes';
import { cartStore } from '../../services/cartStore';
import { usePrefs } from '../../state/PrefsContext';
import { useToast } from '../../state/ToastContext';
import { MIN_TOUCH, radii, spacing, type, useStyles, useTheme } from '../../theme';
import type { Palette } from '../../theme';
import type { BillOffer } from '../../utils/cartMath';
import {
  amountToPaise,
  calcKeypad,
  calcToCartItems,
  calcTotals,
  EMPTY_KEYPAD,
  formatQtyMilli,
  keypadTotal,
  lineDiscount,
  lineTotal,
  parseCalc,
  pushUndo,
  qtyToMilli,
  removeLine,
  undo as popUndo,
  updateLine,
  type CalcLine,
  type CalcState,
  type KeypadKey,
  type KeypadState,
} from '../../utils/calcParse';
import { formatDate } from '../../utils/date';
import { uuid } from '../../utils/id';
import { ConfirmSheet } from '../shared/Pickers';
import { CartAmount, useMoney } from './CartWidgets';

const CURRENT_KEY = 'moneytrack.shopCalc.v1.current';
const SAVED_KEY = 'moneytrack.shopCalc.v1.saved';

export interface SavedCalc {
  id: string;
  name: string;
  created_at: string;
  state: CalcState;
}

const KNOWN_ERRORS = [
  'bad_number',
  'dangling_operator',
  'too_large',
  'empty',
  'need_amount',
  'percent_needs_minus',
  'bad_order',
  'too_long',
];

function errorKey(code: string | null | undefined): StringKey | null {
  if (!code) {
    return null;
  }
  const c = code.split('@')[0];
  return (KNOWN_ERRORS.includes(c) ? `shop.calc.err.${c}` : 'shop.calc.err.other') as StringKey;
}

/** Commit whatever is being typed into a line (used before saving / making a cart). */
function committed(ks: KeypadState): CalcState {
  if (!ks.buffer && ks.draft.unit_paise === null) {
    return ks.calc;
  }
  const next = calcKeypad(ks, 'enter');
  return next.error ? ks.calc : next.calc;
}

export function QuickCalcScreen(_props: ScreenProps<'ShopCalc'>) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = usePrefs();
  const { show } = useToast();
  const nav = useNav();
  const money = useMoney();

  const [ks, setKs] = useState<KeypadState>(EMPTY_KEYPAD);
  const [history, setHistory] = useState<KeypadState[]>([]);
  const [saved, setSaved] = useState<SavedCalc[]>([]);
  const [editing, setEditing] = useState<CalcLine | null>(null);
  const [removing, setRemoving] = useState<CalcLine | null>(null);
  const [clearing, setClearing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [deleting, setDeleting] = useState<SavedCalc | null>(null);
  const [typed, setTyped] = useState('');
  const [typedErr, setTypedErr] = useState<string | null>(null);
  const loaded = useRef(false);

  // ----- load / persist on the phone (works offline) -----
  useEffect(() => {
    let alive = true;
    Promise.all([secureStore.getItem(CURRENT_KEY), secureStore.getItem(SAVED_KEY)])
      .then(([cur, list]) => {
        if (!alive) {
          return;
        }
        try {
          if (cur) {
            setKs({ ...EMPTY_KEYPAD, calc: JSON.parse(cur) as CalcState });
          }
          if (list) {
            setSaved(JSON.parse(list) as SavedCalc[]);
          }
        } catch {
          // a damaged copy is ignored: start fresh
        }
      })
      .catch(() => undefined)
      .finally(() => {
        loaded.current = true;
      });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (loaded.current) {
      secureStore.setItem(CURRENT_KEY, JSON.stringify(ks.calc)).catch(() => undefined);
    }
  }, [ks.calc]);
  const writeSaved = (list: SavedCalc[]) => {
    setSaved(list);
    secureStore.setItem(SAVED_KEY, JSON.stringify(list)).catch(() => undefined);
  };

  const totals = useMemo(() => keypadTotal(ks), [ks]);
  const lines = ks.calc.lines;

  const change = useCallback((next: KeypadState) => {
    setKs(prev => {
      if (prev.calc !== next.calc) {
        setHistory(h => pushUndo(h, prev));
      }
      return next;
    });
  }, []);

  const press = (key: KeypadKey) => {
    setKs(prev => {
      const next = calcKeypad(prev, key);
      if (prev.calc !== next.calc) {
        setHistory(h => pushUndo(h, prev));
      }
      return next;
    });
  };

  const doUndo = () => {
    const r = popUndo(history);
    if (!r.state) {
      show({ message: t('shop.calc.nothingToUndo') });
      return;
    }
    setHistory(r.history);
    setKs(r.state);
  };

  const nameOf = (l: CalcLine) =>
    l.name || t('shop.calc.itemN', { n: lines.findIndex(x => x.id === l.id) + 1 });

  const removeNow = (l: CalcLine) => {
    const before = ks;
    change({ ...ks, calc: removeLine(ks.calc, l.id) });
    setRemoving(null);
    setEditing(null);
    show({
      message: t('shop.calc.removed', { name: nameOf(l) }),
      actionLabel: t('shop.calc.undoAction'),
      onAction: () => setKs(before),
      durationMs: 6000,
    });
  };

  const useTyped = () => {
    if (!typed.trim()) {
      setTypedErr(t('shop.calc.err.empty'));
      return;
    }
    const r = parseCalc(typed);
    if (r.errors.length) {
      setTypedErr(t(errorKey(r.errors[0])!));
      return;
    }
    setTypedErr(null);
    change({ ...EMPTY_KEYPAD, calc: r.state });
    setTyped('');
  };

  const saveCalc = () => {
    const state = committed(ks);
    if (!state.lines.length) {
      show({ message: t('shop.calc.toCartEmpty') });
      setSaving(false);
      return;
    }
    const now = new Date();
    const name = saveName.trim() || t('shop.calc.defaultName', { date: formatDate(now) });
    writeSaved([{ id: uuid(), name, created_at: now.toISOString(), state }, ...saved].slice(0, 100));
    setSaving(false);
    setSaveName('');
    show({ message: t('shop.calc.saved', { name }) });
  };

  const toCart = () => {
    const state = committed(ks);
    if (!state.lines.length) {
      show({ message: t('shop.calc.toCartEmpty') });
      return;
    }
    const cart = cartStore.createCart({ entry_mode: 'calculator' });
    calcToCartItems(state).forEach((it, i) => {
      cartStore.addItem(cart.id, { ...it, name: it.name || t('shop.calc.itemN', { n: i + 1 }) });
    });
    const offers: BillOffer[] = state.bill.map((b, i) =>
      'bps' in b
        ? { kind: 'bill_percent', bps: b.bps, confirmed: true, id: `calc-${i}` }
        : { kind: 'bill_flat', paise: b.paise, confirmed: true, id: `calc-${i}` },
    );
    if (offers.length) {
      cartStore.updateCart(cart.id, { bill_offers: offers });
    }
    setKs(EMPTY_KEYPAD);
    setHistory([]);
    nav.pop();
    nav.push('CartSession', { id: cart.id });
  };

  const fieldName = t(`shop.calc.field.${ks.field}` as StringKey);
  const keyErr = errorKey(ks.error);

  return (
    <Screen
      back
      title={t('shop.calc.title')}
      subtitle={t('shop.calc.sub')}
      guide={{
        key: 'shopCalc',
        autoOpen: true,
        title: t('shop.calc.guide.title'),
        steps: [
          { glyph: '⌨️', text: t('shop.calc.guide.1') },
          { glyph: '✖️', text: t('shop.calc.guide.2') },
          { glyph: '🛒', text: t('shop.calc.guide.3') },
        ],
      }}
      tabBarSpace={false}
      sticky={
        <View
          style={styles.totalBox}
          accessible
          accessibilityLabel={t('shop.calc.totalA11y', { amount: money(totals.total_paise) })}
          accessibilityLiveRegion="polite"
          testID="calc-total"
        >
          <Text style={styles.totalLabel}>{t('shop.calc.total')}</Text>
          <CartAmount paise={totals.total_paise} style={type.amountLarge} />
          <Text style={styles.typing} numberOfLines={2}>
            {t('shop.calc.typing', { what: fieldName })}
            {ks.buffer ? `  ${ks.buffer}` : ''}
          </Text>
          {keyErr ? (
            <Text style={[styles.typing, { color: colors.warning }]}>⚠ {t(keyErr)}</Text>
          ) : null}
        </View>
      }
    >
      {/* keypad */}
      <View style={styles.pad}>
        <View style={styles.row}>
          <KeyButton onKey={press} k="7" label="7" />
          <KeyButton onKey={press} k="8" label="8" />
          <KeyButton onKey={press} k="9" label="9" />
          <KeyButton onKey={press} k="back" label={t('shop.calc.key.back')} a11y={t('shop.calc.keyA11y.back')} />
        </View>
        <View style={styles.row}>
          <KeyButton onKey={press} k="4" label="4" />
          <KeyButton onKey={press} k="5" label="5" />
          <KeyButton onKey={press} k="6" label="6" />
          <KeyButton onKey={press} k="×" label={t('shop.calc.key.qty')} a11y={t('shop.calc.keyA11y.qty')} />
        </View>
        <View style={styles.row}>
          <KeyButton onKey={press} k="1" label="1" />
          <KeyButton onKey={press} k="2" label="2" />
          <KeyButton onKey={press} k="3" label="3" />
          <KeyButton onKey={press} k="−" label={t('shop.calc.key.disc')} a11y={t('shop.calc.keyA11y.disc')} />
        </View>
        <View style={styles.row}>
          <KeyButton onKey={press} k="0" label="0" />
          <KeyButton onKey={press} k="00" label="00" />
          <KeyButton onKey={press} k="." label="." a11y={t('shop.calc.keyA11y.dot')} />
          <KeyButton onKey={press} k="%" label={t('shop.calc.key.pct')} a11y={t('shop.calc.keyA11y.pct')} />
        </View>
        <View style={styles.row}>
          <KeyButton onKey={press} k="clear" label={t('shop.calc.key.clear')} a11y={t('shop.calc.keyA11y.clear')} />
          <KeyButton
            onKey={press}
            k="+"
            label={t('shop.calc.key.next')}
            a11y={t('shop.calc.keyA11y.next')}
            wide
            accent
          />
        </View>
        <Pressable
          onPress={doUndo}
          accessibilityRole="button"
          accessibilityLabel={t('shop.calc.undoA11y')}
          style={({ pressed }) => [styles.undo, pressed && styles.pressed]}
          testID="calc-undo"
        >
          <Text style={styles.undoText}>{t('shop.calc.undo')}</Text>
        </Pressable>
      </View>

      <BigActionButton
        glyph="🛒"
        label={t('shop.calc.toCart')}
        hint={t('shop.calc.toCartHint')}
        onPress={toCart}
        style={styles.mt}
        testID="calc-to-cart"
      />

      <SectionHeader title={t('shop.calc.lines')} />
      {lines.length ? (
        <Card padded={false}>
          {lines.map((l, i) => {
            const sub = t('shop.calc.lineSub', {
              price: money(l.unit_paise),
              qty: formatQtyMilli(l.qty_milli),
            });
            const disc = lineDiscount(l);
            return (
              <Pressable
                key={l.id}
                onPress={() => setEditing(l)}
                accessibilityRole="button"
                accessibilityLabel={t('shop.calc.lineA11y', {
                  name: nameOf(l),
                  sub,
                  amount: money(lineTotal(l)),
                })}
                style={({ pressed }) => [
                  styles.line,
                  i < lines.length - 1 && styles.divider,
                  pressed && styles.pressed,
                ]}
                testID={`calc-line-${i}`}
              >
                <View style={styles.flex}>
                  <Text style={styles.lineName} numberOfLines={2}>
                    {nameOf(l)}
                  </Text>
                  <Text style={styles.lineSub}>{sub}</Text>
                  {disc ? (
                    <Text style={styles.lineSub}>
                      {t('shop.calc.lineDisc', { amount: money(disc) })}
                    </Text>
                  ) : null}
                </View>
                <CartAmount paise={lineTotal(l)} style={type.amount} />
              </Pressable>
            );
          })}
        </Card>
      ) : (
        <PlainEmptyState glyph="🧮" title={t('shop.calc.empty')} />
      )}
      {calcTotals(ks.calc).bill_discount_paise ? (
        <InfoNote
          tone="gold"
          text={t('shop.calc.billDisc', {
            amount: money(calcTotals(ks.calc).bill_discount_paise),
          })}
        />
      ) : null}

      <BigActionButton
        glyph="💾"
        label={t('shop.calc.save')}
        variant="secondary"
        onPress={() => setSaving(true)}
        style={styles.mt}
        testID="calc-save"
      />
      {lines.length ? (
        <BigActionButton
          glyph="🧹"
          label={t('shop.calc.clearAll')}
          variant="secondary"
          onPress={() => setClearing(true)}
          style={styles.mt}
          testID="calc-clear-all"
        />
      ) : null}

      <MoreOptions label={t('shop.calc.typeIt')} testID="calc-type-more">
        <TextField
          label={t('shop.calc.typeLabel')}
          value={typed}
          onChangeText={v => {
            setTyped(v);
            setTypedErr(null);
          }}
          error={typedErr}
          placeholder="120 + 250 + 45 × 3 + 80"
          testID="calc-typed"
          onSubmitEditing={useTyped}
        />
        <BigActionButton
          glyph="✓"
          label={t('shop.calc.typeUse')}
          variant="secondary"
          onPress={useTyped}
          testID="calc-typed-use"
        />
      </MoreOptions>

      <MoreOptions label={t('shop.calc.savedList')} testID="calc-saved-more">
        {saved.length ? (
          saved.map(s => {
            const tot = calcTotals(s.state);
            return (
              <Card key={s.id} style={styles.mtSm}>
                <Text style={styles.lineName}>{s.name}</Text>
                <Text style={styles.lineSub}>
                  {t('shop.calc.savedSub', { n: tot.line_count, amount: money(tot.total_paise) })}
                </Text>
                <View style={styles.row}>
                  <BigActionButton
                    label={t('shop.calc.open')}
                    glyph="📂"
                    variant="secondary"
                    accessibilityHint={t('shop.calc.openA11y', { name: s.name })}
                    onPress={() => {
                      change({ ...EMPTY_KEYPAD, calc: s.state });
                      show({ message: t('shop.calc.opened', { name: s.name }) });
                    }}
                    style={styles.flex}
                    testID={`calc-open-${s.id}`}
                  />
                  <BigActionButton
                    label={t('shop.calc.delete')}
                    glyph="🗑"
                    variant="danger"
                    accessibilityHint={t('shop.calc.deleteA11y', { name: s.name })}
                    onPress={() => setDeleting(s)}
                    style={styles.flex}
                    testID={`calc-delete-${s.id}`}
                  />
                </View>
              </Card>
            );
          })
        ) : (
          <Text style={styles.lineSub}>{t('shop.calc.savedEmpty')}</Text>
        )}
      </MoreOptions>

      <EditLineSheet
        line={editing}
        name={editing ? nameOf(editing) : ''}
        onClose={() => setEditing(null)}
        onSave={patch => {
          change({ ...ks, calc: updateLine(ks.calc, editing!.id, patch) });
          setEditing(null);
        }}
        onRemove={() => setRemoving(editing)}
      />

      <ConfirmSheet
        visible={!!removing}
        onClose={() => setRemoving(null)}
        title={t('shop.calc.remove.title')}
        body={removing ? t('shop.calc.remove.body', { name: nameOf(removing) }) : ''}
        confirmLabel={t('shop.calc.edit.remove')}
        danger
        onConfirm={() => removeNow(removing!)}
      />
      <ConfirmSheet
        visible={clearing}
        onClose={() => setClearing(false)}
        title={t('shop.calc.clearAll.title')}
        body={t('shop.calc.clearAll.body')}
        confirmLabel={t('shop.calc.clearAll')}
        danger
        onConfirm={() => {
          const before = ks;
          setClearing(false);
          change(EMPTY_KEYPAD);
          show({
            message: t('shop.calc.cleared'),
            actionLabel: t('shop.calc.undoAction'),
            onAction: () => setKs(before),
            durationMs: 6000,
          });
        }}
      />
      <ConfirmSheet
        visible={!!deleting}
        onClose={() => setDeleting(null)}
        title={t('shop.calc.deleteTitle')}
        body={deleting ? t('shop.calc.deleteBody', { name: deleting.name }) : ''}
        confirmLabel={t('shop.calc.delete')}
        danger
        onConfirm={() => {
          writeSaved(saved.filter(s => s.id !== deleting!.id));
          setDeleting(null);
        }}
      />
      <Sheet
        visible={saving}
        onClose={() => setSaving(false)}
        title={t('shop.calc.save.title')}
        footer={
          <BigActionButton
            glyph="💾"
            label={t('shop.calc.save.ok')}
            onPress={saveCalc}
            testID="calc-save-ok"
          />
        }
      >
        <TextField
          label={t('shop.calc.save.name')}
          value={saveName}
          onChangeText={setSaveName}
          placeholder={t('shop.calc.save.namePh')}
          maxLength={60}
          testID="calc-save-name"
        />
      </Sheet>
    </Screen>
  );
}

function KeyButton({
  k,
  label,
  a11y,
  wide,
  accent,
  onKey,
}: {
  k: KeypadKey;
  label: string;
  a11y?: string;
  wide?: boolean;
  accent?: boolean;
  onKey: (k: KeypadKey) => void;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => onKey(k)}
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      style={({ pressed }) => [
        styles.key,
        wide && styles.keyWide,
        accent && styles.keyAccent,
        pressed && styles.pressed,
      ]}
      testID={`calc-key-${k}`}
    >
      <Text style={[styles.keyText, accent && { color: colors.onGold }]}>{label}</Text>
    </Pressable>
  );
}

function EditLineSheet({
  line,
  name,
  onClose,
  onSave,
  onRemove,
}: {
  line: CalcLine | null;
  name: string;
  onClose: () => void;
  onSave: (patch: Partial<Omit<CalcLine, 'id'>>) => void;
  onRemove: () => void;
}) {
  const { t } = usePrefs();
  const styles = useStyles(makeStyles);
  const [label, setLabel] = useState('');
  const [price, setPrice] = useState('');
  const [qty, setQty] = useState('');
  const [disc, setDisc] = useState('');
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (line) {
      setLabel(line.name ?? '');
      setPrice(String(line.unit_paise / 100));
      setQty(formatQtyMilli(line.qty_milli));
      setDisc(line.discount && 'paise' in line.discount ? String(line.discount.paise / 100) : '');
      setErr(null);
    }
  }, [line]);

  const save = () => {
    const p = amountToPaise(price);
    const q = qtyToMilli(qty);
    const d = disc.trim() ? amountToPaise(disc) : null;
    if (p === null || q === null || q <= 0 || (disc.trim() && d === null)) {
      setErr(t('shop.calc.edit.bad'));
      return;
    }
    const keepPct = line?.discount && 'bps' in line.discount && !disc.trim();
    onSave({
      name: label.trim() || null,
      unit_paise: p,
      qty_milli: q,
      discount: keepPct ? line!.discount : d ? { paise: d } : null,
    });
  };

  return (
    <Sheet
      visible={!!line}
      onClose={onClose}
      title={t('shop.calc.edit.title')}
      subtitle={name}
      footer={
        <BigActionButton glyph="✓" label={t('shop.calc.edit.save')} onPress={save} testID="calc-edit-save" />
      }
    >
      <TextField label={t('shop.calc.edit.name')} value={label} onChangeText={setLabel} maxLength={80} testID="calc-edit-name" />
      <TextField label={t('shop.calc.edit.price')} value={price} onChangeText={setPrice} keyboardType="decimal-pad" prefix="₹" testID="calc-edit-price" />
      <TextField label={t('shop.calc.edit.qty')} value={qty} onChangeText={setQty} keyboardType="decimal-pad" testID="calc-edit-qty" />
      <TextField label={t('shop.calc.edit.disc')} value={disc} onChangeText={setDisc} keyboardType="decimal-pad" prefix="₹" error={err} testID="calc-edit-disc" />
      <BigActionButton
        glyph="🗑"
        label={t('shop.calc.edit.remove')}
        variant="danger"
        onPress={onRemove}
        style={styles.mt}
        testID="calc-edit-remove"
      />
    </Sheet>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    mt: { marginTop: spacing.md },
    mtSm: { marginTop: spacing.sm },
    totalBox: {
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
      backgroundColor: c.surface,
      borderBottomWidth: 1,
      borderColor: c.border,
    },
    totalLabel: { ...type.label, color: c.textMuted },
    typing: { ...type.small, color: c.textMuted, marginTop: 2 },
    pad: { gap: spacing.sm },
    row: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
    key: {
      flex: 1,
      minHeight: MIN_TOUCH + 8,
      borderRadius: radii.md,
      backgroundColor: c.surface2,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 4,
    },
    keyWide: { flex: 3 },
    keyAccent: { backgroundColor: c.gold, borderColor: c.gold },
    keyText: { ...type.button, color: c.text, textAlign: 'center' },
    undo: {
      minHeight: MIN_TOUCH,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: c.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    undoText: { ...type.button, color: c.text },
    pressed: { opacity: 0.7 },
    line: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      minHeight: MIN_TOUCH,
    },
    divider: { borderBottomWidth: 1, borderColor: c.border },
    lineName: { ...type.bodyStrong, color: c.text },
    lineSub: { ...type.small, color: c.textMuted },
  });
