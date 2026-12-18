package io.phasetwo.keycloak.email;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.arrayWithSize;
import static org.hamcrest.Matchers.is;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.icegreen.greenmail.util.GreenMail;
import com.icegreen.greenmail.util.ServerSetup;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.keycloak.Config;
import org.keycloak.models.KeycloakContext;
import org.keycloak.models.KeycloakSession;

/** The factory reads the server's fallback SMTP settings and daily limit from its SPI config. */
class OverridableEmailSenderProviderFactoryTest {

  private GreenMail mail;
  private KeycloakSession session;

  @BeforeEach
  void setUp() {
    mail = new GreenMail(new ServerSetup(0, "127.0.0.1", ServerSetup.PROTOCOL_SMTP));
    mail.start();
    session = mock(KeycloakSession.class);
    when(session.getContext()).thenReturn(mock(KeycloakContext.class));
    when(session.getProvider(MessageBuilderProvider.class))
        .thenReturn(mock(MessageBuilderProvider.class));
  }

  @AfterEach
  void tearDown() {
    mail.stop();
  }

  private Config.Scope scope(Map<String, String> values) {
    Config.Scope scope = mock(Config.Scope.class);
    when(scope.getBoolean(anyString(), anyBoolean())).thenReturn(false);
    when(scope.getInt(anyString(), anyInt())).thenReturn(5);
    when(scope.get(anyString())).thenAnswer(i -> values.get(i.getArgument(0, String.class)));
    return scope;
  }

  @Test
  void theServerSmtpSettingsAreUsedWhenTheRealmHasNone() throws Exception {
    OverridableEmailSenderProviderFactory factory = new OverridableEmailSenderProviderFactory();
    factory.init(
        scope(
            Map.of(
                "host", "127.0.0.1",
                "port", String.valueOf(mail.getSmtp().getPort()),
                "from", "noreply@example.com")));

    factory.create(session).send(Map.of(), "user@example.com", "Fallback", "text", null);

    assertThat(mail.getReceivedMessages(), arrayWithSize(1));
    assertThat(mail.getReceivedMessages()[0].getSubject(), is("Fallback"));
  }

  @Test
  void withoutAServerHostTheFallbackIsEmpty() throws Exception {
    OverridableEmailSenderProviderFactory factory = new OverridableEmailSenderProviderFactory();
    factory.init(scope(Map.of()));

    // the realm's own settings still work
    factory
        .create(session)
        .send(
            Map.of(
                "host", "127.0.0.1",
                "port", String.valueOf(mail.getSmtp().getPort()),
                "from", "noreply@example.com"),
            "user@example.com",
            "Realm",
            "text",
            null);

    assertThat(mail.getReceivedMessages(), arrayWithSize(1));
    assertThat(factory.getId(), is("ext-email-override"));
  }
}
