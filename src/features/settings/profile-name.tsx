import { useState } from "react";
import type { Ready } from "../../providers/study-provider";
import { initials } from "./profile";
import { SettingsError } from "./model";

export function ProfileName({
  state,
  username,
}: {
  state: Ready;
  username: string;
}) {
  const [editing, edit] = useState(false);
  const [error, warn] = useState("");
  const name = state.data.settings.displayName ?? username;
  return (
    <div className="profile-name">
      <span className="initials" aria-hidden>
        {initials(name)}
      </span>
      {editing ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const value = String(new FormData(e.currentTarget).get("nickname"));
            try {
              await state.commit({
                kind: "settings",
                action: "name",
                name: value,
                expected: state.data,
              });
              edit(false);
            } catch (err) {
              warn(
                err instanceof SettingsError
                  ? err.message
                  : "Nama belum tersimpan. Coba lagi.",
              );
            }
          }}
        >
          <label>
            Nama panggilan
            <input
              name="nickname"
              defaultValue={name}
              maxLength={40}
              required
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="backup-buttons">
            <button type="button" onClick={() => edit(false)}>
              Batal
            </button>
            <button>Simpan nama</button>
          </div>
        </form>
      ) : (
        <>
          <strong>{name}</strong>
          <button
            className="plain"
            onClick={() => {
              warn("");
              edit(true);
            }}
          >
            Ubah nama
          </button>
        </>
      )}
    </div>
  );
}
