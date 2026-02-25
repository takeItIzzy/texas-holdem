import { useMemo } from "react";

import { createEmptyRoomState } from "../../shared/src/contracts.ts";
import { formatLobbyHeadline } from "./contracts-consumer.ts";

export function App() {
  const previewSnapshot = useMemo(
    () =>
      createEmptyRoomState({
        roomCode: "123456",
        hostPlayerId: "host-preview",
        hostDisplayName: "房主"
      }),
    []
  );

  return (
    <main>
      <h1>德州扑克本地派对</h1>
      <p>{formatLobbyHeadline(previewSnapshot)}</p>
      <p>工作区基础已就绪，可继续开发创建/加入房间功能。</p>
    </main>
  );
}
