package io.phasetwo.keycloak.themes.resource;

import static io.phasetwo.keycloak.Helpers.updateRealmAttribute;
import static io.phasetwo.keycloak.themes.theme.AttributeTheme.EMAIL_TEMPLATE_ATTRIBUTE_PREFIX;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItems;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;

import com.fasterxml.jackson.core.type.TypeReference;
import io.phasetwo.keycloak.LegacySimpleHttp;
import java.util.List;
import java.util.Map;
import lombok.extern.jbosslog.JBossLog;
import org.apache.http.HttpResponse;
import org.apache.http.client.methods.HttpPut;
import org.apache.http.entity.ContentType;
import org.apache.http.entity.mime.HttpMultipartMode;
import org.apache.http.entity.mime.MultipartEntityBuilder;
import org.apache.http.entity.mime.content.StringBody;
import org.apache.http.util.EntityUtils;
import org.junit.jupiter.api.Test;
import org.keycloak.admin.client.Keycloak;
import org.keycloak.representations.idm.CredentialRepresentation;
import org.keycloak.representations.idm.RealmRepresentation;
import org.keycloak.representations.idm.UserRepresentation;
import org.testcontainers.junit.jupiter.Testcontainers;

@JBossLog
@Testcontainers
public class EmailsResourceTest extends AbstractResourceTest {

  String baseUrl(String realm) {
    return String.format("%s/realms/%s/emails", container.getAuthServerUrl(), realm);
  }

  String url(String realm, String... segments) {
    StringBuilder o = new StringBuilder();
    for (String segment : segments) {
      o.append("/").append(segment);
    }
    return String.format("%s%s", baseUrl(realm), o.toString());
  }

  @Test
  public void testGetTemplates() throws Exception {
    Keycloak keycloak = getKeycloak();
    // GET /templates
    LegacySimpleHttp.Response response =
        LegacySimpleHttp.doGet(url("master", "templates"), httpClient)
            .auth(keycloak.tokenManager().getAccessTokenString())
            .asResponse();
    assertThat(response.getStatus(), is(200));
    Map<String, String> templates = response.asJson(new TypeReference<Map<String, String>>() {});
    for (String key : EmailsResource.EMAIL_TEMPLATES.keySet()) {
      assertThat(templates.get(key), notNullValue());
      assertThat(templates.get(key), is(EmailsResource.EMAIL_TEMPLATES.get(key).toString()));
    }
  }

  @Test
  public void testGetNonexistentTemplate() throws Exception {
    Keycloak keycloak = getKeycloak();
    LegacySimpleHttp.Response response =
        LegacySimpleHttp.doGet(url("master", "templates", "text", "foo-bar"), httpClient)
            .auth(keycloak.tokenManager().getAccessTokenString())
            .asResponse();
    assertThat(response.getStatus(), is(404));
  }

  /** Mustache themes: the override is a whole document, keyed on .mustache. */
  @Test
  public void testGetUpdateTemplateMaster() throws Exception {
    testGetUpdateTemplate("master", "attributes", "mustache", "Someone has created");
  }

  @Test
  public void testGetUpdateTemplateNonMaster() throws Exception {
    testGetUpdateTemplate(createRealm("test"), "attributes", "mustache", "Someone has created");
  }

  /** Legacy attribute theme name, kept working for backwards compatibility. */
  @Test
  public void testGetUpdateTemplateLegacyAttributesV2Theme() throws Exception {
    testGetUpdateTemplate(
        createRealm("test-attributes-v2"), "attributes-v2", "mustache", "Someone has created");
  }

  /**
   * phasetwo-ui renders with FreeMarker, so its overrides are keyed on .ftl and carry the action
   * content only -- the branded template.ftl shell stays the theme's. Before this the PUT stored a
   * .mustache attribute that nothing ever read back.
   */
  @Test
  public void testGetUpdateTemplatePhaseTwoUiTheme() throws Exception {
    testGetUpdateTemplate(
        createRealm("test-phasetwo-ui"), "phasetwo-ui", "ftl", "emailVerificationBody");
  }

  /** Any other FreeMarker theme is keyed the same way, including the stock Keycloak one. */
  @Test
  public void testGetUpdateTemplateStockKeycloakTheme() throws Exception {
    testGetUpdateTemplate(
        createRealm("test-keycloak-theme"), "keycloak", "ftl", "emailVerificationBody");
  }

  @SuppressWarnings("unchecked")
  Map<String, Object> getMessages(String realmName, String templateName, String locale)
      throws Exception {
    String u = url(realmName, "templates", templateName, "messages");
    if (locale != null) u = u + "?locale=" + locale;
    LegacySimpleHttp.Response response =
        LegacySimpleHttp.doGet(u, httpClient)
            .auth(getKeycloak().tokenManager().getAccessTokenString())
            .asResponse();
    assertThat(response.getStatus(), is(200));
    return response.asJson(new TypeReference<Map<String, Object>>() {});
  }

