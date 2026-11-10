import { useEffect, useRef, useState } from "react";

type Loaded<T> = { key: string; ok: true; data: T } | { key: string; ok: false; error: string };

/**
 * Custom hook to load data from the server and decide on an appropriate
 * message while it is not available. The data is loaded again whenever `key`
 * changes, and a slow response for an old key never replaces a newer one.
 *
 * @param key - Identifies what is being loaded, such as the username and the
 *   query; the data is reloaded when this changes
 * @param load - Starts loading the data
 * @returns A message to display to the user (Loading... or an error message), or the data
 */
export default function useAsyncData<T>(
  key: string,
  load: () => Promise<T>,
): { message: string } | T {
  const loadRef = useRef(load);
  const [result, setResult] = useState<Loaded<T> | null>(null);

  // Keep the latest `load` available to the effect below, which only reruns for a new key
  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    let stale = false;
    loadRef
      .current()
      .then((data) => {
        if (!stale) setResult({ key, ok: true, data });
      })
      .catch((err) => {
        if (!stale) setResult({ key, ok: false, error: `${err}` });
      });
    return () => {
      stale = true;
    };
  }, [key]);

  if (!result || result.key !== key) return { message: "Loading..." };
  return result.ok ? result.data : { message: `Error: ${result.error}` };
}
