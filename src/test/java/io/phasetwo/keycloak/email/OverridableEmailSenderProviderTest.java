package io.phasetwo.keycloak.email;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.arrayWithSize;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.icegreen.greenmail.util.GreenMail;
import com.icegreen.greenmail.util.GreenMailUtil;
import com.icegreen.greenmail.util.ServerSetup;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.TimeUnit;
import org.infinispan.Cache;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.keycloak.connections.infinispan.InfinispanConnectionProvider;
import org.keycloak.email.DefaultEmailAuthenticator;
import org.keycloak.email.EmailAuthenticator;
import org.keycloak.email.EmailException;
import org.keycloak.email.EmailSenderProvider;
import org.keycloak.email.PasswordAuthEmailAuthenticator;
import org.keycloak.models.KeycloakContext;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.KeycloakSessionFactory;
import org.keycloak.models.RealmModel;
import org.keycloak.models.UserModel;
import org.keycloak.truststore.TruststoreProvider;
import org.keycloak.truststore.TruststoreProviderFactory;
import org.keycloak.vault.VaultStringSecret;
import org.keycloak.vault.VaultTranscriber;

/**
 * The sender sends through the realm's own SMTP settings when it has them, and otherwise through
 * the server's, counting those sends against a daily per-realm limit.
 */
class OverridableEmailSenderProviderTest {

  private static final String REALM = "test-realm";

  private GreenMail mail;
  private KeycloakSession session;
  private KeycloakContext context;
  private Cache<String, Integer> counter;
  private final Map<EmailAuthenticator.AuthenticatorType, EmailAuthenticator> authenticators =
      Map.of(
          EmailAuthenticator.AuthenticatorType.NONE, new DefaultEmailAuthenticator(),
          EmailAuthenticator.AuthenticatorType.BASIC, new PasswordAuthEmailAuthenticator());

  @BeforeEach
  @SuppressWarnings("unchecked")
  void setUp() throws Exception {
    mail = new GreenMail(new ServerSetup(0, "127.0.0.1", ServerSetup.PROTOCOL_SMTP));
    mail.start();

    RealmModel realm = mock(RealmModel.class);
    when(realm.getName()).thenReturn(REALM);
    context = mock(KeycloakContext.class);
    when(context.getRealm()).thenReturn(realm);

    counter = mock(Cache.class);
    InfinispanConnectionProvider infinispan = mock(InfinispanConnectionProvider.class);
    when(infinispan.<String, Integer>getCache("counterCache", true)).thenReturn(counter);

    session = mock(KeycloakSession.class);
    when(session.getContext()).thenReturn(context);
    when(session.getProvider(InfinispanConnectionProvider.class)).thenReturn(infinispan);
    when(session.getProvider(MessageBuilderProvider.class))
        .thenReturn(mock(MessageBuilderProvider.class));

    // basic auth reads the password through the vault, and sets up the truststore
    VaultStringSecret secret = mock(VaultStringSecret.class);
    when(secret.get()).thenReturn(Optional.empty());
    VaultTranscriber vault = mock(VaultTranscriber.class);
    when(vault.getStringSecret(anyString())).thenReturn(secret);
    when(session.vault()).thenReturn(vault);
    TruststoreProviderFactory truststoreFactory = mock(TruststoreProviderFactory.class);
    when(truststoreFactory.create(session)).thenReturn(mock(TruststoreProvider.class));
    KeycloakSessionFactory factory = mock(KeycloakSessionFactory.class);
    when(factory.getProviderFactory(eq(TruststoreProvider.class), anyString()))
        .thenReturn(truststoreFactory);
    when(session.getKeycloakSessionFactory()).thenReturn(factory);
  }

  @AfterEach
  void tearDown() {
    mail.stop();
  }

  private Map<String, String> smtp() {
    Map<String, String> config = new HashMap<>();
    config.put("host", "127.0.0.1");
    config.put("port", String.valueOf(mail.getSmtp().getPort()));
    config.put("from", "noreply@example.com");
    return config;
  }

  private OverridableEmailSenderProvider provider(Map<String, String> serverConfig) {
    return new OverridableEmailSenderProvider(session, authenticators, serverConfig, 100);
  }

  private MimeMessage onlyMessage() {
    MimeMessage[] messages = mail.getReceivedMessages();
    assertThat(messages, arrayWithSize(1));
    return messages[0];
  }

  @Test
  void aRealmWithItsOwnSmtpServerSendsThroughIt() throws Exception {
    Map<String, String> realmConfig = smtp();
    realmConfig.put("fromDisplayName", "Acme");
    realmConfig.put("replyTo", "support@example.com");
    realmConfig.put("replyToDisplayName", "Acme Support");

    provider(Map.of()).send(realmConfig, "user@example.com", "Hello", "text body", "<p>html</p>");

    MimeMessage message = onlyMessage();
    assertThat(message.getSubject(), is("Hello"));
    assertThat(message.getFrom()[0].toString(), containsString("Acme"));
    assertThat(((InternetAddress) message.getReplyTo()[0]).getAddress(), is("support@example.com"));
    String body = GreenMailUtil.getBody(message);
    assertThat(body, containsString("text body"));
    assertThat(body, containsString("<p>html</p>"));
    // the realm's own server is not counted against the shared limit
    verify(counter, never()).compute(anyString(), any(), anyLong(), any(TimeUnit.class));
  }

