import { createContext, useContext } from 'react';
import type { MainTab } from './routes';

/** Which tab a screen lives in, and whether it is that tab's first screen (draws the app bar). */
export interface RouteInfo {
  tab: MainTab;
  isRoot: boolean;
}

export const RouteInfoContext = createContext<RouteInfo | null>(null);
export const useRouteInfo = () => useContext(RouteInfoContext);
