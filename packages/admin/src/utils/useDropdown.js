import { useEffect, useRef, useState } from 'react';

// Keep ordinary action buttons in the tab order. Escape returns to the trigger.
export const useDropdown = () => {
  const [open, setOpen] = useState(false);
  const groupRef = useRef(null);
  const toggleRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event) => {
      if (!groupRef.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return { open, setOpen, groupRef, toggleRef };
};
