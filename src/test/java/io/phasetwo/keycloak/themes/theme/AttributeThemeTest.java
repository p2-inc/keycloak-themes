package io.phasetwo.keycloak.themes.theme;

import static io.phasetwo.keycloak.themes.theme.AttributeTheme.templateKey;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.google.common.io.Resources;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.keycloak.models.KeycloakContext;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.RealmModel;
import org.keycloak.models.RealmProvider;
import org.keycloak.theme.Theme;

/**
 * The {@code attributes} email theme serves a realm's templates and messages from its attributes,
 * writing each template to a per-realm scratch folder so the template engines can load it.
 */
class AttributeThemeTest {

  private static final String REALM = "test-realm";
  private static final String OTHER_REALM = "other-realm";

  @TempDir Path tmp;

  private final Map<String, String> attributes = new HashMap<>();
  private final Map<String, String> otherAttributes = new HashMap<>();
  private KeycloakSession session;

  @BeforeEach
  void setUp() {
    RealmModel realm = mock(RealmModel.class);
    when(realm.getName()).thenReturn(REALM);
    when(realm.getAttributes()).thenReturn(attributes);
    RealmModel other = mock(RealmModel.class);
    when(other.getAttributes()).thenReturn(otherAttributes);

    RealmProvider realms = mock(RealmProvider.class);
    when(realms.getRealmByName(REALM)).thenReturn(realm);
    when(realms.getRealmByName(OTHER_REALM)).thenReturn(other);

    KeycloakContext context = mock(KeycloakContext.class);
    when(context.getRealm()).thenReturn(realm);

    session = mock(KeycloakSession.class);
    when(session.getContext()).thenReturn(context);
    when(session.realms()).thenReturn(realms);
  }

  private AttributeTheme theme() {
    return new AttributeTheme(session, tmp.toFile(), "attributes", Theme.Type.EMAIL);
  }

  @Test
  void aTemplateComesFromTheRealmAttribute() throws Exception {
    attributes.put(templateKey("html/email-verification.mustache"), "<p>first</p>");
    AttributeTheme theme = theme();

    URL url = theme.getTemplate("html/email-verification.mustache");
    assertThat(Resources.toString(url, StandardCharsets.UTF_8), is("<p>first</p>"));
    assertThat(
        url.getPath(),
        is(tmp.resolve(REALM).resolve("html/email-verification.mustache").toUri().getPath()));

    // an edited attribute replaces the file written before
    attributes.put(templateKey("html/email-verification.mustache"), "<p>second</p>");
    url = theme.getTemplate("html/email-verification.mustache");
    assertThat(Resources.toString(url, StandardCharsets.UTF_8), is("<p>second</p>"));

    try (InputStream in = theme.getResourceAsStream("html/email-verification.mustache")) {
      assertThat(new String(in.readAllBytes(), StandardCharsets.UTF_8), is("<p>second</p>"));
    }
  }

  @Test
  void aTemplateWithoutAnAttributeIsNotServed() throws Exception {
    AttributeTheme theme = theme();
    assertThat(theme.getTemplate("html/password-reset.mustache"), nullValue());
    assertThat(theme.getResourceAsStream("html/password-reset.mustache"), nullValue());
  }

  @Test
  void theRealmCanBeChosenThroughTheSession() throws Exception {
    // the admin API names the realm it is editing, which is not always the context's realm
    when(session.getAttribute(AttributeTheme.REALM_ATTRIBUTE_KEY)).thenReturn(OTHER_REALM);
    otherAttributes.put(templateKey("text/email-verification.mustache"), "other text");

    URL url = theme().getTemplate("text/email-verification.mustache");

    assertThat(url, notNullValue());
    assertThat(Resources.toString(url, StandardCharsets.UTF_8), is("other text"));
  }

  @Test
  void messagesComeFromTheLegacyMessageAttributes() throws Exception {
    attributes.put("_providerConfig.messages.email.emailVerificationSubject", "Check your email");
    attributes.put("_providerConfig.assets.logo.url", "https://example.com/logo.png");

    Properties messages = theme().getMessages(Locale.ENGLISH);

    assertThat(messages.size(), is(1));
    assertThat(messages.getProperty("emailVerificationSubject"), is("Check your email"));
    assertThat(theme().getMessages("messages", Locale.ENGLISH), nullValue());
    assertThat(theme().getEnhancedMessages(null, Locale.ENGLISH), nullValue());
  }

  @Test
  void theParentIsMustacheUnlessTheRealmPicksAnother() {
    AttributeTheme theme = theme();
    assertThat(theme.getName(), is("attributes"));
    assertThat(theme.getType(), is(Theme.Type.EMAIL));
    assertThat(theme.getImportName(), nullValue());
    assertThat(theme.getParentName(), is("mustache"));
    assertThat(theme.getProperties().getProperty("parent"), is("mustache"));

    attributes.put(AttributeTheme.EMAIL_PARENT_ATTRIBUTE_PREFIX, "base");
    assertThat(theme.getParentName(), is("base"));
  }
}
