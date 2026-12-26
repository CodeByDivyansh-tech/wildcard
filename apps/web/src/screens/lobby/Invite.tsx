import { useRef, useState, type MouseEvent } from "react";
import { Button } from "../../design/Button";
import { Icon } from "../../design/Icon";
import { RoomCodeTiles } from "../../design/primitives";
import { useToast } from "../../design/Toast";
import { inviteLink } from "../../lib/router";
import { useSettings } from "../../lib/settings";
import type { RoomState } from "../../room/types";

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

function inviteText(room: RoomState) {
  return `Join my Wildcard room "${room.name}"! Code ${room.code}\n${inviteLink(room.code)}`;
}

/** The code and the two ways to send it: the first thing a new room needs. */
export function Invite({ room }: { room: RoomState }) {
  const { t } = useSettings();
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const doCopy = async () => {
    const ok = await copyText(inviteText(room));
    setCopied(ok);
    toast(ok ? { text: t("copied"), tone: "success", icon: "check" } : { text: "Couldn't copy. Long-press the code instead.", tone: "warning", icon: "info" });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };

  const share = (e: MouseEvent) => {
    const embedded = window.self !== window.top;
    if (!navigator.share || embedded) return;
    e.preventDefault();
    navigator.share({ title: "Join my Wildcard room", text: inviteText(room) }).catch(() => {});
  };

  return (
    <section aria-label={t("roomCode")} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-card border border-line bg-surface p-3 sm:px-4">
      <div className="flex min-w-0 items-center gap-3">
        <div data-testid="room-code" data-code={room.code}>
          <RoomCodeTiles code={room.code} size="sm" />
        </div>
        {room.hasPassword && (
          <span className="flex items-center gap-1.5 text-sm text-ink-3">
            <Icon name="lock" size={14} className="shrink-0" /> Send the password too
          </span>
        )}
      </div>
      <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
        <Button variant="outline" icon={copied ? "check" : "copy"} onClick={doCopy} className="!px-3">
          {copied ? t("copied") : t("copyInvite")}
        </Button>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(inviteText(room))}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={share}
          className="press font-display inline-flex h-12 items-center justify-center gap-2 rounded-control bg-[#25d366] px-4 text-base font-bold whitespace-nowrap text-[#0b2b17]"
        >
          <Icon name="whatsapp" size={18} />
          {t("shareWhatsApp")}
        </a>
      </div>
    </section>
  );
}
