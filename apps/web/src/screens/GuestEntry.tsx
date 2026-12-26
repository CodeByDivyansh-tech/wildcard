import { useId, useState } from "react";
import { Avatar, AvatarPicker, type Face } from "../design/Avatar";
import { Button } from "../design/Button";
import { Icon } from "../design/Icon";
import { Field, Input } from "../design/primitives";
import { navigate } from "../lib/router";
import { useSettings } from "../lib/settings";
import { DEFAULT_FACE, useProfile } from "../room/RoomProvider";
import { FlowHeader } from "./layout";

export const cleanName = (s: string) => s.replace(/\s+/g, " ").trim();

export function GuestEntry({ next }: { next: string }) {
  const { t } = useSettings();
  const [profile, save] = useProfile();
  const [name, setName] = useState(profile?.name ?? "");
  const [face, setFace] = useState<Face>(profile?.face ?? DEFAULT_FACE);
  const [touched, setTouched] = useState(false);
  const id = useId();
  const clean = cleanName(name);
  const error = clean.length < 2 ? t("nameTooShort") : null;
  const joinCode = next.match(/^\/join\/([A-Z0-9]+)/i)?.[1];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (error) return;
    save({ name: clean, face });
    navigate(next.startsWith("/join/") ? `${next}?auto=1` : next, { replace: true });
  };

  return (
    <div className="min-h-dvh">
      <FlowHeader />
      <main className="mx-auto flex max-w-xl flex-col gap-6 px-5 pt-2 pb-10">
        {joinCode && (
          <span className="inline-flex w-fit items-center gap-2 rounded-full bg-accent px-3 py-1.5 text-sm font-bold text-accent-ink">
            <Icon name="link" size={16} /> {t("joiningRoom", { code: joinCode.toUpperCase() })}
          </span>
        )}
        <div className="flex items-center gap-4">
          <Avatar face={face} color={1} size={72} />
          <div className="min-w-0">
            <h1 className="text-2xl leading-tight font-extrabold">Who's playing?</h1>
            <p className="truncate text-ink-2">{clean || "Your name shows here"}</p>
          </div>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
          <Field label={t("yourName")} help={t("nameHelp")} error={touched ? error : null} htmlFor={id}>
            <Input
              id={id}
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 16))}
              onBlur={() => setTouched(name.trim().length > 0)}
              placeholder={t("namePlaceholder")}
              autoFocus
              autoComplete="nickname"
              enterKeyHint="go"
              maxLength={16}
              invalid={touched && !!error}
              aria-describedby={`${id}-msg`}
            />
          </Field>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold">{t("pickAvatar")}</span>
            <AvatarPicker value={face} color={1} onChange={setFace} />
            <p className="text-sm text-ink-3">Your colour is set by your seat in the room, so everyone's token looks different on the board.</p>
          </div>
          <Button type="submit" variant="primary" size="lg" full iconRight="chevronRight">
            {t("continue")}
          </Button>
          <p className="flex items-center justify-center gap-1.5 text-sm text-ink-3">
            <Icon name="lock" size={15} /> {t("noAccount")}
          </p>
        </form>
      </main>
    </div>
  );
}
