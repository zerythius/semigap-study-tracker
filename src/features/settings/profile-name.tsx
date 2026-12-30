import { useState } from "react";
import type { Ready } from "../../providers/study-provider";
import { avatarColor } from "@/domain/study";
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
  const color = state.data.settings.avatarColor ?? "Hijau";
  return (
    <div className="profile-name">
      <span className="initials" data-color={color} aria-hidden>
        {initials(name)}
      </span>
      {editing ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            try {
              await state.commit({
                kind: "settings",
                action: "name",
                name: String(fields.get("nickname")),
                color: String(fields.get("avatar")),
                expected: state.data,
              });
              edit(false);
            } catch (err) {
              warn(
                err instanceof SettingsError
                  ? err.message
                  : "Profil belum tersimpan. Coba lagi.",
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
          <fieldset className="avatar-palette">
            <legend>Warna avatar</legend>
            {avatarColor.options.map((option) => (
              <label key={option} title={option}>
                <input
                  type="radio"
                  name="avatar"
                  value={option}
                  defaultChecked={color === option}
                  aria-label={option}
                />
                <span className="initials" data-color={option} aria-hidden>
                  {initials(name)}
                </span>
              </label>
            ))}
          </fieldset>
          {error && <p role="alert">{error}</p>}
          <div className="backup-buttons">
            <button type="button" onClick={() => edit(false)}>
              Batal
            </button>
            <button>Simpan profil</button>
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
            Ubah profil
          </button>
        </>
      )}
    </div>
  );
}
