import React, { createContext, useContext, useMemo } from 'react';
import { night, pearl, type Palette } from './colors';

export type ThemeName = 'dark' | 'light';

interface ThemeValue {
  colors: Palette;
  name: ThemeName;
}

const ThemeCtx = createContext<ThemeValue>({ colors: pearl, name: 'light' });

export function ThemeProvider({
  name,
  children,
}: {
  name: ThemeName;
  children: React.ReactNode;
}) {
  const value = useMemo(
    () => ({ name, colors: name === 'dark' ? night : pearl }),
    [name],
  );
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export const useTheme = () => useContext(ThemeCtx);

/** Memoised style factory bound to the active palette. */
export function useStyles<T>(factory: (c: Palette) => T): T {
  const { colors } = useTheme();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => factory(colors), [colors]);
}
