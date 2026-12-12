import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import DopamineLanding from "./components/DopamineLanding";
import DopamineIntro from "./components/DopamineIntro";
import { LangProvider } from "./i18n";
import Admin from "./components/admin/Admin";

const isAdmin = window.location.pathname.replace(/\/+$/, "") === "/admin";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isAdmin ? (
      <Admin />
    ) : (
      <LangProvider>
        <DopamineIntro />
        <DopamineLanding />
      </LangProvider>
    )}
  </StrictMode>,
);
