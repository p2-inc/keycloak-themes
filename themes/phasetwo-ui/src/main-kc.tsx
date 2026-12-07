import { createRoot } from "react-dom/client";
import { StrictMode } from "react";
import { KcPage } from "./kc.gen";

if (!window.kcContext) {
    throw new Error("No Keycloak context");
}

// Admin console style switcher used to evaluate the style variants in
// admin/theme-variants.css. Lives outside the admin-ui React tree.
if (window.kcContext.themeType === "admin") {
    import("./admin/theme-lab");
}

createRoot(document.getElementById("root")!).render(
    <StrictMode>
        <KcPage kcContext={window.kcContext} />
    </StrictMode>
);
