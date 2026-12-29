import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp } from 'lucide-react';
import { CHAT_MAX_LENGTH } from '@tune/shared';
import { keepGuessFocus, useReadyBox } from '../lib/focus';
import styles from './GuessInput.module.css';

export type GuessInputProps = {
  disabled: boolean;
  /** Short reason shown as the placeholder when disabled. */
  placeholder: string;
  /** Resolves to false when the server refused the text. It then comes back into the box. */
  onSend: (text: string) => Promise<boolean>;
  /** Focus on mount and after each send (desktop). */
  keepFocus: boolean;
  /** A dialog is open. Focus comes back to the box when it closes. */
  paused?: boolean;
  /** Changes when a control that may have had the focus has gone, such as "Tap to turn on sound". */
  focusKey?: string;
};

export function GuessInput(props: GuessInputProps) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLInputElement | null>(null);

  const ready = props.keepFocus && !props.disabled && !props.paused;
  const focus = () => ref.current?.focus();
  useReadyBox(ready, focus);
  useEffect(() => {
    if (ready) ref.current?.focus();
  }, [ready, props.focusKey]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || props.disabled) return;
    setText('');
    if (props.keepFocus) focus();
    void props.onSend(clean).then((accepted) => {
      // Not over something typed since.
      if (!accepted) setText((now) => (now === '' ? clean : now));
    });
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <input
        ref={ref}
        className={styles.input}
        type="text"
        value={text}
        maxLength={CHAT_MAX_LENGTH}
        disabled={props.disabled}
        placeholder={props.placeholder}
        aria-label="Your guess"
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="send"
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className={styles.send} aria-label="Go" disabled={props.disabled} onMouseDown={keepGuessFocus}>
        <ArrowUp size={24} strokeWidth={3.5} />
      </button>
    </form>
  );
}
