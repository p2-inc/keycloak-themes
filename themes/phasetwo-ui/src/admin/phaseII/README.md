# Phase Two Customizations

## Running App

From the theme directory, start Keycloak with the correct Phase Two image automatically:

```bash
pnpm start-keycloak
```

Docker must be installed and running.

## Customizations

Phase Two has added additional functionality to the Admin UI. Those additions live in this `phaseII` folder and are integrated into the owned files listed below. Keycloakify handles keeping the base admin UI up to date — no tag syncing or branching from upstream KC is required.

### Updating Phase II Customizations

When a new Keycloak version is released, the Phase II customizations need to be reapplied to the new version. The steps below outline how to do that.

- Copy the `phaseII` folder into the new fork made from the newest KC tag release. This should go into the `js/apps/admin-ui/src`.
- Copy `start-server-custom.js` and replace contents of `start-server.js`
- Building
  - Make sure to merge all changes in the `admin-ui/pom.xml` file so that the correct name and resources are built.

  ```
  <groupId>io.phasetwo</groupId>
    <artifactId>phasetwo-admin-ui</artifactId>
    <version>26.1.2</version>

    <properties>
        <admin-ui.theme.name>phasetwo.v2</admin-ui.theme.name>
    </properties>
  ```

- Install
  - `react-colorful`
- `PageNav.tsx`
  - Extensions nav group imported from the `phaseII/navigation` folder
  - Export Left Nav for use in the `extensions` file.
  - Add the `<Extensions />` component to the Nav
- `src/context/access/Access.tsx`
  - Import `ExtendedAccessType` from `phaseII/access/access.tsx`
  - Adjust the functions to use that type, from `AccessType` to `ExtendedAccessType`
  - Cast the access var to `ExtendedAccessType`: `const access = whoAmI.realm_access[realm] as ExtendedAccessType[] ?? [];`
- Include the routes for the Phase II orgs and styles in `admin-ui/src/routes`
- Translations
  - In `admin-ui/maven-resources/theme/keycloak.v2/` change the directory name to `phasetwo.v2`
    - For local dev `admin-ui/maven-resources-community/theme/keycloak.v2/` change the directory name to `phasetwo.v2` (this will have to be reverted before doing a build)
  - In `admin-ui/maven-resources/META-INF/keycloak-themes.json` rename `keycloak.v2` to `phasetwo.v2`
  - At the bottom of `admin-ui/maven-resources/theme/phasetwo.v2/admin/messages/messages_en.properties` append the section called "phasetwo additions". This must be **added** to the current Keycloak version, as they change a lot of things every release.
  - Update the `vite.config.ts` to point ot the right theme: `phasetwo.v2` instead of `keycloak.v2`: important for local dev, doesn't affect the build.
- In `vite.config.ts` update `outDir` to be `phasetwo.v2` instead of `keycloak.v2`
- Orgs
  - This folder contains all the Orgs UI. It exists mostly independent of other code, but does import components from the `ui-shared` and the `src/components` folder.
  - Check all references and imports for changes in location. The KC maintainers have a tendency to move these around a lot. Confirm the imports have also not changed functionality.
- User
  - This folder contains a new tab for the User details view.
  - In `admin-ui/src/user/routes/User.tsx` > UserTab add `user-orgs`
  - In `admin-ui/src/user/EditUser.tsx` import `UserOrgs`, add the `userOrgsTab` and add the `<Tab><UsersOrgs />...`
- User lookup (`phaseII/user/user-lookup.ts`, `phaseII/user/UserLookup.tsx`)
  - Every user search sends exact, indexed requests only. Keycloak's default `search` param runs a prefix LIKE that scans the whole user table, which is unusable on realms with millions of users.
  - `admin/components/users/UserDataTable.tsx` and `UserDataTableToolbarItems.tsx` use `UserLookup` and `UserLookupChips` in place of the Default/Attribute search modes; the loader builds its params with `buildUserLookupParams`.
  - `admin/groups/MembersModal.tsx` uses `UserLookup` in single-lookup mode and lists nothing until a user is looked up.
  - `admin/components/users/UserSelect.tsx` fetches with `buildUserPickerSearches` instead of `username: search`.
- Custom Styles
  - This folder contains all the Custom Styles UI. It exists mostly independent of other code, but does import components from the `ui-shared` and the `src/components` folder.
- Realm Settings Attributes Tab `RealmSettingsTabs.tsx`
  - A tab to allow setting and configuring the realm settings.
  - Needs to be imported and added as a tab in `../realm-settings/RealmSettingsTabs.tsx`
  - Add `attributes` as a tab option to the type def in `../realm-settings/routes/RealmSettings.tsx`
