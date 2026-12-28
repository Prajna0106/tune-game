import type { ReactNode } from 'react';
import controls from '../styles/controls.module.css';
import type { SongField } from './songs';
import styles from './admin.module.css';

export const fieldId = (field: SongField): string => `song-${field}`;

/** Label, hint, input and message, tied together for screen readers. */
export function Field(props: {
  field: SongField;
  label: string;
  value: string;
  error: string | undefined;
  onChange: (field: SongField, value: string) => void;
  hint?: string;
  /** Number of lines. Makes it a text area. */
  rows?: number;
  type?: 'text' | 'date' | 'url' | 'number';
  min?: number;
  step?: number;
  /** Offered while typing */
  suggestions?: readonly string[];
  children?: ReactNode;
}) {
  const { field, error, suggestions } = props;
  const id = fieldId(field);
  const shared = {
    id,
    value: props.value,
    'aria-invalid': error !== undefined,
    'aria-describedby': `${props.hint ? `${id}-hint ` : ''}${id}-error`,
    onChange: (e: { target: { value: string } }) => props.onChange(field, e.target.value),
  };
  return (
    <div className={styles.field}>
      <label className={controls.label} htmlFor={id}>
        {props.label}
      </label>
      {props.hint ? (
        <p id={`${id}-hint`} className={styles.hint}>
          {props.hint}
        </p>
      ) : null}
      {props.rows ? (
        <textarea {...shared} className={styles.textarea} rows={props.rows} />
      ) : (
        <input
          {...shared}
          className={controls.input}
          type={props.type ?? 'text'}
          min={props.min}
          step={props.step}
          list={suggestions ? `${id}-list` : undefined}
          autoComplete="off"
        />
      )}
      {suggestions ? (
        <datalist id={`${id}-list`}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      ) : null}
      <p id={`${id}-error`} className={styles.fieldError}>
        {error}
      </p>
      {props.children}
    </div>
  );
}
