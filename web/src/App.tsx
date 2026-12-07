import { useState } from "react";
import { AppShell } from "./ui/shell/AppShell";
import type { NavId } from "./ui/shell/nav";

export default function App() {
  const [page, setPage] = useState<NavId>("dashboard");
  return (
    <AppShell role="Admin" current={page} onNavigate={setPage}>
      <h1>Astoria MES</h1>
      <p>Manufacturing execution suite</p>
    </AppShell>
  );
}
