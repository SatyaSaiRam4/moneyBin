/**
 * Smart Shopping "Speak your list": on-device dictation (or typed text) → utils/shoppingVoice.ts
 * operations. Safe changes apply at once with Undo; anything unclear (each or total? no price? remove
 * all? clear? a big discount?) is asked in plain words. Prices are never guessed. The list is then
 * saved into a shopping trip (new, or the one we came from).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  BigActionButton,
  Card,
  Chip,
  InfoNote,
  PlainEmptyState,
  Screen,
  SectionHeader,
  Sheet,
  TextField,
} from '../../components';
import { SpeechError, speechToText } from '../../native/speechToText';
import { useNav } from '../../navigation/NavContext';
import type { ScreenProps } from '../../navigation/routes';
import { cartStore, type LocalCart } from '../../services/cartStore';
import { usePrefs } from '../../state/PrefsContext';
import { useToast } from '../../state/ToastContext';
import { MIN_TOUCH, spacing, type, useStyles, useTheme } from '../../theme';
import type { Palette } from '../../theme';
import type { BillOffer } from '../../utils/cartMath';
import { amountToPaise } from '../../utils/calcParse';
import {
  applyShoppingOps,
  EMPTY_VOICE_CART,
  isLowRisk,
  normaliseItemName,
  parseShoppingUtterance,
  voiceCartBreakdown,
  type ShoppingOp,
  type VoiceCart,
  type VoiceMessage,
} from '../../utils/shoppingVoice';
import { CartAmount, useMoney } from './CartWidgets';

const VOICE_OFFER_ID = 'voice-discount';

/** Live, whole-piece items of a cart as a voice list (weights are left alone). */
export function voiceCartFrom(cart: LocalCart | undefined): VoiceCart {
  if (!cart) {
    return EMPTY_VOICE_CART;
  }
  const offer = (cart.bill_offers ?? []).find(o => o.id === VOICE_OFFER_ID);
  return {
    lines: cart.items
      .filter(i => !i.deleted && i.unit === 'pc')
      .map(i => ({ name: i.name, qty: i.qty_milli / 1000, unit_price_paise: i.unit_price_paise })),
    bill_discount_bps: offer && offer.kind === 'bill_percent' ? offer.bps : null,
    bill_discount_paise: offer && offer.kind === 'bill_flat' ? offer.paise : null,
  };
}

const keyOf = (name: string, price: number | null) => `${normaliseItemName(name)}|${price ?? '-'}`;

/** Write the voice list into a cart: add, change and remove items so the cart matches it. */
export function saveVoiceCart(vc: VoiceCart, cartId: string | null): string {
  const id = cartId ?? cartStore.createCart({ entry_mode: 'voice' }).id;
  const cart = cartStore.get(id)!;
  const want = new Map<string, { name: string; qty: number; price: number | null }>();
  for (const l of vc.lines) {
    const k = keyOf(l.name, l.unit_price_paise);
    const w = want.get(k);
    if (w) {
      w.qty += l.qty;
    } else {
      want.set(k, { name: l.name, qty: l.qty, price: l.unit_price_paise });
    }
  }
  for (const it of cart.items.filter(i => !i.deleted && i.unit === 'pc')) {
    const k = keyOf(it.name, it.unit_price_paise);
    const w = want.get(k);
    if (!w || w.qty <= 0) {
      cartStore.deleteItem(id, it.id);
      continue;
    }
    if (it.qty_milli !== w.qty * 1000) {
      cartStore.updateItem(id, it.id, { qty_milli: w.qty * 1000 });
    }
    w.qty = 0;
  }
  for (const w of want.values()) {
    if (w.qty > 0) {
      cartStore.addItem(id, {
        name: w.name,
        unit: 'pc',
        qty_milli: w.qty * 1000,
        unit_price_paise: w.price,
        price_source: w.price === null ? null : 'manual',
      });
    }
  }
  const others = (cartStore.get(id)!.bill_offers ?? []).filter(o => o.id !== VOICE_OFFER_ID);
  const mine: BillOffer[] = vc.bill_discount_bps
    ? [{ kind: 'bill_percent', bps: vc.bill_discount_bps, confirmed: true, id: VOICE_OFFER_ID }]
    : vc.bill_discount_paise
      ? [{ kind: 'bill_flat', paise: vc.bill_discount_paise, confirmed: true, id: VOICE_OFFER_ID }]
      : [];
  const had = (cart.bill_offers ?? []).some(o => o.id === VOICE_OFFER_ID);
  if (mine.length || had) {
    cartStore.updateCart(id, { bill_offers: [...others, ...mine] });
  }
  return id;
}

