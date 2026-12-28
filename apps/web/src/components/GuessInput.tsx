import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CHAT_MAX_LENGTH } from '@tune/shared';
import styles from './GuessInput.module.css';

export type GuessInputProps = {
  disabled: boolean;
  /** Short reason shown as the placeholder when disabled. */
  placeholder: string;
  onSend: (text: string) => void;
  /** Focus on mount and after each send (desktop). */
  keepFocus: boolean;
};

export function GuessInput(props: GuessInputProps) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (props.keepFocus && !props.disabled) ref.current?.focus();
  }, [props.keepFocus, props.disabled]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || props.disabled) return;
    props.onSend(clean);
    setText('');
    if (props.keepFocus) ref.current?.focus();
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
      <button type="submit" className={styles.send} disabled={props.disabled}>
        Go
      </button>
    </form>
  );
}
