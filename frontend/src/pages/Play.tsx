import { AppShell } from "@/components/Layout";
import GameBoard from "@/components/game/GameBoard";

export default function Play() {
  return (
    <AppShell>
      <GameBoard kind="main" />
    </AppShell>
  );
}
