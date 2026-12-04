import { useState } from 'react';

/** Open/close state for a create-or-edit modal. `editing === null` means closed. */
export function useEditor<T>() {
  const [editing, setEditing] = useState<{ item?: T } | null>(null);
  return {
    isOpen: editing !== null,
    item: editing?.item,
    openNew: () => setEditing({}),
    openEdit: (item: T) => setEditing({ item }),
    close: () => setEditing(null),
  };
}
