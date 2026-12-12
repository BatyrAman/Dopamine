/** Entry of the separate owner's site (vite.admin.config.ts → dist-admin/). The shop's build never includes it. */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import Admin from "./components/admin/Admin";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Admin />
  </StrictMode>,
);
