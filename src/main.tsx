import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import DopamineLanding from "./components/DopamineLanding";
import DopamineIntro from "./components/DopamineIntro";
import { LangProvider } from "./i18n";
import { trackLinkGoals } from "./lib/metrika";
/**
 * The owner's page exists only in `npm run dev` / `npm run admin` on the owner's computer.
 * In a production build import.meta.env.DEV is false, so the import below is dropped and
 * the live site has no /admin page or admin code at all.
 */
const Admin = import.meta.env.DEV ? lazy(() => import("./components/admin/Admin")) : null;
const isAdmin = !!Admin && window.location.pathname.replace(/\/+$/, "") === "/admin";

if (!isAdmin) trackLinkGoals();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isAdmin && Admin ? (
      <Suspense fallback={null}>
        <Admin />
      </Suspense>
    ) : (
      <LangProvider>
        <DopamineIntro />
        <DopamineLanding />
      </LangProvider>
    )}
  </StrictMode>,
);
