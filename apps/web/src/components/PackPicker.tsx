import { useRef, useState, type ReactNode } from 'react';
import { Check, Plus } from 'lucide-react';
import { MAX_PACKS, type LobbyCatalog } from '@tune/shared';
import { countOf, packLabel } from '../lib/labels';
import styles from './PackPicker.module.css';

type Props = {
  catalog: LobbyCatalog;
  /** Pack ids in the settings. Empty means every song. May hold a pack that no longer exists. */
  chosen: string[];
  editable: boolean;
  offline: boolean;
  /** Resolves once the server has answered. */
  onChange: (packs: string[]) => Promise<unknown>;
};

function Chip(props: { on: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className={props.on ? `${styles.chip} ${styles.on}` : styles.chip}
      aria-pressed={props.on}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {/* Always one of the two, so a chip keeps its width when it is switched on. */}
      {props.on ? <Check size={18} strokeWidth={3.5} /> : <Plus size={18} strokeWidth={3} className={styles.add} />}
      {props.children}
    </button>
  );
}

function Count(props: { n: number }) {
  return (
    <span className={styles.count}>
      {props.n}
      <span className="visually-hidden">{props.n === 1 ? ' song' : ' songs'}</span>
    </span>
  );
}

export function PackPicker({ catalog, chosen, editable, offline, onChange }: Props) {
  // Show a click at once, and build the next click on it, without waiting for the server.
  const [draft, setDraft] = useState<string[] | null>(null);
  const latest = useRef(0);
  const current = draft ?? chosen;
  const known = current.filter((id) => catalog.packs.some((p) => p.id === id));
  const missing = current.filter((id) => !known.includes(id));

  const send = (packs: string[]) => {
    const request = ++latest.current;
    setDraft(packs);
    void onChange(packs).then(() => {
      if (latest.current === request) setDraft(null);
    });
  };
  // Any change also drops packs that no longer exist.
  const toggle = (id: string) => send(known.includes(id) ? known.filter((x) => x !== id) : [...known, id]);

  const short = catalog.available < catalog.needed;
  const summary = (
    <p className={short ? `${styles.summary} ${styles.short}` : styles.summary} role="status">
      {countOf(catalog.available, 'song')} available, this game needs {catalog.needed}
    </p>
  );

  if (!editable) {
    const names = catalog.packs.filter((p) => known.includes(p.id)).map((p) => `${packLabel(p.id)} (${p.count})`);
    const gone = missing.map((id) => `${packLabel(id)} (not available)`);
    return (
      <>
        <p className={styles.readonly}>{current.length === 0 ? 'All songs' : [...names, ...gone].join(', ')}</p>
        {summary}
      </>
    );
  }

  return (
    <>
      <p className={styles.note}>Choose any mix. With none chosen, every song can play.</p>
      <fieldset className={styles.chips} aria-label="Packs" disabled={offline}>
        <Chip on={current.length === 0} onClick={() => send([])}>
          All songs
        </Chip>
        {catalog.packs.map((p) => {
          const on = known.includes(p.id);
          return (
            <Chip key={p.id} on={on} disabled={!on && known.length >= MAX_PACKS} onClick={() => toggle(p.id)}>
              {packLabel(p.id)} <Count n={p.count} />
            </Chip>
          );
        })}
        {missing.map((id) => (
          <Chip key={id} on onClick={() => send(current.filter((x) => x !== id))}>
            {packLabel(id)} <span className={styles.count}>not available</span>
          </Chip>
        ))}
      </fieldset>
      {summary}
    </>
  );
}
