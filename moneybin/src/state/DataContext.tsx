import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';

interface DataValue {
  /** Bumped after every mutation; queries refetch when it changes. */
  version: number;
  invalidate: () => void;
  /** Transaction ids hidden optimistically (pending delete with undo). */
  hiddenIds: Set<string>;
  hide: (id: string) => void;
  unhide: (id: string) => void;
}

const Ctx = createContext<DataValue>({
  version: 0,
  invalidate: () => undefined,
  hiddenIds: new Set(),
  hide: () => undefined,
  unhide: () => undefined,
});

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [version, setVersion] = useState(0);
  const [hiddenIds, setHidden] = useState<Set<string>>(new Set());
  const invalidate = useCallback(() => setVersion(v => v + 1), []);
  const hide = useCallback(
    (id: string) => setHidden(s => new Set(s).add(id)),
    [],
  );
  const unhide = useCallback(
    (id: string) =>
      setHidden(s => {
        const n = new Set(s);
        n.delete(id);
        return n;
      }),
    [],
  );
  const value = useMemo(
    () => ({ version, invalidate, hiddenIds, hide, unhide }),
    [version, invalidate, hiddenIds, hide, unhide],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useData = () => useContext(Ctx);
