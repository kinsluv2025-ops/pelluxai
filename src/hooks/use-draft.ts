import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

/** Text state saved in this browser, so typed/pasted text survives leaving the page. */
export function useDraft(key: string, initial = ""): [string, Dispatch<SetStateAction<string>>] {
  const storageKey = `pellux-draft:${key}`;
  const [value, setValue] = useState(initial);
  const loadedKey = useRef<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      setValue(saved ?? initial);
    } catch {
      /* storage blocked */
    }
    loadedKey.current = storageKey;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  useEffect(() => {
    if (loadedKey.current !== storageKey) return;
    try {
      if (value && value !== initial) window.localStorage.setItem(storageKey, value);
      else window.localStorage.removeItem(storageKey);
    } catch {
      /* storage blocked */
    }
  }, [value, storageKey, initial]);

  return [value, setValue];
}
