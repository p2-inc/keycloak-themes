package io.phasetwo.keycloak.themes.resource;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;

import com.icegreen.greenmail.util.GreenMail;
import com.icegreen.greenmail.util.GreenMailUtil;
import com.icegreen.greenmail.util.ServerSetup;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.keycloak.admin.client.Keycloak;
import org.keycloak.representations.idm.RealmRepresentation;
import org.keycloak.representations.idm.UserRepresentation;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Sends real emails through the {@code attributes} email theme, whose templates are mustache, so
 * they render through the mustache branch of the email template provider.
 */
@Testcontainers
public class MustacheEmailTest extends AbstractResourceTest {

  static final GreenMail mail = new GreenMail(new ServerSetup(0, null, ServerSetup.PROTOCOL_SMTP));

  @BeforeAll
  static void startMail() {
    mail.start();
    org.testcontainers.Testcontainers.exposeHostPorts(mail.getSmtp().getPort());
  }

  @AfterAll
  static void stopMail() {
    mail.stop();
  }

  @Test
  void theVerificationEmailRendersWithItsLinkExpiry() throws Exception {
    Keycloak keycloak = getKeycloak();
    String realm = createRealm(keycloak, "mustache-verify");
    UserRepresentation user = createUser(keycloak, realm, "verify@example.com", null);

    keycloak.realm(realm).users().get(user.getId()).sendVerifyEmail();

    MimeMessage message = onlyMessageTo("verify@example.com");
    assertThat(message.getSubject(), is("Verify email"));
    String body = bodyOf(message);
    assertThat(body, containsString("mustache-verify"));
    // sent by an admin, so the link lasts actionTokenGeneratedByAdminLifespan: 12 hours
    assertThat(body, containsString("This link will expire within 12 hours"));
  }

  @Test
  void theRequiredActionsEmailNamesTheActions() throws Exception {
    Keycloak keycloak = getKeycloak();
    String realm = createRealm(keycloak, "mustache-actions");
    UserRepresentation user = createUser(keycloak, realm, "actions@example.com", null);

    keycloak.realm(realm).users().get(user.getId()).executeActionsEmail(List.of("UPDATE_PASSWORD"));

    String body = bodyOf(onlyMessageTo("actions@example.com"));
    assertThat(body, containsString("Update Password"));
    // actionTokenGeneratedByAdminLifespan defaults to 12 hours
    assertThat(body, containsString("This link will expire within 12 hours"));
  }

  @Test
  void theRealmsTextForTheUsersLanguageIsUsed() throws Exception {
    Keycloak keycloak = getKeycloak();
    String realm = createRealm(keycloak, "mustache-localized");
    RealmRepresentation rep = keycloak.realm(realm).toRepresentation();
    rep.setInternationalizationEnabled(true);
    rep.setSupportedLocales(Set.of("en", "de"));
    rep.setDefaultLocale("en");
    keycloak.realm(realm).update(rep);
    keycloak
        .realm(realm)
        .localization()
        .saveRealmLocalizationText("en", "emailVerificationSubject", "Confirm your address");
    keycloak
        .realm(realm)
        .localization()
        .saveRealmLocalizationText("de", "emailVerificationSubject", "Adresse bestätigen");

    UserRepresentation en = createUser(keycloak, realm, "en@example.com", null);
    UserRepresentation de = createUser(keycloak, realm, "de@example.com", "de");
    keycloak.realm(realm).users().get(en.getId()).sendVerifyEmail();
    keycloak.realm(realm).users().get(de.getId()).sendVerifyEmail();

    assertThat(onlyMessageTo("en@example.com").getSubject(), is("Confirm your address"));
    assertThat(onlyMessageTo("de@example.com").getSubject(), is("Adresse bestätigen"));
  }

  String createRealm(Keycloak keycloak, String name) {
    RealmRepresentation r = new RealmRepresentation();
    r.setRealm(name);
    r.setEnabled(true);
    r.setEmailTheme("attributes");
    r.setSmtpServer(
        Map.of(
            "host", "host.testcontainers.internal",
            "port", String.valueOf(mail.getSmtp().getPort()),
            "from", "noreply@example.com"));
    keycloak.realms().create(r);
    return name;
  }

  UserRepresentation createUser(Keycloak keycloak, String realm, String email, String locale) {
    UserRepresentation user = new UserRepresentation();
    user.setEnabled(true);
    user.setUsername(email);
    user.setEmail(email);
    if (locale != null) {
      user.setAttributes(Map.of("locale", List.of(locale)));
    }
    keycloak.realm(realm).users().create(user).close();
    return keycloak.realm(realm).users().searchByEmail(email, true).get(0);
  }

  /** The raw body, with quoted-printable soft line breaks joined back up. */
  static String bodyOf(MimeMessage message) {
    return GreenMailUtil.getBody(message).replace("=\r\n", "");
  }

  MimeMessage onlyMessageTo(String email) {
    List<MimeMessage> messages =
        Arrays.stream(mail.getReceivedMessages())
            .filter(
                m -> {
                  try {
                    return Arrays.stream(m.getAllRecipients())
                        .anyMatch(r -> r.toString().contains(email));
                  } catch (MessagingException e) {
                    throw new RuntimeException(e);
                  }
                })
            .toList();
    assertThat(messages, hasSize(1));
    return messages.get(0);
  }
}
