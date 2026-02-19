import { useMemo } from "react";

import { createEmptyRoomState } from "../../shared/src/contracts.ts";
import { formatLobbyHeadline } from "./contracts-consumer.ts";

export function App() {
  const previewSnapshot = useMemo(
    () =>
      createEmptyRoomState({
        roomCode: "123456",
        hostPlayerId: "host-preview",
        hostDisplayName: "Host"
      }),
    []
  );

  return (
    <main>
      <h1>Texas Holdem Party Local</h1>
      <p>{formatLobbyHeadline(previewSnapshot)}</p>
      <p>Workspace foundation ready for room create/join features.</p>
    </main>
  );
}
