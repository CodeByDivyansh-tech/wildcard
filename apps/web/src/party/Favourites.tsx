import { useState } from "react";
import { Button, IconButton } from "../design/Button";
import { Icon } from "../design/Icon";
import { Input } from "../design/primitives";
import { gameById } from "../data/games";
import { useSettings } from "../lib/settings";
import { deleteFavourite, duplicateFavourite, loadFavourites, renameFavourite, saveFavourite, storageWorks, type BuilderDraft, type SavedParty } from "./favourites";

/**
 * Saved parties: save, rename, edit, duplicate, delete, start. Stored in this
 * browser only (localStorage), and labelled that way.
 */
export function FavouritesPanel({
  draft,
  onLoad,
  onStart,
  startLabel,
}: {
  draft: BuilderDraft;
  onLoad: (p: SavedParty) => void;
  onStart?: (p: SavedParty) => void;
  startLabel?: string;
}) {
  const { t } = useSettings();
  const [list, setList] = useState<SavedParty[]>(() => loadFavourites());
  const [renaming, setRenaming] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [flash, setFlash] = useState<string | null>(null);
  const works = storageWorks();
  const editing = draft.editing ? list.find((x) => x.id === draft.editing) : undefined;

  const save = () => {
    const next = saveFavourite({
      id: editing?.id,
      title: draft.title || `Party of ${draft.players}`,
      queue: draft.queue,
      targetMinutes: draft.targetMinutes,
      players: draft.players,
      mood: draft.mood,
    });
    setList(next);
    setFlash(editing ? "Changes saved" : "Saved on this device");
    setTimeout(() => setFlash(null), 2200);
  };

  return (
    <section aria-labelledby="fav-h" className="rounded-card border border-line bg-surface p-4" data-testid="favourites">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 id="fav-h" className="font-display text-lg font-extrabold">
          {t("favourites")}
        </h2>
        <Button variant="outline" size="sm" icon="plus" onClick={save} disabled={!works || draft.queue.length === 0} data-testid="save-favourite">
          {editing ? "Save changes" : t("saveFavourite")}
        </Button>
      </div>
      <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-ink-3">
        <Icon name="lock" size={13} />
        {works ? t("favouritesNote") : "This browser isn't letting us save anything, so favourites are off here."}
      </p>
      {flash && (
        <p role="status" className="mb-2 text-sm font-semibold text-success">
          {flash}
        </p>
      )}
      {list.length === 0 ? (
        <p className="text-sm text-ink-3">No saved parties yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {list.map((p) => (
            <li key={p.id} className="rounded-control border border-line bg-bg p-2.5" data-fav={p.title}>
              {renaming === p.id ? (
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setList(renameFavourite(p.id, name));
                    setRenaming(null);
                  }}
                >
                  <Input value={name} autoFocus maxLength={40} onChange={(e) => setName(e.target.value)} aria-label="New name" className="!h-10" />
                  <Button type="submit" variant="primary" size="sm">
                    Save
                  </Button>
                </form>
              ) : (
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-bold">{p.title}</div>
                    <div className="truncate text-xs text-ink-3">
                      {p.queue.map((g) => gameById(g).name).join(" · ")} · {p.players} players
                    </div>
                  </div>
                  {onStart && (
                    <Button variant="primary" size="sm" icon="play" onClick={() => onStart(p)} aria-label={`${startLabel ?? "Start"} ${p.title}`}>
                      <span className="hidden sm:inline">{startLabel ?? "Start"}</span>
                    </Button>
                  )}
                </div>
              )}
              <div className="mt-1.5 flex flex-wrap gap-0.5">
                <SmallAction icon="chevronRight" label={t("edit")} onClick={() => onLoad(p)} />
                <SmallAction
                  icon="message"
                  label={t("rename")}
                  onClick={() => {
                    setRenaming(p.id);
                    setName(p.title);
                  }}
                />
                <SmallAction icon="copy" label={t("duplicate")} onClick={() => setList(duplicateFavourite(p.id))} />
                <SmallAction icon="x" label={t("delete")} onClick={() => setList(deleteFavourite(p.id))} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SmallAction({ icon, label, onClick }: { icon: Parameters<typeof IconButton>[0]["icon"]; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="inline-flex h-9 items-center gap-1 rounded-full px-2.5 text-xs font-bold text-ink-2 hover:bg-surface-2 hover:text-ink">
      <Icon name={icon} size={14} />
      {label}
    </button>
  );
}