  @SuppressWarnings("unchecked")
  static Map<String, Object> messageFor(Map<String, Object> body, String key) {
    return ((List<Map<String, Object>>) body.get("messages"))
        .stream().filter(m -> key.equals(m.get("key"))).findFirst().orElse(null);
  }

  /** A FreeMarker theme lists the subject and every msg() key the bodies render. */
  @Test
  @SuppressWarnings("unchecked")
  public void testGetTemplateMessagesPhaseTwoUiTheme() throws Exception {
    String realmName = createRealm("test-messages-phasetwo-ui");
    Keycloak keycloak = getKeycloak();
    RealmRepresentation r = keycloak.realm(realmName).toRepresentation();
    r.setEmailTheme("phasetwo-ui");
    keycloak.realm(realmName).update(r);

    Map<String, Object> body = getMessages(realmName, "email-verification", null);
    assertThat(body.get("locale"), is("en"));
    List<Map<String, Object>> messages = (List<Map<String, Object>>) body.get("messages");
    assertThat(
        messages.stream().map(m -> m.get("key")).toList(),
        contains("emailVerificationSubject", "emailVerificationBodyHtml", "emailVerificationBody"));

    Map<String, Object> subject = messageFor(body, "emailVerificationSubject");
    assertThat(subject.get("usage"), is("subject"));
    assertThat(subject.get("defaultValue"), notNullValue());
    assertThat(subject.get("value"), nullValue());

    Map<String, Object> html = messageFor(body, "emailVerificationBodyHtml");
    assertThat(html.get("usage"), is("html"));
    assertThat((List<String>) html.get("args"), hasItems("link", "realmName"));
    assertThat((String) html.get("defaultValue"), containsString("{0}"));

    // A realm localization override is reported as the value; the default is unchanged.
    keycloak
        .realm(realmName)
        .localization()
        .saveRealmLocalizationText("en", "emailVerificationBodyHtml", "<p>Confirm: {0}</p>");
    html =
        messageFor(getMessages(realmName, "email-verification", "en"), "emailVerificationBodyHtml");
    assertThat(html.get("value"), is("<p>Confirm: {0}</p>"));
    assertThat((String) html.get("defaultValue"), containsString("{0}"));

    // Overrides are per locale.
    html =
        messageFor(getMessages(realmName, "email-verification", "de"), "emailVerificationBodyHtml");
    assertThat(html.get("value"), nullValue());
  }

  /** Mustache bodies carry their copy inline, so only the subject is editable as a message. */
  @Test
  @SuppressWarnings("unchecked")
  public void testGetTemplateMessagesMustacheTheme() throws Exception {
    String realmName = createRealm("test-messages-attributes");
    Keycloak keycloak = getKeycloak();
    RealmRepresentation r = keycloak.realm(realmName).toRepresentation();
    r.setEmailTheme("attributes");
    keycloak.realm(realmName).update(r);

    Map<String, Object> body = getMessages(realmName, "identity-provider-link", null);
    List<Map<String, Object>> messages = (List<Map<String, Object>>) body.get("messages");
    assertThat(messages.size(), is(1));
    assertThat(messages.get(0).get("key"), is("identityProviderLinkSubject"));
    assertThat((List<String>) messages.get(0).get("args"), contains("identityProviderDisplayName"));
  }

  @Test
  public void testGetMessagesNonexistentTemplate() throws Exception {
    LegacySimpleHttp.Response response =
        LegacySimpleHttp.doGet(url("master", "templates", "foo-bar", "messages"), httpClient)
            .auth(getKeycloak().tokenManager().getAccessTokenString())
            .asResponse();
    assertThat(response.getStatus(), is(404));
  }

  /** A user without view-realm or manage-realm can't read or change templates. */
  @Test
  public void testTemplatesRequireRealmRoles() throws Exception {
    String realmName = createRealm("emails-no-roles");
    UserRepresentation user = new UserRepresentation();
    user.setEnabled(true);
    user.setUsername("plain-user");
    user.setEmail("plain-user@example.com");
    user.setEmailVerified(true);
    user.setFirstName("Plain");
    user.setLastName("User");
    CredentialRepresentation password = new CredentialRepresentation();
    password.setType(CredentialRepresentation.PASSWORD);
    password.setValue("plain-password");
    password.setTemporary(false);
    user.setCredentials(List.of(password));
    getKeycloak().realm(realmName).users().create(user).close();
    String token =
        Keycloak.getInstance(
                container.getAuthServerUrl(),
                realmName,
                "plain-user",
                "plain-password",
                "admin-cli")
            .tokenManager()
            .getAccessTokenString();

    for (String[] path :
        new String[][] {
          {"templates"},
          {"templates", "text", "email-verification"},
          {"templates", "email-verification", "messages"}
        }) {
      LegacySimpleHttp.Response response =
          LegacySimpleHttp.doGet(url(realmName, path), httpClient).auth(token).asResponse();
      assertThat(String.join("/", path), response.getStatus(), is(403));
    }
    assertThat(putTemplate(realmName, "email-verification", "template", "x", token), is(403));
  }

