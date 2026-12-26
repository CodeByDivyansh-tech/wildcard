import { useEffect, useState, type ReactNode } from "react";
import { Button } from "../design/Button";
import { Spinner } from "../design/primitives";
import { navigate } from "../lib/router";
import { useSettings } from "../lib/settings";
import { loadProfile, useRoom, useRoomClient } from "../room/RoomProvider";
import type { JoinFailure, RoomState } from "../room/types";
import { goCreate } from "./Landing";
import { FlowHeader, StateScreen } from "./layout";

/**
 * Every room screen goes through this gate. After a refresh, or when someone
 * opens /room/CODE directly, it gets you back into the room (your seat is
 * kept for 45 seconds, and your guest id finds it after that too). It also
 * handles closed rooms, being removed, and losing the connection for good.
 */
export function RoomGate({ code, children }: { code: string; children: (room: RoomState) => ReactNode }) {
  const room = useRoom();
  const client = useRoomClient();
  const { t } = useSettings();
  const seated = !!room && room.code === code;
  const [failed, setFailed] = useState<JoinFailure | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (seated) return;
    let cancelled = false;
    setFailed(null);
    client.resume(code, loadProfile()).then((res) => {
      if (cancelled || res.ok) return;
      if (res.reason === "need_profile") navigate(`/guest?next=/join/${code}`, { replace: true });
      else if (res.reason === "wrong_password") navigate(`/join/${code}`, { replace: true });
      else setFailed(res.reason);
    });
    return () => {
      cancelled = true;
    };
  }, [seated, code, client, tries]);

  const startOwn = (
    <Button
      variant="primary"
      icon="plus"
      onClick={() => {
        client.leave();
        goCreate();
      }}
    >
      {t("startOwn")}
    </Button>
  );

  if (room?.closed === "kicked" || failed === "removed")
    return (
      <Page>
        <StateScreen icon="logout" title="You were removed from this room" body="The host removed you. You can start your own room any time." actions={startOwn} />
      </Page>
    );
  if (room?.closed === "closed")
    return (
      <Page>
        <StateScreen icon="logout" title="The host closed this room" body="Everyone was sent out and the code was retired. Start your own room to keep playing." actions={startOwn} />
      </Page>
    );
  if (room?.closed === "elsewhere")
    return (
      <Page>
        <StateScreen
          icon="users"
          title="This room is open in another tab"
          body="You can only be in a room once. Your seat moved to the newest tab or device; close this one, or use it to start your own room."
          actions={startOwn}
        />
      </Page>
    );
  if (room?.closed === "expired" || failed === "expired" || failed === "not_found")
    return (
      <Page>
        <StateScreen icon="clock" title={t("roomExpiredTitle")} body={t("roomExpiredBody")} actions={startOwn} />
      </Page>
    );
  if (failed)
    return (
      <Page>
        <StateScreen
          icon={failed === "full" ? "users" : "wifiOff"}
          tone="warning"
          title={failed === "full" ? t("roomFullTitle") : "Can't reach the room"}
          body={failed === "full" ? "Every seat is taken. Ask the host to free one (or make the room bigger next time), then try again." : "Check your connection, then try again."}
          actions={
            <>
              <Button variant="primary" icon="refresh" onClick={() => setTries((x) => x + 1)}>
                Try again
              </Button>
              {startOwn}
            </>
          }
        />
      </Page>
    );
  if (seated && room!.connection === "offline")
    return (
      <Page>
        <StateScreen
          icon="wifiOff"
          tone="danger"
          title="Connection lost"
          body="We couldn't reconnect in time. If the room is still open, you'll get your seat back."
          actions={
            <>
              <Button
                variant="primary"
                icon="refresh"
                onClick={() => {
                  client.leave();
                  setTries((x) => x + 1);
                }}
              >
                Rejoin room {code}
              </Button>
              <Button variant="outline" onClick={() => leaveRoom(client)}>
                Home
              </Button>
            </>
          }
        />
      </Page>
    );
  if (!seated)
    return (
      <Page>
        <div className="flex flex-col items-center gap-4 py-24 text-center" role="status">
          <Spinner size={30} />
          <p className="font-display text-lg font-bold">Getting you back into room {code}…</p>
        </div>
      </Page>
    );
  return <>{children(room!)}</>;
}

function Page({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <FlowHeader />
      {children}
    </div>
  );
}

export function leaveRoom(client: ReturnType<typeof useRoomClient>) {
  client.leave();
  navigate("/", { replace: true });
}
