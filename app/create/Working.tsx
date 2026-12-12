"use client";
// A submit button that shows a working state while the server reads the sentence or creates the lock.
// It listens for its own form's submit, so it works for plain GET forms and server-action forms alike.
// The button is never set `disabled` (that could drop it from the submitted form); a second submit is blocked instead.
import { useEffect, useRef, useState } from "react";

export function WorkingButton({ label, working, skeleton = false }: { label: string; working: string; skeleton?: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const onSubmit = (e: SubmitEvent) => {
      if (busyRef.current) { e.preventDefault(); return; }
      busyRef.current = true;
      setBusy(true);
    };
    const onShow = () => { busyRef.current = false; setBusy(false); }; // back from the browser cache
    form.addEventListener("submit", onSubmit);
    window.addEventListener("pageshow", onShow);
    return () => { form.removeEventListener("submit", onSubmit); window.removeEventListener("pageshow", onShow); };
  }, []);
  return (
    <>
    <div className="submit-row">
      <button ref={ref} className="button" type="submit" aria-disabled={busy || undefined}>{label}</button>
      <span className="working" role="status" aria-live="polite">
        {busy && <><span className="dots" aria-hidden="true"><i /><i /><i /></span>{working}</>}
      </span>
    </div>
    {busy && skeleton && (
      // Loading state shaped like the read-back that is coming (B9), instead of a spinner.
      <div className="skeleton" aria-hidden="true">
        <div className="sk-panel"><i className="sk-line h" /><i className="sk-line" /><i className="sk-line" /><i className="sk-line s" /><i className="sk-line" /><i className="sk-line s" /></div>
        <div className="sk-panel"><i className="sk-line h" /><i className="sk-line" /><i className="sk-line s" /><i className="sk-line" /></div>
      </div>
    )}
    </>
  );
}
