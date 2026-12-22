import { AppShell } from "@/components/Layout";
import GameBoard from "@/components/game/GameBoard";

export default function Bonus() {
  return (
    <AppShell>
      <GameBoard kind="bonus" />
    </AppShell>
  );
}
