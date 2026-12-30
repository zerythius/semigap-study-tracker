import { Eye, EyeOff } from "lucide-react";
import { useId, useState } from "react";
import { username, passwordLimits } from "../../domain/cloud";
import { strength } from "./profile";

export function PasswordInput({
  name,
  autoComplete,
  label,
  onChange,
  invalid,
}: {
  name: "password" | "confirm";
  autoComplete: string;
  label: string;
  onChange?: (value: string) => void;
  invalid?: boolean;
}) {
  const [shown, show] = useState(false);
  const id = useId();
  return (
    <div className="secret-field">
      <label htmlFor={id}>{label}</label>
      <div>
        <input
          id={id}
          name={name}
          type={shown ? "text" : "password"}
          autoComplete={autoComplete}
          required
          {...passwordLimits}
          onChange={(e) => onChange?.(e.target.value)}
          aria-invalid={invalid}
        />
        <button
          type="button"
          aria-label={
            (shown ? "Sembunyikan " : "Tampilkan ") + label.toLowerCase()
          }
          onClick={() => show(!shown)}
        >
          {shown ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
        </button>
      </div>
    </div>
  );
}

export function CredentialFields({ mode }: { mode: string }) {
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const signup = mode === "register";
  const reset = mode === "reset";
  const invalid = signup && !!user && !username.safeParse(user).success;
  const mismatch = !!confirm && pass !== confirm;
  const score = strength(pass, user);
  return (
    <>
      {mode !== "rotate" && (
        <label>
          {mode === "delete" ? "Ketik nama pengguna tanpa @" : "Nama pengguna"}
          <input
            name="username"
            required
            minLength={3}
            maxLength={32}
            autoComplete={mode === "delete" ? "off" : "username"}
            autoCapitalize="none"
            spellCheck={false}
            onChange={(e) => setUser(e.target.value)}
            aria-invalid={invalid}
          />
        </label>
      )}
      {signup && (
        <small aria-live="polite" className={invalid ? "invalid" : ""}>
          {!user
            ? "3–32 huruf Latin, angka, atau garis bawah."
            : invalid
              ? "Gunakan 3–32 huruf, angka, atau garis bawah."
              : "Format sesuai. Ketersediaan dicek saat daftar."}
        </small>
      )}
      <PasswordInput
        label={reset ? "Kata sandi baru" : "Kata sandi"}
        name="password"
        autoComplete={signup || reset ? "new-password" : "current-password"}
        onChange={signup || reset ? setPass : undefined}
      />
      {pass ? (
        <div className="strength" data-score={score}>
          <i />
          <i />
          <i />
          <small aria-live="polite">
            {["", "Lemah", "Cukup", "Kuat"][score]}
          </small>
        </div>
      ) : null}
      <small>
        {passwordLimits.minLength}–{passwordLimits.maxLength} karakter.
        {signup ? " Utamakan frasa panjang yang unik." : ""}
      </small>
      {signup && (
        <>
          <PasswordInput
            name="confirm"
            label="Ulangi kata sandi"
            autoComplete="new-password"
            onChange={setConfirm}
            invalid={mismatch}
          />
          {confirm && (
            <small className={mismatch ? "invalid" : ""} role="status">
              {mismatch ? "Kata sandi belum sama." : "Kata sandi sesuai."}
            </small>
          )}
        </>
      )}
    </>
  );
}