  @Test
  void aRealmWithoutSmtpSettingsSendsThroughTheServerAndIsCounted() throws Exception {
    provider(smtp()).send(Map.of(), "user@example.com", "Hello", "text body", null);

    assertThat(onlyMessage().getSubject(), is("Hello"));
    verify(counter)
        .compute(
            eq("ext-email-override-emailCounter-%s-%s".formatted(REALM, today())),
            any(),
            eq(1L),
            eq(TimeUnit.DAYS));
  }

  @Test
  void aRealmOverItsDailyLimitSendsNothing() throws Exception {
    when(counter.get(anyString())).thenReturn(101);

    provider(smtp()).send(Map.of(), "user@example.com", "Hello", "text body", null);

    assertThat(mail.getReceivedMessages(), arrayWithSize(0));
  }

  @Test
  void withoutARealmInContextNothingIsCounted() throws Exception {
    when(context.getRealm()).thenReturn(null);

    provider(smtp()).send(Map.of(), "user@example.com", "Hello", "text body", null);

    assertThat(onlyMessage().getSubject(), is("Hello"));
    verify(counter, never()).compute(anyString(), any(), anyLong(), any(TimeUnit.class));
  }

  @Test
  void sendingToAUserUsesTheirEmail() throws Exception {
    UserModel user = mock(UserModel.class);
    when(user.getEmail()).thenReturn("someone@example.com");

    provider(Map.of()).send(smtp(), user, "Hi", "text", "<p>html</p>");
    provider(smtp()).send(Map.of(), user, "Hi again", "text", "<p>html</p>");

    assertThat(mail.getReceivedMessages(), arrayWithSize(2));
    assertThat(
        mail.getReceivedMessages()[0].getAllRecipients()[0].toString(), is("someone@example.com"));
  }

  @Test
  void aUserWithoutAnEmailIsRejected() {
    UserModel user = mock(UserModel.class);

    EmailException e =
        assertThrows(
            EmailException.class, () -> provider(Map.of()).send(smtp(), user, "Hi", "text", null));
    assertThat(e.getMessage(), containsString("No email address"));
  }

  @Test
  void anOverLimitUserSendIsDroppedToo() throws Exception {
    when(counter.get(anyString())).thenReturn(101);
    UserModel user = mock(UserModel.class);
    when(user.getEmail()).thenReturn("someone@example.com");

    provider(smtp()).send(Map.of(), user, "Hi", "text", null);

    assertThat(mail.getReceivedMessages(), arrayWithSize(0));
  }

  @Test
  void basicAuthLogsInWithTheConfiguredUser() throws Exception {
    mail.setUser("smtp-user", "smtp-password");
    Map<String, String> config = smtp();
    config.put("auth", "true");
    config.put("user", "smtp-user");
    config.put("password", "smtp-password");
    config.put("envelopeFrom", "bounces@example.com");

    provider(Map.of()).send(config, "user@example.com", "Authenticated", "text", null);

    assertThat(onlyMessage().getSubject(), is("Authenticated"));
  }

  @Test
  void aServerThatCannotBeReachedIsReported() {
    Map<String, String> config = smtp();
    mail.stop();

    EmailException e =
        assertThrows(
            EmailException.class,
            () -> provider(Map.of()).send(config, "user@example.com", "Hi", "text", null));
    assertThat(e.getMessage(), containsString("Error when attempting to send the email"));
  }

  @Test
  void anInvalidRecipientIsRejected() {
    assertThrows(
        EmailException.class,
        () -> provider(Map.of()).send(smtp(), "not-an-address", "Hi", "text", null));
  }

  @Test
  void aNonAsciiDomainIsRejectedUnlessLegacyConversionIsAllowed() throws Exception {
    EmailException e =
        assertThrows(
            EmailException.class,
            () -> provider(Map.of()).send(smtp(), "user@bücher.example", "Hi", "text", null));
    assertThat(e.getMessage(), containsString("non-ASCII"));

    new OverridableEmailSenderProvider(session, authenticators, Map.of(), 100, true)
        .send(smtp(), "user@bücher.example", "Hi", "text", null);
    assertThat(onlyMessage().getAllRecipients()[0].toString(), is("user@xn--bcher-kva.example"));
  }

  @Test
  void utf8AddressesNeedAServerThatSupportsSmtpUtf8() {
    Map<String, String> config = smtp();
    config.put(EmailSenderProvider.CONFIG_ALLOW_UTF8, "true");

    EmailException e =
        assertThrows(
            EmailException.class,
            () -> provider(Map.of()).send(config, "üser@example.com", "Hi", "text", null));
    assertThat(e.getCause(), notNullValue());
    assertThat(e.getCause().getMessage(), containsString("SMTPUTF8"));
  }

  @Test
  void validateChecksTheSenderAndReplyToAddresses() {
    OverridableEmailSenderProvider provider = provider(Map.of());

    assertDoesNotThrow(
        () -> provider.validate(Map.of("from", "a@example.com", "replyTo", "b@example.com")));
    assertDoesNotThrow(() -> provider.validate(Map.of("from", "a@example.com")));
    assertThrows(EmailException.class, () -> provider.validate(Map.of("from", "nope")));
    assertThrows(
        EmailException.class,
        () -> provider.validate(Map.of("from", "a@example.com", "replyTo", "nope")));
  }

  @Test
  void legacyIdnConversionIsOffByDefault() {
    assertThat(provider(Map.of()).isAllowLegacyIdnConversion(), is(false));
    provider(Map.of()).close();
  }

  private static String today() {
    return new java.text.SimpleDateFormat("yyyy-MM-dd").format(new java.util.Date());
  }
}
