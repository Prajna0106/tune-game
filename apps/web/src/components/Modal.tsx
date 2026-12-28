import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import styles from './Modal.module.css';

/** A native modal dialog: the browser keeps focus inside, closes on Escape and gives focus back afterwards. */
export function Modal(props: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Very old browsers have no showModal. The dialog then opens as a plain box, which still works.
    if (typeof el.showModal === 'function') el.showModal();
    else el.setAttribute('open', '');
    return () => {
      if (typeof el.close === 'function') el.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={`${styles.modal} on-light`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        props.onClose();
      }}
      onClick={(e) => {
        // The padding is on the inner box, so a click on the dialog itself is a click on the backdrop.
        if (e.target === e.currentTarget) props.onClose();
      }}
    >
      <div className={styles.box}>
        <h2 id={titleId} className={styles.title}>
          {props.title}
        </h2>
        {props.children}
      </div>
    </dialog>
  );
}
