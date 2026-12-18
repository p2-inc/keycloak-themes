package io.phasetwo.keycloak.themes.theme;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.instanceOf;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.keycloak.Config;
import org.keycloak.models.KeycloakContext;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.KeycloakSessionFactory;
import org.keycloak.models.RealmModel;
import org.keycloak.theme.Theme;
import org.keycloak.theme.ThemeProvider;

/**
 * Theme jars dropped into the watched folder become themes: jars at its root for every realm, and
 * jars in a subfolder named after a realm for that realm only, as {@code <realm>--<theme>}.
 */
class JarFolderThemeProviderTest {

  private static final String REALM = "realm-a";

  @TempDir Path dir;

  private JarFolderThemeProviderFactory factory;

  @BeforeEach
  void setUp() {
    clearThemes();
  }

  @AfterEach
  void tearDown() {
    if (factory != null) factory.close();
    clearThemes();
  }

  private static void clearThemes() {
    JarFolderThemeProviderFactory.globalThemes.clear();
    JarFolderThemeProviderFactory.realmThemes.clear();
    JarFolderThemeProviderFactory.jars.clear();
  }

  /** A theme jar with one theme of the given name, with login and email types. */
  private Path themeJar(Path jar, String name) throws IOException {
    Map<String, String> entries = new LinkedHashMap<>();
    entries.put(
        "META-INF/keycloak-themes.json",
        "{\"themes\":[{\"name\":\"%s\",\"types\":[\"login\",\"email\"]}]}".formatted(name));
    entries.put(
        "theme/%s/login/theme.properties".formatted(name), "parent=keycloak\nimport=common/x\n");
    entries.put("theme/%s/login/login.ftl".formatted(name), "<p>login</p>");
    entries.put("theme/%s/login/resources/css/login.css".formatted(name), "body{}");
    entries.put(
        "theme/%s/login/messages/messages_en.properties".formatted(name), "greeting=Hello\n");
    Files.createDirectories(jar.getParent());
    try (OutputStream out = Files.newOutputStream(jar);
        ZipOutputStream zip = new ZipOutputStream(out)) {
      for (Map.Entry<String, String> e : entries.entrySet()) {
        zip.putNextEntry(new ZipEntry(e.getKey()));
        zip.write(e.getValue().getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
      }
    }
    return jar;
  }

  private Config.Scope scope(Path folder) {
    Config.Scope scope = mock(Config.Scope.class);
    when(scope.get("dir")).thenReturn(folder.toString());
    return scope;
  }

  private void start() {
    factory = new JarFolderThemeProviderFactory();
    factory.init(scope(dir));
    factory.postInit(mock(KeycloakSessionFactory.class));
  }

  private ThemeProvider provider(RealmModel realm) {
    KeycloakContext context = mock(KeycloakContext.class);
    when(context.getRealm()).thenReturn(realm);
    KeycloakSession session = mock(KeycloakSession.class);
    when(session.getContext()).thenReturn(context);
    return factory.create(session);
  }

  private RealmModel realm() {
    RealmModel realm = mock(RealmModel.class);
    when(realm.getName()).thenReturn(REALM);
    return realm;
  }

  @Test
  void isSupportedOnlyWhenTheFolderExists() {
    JarFolderThemeProviderFactory f = new JarFolderThemeProviderFactory();
    assertThat(f.isSupported(scope(dir)), is(true));
    assertThat(f.isSupported(scope(dir.resolve("missing"))), is(false));
    assertThat(f.isSupported(mock(Config.Scope.class)), is(false));
    assertThat(f.getId(), is(JarFolderThemeProviderFactory.PROVIDER_ID));
  }

  @Test
  void jarsAlreadyInTheFolderAreLoadedAtStartup() throws Exception {
    themeJar(dir.resolve("global.jar"), "acme");
    themeJar(dir.resolve(REALM).resolve("realm.jar"), "branded");
    start();

    ThemeProvider global = provider(null);
    assertThat(global.getTheme("acme", Theme.Type.LOGIN), instanceOf(JarFileSystemTheme.class));
    assertThat(global.hasTheme("acme", Theme.Type.EMAIL), is(true));
    assertThat(global.nameSet(Theme.Type.LOGIN), containsInAnyOrder("acme"));
    // a realm's themes are only visible from that realm
    assertThat(global.getTheme("realm-a--branded", Theme.Type.LOGIN), nullValue());
    assertThat(global.getProviderPriority(), is(200));

    ThemeProvider inRealm = provider(realm());
    assertThat(
        inRealm.getTheme("realm-a--branded", Theme.Type.LOGIN).getName(), is("realm-a--branded"));
    assertThat(inRealm.nameSet(Theme.Type.LOGIN), containsInAnyOrder("acme", "realm-a--branded"));
    assertThat(inRealm.nameSet(Theme.Type.ADMIN), empty());
    inRealm.close();
  }

  @Test
  void onlyLoginEmailCommonAndAccountThemesAreServed() throws Exception {
    themeJar(dir.resolve("global.jar"), "acme");
    start();

    ThemeProvider provider = provider(realm());
    assertThat(provider.getTheme("acme", Theme.Type.ADMIN), nullValue());
    assertThat(provider.getTheme("acme", Theme.Type.ACCOUNT), nullValue());
    assertThat(provider.hasTheme("acme", Theme.Type.ADMIN), is(false));
  }

  @Test
  void realmThemeNamesMustHaveARealmAndAThemePart() throws Exception {
    themeJar(dir.resolve(REALM).resolve("realm.jar"), "branded");
    start();

    ThemeProvider provider = provider(realm());
    assertThat(provider.getTheme("branded", Theme.Type.LOGIN), nullValue());
    assertThat(provider.getTheme("--branded", Theme.Type.LOGIN), nullValue());
    assertThat(provider.getTheme("realm-a--", Theme.Type.LOGIN), nullValue());
    assertThat(provider.getTheme("realm-b--branded", Theme.Type.LOGIN), nullValue());
    assertThat(provider.getTheme("realm-a--missing", Theme.Type.LOGIN), nullValue());
  }

  @Test
  void jarsAddedRemovedAndReplacedWhileRunningAreFollowed() throws Exception {
    start();
    ThemeProvider provider = provider(realm());
    assertThat(provider.getTheme("acme", Theme.Type.LOGIN), nullValue());

    Path jar = themeJar(dir.resolve("global.jar"), "acme");
    factory.onFileCreate(jar.toFile());
    assertThat(provider.getTheme("acme", Theme.Type.LOGIN), notNullValue());

    Path realmJar = themeJar(dir.resolve(REALM).resolve("realm.jar"), "branded");
    factory.onFileCreate(realmJar.toFile());
    assertThat(provider.getTheme("realm-a--branded", Theme.Type.LOGIN), notNullValue());

    factory.onFileChange(jar.toFile());
    assertThat(provider.getTheme("acme", Theme.Type.LOGIN), notNullValue());

    factory.onFileDelete(jar.toFile());
    assertThat(provider.getTheme("acme", Theme.Type.LOGIN), nullValue());
    factory.onFileDelete(realmJar.toFile());
    assertThat(provider.getTheme("realm-a--branded", Theme.Type.LOGIN), nullValue());

    // deleting something that was never loaded is a no-op
    factory.onFileDelete(dir.resolve("never-loaded.jar").toFile());
  }

  @Test
  void emptyAndInvalidJarsAreIgnored() throws Exception {
    start();
    Path empty = Files.createFile(dir.resolve("empty.jar"));
    factory.onFileCreate(empty.toFile());

    Path notATheme = dir.resolve("not-a-theme.jar");
    try (ZipOutputStream zip = new ZipOutputStream(Files.newOutputStream(notATheme))) {
      zip.putNextEntry(new ZipEntry("README"));
      zip.closeEntry();
    }
    factory.onFileCreate(notATheme.toFile());

    assertThat(provider(null).nameSet(Theme.Type.LOGIN), empty());
  }

  @Test
  void aJarThemeServesItsFilesAndProperties() throws Exception {
    themeJar(dir.resolve(REALM).resolve("realm.jar"), "branded");
    start();

    JarFileSystemTheme theme =
        (JarFileSystemTheme) provider(realm()).getTheme("realm-a--branded", Theme.Type.LOGIN);
    assertThat(theme.getParentName(), is("keycloak"));
    assertThat(theme.getImportName(), is("common/x"));
    assertThat(theme.getType(), is(Theme.Type.LOGIN));
    assertThat(theme.getProperties().getProperty("parent"), is("keycloak"));
    assertThat(theme.getJarFile().getFileName().toString(), is("realm.jar"));
    assertThat(theme.getFileSystem().isOpen(), is(true));

    assertThat(theme.getTemplate("login.ftl"), notNullValue());
    assertThat(theme.getTemplate("missing.ftl"), nullValue());
    try (InputStream css = theme.getResourceAsStream("css/login.css")) {
      assertThat(new String(css.readAllBytes(), StandardCharsets.UTF_8), is("body{}"));
    }
    assertThat(theme.getResourceAsStream("css/missing.css"), nullValue());

    assertThat(theme.getMessages(Locale.ENGLISH).getProperty("greeting"), is("Hello"));
    assertThat(theme.getMessages(Locale.GERMAN).isEmpty(), is(true));
    assertThat(theme.getMessages(null), nullValue());
    assertThrows(RuntimeException.class, () -> theme.getMessages("../x", Locale.ENGLISH));

    RealmModel realm = realm();
    when(realm.getRealmLocalizationTextsByLocale("en")).thenReturn(Map.of("greeting", "Hi"));
    Properties enhanced = theme.getEnhancedMessages(realm, Locale.ENGLISH);
    assertThat(enhanced.getProperty("greeting"), is("Hi"));
    assertThat(theme.getEnhancedMessages(realm, null), nullValue());
  }

  @Test
  void aThemeWithoutPropertiesHasNoParent() throws Exception {
    themeJar(dir.resolve("global.jar"), "acme");
    start();

    Theme email = provider(null).getTheme("acme", Theme.Type.EMAIL);
    assertThat(email.getName(), is("acme"));
    assertThat(email.getParentName(), nullValue());
    assertThat(email.getImportName(), nullValue());
  }
}
