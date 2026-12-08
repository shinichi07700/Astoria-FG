import { useState } from "react";
import { Card, DataTable, PageHead, Tag, TextInput } from "../../ui/primitives";
import { useDb } from "../../store/StoreProvider";
import { filterAudit } from "./filter";

export function AuditPage() {
  const db = useDb();
  const [q, setQ] = useState("");
  const rows = filterAudit(db.audit, q);
  return (
    <>
      <PageHead
        title="Audit Log"
        sub="Every create / update / delete / import is logged with the WIB timestamp and the acting user, mirroring columns H and I of the Google Sheet."
        actions={<TextInput placeholder="Filter audit trail..." value={q} onChange={(e) => setQ(e.target.value)} />}
      />
      <Card title="Trail" tight>
        <DataTable
          rows={rows}
          emptyText="No audit entries."
          getKey={(r) => `${r.ts}-${r.user}-${r.detail}`}
          cols={[
            { label: "Waktu (WIB)", cls: "mono", render: (r) => r.ts },
            { label: "User", render: (r) => r.user },
            { label: "Role", render: (r) => <Tag>{r.role || "-"}</Tag> },
            { label: "Action", render: (r) => <Tag>{r.action}</Tag> },
            { label: "Entity", render: (r) => r.entity },
            { label: "Detail", render: (r) => r.detail },
          ]}
        />
      </Card>
    </>
  );
}
