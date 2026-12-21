import { useEffect, useState } from 'react';

/**
 * A blob as a page-local URL, freed when the blob changes or the component goes away. Made in an
 * effect (not in render), so React's double effect run in development can't free a URL still in use.
 */
export function useObjectUrl(blob: Blob | undefined) {
  const [shown, setShown] = useState<{ blob: Blob; url: string }>();
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    // Syncs with the browser's URL store: the URL only exists once the effect has made it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShown({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  // Never hands out the URL of a blob that is no longer the one asked for.
  return shown && shown.blob === blob ? shown.url : undefined;
}
