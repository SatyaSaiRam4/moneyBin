import { createContext, useContext } from 'react';

/** True when the screen is the visible top of the active tab's stack. */
export const FocusContext = createContext<boolean>(true);
export const useIsFocused = () => useContext(FocusContext);
