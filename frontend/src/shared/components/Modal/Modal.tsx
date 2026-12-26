import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import styles from './Modal.module.css';

export function Modal({
  title,
  children,
  actions,
  onDismiss,
  dismissDisabled = false,
  showClose = false,
}: {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  onDismiss: () => void;
  dismissDisabled?: boolean;
  showClose?: boolean;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const pointerOnBackdrop = useRef(false);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return createPortal(
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-body`}
      onCancel={(event) => {
        event.preventDefault();
        if (!dismissDisabled) onDismiss();
      }}
      onPointerDown={(event) => {
        pointerOnBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pointerOnBackdrop.current && event.target === event.currentTarget && !dismissDisabled) {
          onDismiss();
        }
      }}
    >
      <div className={styles.panel}>
        <div className={styles.heading}>
          <h2 id={`${id}-title`}>{title}</h2>
          {showClose && (
            <button type="button" className={styles.close} onClick={onDismiss} disabled={dismissDisabled} aria-label="Close">
              <X size={20} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className={styles.body} id={`${id}-body`}>{children}</div>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    </dialog>,
    document.body,
  );
}
