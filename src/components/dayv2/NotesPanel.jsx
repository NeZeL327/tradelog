// Notatki z sesji: dodawanie z godziną (teraz albo ręcznie), edycja tekstu i godziny, usuwanie.
import { useEffect, useRef, useState } from "react";
import { Check, Clock, Pencil, X } from "lucide-react";
import { defaultEntryTime, hhmmOfIso, normalizeHhmm, sortByTime } from "@/lib/dayNotes";

/** Pole nowej notatki: tekst + godzina (domyślnie „teraz”, można wpisać ręcznie). */
export function NoteComposer({ dateIso, onAdd, big = false, placeholder }) {
  const [text, setText] = useState("");
  const [time, setTime] = useState("");
  const [manual, setManual] = useState(false);
  const shownTime = time || defaultEntryTime(dateIso);
  const submit = () => {
    const clean = text.trim();
    if (!clean) return;
    onAdd(clean, manual ? normalizeHhmm(time) : "");
    setText("");
    setTime("");
    setManual(false);
  };
  return (
    <div className={`ncomp${big ? " big" : ""}`}>
      <button
        type="button"
        className={`ntime${manual ? " on" : ""}`}
        onClick={() => {
          setManual((v) => !v);
          if (!manual) setTime(shownTime);
        }}
        aria-pressed={manual}
        title={manual ? "Godzina wpisana ręcznie — kliknij, żeby wrócić do „teraz”" : "Kliknij, żeby wpisać godzinę ręcznie"}
      >
        <Clock className="ico" style={{ width: 14, height: 14 }} />
        {manual ? null : <span className="mono">{shownTime}</span>}
      </button>
      {manual ? (
        <input type="time" className="inp ntime-inp mono" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Godzina notatki" />
      ) : null}
      <input
        className="inp"
        value={text}
        placeholder={placeholder || (big ? "Szybka notatka i Enter" : "Co widzisz? np. Sweep Asia low, czekam na MSS…")}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            submit();
          }
        }}
        aria-label="Nowa notatka"
      />
      <button type="button" className={`btn${big ? "" : " sm"}`} onClick={submit} disabled={!text.trim()}>
        Dodaj
      </button>
    </div>
  );
}

/** Jedna notatka: podgląd albo edycja (godzina + tekst). Enter zapisuje, Esc anuluje. */
function NoteRow({ note, dateIso, onEdit, onRemove }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.text || "");
  const [time, setTime] = useState("");
  const textRef = useRef(null);
  const shown = hhmmOfIso(note.created_at, dateIso) || "—";
  useEffect(() => {
    if (editing) {
      textRef.current?.focus();
      textRef.current?.select();
    }
  }, [editing]);
  const start = () => {
    setText(note.text || "");
    setTime(hhmmOfIso(note.created_at, dateIso));
    setEditing(true);
  };
  const save = () => {
    if (!text.trim()) return;
    onEdit(note, { text: text.trim(), hhmm: normalizeHhmm(time) || null });
    setEditing(false);
  };
  const keys = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      save();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setEditing(false);
    }
  };

  if (editing) {
    return (
      <div className="note editing">
        <input type="time" className="inp mono" value={time} onChange={(e) => setTime(e.target.value)} onKeyDown={keys} aria-label="Godzina notatki" />
        <input ref={textRef} className="inp" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} onKeyDown={keys} aria-label="Treść notatki" />
        <div className="nact">
          <button type="button" className="xbtn ok" aria-label="Zapisz notatkę" title="Zapisz (Enter)" onClick={save} disabled={!text.trim()}>
            <Check className="ico" style={{ width: 14, height: 14 }} />
          </button>
          <button type="button" className="xbtn" aria-label="Anuluj edycję" title="Anuluj (Esc)" onClick={() => setEditing(false)}>
            <X className="ico" style={{ width: 14, height: 14 }} />
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="note">
      <time>{shown}</time>
      <span className="ntext" onDoubleClick={start} title="Kliknij dwukrotnie, żeby edytować">
        {note.text}
        {note.edited_at ? <em className="nedited"> · edytowano</em> : null}
      </span>
      <div className="nact">
        <button type="button" className="xbtn edit" aria-label="Edytuj notatkę" title="Edytuj" onClick={start}>
          <Pencil className="ico" style={{ width: 13, height: 13 }} />
        </button>
        <button type="button" className="xbtn" aria-label="Usuń notatkę" title="Usuń" onClick={() => onRemove(note)}>
          <X className="ico" style={{ width: 13, height: 13 }} />
        </button>
      </div>
    </div>
  );
}

/** Lista notatek rosnąco po godzinie, z edycją i usuwaniem. newestFirst — dla Trybu w pracy. */
export function NotesList({ notes, dateIso, onEdit, onRemove, newestFirst = false, empty }) {
  const list = sortByTime(notes);
  if (newestFirst) list.reverse();
  if (!list.length) return empty ? <div className="muted-empty">{empty}</div> : null;
  return (
    <div className="notes">
      {list.map((note, i) => (
        <NoteRow key={note.id || `${note.created_at}-${i}`} note={note} dateIso={dateIso} onEdit={onEdit} onRemove={onRemove} />
      ))}
    </div>
  );
}
