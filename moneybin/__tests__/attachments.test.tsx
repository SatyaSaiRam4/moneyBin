/**
 * Receipts & voice notes (A16 / C06 / F14): demo API rules, pending uploads, native fallbacks, screens.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import type { Api } from '../src/api/Api';
import { ApiError } from '../src/api/client';
import { createMockApi } from '../src/api/mock/mockApi';
import { DEMO_VOICE_URI } from '../src/api/mock/mockMediaAssets';
import { MainApp } from '../src/navigation/AppNavigator';
import { useNav } from '../src/navigation/NavContext';
import { mediaCapture, formatDuration } from '../src/native/mediaCapture';
import { linesInReadingOrder, receiptOcr } from '../src/native/receiptOcr';
import { speechToText } from '../src/native/speechToText';
import { OfflineQueue, withOfflineQueue } from '../src/services/offlineQueue';
import {
  PendingAttachments,
  submitAttachment,
} from '../src/services/pendingAttachments';
import { readReceipt } from '../src/services/receiptMedia';
import { DataProvider } from '../src/state/DataContext';
import { PrefsProvider } from '../src/state/PrefsContext';
import { SessionProvider, useSession } from '../src/state/SessionContext';
import { ToastProvider } from '../src/state/ToastContext';
import { ThemeProvider } from '../src/theme';
import { formatBytes } from '../src/screens/attachments/VaultScreen';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

let NOW = new Date('2026-12-11T06:30:00.000Z');
const mock = () => createMockApi({ latencyMs: 0, now: () => NOW });

const memoryStore = () => {
  const m = new Map<string, string>();
  return {
    m,
    getItem: async (k: string) => m.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      m.set(k, v);
    },
    removeItem: async (k: string) => {
      m.delete(k);
    },
  };
};

describe('demo-mode attachments', () => {
  beforeEach(() => {
    NOW = new Date('2026-12-11T06:30:00.000Z');
  });

  test('seeded receipt + voice note on "Dinner at Paradise"', async () => {
    const api = mock();
    const dinner = api.db.transactions.find(
      t => t.note === 'Dinner at Paradise',
    )!;
    const files = await api.listAttachments({ transaction_id: dinner.id });
    expect(files.map(f => f.kind).sort()).toEqual(['receipt', 'voice']);
    const receipt = files.find(f => f.kind === 'receipt')!;
    expect(receipt.ocr_json?.total_paise).toBe(dinner.amount_paise);
    expect(receipt.ocr_json?.merchant).toBe('PARADISE BIRYANI');
    expect(receipt.ocr_json?.items).toHaveLength(4);
    const voice = files.find(f => f.kind === 'voice')!;
    expect(voice.duration_ms).toBe(7400);
    expect((await api.getAttachmentLink(voice.id)).url).toBe(DEMO_VOICE_URI);
    const link = await api.getAttachmentLink(receipt.id);
    expect(link.url.startsWith('data:image/png;base64,')).toBe(true);
    expect(link.expires_in).toBe(300);
  });

  test('upload, usage, limits, quota and delete', async () => {
    const api = mock();
    const tx = api.db.transactions[0];
    const before = await api.getAttachmentUsage();
    const a = await api.uploadAttachment({
      kind: 'receipt',
      uri: 'file:///cache/media/r.jpg',
      mime_type: 'image/jpeg',
      size_bytes: 250_000,
      transaction_id: tx.id,
    });
    const after = await api.getAttachmentUsage();
    expect(after.used_bytes - before.used_bytes).toBe(250_000);
    expect(after.by_kind.receipt.count).toBe(before.by_kind.receipt.count + 1);

    await expect(
      api.uploadAttachment({
        kind: 'receipt',
        uri: 'x',
        mime_type: 'image/jpeg',
        size_bytes: 3 * 1024 * 1024,
      }),
    ).rejects.toMatchObject({ code: 'file_too_large', status: 413 });
    await expect(
      api.uploadAttachment({
        kind: 'voice',
        uri: 'x',
        mime_type: 'audio/mp4',
        duration_ms: 75_000,
      }),
    ).rejects.toMatchObject({ code: 'validation_error' });
    // fill the 200 MB quota
    let err: unknown = null;
    for (let i = 0; i < 120 && !err; i++) {
      await api
        .uploadAttachment({
          kind: 'receipt',
          uri: `f${i}`,
          mime_type: 'image/jpeg',
          size_bytes: 2 * 1024 * 1024,
        })
        .catch(e => {
          err = e;
        });
    }
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('quota_exceeded');

    await api.deleteAttachment(a.id);
    await expect(api.getAttachment(a.id)).rejects.toMatchObject({
      code: 'not_found',
    });
    expect((await api.deleteAllAttachments('voice')).deleted).toBe(1);
    await api.deleteAllAttachments();
    expect((await api.getAttachmentUsage()).count).toBe(0);
  });

  test('retention auto-deletes old files; never keeps them', async () => {
    const api = mock();
    const r = await api.setAttachmentRetention(6);
    expect(r.retention_months).toBe(6);
    const all = await api.listAttachments();
    expect(all.every(a => a.retention_until)).toBe(true);
    await expect(api.setAttachmentRetention(5)).rejects.toMatchObject({
      code: 'validation_error',
    });
    NOW = new Date('2027-12-31T00:00:00.000Z');
    expect(await api.listAttachments()).toEqual([]);
    NOW = new Date('2026-12-11T06:30:00.000Z');
    const fresh = await api.uploadAttachment({
      kind: 'receipt',
      uri: 'x',
      mime_type: 'image/jpeg',
    });
    expect(fresh.retention_months).toBe(6);
    await api.setAttachmentRetention(null);
    expect((await api.getAttachment(fresh.id)).retention_until).toBeNull();
  });

  test('apply receipt: exact item split, difference error, merchant fills empty fields', async () => {
    const api = mock();
    const tx = await api.createTransaction({
      amount_paise: 44500,
      direction: 'out',
      occurred_at: '2026-12-10T10:00:00.000Z',
    });
    const parsed = await readReceipt('file:///x.jpg', {
      demo: true,
      lang: 'en',
    });
    expect(parsed?.total_paise).toBe(44500);
    expect(parsed?.merchant).toBe('CHAI POINT');
    const att = await api.uploadAttachment({
      kind: 'receipt',
      uri: 'file:///x.jpg',
      mime_type: 'image/jpeg',
      transaction_id: tx.id,
      ocr_json: parsed,
    });
    const bad = await api
      .applyReceipt(tx.id, {
        attachment_id: att.id,
        items: [{ name: 'Masala Chai', amount_paise: 18000 }],
      })
      .catch(e => e);
    expect(bad).toBeInstanceOf(ApiError);
    expect(bad.status).toBe(400);
    expect(bad.details).toEqual({
      amount_paise: 44500,
      items_total_paise: 18000,
      difference_paise: 26500,
    });
    const out = await api.applyReceipt(tx.id, {
      attachment_id: att.id,
      use_merchant: true,
      use_date: true,
      items: parsed!.items,
    });
    expect(out.splits.map(s => s.note)).toEqual([
      'Masala Chai',
      'Samosa',
      'Bun Maska',
    ]);
    expect(out.note).toBe('CHAI POINT');
    expect(out.occurred_at).toBe(`${parsed!.date}T10:00:00.000Z`);
    // another payment can't take this receipt
    const other = await api.createTransaction({
      amount_paise: 100,
      direction: 'out',
      occurred_at: NOW.toISOString(),
    });
    await expect(
      api.applyReceipt(other.id, { attachment_id: att.id }),
    ).rejects.toMatchObject({ code: 'conflict' });
  });
});

describe('pending uploads', () => {
  const offline = () => new ApiError('network', 'offline');

  test('offline upload stays pending, then uploads; offline payment waits for its sync', async () => {
    const base = mock();
    let online = false;
    const uploads: (string | null | undefined)[] = [];
    const real: Api = {
      ...base,
      mode: 'real',
      createTransaction: async b => {
        if (!online) {
          throw offline();
        }
        return base.createTransaction(b);
      },
      uploadAttachment: async b => {
        if (!online) {
          throw offline();
        }
        uploads.push(b.transaction_id);
        return base.uploadAttachment(b);
      },
    };
    const queue = new OfflineQueue(memoryStore(), () => NOW);
    const api = withOfflineQueue(real, () => 'user-1', queue);
    const store = memoryStore();
    const pending = new PendingAttachments(store);

    const tx = await api.createTransaction({
      amount_paise: 5000,
      direction: 'out',
      occurred_at: NOW.toISOString(),
    });
    expect(tx.id.startsWith('local-')).toBe(true);
    const o = await submitAttachment(
      api,
      {
        kind: 'voice',
        uri: 'file:///cache/media/v.m4a',
        mime_type: 'audio/mp4',
        duration_ms: 4000,
        transcript: 'auto fare',
        transaction_ref: tx.id,
      },
      pending,
    );
    expect(o).toEqual({ state: 'pending' });
    expect(pending.list(tx.id)).toHaveLength(1);
    expect([...store.m.keys()][0]).toContain('user-1');

    online = true;
    // the payment hasn't synced yet → the file waits
    let r = await pending.flush(api);
    expect(r).toEqual({ uploaded: 0, failed: [], remaining: 1 });
    await queue.flush(real);
    r = await pending.flush(api);
    expect(r.uploaded).toBe(1);
    expect(r.remaining).toBe(0);
    const serverTx = base.db.transactions.find(t => t.amount_paise === 5000)!;
    expect(uploads).toEqual([serverTx.id]);
    expect(store.m.size).toBe(0);
  });

  test('a rejected file is dropped and reported', async () => {
    const base = mock();
    const pending = new PendingAttachments(null);
    const o = await submitAttachment(
      base,
      {
        kind: 'voice',
        uri: 'x',
        mime_type: 'audio/mp4',
        duration_ms: 90_000,
        transaction_ref: null,
      },
      pending,
    );
    expect(o.state).toBe('failed');
    expect(pending.count).toBe(0);
  });
});

describe('native fallbacks (no native modules in jest)', () => {
  test('capture, speech and OCR degrade gracefully', async () => {
    expect(mediaCapture.isSupported()).toBe(false);
    await expect(mediaCapture.captureReceiptPhoto()).rejects.toMatchObject({
      code: 'UNSUPPORTED',
    });
    await expect(mediaCapture.startRecording()).rejects.toMatchObject({
      code: 'UNSUPPORTED',
    });
    await expect(mediaCapture.playAudio('file:///x.m4a')).rejects.toMatchObject(
      { code: 'UNSUPPORTED' },
    );
    await mediaCapture.deleteTemp('file:///x'); // no-op
    expect(await speechToText.isAvailable()).toBe(false);
    await expect(speechToText.dictate('te')).rejects.toMatchObject({
      code: 'UNAVAILABLE',
    });
    expect(receiptOcr.isSupported()).toBe(false);
    expect(await receiptOcr.readText('file:///x.jpg')).toBeNull();
    expect(
      await readReceipt('file:///x.jpg', { demo: false, lang: 'en' }),
    ).toBeNull();
  });

  test('demo voice playback simulates progress', async () => {
    jest.useFakeTimers();
    const progress: number[] = [];
    let ended = false;
    const s1 = mediaCapture.onProgress(e => progress.push(e.positionMs));
    const s2 = mediaCapture.onEnded(() => {
      ended = true;
    });
    expect(await mediaCapture.playAudio(DEMO_VOICE_URI, 1000)).toBe(1000);
    jest.advanceTimersByTime(1200);
    expect(progress.length).toBeGreaterThan(3);
    expect(ended).toBe(true);
    s1.remove();
    s2.remove();
    jest.useRealTimers();
  });

  test('OCR lines on the same row are joined in reading order', () => {
    const line = (text: string, top: number, left: number) => ({
      text,
      top,
      left,
      bottom: top + 20,
      right: left + 100,
    });
    expect(
      linesInReadingOrder({
        text: '',
        width: 400,
        height: 400,
        blocks: [
          { text: '', lines: [line('Grand Total', 102, 10)] },
          { text: '', lines: [line('₹ 587.90', 100, 300), line('Swiggy', 10, 10)] },
        ],
      }),
    ).toEqual(['Swiggy', 'Grand Total   ₹ 587.90']);
  });

  test('formatters', () => {
    expect(formatDuration(61_000)).toBe('1:01');
    expect(formatBytes(1536)).toBe('2 KB');
    expect(formatBytes(200 * 1024 * 1024)).toBe('200 MB');
  });
});

describe('screens (demo mode)', () => {
  let navRef: ReturnType<typeof useNav> | null = null;
  let apiRef: Api | null = null;
  function Probe() {
    navRef = useNav();
    apiRef = useSession().api;
    return null;
  }
  const allText = (tree: ReactTestRenderer.ReactTestRenderer) =>
    tree.root
      .findAll(n => (n.type as unknown) === 'Text')
      .map(n => n.props.children)
      .flat(Infinity)
      .filter((c: unknown) => typeof c === 'string' || typeof c === 'number')
      .join(' ');

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  async function flush() {
    for (let i = 0; i < 5; i++) {
      await ReactTestRenderer.act(async () => {
        jest.advanceTimersByTime(600);
      });
    }
  }

  test('transaction detail shows the receipt card; vault lists files', async () => {
    let tree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <PrefsProvider initial={{ onboarded: true }}>
          <SessionProvider initialSession={{ mode: 'demo' }}>
            <ThemeProvider name="dark">
              <DataProvider>
                <ToastProvider>
                  <MainApp>
                    <Probe />
                  </MainApp>
                </ToastProvider>
              </DataProvider>
            </ThemeProvider>
          </SessionProvider>
        </PrefsProvider>,
      );
    });
    await flush();
    let dinnerId = '';
    apiRef!
      .listTransactions({ q: 'Dinner at Paradise' })
      .then(p => (dinnerId = p.items[0].id));
    await flush();
    expect(dinnerId).not.toBe('');

    await ReactTestRenderer.act(async () => {
      navRef!.pushInTab('transactions', 'TransactionDetail', { id: dinnerId });
    });
    await flush();
    const text = allText(tree!);
    expect(text).toContain('Photo');
    expect(text).toContain('Voice note');
    expect(text).toContain('We read this bill');
    expect(text).toContain('PARADISE BIRYANI');
    expect(text).toContain('Use the shop name and date');
    expect(text).toContain('Split into parts by item');
    expect(
      tree!.root.findAll(
        n =>
          typeof n.props.accessibilityLabel === 'string' &&
          n.props.accessibilityLabel.startsWith('Play voice note'),
      ).length,
    ).toBeGreaterThan(0);

    await ReactTestRenderer.act(async () => {
      navRef!.pushInTab('settings', 'Vault', undefined);
    });
    await flush();
    const vault = allText(tree!);
    expect(vault).toContain('Storage used');
    expect(vault).toContain('2 bill photos · 1 voice notes');
    expect(vault).toContain('Auto-delete after');
    expect(vault).not.toContain("Couldn't load this");
    await ReactTestRenderer.act(async () => {
      tree!.unmount();
    });
  }, 60000);
});