- Quick find (`phaseII/quick-find`)
  - ⌘K / Ctrl K or `/` opens a search over pages, settings tabs and the realm's clients, client scopes, roles, groups, identity providers, flows, user federation and organizations. Users are not searched; the Users page is offered instead. Rows link to docs (⇧↵), and an "Ask your agent" row copies a Keycloak Skills / Phase Two MCP prompt.
  - `PageHeader.tsx` mounts `<QuickFind />` as the first masthead toolbar item.
  - Pages and settings are a static list in `static-index.ts` (with search keywords); add new nav items or tabs there, with their message key in `LABEL_KEYS`. Fields inside tabs (realm settings, Authentication > Policies, Styles) are in `fields.ts`; picking one opens the tab and highlights the field by its rendered label, so when Keycloak adds or renames a field, update that list. Phase Two extensions and docs pages are in `docs.ts`. Labels use Keycloak's own message keys where one exists; quick find's own strings are the `quickFind*` keys in `i18n/messages_*_override.properties`.
  - Realm data is preloaded in the background once the console is idle after a realm loads (`realm-index.ts`), up to 500 rows per collection; larger collections are also searched on the server. Requests use the admin's own token and are only made for collections whose nav page the admin can see; the cache is keyed by admin, realm and that access set.
- Hosted-only admin guards (`phaseII/hosted-guards.ts`, `hosted-guards-context.ts`)
  - The Frontend URL guard and the Phase Two console user guard below only run when the `PHASETWO_HOSTED_ADMIN_GUARDS` theme property is `true`. It is declared in `environmentVariables` in `vite.config.ts` with default `false`, so Keycloak reads it from the server environment variable of the same name, and self-hosted users of the image get the stock console. Phase Two's hosted clusters set it in helm-keycloak.
  - Call sites use `isGuardedConsoleUser` (flag and email) and `hostedAdminGuardsEnabled`, never `isPhaseTwoManagedUser` alone.
- Frontend URL guard (`phaseII/realm-settings/frontend-url.ts`, `FrontendUrlWarning.tsx`, `useFrontendUrlSaveGuard.ts`)
  - Realm settings > General explains under the Frontend URL field that it must use a hostname that routes to this Keycloak, and shows a danger alert when the entered host differs from the host the console is served from. Saving a changed value on another host asks for confirmation; it is never blocked, since custom domains can't be checked from the browser.
  - `realm-settings/GeneralTab.tsx` renders `<FrontendUrlWarning />` after the Frontend URL field and wraps its submit handler with `useFrontendUrlSaveGuard`.
- Phase Two console user (`phaseII/user/managed-user.ts`, `ManagedUser.tsx`)
  - The user with email `admin@do.not.edit` is the one the Phase Two dashboard signs in as to open this console. It is matched by email, not username.
  - `components/users/UserDataTable.tsx` shows a "Managed by Phase Two" label and disables its row (no select or delete).
  - `user/EditUser.tsx` shows the label and a banner, disables the enabled switch, drops write access from `user.access` (delete, groups, role mapping), and marks every attribute in the user profile metadata `readOnly`, which is what the server sends to an admin who can't edit the user, so the profile fields render disabled. It provides `ManagedReadOnlyContext`, re-provides the access context without `manage-users` (`ManagedUserAccess`) around the details, credentials, groups and identity provider links tabs, wraps the details, attributes and credentials tabs in `ReadOnlyFieldset`, and wraps role mapping (rendered with `isManager={false}`) and groups in `ReadOnlyList`.
  - `ReadOnlyFieldset` is a disabled `<fieldset>`; `managed-user.css` gives PatternFly's input and typeahead wrappers inside it their disabled look and hides clear and chip-remove buttons. `ReadOnlyList` hides the row selection column and the empty state's add buttons, and leaves search, filters and paging usable.
  - `components/form/FormAccess.tsx` renders disabled when `ManagedReadOnlyContext` is true.
- Help URLs
  - In the `/js/apps/admin-ui/src/help-urls.ts` file import `PhaseTwoHelpUrls` and spread it into the object
- In the `/js/apps/admin-ui/src/identity-providers/IdentityProviderSection.tsx` file, update the `OrganizationLink` function to use the function to create a Phase Two Org link.
- In the `js/apps/admin-ui/src/realm-settings/GeneralTab.tsx` file, update the `ClipboardCopy` element to include the `isReadOnly` prop to prevent editing the realm name.

#### phaseII folder contents

- **orgs** — Organizations UI, mostly independent; imports from `ui-shared` and `src/components`
- **custom-styles** — Custom Styles UI, mostly independent; imports from `ui-shared` and `src/components`
- **navigation** — Extensions nav group component
- **access** — `ExtendedAccessType` extending KC's `AccessType` with org permissions
- **user** — `UserOrgs` tab component for the user details view, and the exact-match user lookup (`user-lookup.ts`, `UserLookup.tsx`)
- **realm-settings** — Realm attributes tab component
- **quick-find** — ⌘K quick find dialog, its static index, realm-data loader and ranking

## Building

Follow the build instructions in the root README.