export function VoiceListScreen({ params }: ScreenProps<'ShopVoice'>) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, prefs } = usePrefs();
  const { show } = useToast();
  const nav = useNav();
  const money = useMoney();
  const cartId = params?.cartId ?? null;

  const [vc, setVc] = useState<VoiceCart>(() => voiceCartFrom(cartId ? cartStore.get(cartId) : undefined));
  const [history, setHistory] = useState<VoiceCart[]>([]);
  const [text, setText] = useState('');
  const [heard, setHeard] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [unknown, setUnknown] = useState<string[]>([]);
  const [pending, setPending] = useState<ShoppingOp[]>([]);
  const [price, setPrice] = useState('');
  const [canSpeak, setCanSpeak] = useState(false);
  const [listening, setListening] = useState(false);

  useEffect(() => {
    let alive = true;
    speechToText.isAvailable().then(ok => alive && setCanSpeak(ok));
    return () => {
      alive = false;
    };
  }, []);

  const bd = useMemo(() => voiceCartBreakdown(vc), [vc]);

  const describe = (m: VoiceMessage): string | null => {
    switch (m.kind) {
      case 'added':
        return t('shop.voice.added', { name: m.name });
      case 'removed':
        return t('shop.voice.removed', { name: m.name });
      case 'not_found':
        return t('shop.voice.notFound', { name: m.name });
      case 'discount':
        return m.bps !== null
          ? t('shop.voice.discount', { pct: m.bps / 100 })
          : t('shop.voice.discountFlat', { amount: money(m.paise ?? 0) });
      case 'total':
        return t('shop.voice.total', { amount: money(m.total_paise) });
      case 'cleared':
        return t('shop.voice.cleared');
      default:
        return null;
    }
  };

  /** Apply ops to `base`, record one undo step, and offer Undo. */
  const commit = (base: VoiceCart, ops: ShoppingOp[], undoable = true): VoiceCart => {
    const r = applyShoppingOps(base, ops);
    const changed = r.applied.some(o => o.op !== 'total');
    const msgs = r.messages.map(describe).filter((s): s is string => !!s);
    if (changed) {
      setHistory(h => [...h, base].slice(-50));
      setVc(r.cart);
      if (undoable) {
        show({
          message: msgs.join(' · ') || t('shop.voice.changed'),
          actionLabel: t('shop.voice.undo'),
          onAction: () => {
            setVc(base);
            setHistory(h => h.slice(0, -1));
          },
          durationMs: 6000,
        });
      }
    }
    setNotes(n => [...n, ...msgs].slice(-6));
    return changed ? r.cart : base;
  };

  const handle = (raw: string) => {
    const said = raw.trim();
    if (!said) {
      return;
    }
    setHeard(said);
    setNotes([]);
    const parsed = parseShoppingUtterance(said, prefs.language);
    setUnknown(parsed.unknown);
    let cur = vc;
    const safe: ShoppingOp[] = [];
    const ask: ShoppingOp[] = [];
    for (const op of parsed.ops) {
      if (op.op === 'undo') {
        if (safe.length) {
          cur = commit(cur, safe.splice(0));
        }
        const prev = history[history.length - 1];
        if (prev) {
          setHistory(h => h.slice(0, -1));
          cur = prev;
          setVc(prev);
          setNotes(n => [...n, t('shop.voice.undone')]);
        } else {
          setNotes(n => [...n, t('shop.voice.nothingToUndo')]);
        }
      } else if (op.op === 'total') {
        safe.push(op);
      } else if (isLowRisk(op)) {
        safe.push(op);
      } else {
        ask.push(op);
      }
    }
    if (safe.length) {
      // totals are worked out after the changes said before them
      cur = commit(cur, safe);
    }
    setPending(ask);
    setPrice('');
  };

  const speak = async () => {
    if (!canSpeak) {
      show({ message: t('shop.voice.noSpeech') });
      return;
    }
    setListening(true);
    try {
      handle(await speechToText.dictate(prefs.language));
    } catch (e) {
      const code = e instanceof SpeechError ? e.code : 'FAILED';
      if (code === 'CANCELLED') {
        return;
      }
      show({
        message:
          code === 'UNAVAILABLE'
            ? t('shop.voice.noSpeech')
            : code === 'PERMISSION_DENIED'
              ? t('shop.voice.permDenied')
              : code === 'NO_MATCH'
                ? t('shop.voice.noMatch')
                : t('shop.voice.failed', { msg: (e as Error)?.message ?? '' }),
        tone: code === 'NO_MATCH' ? 'default' : 'error',
      });
    } finally {
      setListening(false);
    }
  };

  // ----- questions, one at a time -----
  const current = pending[0] ?? null;
  const next = () => {
    setPending(p => p.slice(1));
    setPrice('');
  };
  const addDirect = (name: string, qty: number, unit: number | null) => {
    if (unit !== null) {
      commit(vc, [{ op: 'add', name, qty, unit_price_paise: unit, raw: name }]);
    } else {
      setHistory(h => [...h, vc].slice(-50));
      setVc({ ...vc, lines: [...vc.lines, { name, qty, unit_price_paise: null }] });
    }
    next();
  };

  let askTitle = '';
  let askBody: string | undefined;
  let askButtons: React.ReactNode = null;
  if (current?.op === 'add' && current.needs_confirm === 'each_or_total') {
    const amount = current.line_total_paise ?? 0;
    const n = current.qty;
    askTitle = t('shop.voice.ask.eachTitle', { amount: money(amount), n });
    askButtons = (
      <>
        <BigActionButton
          label={t('shop.voice.ask.each', { amount: money(amount) })}
          onPress={() => addDirect(current.name, n, amount)}
          testID="voice-ask-each"
        />
        {amount % n === 0 ? (
          <BigActionButton
            label={t('shop.voice.ask.all', { amount: money(amount), n })}
            variant="secondary"
            onPress={() => addDirect(current.name, n, amount / n)}
            style={styles.mtSm}
            testID="voice-ask-all"
          />
        ) : null}
      </>
    );
  } else if (current?.op === 'add') {
    askTitle = t('shop.voice.ask.priceTitle', { name: current.name });
    const p = price.trim() ? amountToPaise(price) : null;
    askButtons = (
      <>
        <TextField
          label={t('shop.voice.ask.price')}
          value={price}
          onChangeText={setPrice}
          keyboardType="decimal-pad"
          prefix="₹"
          testID="voice-ask-price"
        />
        <BigActionButton
          label={t('shop.voice.ask.addPrice')}
          disabled={p === null || p <= 0}
          onPress={() => addDirect(current.name, current.qty, p)}
          testID="voice-ask-add-price"
        />
        <BigActionButton
          label={t('shop.voice.ask.noPrice')}
          variant="secondary"
          onPress={() => addDirect(current.name, current.qty, null)}
          style={styles.mtSm}
          testID="voice-ask-no-price"
        />
      </>
    );
  } else if (current) {
    if (current.op === 'clear') {
      askTitle = t('shop.voice.ask.clearTitle');
      askBody = t('shop.voice.ask.clearBody');
    } else if (current.op === 'remove') {
      askTitle = t('shop.voice.ask.removeAllTitle', { name: current.name });
      askBody = t('shop.voice.ask.removeAllBody', { name: current.name });
    } else if (current.op === 'discount') {
      askTitle = t('shop.voice.ask.discountTitle', { pct: (current.bps ?? 0) / 100 });
      askBody = t('shop.voice.ask.discountBody');
    }
    askButtons = (
      <BigActionButton
        label={t('shop.voice.ask.yes')}
        variant={current.op === 'discount' ? 'primary' : 'danger'}
        onPress={() => {
          commit(vc, [current]);
          next();
        }}
        testID="voice-ask-yes"
      />
    );
  }

  const save = () => {
    if (!vc.lines.length) {
      show({ message: t('shop.voice.saveEmpty') });
      return;
    }
    const id = saveVoiceCart(vc, cartId);
    show({ message: t('shop.voice.saved') });
    nav.pop();
    if (!cartId) {
      nav.push('CartSession', { id });
    }
  };

  const examples = [t('shop.voice.ex.1'), t('shop.voice.ex.2'), t('shop.voice.ex.3')];

  return (
    <Screen
      back
      title={t('shop.voice.title')}
      subtitle={t('shop.voice.sub')}
      guide={{
        key: 'shopVoice',
        autoOpen: true,
        title: t('shop.voice.guide.title'),
        steps: [
          { glyph: '🎙', text: t('shop.voice.guide.1') },
          { glyph: '👀', text: t('shop.voice.guide.2') },
          { glyph: '🛒', text: t('shop.voice.guide.3') },
        ],
      }}
      sticky={
        <View
          style={styles.totalBox}
          accessible
          accessibilityLabel={t('shop.voice.total', { amount: money(bd.total_paise) })}
          accessibilityLiveRegion="polite"
          testID="voice-total"
        >
          <Text style={styles.totalLabel}>{t('shop.voice.totalLabel')}</Text>
          <CartAmount paise={bd.total_paise} style={type.amountLarge} />
          {bd.discount_paise ? (
            <Text style={styles.sub}>
              {t('shop.voice.discountLine', { amount: money(bd.discount_paise) })}
            </Text>
          ) : null}
        </View>
      }
    >
      <BigActionButton
        glyph="🎙"
        label={listening ? t('shop.voice.listening') : t('shop.voice.speak')}
        hint={t('shop.voice.speakHint')}
        onPress={speak}
        loading={listening}
        testID="voice-speak"
      />
      {!canSpeak ? <InfoNote text={t('shop.voice.noSpeech')} /> : null}

      <TextField
        label={t('shop.voice.typeLabel')}
        value={text}
        onChangeText={setText}
        placeholder={t('shop.voice.typePh')}
        testID="voice-text"
        onSubmitEditing={() => {
          handle(text);
          setText('');
        }}
      />
      <BigActionButton
        glyph="✓"
        label={t('shop.voice.use')}
        variant="secondary"
        onPress={() => {
          handle(text);
          setText('');
        }}
        testID="voice-use"
      />
      <Text style={styles.label}>{t('shop.voice.examples')}</Text>
      <View style={styles.chips}>
        {examples.map(e => (
          <Chip
            key={e}
            label={e}
            onPress={() => setText(e)}
            accessibilityLabel={t('shop.voice.exA11y', { text: e })}
          />
        ))}
      </View>

      {heard ? <Text style={styles.sub}>{t('shop.voice.heard', { text: heard })}</Text> : null}
      {notes.map((n, i) => (
        <Text key={`${i}-${n}`} style={styles.note} testID="voice-note">
          {n}
        </Text>
      ))}
      {unknown.map(u => (
        <InfoNote key={u} tone="warning" text={t('shop.voice.notUnderstood', { text: u })} />
      ))}

      <SectionHeader title={t('shop.voice.list')} />
      {vc.lines.length ? (
        <Card padded={false}>
          {vc.lines.map((l, i) => {
            const amount = l.unit_price_paise === null ? null : l.unit_price_paise * l.qty;
            return (
              <View
                key={`${l.name}-${i}`}
                style={[styles.line, i < vc.lines.length - 1 && styles.divider]}
                accessible
                accessibilityLabel={t('shop.voice.lineA11y', {
                  name: l.name,
                  qty: l.qty,
                  amount: amount === null ? t('shop.voice.noPrice') : money(amount),
                })}
              >
                <View style={styles.flex}>
                  <Text style={styles.name} numberOfLines={2}>
                    {l.name}
                  </Text>
                  <Text style={styles.sub}>
                    {l.unit_price_paise === null
                      ? t('shop.voice.noPrice')
                      : t('shop.voice.lineSub', { qty: l.qty, price: money(l.unit_price_paise) })}
                  </Text>
                </View>
                {amount === null ? (
                  <Text style={[type.body, { color: colors.warning }]}>—</Text>
                ) : (
                  <CartAmount paise={amount} style={type.amount} />
                )}
              </View>
            );
          })}
        </Card>
      ) : (
        <PlainEmptyState glyph="🎙" title={t('shop.voice.empty')} />
      )}

      <BigActionButton
        glyph="🛒"
        label={t('shop.voice.save')}
        hint={t('shop.voice.saveHint')}
        onPress={save}
        style={styles.mt}
        testID="voice-save"
      />

      <Sheet visible={!!current} onClose={next} title={askTitle} subtitle={askBody}>
        {askButtons}
        <BigActionButton
          label={t('shop.voice.ask.skip')}
          variant="secondary"
          onPress={next}
          style={styles.mtSm}
          testID="voice-ask-skip"
        />
      </Sheet>
    </Screen>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    mt: { marginTop: spacing.lg },
    mtSm: { marginTop: spacing.sm },
    totalBox: {
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
      backgroundColor: c.surface,
      borderBottomWidth: 1,
      borderColor: c.border,
    },
    totalLabel: { ...type.label, color: c.textMuted },
    label: { ...type.label, color: c.textMuted, marginTop: spacing.md, marginBottom: spacing.sm },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    note: { ...type.body, color: c.text, marginTop: spacing.xs },
    line: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      minHeight: MIN_TOUCH,
    },
    divider: { borderBottomWidth: 1, borderColor: c.border },
    name: { ...type.bodyStrong, color: c.text },
    sub: { ...type.small, color: c.textMuted, marginTop: 2 },
  });
