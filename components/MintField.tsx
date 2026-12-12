"use client";
// A Solana mint address field with inline, specific validation (landing-page-design B9/B10): required,
// and base58 of the right length. Checked on blur and on submit; the error sits under the field.
import { useEffect, useRef, useState } from "react";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const problem = (v: string) =>
  !v.trim() ? "Paste the token's mint address first." : !BASE58.test(v.trim()) ? "That isn't a Solana token address. It should be 32 to 44 letters and numbers, with no 0, O, I or l." : null;

export function MintField({ id = "mint", defaultValue = "", placeholder, required = true }: { id?: string; defaultValue?: string; placeholder?: string; required?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const onSubmit = (e: SubmitEvent) => {
      const p = problem(ref.current?.value ?? "");
      if (p && (required || (ref.current?.value ?? "").trim())) { e.preventDefault(); e.stopImmediatePropagation(); setTouched(true); setError(p); ref.current?.focus(); }
    };
    form.addEventListener("submit", onSubmit, { capture: true });
    return () => form.removeEventListener("submit", onSubmit, { capture: true });
  }, [required]);
  return (
    <>
      <input ref={ref} id={id} name="mint" type="text" defaultValue={defaultValue} placeholder={placeholder} autoComplete="off" spellCheck={false}
        aria-invalid={!!error || undefined} aria-describedby={error ? `${id}-error` : undefined}
        onBlur={(e) => { if (e.target.value.trim()) { setTouched(true); setError(problem(e.target.value)); } }}
        onChange={(e) => { if (touched) setError(problem(e.target.value)); }} />
      {error && <p className="field-error" id={`${id}-error`} role="alert">{error}</p>}
    </>
  );
}
