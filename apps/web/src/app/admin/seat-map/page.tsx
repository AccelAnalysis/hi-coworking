"use client";

import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { SeatMapDesigner } from "@/components/seatmap/SeatMapDesigner";

export default function SeatMapDesignerPage() {
  return (
    <AppShell fullWidth>
      <RequireAuth requiredRole="admin">
        <SeatMapDesigner />
      </RequireAuth>
    </AppShell>
  );
}
