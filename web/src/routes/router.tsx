import {
  createRootRoute, createRoute, createRouter, Navigate, Outlet,
  useNavigate, useRouterState,
} from "@tanstack/react-router";
import type { ReactElement } from "react";
import { SessionProvider, useSession, useSessionOps } from "../features/auth/SessionProvider";
import { LoginPage } from "../features/auth/LoginPage";
import { ForcePasswordPage } from "../features/auth/ForcePasswordPage";
import { AppShell } from "../ui/shell/AppShell";
import { NAV, type NavId } from "../ui/shell/nav";
import { canOpenRoute, routerBasepath } from "../lib/auth";
import { CloudStoreProvider } from "../store/StoreProvider";
import { FeedbackProvider } from "../ui/primitives";
import { DashboardPage } from "../features/dashboard/DashboardPage";
import { BomPage } from "../features/bom/BomPage";
import { FgPage } from "../features/fg/FgPage";
import { CustomersPage, SalesPage, BrandsPage, SuppliersPage, FormulatorsPage } from "../features/parties/PartyPages";
import { MaterialsPage } from "../features/materials/MaterialsPage";
import { FormulasPage } from "../features/formulas/FormulasPage";
import { PackagingsPage } from "../features/packagings/PackagingsPage";
import { SalesOrderPage } from "../features/so/SalesOrderPage";
import { CustomerPoPage } from "../features/so/CustomerPoPage";
import { NettingPage } from "../features/ppic/NettingPage";
import { SimulationPage } from "../features/sim/SimulationPage";
import { RequestsPage } from "../features/sim/RequestsPage";
import { PurchasingPage } from "../features/purchasing/PurchasingPage";
import { WarehousePage } from "../features/warehouse/WarehousePage";
import { ProductionPage } from "../features/production/ProductionPage";
import { QaPage } from "../features/qa/QaPage";
import { LogisticsPage } from "../features/logistics/LogisticsPage";
import { AuditPage } from "../features/audit/AuditPage";
import { SettingsPage } from "../features/settings/SettingsPage";
import { UsersPage } from "../features/users/UsersPage";
import { RecodePage } from "../features/recode/RecodePage";

function useCurrentPage(): NavId {
  const base = routerBasepath(import.meta.env.BASE_URL);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const path = pathname.startsWith(base) ? pathname.slice(base.length) : pathname;
  return (path.replace(/^\//, "") || "dashboard") as NavId;
}

function Root() {
  return (
    <SessionProvider>
      <FeedbackProvider>
        <Outlet />
      </FeedbackProvider>
    </SessionProvider>
  );
}

function ShellRoute() {
  const session = useSession();
  const ops = useSessionOps();
  const navigate = useNavigate();
  const current = useCurrentPage();
  if (session.state === "loading") return <p>Loading…</p>;
  if (session.state === "signedOut") {
    return <LoginPage onSignedIn={() => navigate({ to: "/dashboard" })} />;
  }
  if (session.pwTemp || ops.recovery) return <ForcePasswordPage />;
  return (
    <CloudStoreProvider user={{ name: session.user.email, email: session.user.email, role: session.role }}>
      <AppShell
        role={session.role}
        perms={session.perms}
        current={current}
        onNavigate={(id) => navigate({ to: `/${id}` })}
      >
        <Outlet />
      </AppShell>
    </CloudStoreProvider>
  );
}

const PAGES: Partial<Record<NavId, () => ReactElement | null>> = {
  dashboard: DashboardPage,
  fg: FgPage,
  materials: MaterialsPage,
  customers: CustomersPage,
  sales: SalesPage,
  brands: BrandsPage,
  suppliers: SuppliersPage,
  formulas: FormulasPage,
  formulators: FormulatorsPage,
  packagings: PackagingsPage,
  bom: BomPage,
  "customer-po": CustomerPoPage,
  so: SalesOrderPage,
  ppic: NettingPage,
  purchasing: PurchasingPage,
  warehouse: WarehousePage,
  production: ProductionPage,
  qa: QaPage,
  logistics: LogisticsPage,
  sim: SimulationPage,
  requests: RequestsPage,
  recode: RecodePage,
  audit: AuditPage,
  users: UsersPage,
  settings: SettingsPage,
};

function Page() {
  const session = useSession();
  const navigate = useNavigate();
  const current = useCurrentPage();
  const item = NAV.find((n) => n.id === current);
  if (session.state === "signedIn" && !canOpenRoute(current, session.role, session.perms)) {
    return (
      <div role="alert" className="card" style={{ maxWidth: 520, margin: "32px auto", padding: 24 }}>
        <h2 style={{ marginTop: 0 }}>Access restricted</h2>
        <p className="muted">
          Your account ({session.role}) does not have permission to view <b>{item?.label ?? current}</b>.
          Ask an Admin to enable it in Master User &amp; Access.
        </p>
        <button type="button" className="btn btn-primary" onClick={() => navigate({ to: "/dashboard" })}>
          Back to Dashboard
        </button>
      </div>
    );
  }
  const Comp = PAGES[current];
  if (Comp) return <Comp />;
  return (
    <>
      <h1>{item?.label ?? "Dashboard"}</h1>
      <p>Module port pending — see the next implementation plan.</p>
    </>
  );
}

const rootRoute = createRootRoute({ component: Root });
const shellRoute = createRoute({ getParentRoute: () => rootRoute, id: "shell", component: ShellRoute });
const indexRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/",
  component: () => <Navigate to="/dashboard" />,
});
const pageRoutes = NAV.map((n) =>
  createRoute({ getParentRoute: () => shellRoute, path: `/${n.id}`, component: Page }),
);
const router = createRouter({
  routeTree: rootRoute.addChildren([shellRoute.addChildren([indexRoute, ...pageRoutes])]),
  basepath: routerBasepath(import.meta.env.BASE_URL),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

export { router };