  @Test
  public void testUpdateNonexistentTemplate() throws Exception {
    String token = getKeycloak().tokenManager().getAccessTokenString();
    assertThat(putTemplate("master", "foo-bar", "template", "x", token), is(404));
  }

  @Test
  public void testUpdateTemplateWithoutATemplatePart() throws Exception {
    String token = getKeycloak().tokenManager().getAccessTokenString();
    assertThat(putTemplate("master", "email-verification", "other", "x", token), is(400));
  }

  /** Stock Keycloak has no magic-link email, so there is no template to edit. */
  @Test
  public void testGetTemplateMissingFromTheTheme() throws Exception {
    Keycloak keycloak = getKeycloak();
    String realmName = createRealm("emails-stock-missing");
    RealmRepresentation r = keycloak.realm(realmName).toRepresentation();
    r.setEmailTheme("keycloak");
    keycloak.realm(realmName).update(r);

    LegacySimpleHttp.Response response =
        LegacySimpleHttp.doGet(url(realmName, "templates", "html", "magic-link-email"), httpClient)
            .auth(keycloak.tokenManager().getAccessTokenString())
            .asResponse();
    assertThat(response.getStatus(), is(404));
  }

  int putTemplate(String realmName, String templateName, String part, String value, String token)
      throws Exception {
    HttpPut put = new HttpPut(url(realmName, "templates", "text", templateName));
    MultipartEntityBuilder builder = MultipartEntityBuilder.create();
    builder.setMode(HttpMultipartMode.BROWSER_COMPATIBLE);
    builder.addPart(part, new StringBody(value, ContentType.MULTIPART_FORM_DATA));
    put.setEntity(builder.build());
    put.addHeader("Authorization", "Bearer " + token);
    HttpResponse resp = httpClient.execute(put);
    int status = resp.getStatusLine().getStatusCode();
    EntityUtils.consumeQuietly(resp.getEntity());
    return status;
  }

  String createRealm(String realmName) {
    Keycloak keycloak = getKeycloak();
    RealmRepresentation r = new RealmRepresentation();
    r.setRealm(realmName);
    r.setEnabled(true);
    keycloak.realms().create(r);
    return realmName;
  }

  void testGetUpdateTemplate(
      String realmName, String emailTheme, String expectedExtension, String expectedDefaultContent)
      throws Exception {
    Keycloak keycloak = getKeycloak();
    RealmRepresentation r = keycloak.realm(realmName).toRepresentation();
    r.setEmailTheme(emailTheme);
    keycloak.realm(realmName).update(r);

    // GET /templates/text/email-verification
    LegacySimpleHttp.Response response =
        LegacySimpleHttp.doGet(
                url(realmName, "templates", "text", "email-verification"), httpClient)
            .auth(keycloak.tokenManager().getAccessTokenString())
            .asResponse();
    assertThat(response.getStatus(), is(200));
    String template = response.asString();
    assertThat(template, containsString(expectedDefaultContent));

    // PUT /templates/text/email-verification
    String templatePlus = template + "\n\nfoo bar";
    HttpPut put = new HttpPut(url(realmName, "templates", "text", "email-verification"));
    StringBody templateBody = new StringBody(templatePlus, ContentType.MULTIPART_FORM_DATA);
    MultipartEntityBuilder builder = MultipartEntityBuilder.create();
    builder.setMode(HttpMultipartMode.BROWSER_COMPATIBLE);
    builder.addPart("template", templateBody);
    put.setEntity(builder.build());
    put.addHeader("Authorization", "Bearer " + keycloak.tokenManager().getAccessTokenString());
    HttpResponse resp = httpClient.execute(put);
    assertThat(resp.getStatusLine().getStatusCode(), is(204));

    // GET /templates/text/email-verification
    response =
        LegacySimpleHttp.doGet(
                url(realmName, "templates", "text", "email-verification"), httpClient)
            .auth(keycloak.tokenManager().getAccessTokenString())
            .asResponse();
    assertThat(response.getStatus(), is(200));
    template = response.asString();
    assertThat(template, is(templatePlus));
    assertThat(template, containsString("foo bar"));

    // update with a realm attribute
    templatePlus = templatePlus + "\n\ndog cat";
    updateRealmAttribute(
        getKeycloak(),
        realmName,
        String.format(
            "%s.%s/%s.%s",
            EMAIL_TEMPLATE_ATTRIBUTE_PREFIX, "text", "email-verification", expectedExtension),
        templatePlus);

    // GET /templates/text/email-verification
    response =
        LegacySimpleHttp.doGet(
                url(realmName, "templates", "text", "email-verification"), httpClient)
            .auth(keycloak.tokenManager().getAccessTokenString())
            .asResponse();
    assertThat(response.getStatus(), is(200));
    template = response.asString();
    assertThat(template, is(templatePlus));
    assertThat(template, containsString("dog cat"));
  }
}
