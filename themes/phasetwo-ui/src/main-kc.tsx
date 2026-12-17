import { createRoot } from "react-dom/client";
import { StrictMode } from "react";
import { KcPage } from "./kc.gen";
import { applyAdminStyle } from "./admin/admin-style";

if (!window.kcContext) {
    throw new Error("No Keycloak context");
}

// Console style (Edge, from admin/theme-variants.css), applied before the admin
// or account console renders. The Theme lab switcher only loads when it has
// been turned on with ?p2-theme-lab=1; see admin/admin-style.ts.
if (
    window.kcContext.themeType === "admin" ||
    window.kcContext.themeType === "account"
) {
    applyAdminStyle();
}

createRoot(document.getElementById("root")!).render(
    <StrictMode>
        <KcPage kcContext={window.kcContext} />
    </StrictMode>
);
