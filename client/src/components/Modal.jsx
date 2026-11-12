import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

export default function Modal({ open, title, onClose, children, dismissible = true, className = '' }) {
  const dialog = useRef(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const element = dialog.current;
    const overflow = document.body.style.overflow;
    element.showModal();
    element.querySelector('input:not([disabled]), select:not([disabled]), textarea:not([disabled])')?.focus();
    document.body.style.overflow = 'hidden';
    return () => {
      element.close();
      document.body.style.overflow = overflow;
    };
  }, [open]);

  function handleKeyDown(event) {
    if (event.key !== 'Tab') return;
    const elements = [...dialog.current.querySelectorAll('button, a[href], input, select, textarea, [tabindex]')]
      .filter(element => element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length);
    const first = elements[0];
    const last = elements.at(-1);
    if (!first) {
      event.preventDefault();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleBackdrop(event) {
    if (!dismissible || event.target !== dialog.current) return;
    const bounds = dialog.current.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
  }

  return createPortal(
    <dialog
      ref={dialog}
      className={`modal ${className}`}
      aria-labelledby={titleId}
      onClick={handleBackdrop}
      onKeyDown={handleKeyDown}
      onCancel={event => { event.preventDefault(); if (dismissible) onClose(); }}
    >
      {open && (
        <>
          <div className="modal-header">
            <h2 id={titleId}>{title}</h2>
            <button className="modal-close" type="button" aria-label="Close dialog" disabled={!dismissible} onClick={onClose}>×</button>
          </div>
          {children}
        </>
      )}
    </dialog>,
    document.body
  );
}
