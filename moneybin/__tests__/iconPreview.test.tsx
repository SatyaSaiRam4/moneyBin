/**
 * Not a real test: with ICON_PREVIEW=/path/out.html it writes an HTML sheet of every v2 icon, every
 * tone tile and the tags, so the drawings can be eyeballed in a browser
 * (`google-chrome --headless --screenshot`). Skipped in normal runs.
 */
// Node helpers (the tsconfig has no node types; jest runs in node)
declare const process: { env: Record<string, string | undefined> };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fs: any = jest.requireActual('fs');
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { StyleSheet } from 'react-native';
import { Icon, IconTile, Tag, type IconName } from '../src/components';
import { V2_ICON_NAMES } from '../src/components/icons/glyphsV2';
import { PrefsProvider } from '../src/state/PrefsContext';
import { ThemeProvider } from '../src/theme';

const out = process.env.ICON_PREVIEW;
const px = (v: unknown) => (typeof v === 'number' ? `${v}px` : String(v));

function css(style: Record<string, unknown>): string {
  const o: string[] = ['box-sizing:border-box'];
  const set = (k: string, v: unknown) => v !== undefined && o.push(`${k}:${v}`);
  for (const [k, v] of Object.entries(style)) {
    if (['left', 'top', 'right', 'bottom', 'width', 'height', 'minWidth', 'minHeight'].includes(k)) {
      set(k.replace(/[A-Z]/g, m => '-' + m.toLowerCase()), px(v));
    } else if (k === 'position') set('position', v);
    else if (k === 'backgroundColor') set('background', v);
    else if (k === 'overflow') set('overflow', v);
    else if (k === 'borderWidth') o.push(`border-width:${px(v)};border-style:solid`);
    else if (k === 'borderColor') set('border-color', v);
    else if (/^border(Top|Right|Bottom|Left)Width$/.test(k)) {
      const side = k.slice(6, -5).toLowerCase();
      o.push(`border-${side}-width:${px(v)};border-${side}-style:solid`);
    } else if (/^border(Top|Bottom)(Left|Right)Radius$/.test(k)) {
      const m = /^border(Top|Bottom)(Left|Right)Radius$/.exec(k)!;
      set(`border-${m[1].toLowerCase()}-${m[2].toLowerCase()}-radius`, px(v));
    } else if (k === 'borderRadius') set('border-radius', px(v));
    else if (k === 'transform') {
      set('transform', (v as Record<string, unknown>[]).map(t => {
        const [n, val] = Object.entries(t)[0];
        return `${n}(${val})`;
      }).join(' '));
    } else if (k === 'alignItems') set('align-items', v === 'flex-end' ? 'flex-end' : v === 'flex-start' ? 'flex-start' : v);
    else if (k === 'justifyContent') set('justify-content', v);
    else if (k === 'flexDirection') set('flex-direction', v);
    else if (k === 'gap') set('gap', px(v));
    else if (k === 'fontSize') set('font-size', px(v));
    else if (k === 'fontWeight') set('font-weight', v);
    else if (k === 'color') set('color', v);
    else if (k === 'lineHeight') set('line-height', px(v));
    else if (/^(padding|margin)(Horizontal|Vertical)?$/.test(k)) set(k.replace(/[A-Z].*/, ''), px(v));
    else if (k === 'paddingHorizontal') o.push(`padding-left:${px(v)};padding-right:${px(v)}`);
    else if (k === 'paddingVertical') o.push(`padding-top:${px(v)};padding-bottom:${px(v)}`);
  }
  return o.join(';');
}

function html(n: unknown): string {
  if (typeof n === 'string') return n;
  const node = n as { type: string; props: { style?: unknown }; children: unknown[] | null };
  const st = StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
  const base = node.type === 'Text' ? 'display:inline-block;' : 'display:flex;position:relative;';
  const extra = node.type === 'View' && st && !st.flexDirection ? 'flex-direction:column;' : '';
  return `<div style="${base}${extra}${css(st ?? {})}">${(node.children ?? []).map(html).join('')}</div>`;
}

const maybe = out ? test : test.skip;
maybe('write the icon sheet', async () => {
  const wrap = (el: React.ReactElement, theme: 'light' | 'dark') => (
    <PrefsProvider initial={{ theme } as never}>
      <ThemeProvider name={theme}>{el}</ThemeProvider>
    </PrefsProvider>
  );
  const snap = async (el: React.ReactElement, theme: 'light' | 'dark') => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(wrap(el, theme));
    });
    return html(tree.toJSON());
  };
  const tones = ['accent', 'in', 'out', 'warn', 'info', 'violet', 'teal', 'rose', 'slate', 'gold'] as const;
  const names = [...V2_ICON_NAMES, 'mic', 'bank', 'wallet', 'receipt', 'calendar', 'tag', 'clock', 'plus', 'arrowIn', 'arrowOut', 'settings', 'lock', 'mail', 'cash'] as IconName[];
  let page = '<body style="font-family:sans-serif;margin:0">';
  for (const theme of ['light', 'dark'] as const) {
    const bg = theme === 'light' ? '#fff' : '#0E1116';
    const fg = theme === 'light' ? '#111827' : '#F3F4F6';
    page += `<div style="background:${bg};padding:16px;color:${fg}">`;
    page += `<h3>${theme}: icons at 16 / 20 / 24 / 28 / 32</h3>`;
    for (const n of names) {
      page += `<div style="display:inline-flex;align-items:center;gap:8px;margin:6px 14px 6px 0;width:260px"><span style="width:70px;font-size:11px">${n}</span>`;
      for (const s of [16, 20, 24, 28, 32]) {
        page += `<span style="margin-right:6px">${await snap(<Icon name={n} size={s} color={fg} />, theme)}</span>`;
      }
      page += '</div>';
    }
    page += `<h3>${theme}: tiles by tone</h3><div style="display:flex;gap:10px;flex-wrap:wrap">`;
    for (const t of tones) {
      page += await snap(<IconTile icon="bank" tone={t} />, theme);
      page += await snap(<IconTile icon="people" tone={t} size={48} />, theme);
    }
    page += `</div><h3>${theme}: tags</h3><div style="display:flex;gap:8px;flex-wrap:wrap">`;
    for (const t of tones) {
      page += await snap(<Tag label={`3:20 PM ${t}`} tone={t} icon="clock" />, theme);
    }
    page += '</div></div>';
  }
  fs.writeFileSync(out!, page + '</body>');
});
