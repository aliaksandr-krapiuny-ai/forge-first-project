import { useEffect, useRef, useState } from 'react';

/**
 * Focuses a field once the form has been drawn again, when the busy button no longer
 * holds the form back.
 */
export function useFocusField() {
  const [request, setRequest] = useState<{ id: string } | null>(null);
  const done = useRef<object | null>(null);

  useEffect(() => {
    if (!request || done.current === request) return;
    done.current = request;
    document.getElementById(request.id)?.focus();
  }, [request]);

  return (id: string) => setRequest({ id });
}
