package io.phasetwo.keycloak.email;

import static org.keycloak.utils.StringUtil.isNotBlank;

import jakarta.mail.Address;
import jakarta.mail.Message;
import jakarta.mail.MessagingException;
import jakarta.mail.Multipart;
import jakarta.mail.Session;
import jakarta.mail.Transport;
import jakarta.mail.internet.AddressException;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeBodyPart;
import jakarta.mail.internet.MimeMessage;
import jakarta.mail.internet.MimeMultipart;
import jakarta.mail.internet.MimeUtility;
import java.io.UnsupportedEncodingException;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Map;
import java.util.Properties;
import java.util.concurrent.TimeUnit;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import lombok.extern.jbosslog.JBossLog;
import org.eclipse.angus.mail.smtp.SMTPTransport;
import org.infinispan.Cache;
import org.keycloak.common.enums.HostnameVerificationPolicy;
import org.keycloak.connections.infinispan.InfinispanConnectionProvider;
import org.keycloak.email.EmailAuthenticator;
import org.keycloak.email.EmailException;
import org.keycloak.email.EmailSenderProvider;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.UserModel;
import org.keycloak.services.ServicesLogger;
import org.keycloak.truststore.JSSETruststoreConfigurator;
import org.keycloak.utils.EmailValidationUtil;
import org.keycloak.utils.SMTPUtil;

@JBossLog
public class OverridableEmailSenderProvider implements EmailSenderProvider {

  private final KeycloakSession session;
  private final Map<String, String> conf;
  private final Integer maxEmails;
  private final String cacheKey;
  private Cache<String, Integer> counterCache;

  private static final String SUPPORTED_SSL_PROTOCOLS = getSupportedSslProtocols();
  private final Map<EmailAuthenticator.AuthenticatorType, EmailAuthenticator> authenticators;
  private final boolean allowLegacyIdnConversion;

  public OverridableEmailSenderProvider(
      KeycloakSession session,
      Map<EmailAuthenticator.AuthenticatorType, EmailAuthenticator> authenticators,
      Map<String, String> conf,
      Integer maxEmails) {
    this(session, authenticators, conf, maxEmails, false);
  }

  public OverridableEmailSenderProvider(
      KeycloakSession session,
      Map<EmailAuthenticator.AuthenticatorType, EmailAuthenticator> authenticators,
      Map<String, String> conf,
      Integer maxEmails,
      boolean allowLegacyIdnConversion) {
    this.session = session;
    this.allowLegacyIdnConversion = allowLegacyIdnConversion;
    this.authenticators = authenticators;
    this.conf = conf;
    this.maxEmails = maxEmails;
    this.cacheKey = getCacheKey();
    try {
      this.counterCache =
          session.getProvider(InfinispanConnectionProvider.class).getCache("counterCache", true);
    } catch (Exception e) {
      log.debugf("Error loading counterCache %s", e);
    }
  }

  @Override
  public void validate(Map<String, String> config) throws EmailException {
    log.debugf("validate %s", config);
    // just static configuration checking here, not really testing email
    checkFromAddress(config.get("from"), isAllowUTF8(config));
    String replyTo = config.get("replyTo");
    if (isNotBlank(replyTo)) {
      checkReplyToAddress(replyTo, isAllowUTF8(config));
    }
  }

  @Override
  @SuppressWarnings("removal")
  public boolean isAllowLegacyIdnConversion() {
    return allowLegacyIdnConversion;
  }

  @Override
  public void close() {}

  private boolean useRealmConfig(Map<String, String> config) {
    return (!config.isEmpty() && config.containsKey("host"));
  }

  private String getCacheKey() {
    if (session.getContext().getRealm() != null) {
      SimpleDateFormat formatter = new SimpleDateFormat("yyyy-MM-dd");
      return String.format(
          "ext-email-override-emailCounter-%s-%s",
          session.getContext().getRealm().getName(), formatter.format(new Date()));
    } else {
      return null;
    }
  }

  private boolean canSend() {
    if (cacheKey == null || counterCache == null) return true;
    Integer count = counterCache.get(cacheKey);
    log.infof("Count for %s is %d / %d", cacheKey, count, maxEmails);
    if (count == null || count <= maxEmails) return true;
    else return false;
  }

  private Integer increment() {
    if (cacheKey == null || counterCache == null) return 0;
    else
      return counterCache.compute(
          cacheKey, (key, value) -> (value == null) ? 1 : value + 1, 1, TimeUnit.DAYS);
  }

  @Override
  public void send(
      Map<String, String> config, UserModel user, String subject, String textBody, String htmlBody)
      throws EmailException {
    if (useRealmConfig(config)) {
      log.debug("Using customer override email sender");
      doSend(config, user, subject, textBody, htmlBody);
    } else {
      if (canSend()) {
        doSend(conf, user, subject, textBody, htmlBody);
        Integer count = increment();
        log.infof("Email count %d for %s", count, cacheKey);
      } else {
        log.infof("Unable to send email for limit %d %s", maxEmails, cacheKey);
      }
    }
  }

  @Override
  public void send(
      Map<String, String> config, String address, String subject, String textBody, String htmlBody)
      throws EmailException {
    if (useRealmConfig(config)) {
      log.debug("Using customer override email sender");
      doSend(config, address, subject, textBody, htmlBody);
    } else {
      if (canSend()) {
        doSend(conf, address, subject, textBody, htmlBody);
        Integer count = increment();
        log.infof("Email count %d for %s", count, cacheKey);
      } else {
        log.infof("Unable to send email for limit %d %s", maxEmails, cacheKey);
      }
    }
  }

  //////// from DefaultEmailSenderProvider (Keycloak 26.8.3, incl. CVE-2026-133227 fixes)

  public void doSend(
      Map<String, String> config, UserModel user, String subject, String textBody, String htmlBody)
      throws EmailException {
    String address = retrieveEmailAddress(user);
    if (address == null) {
      throw new EmailException("No email address configured for the user");
    }
    doSend(config, address, subject, textBody, htmlBody);
  }

  public void doSend(
      Map<String, String> config, String address, String subject, String textBody, String htmlBody)
      throws EmailException {
    final boolean allowutf8 = isAllowUTF8(config);
    final String convertedAddress = checkUserAddress(address, allowutf8);
    final String from = checkFromAddress(config.get("from"), allowutf8);
    final boolean requiresSmtpUtf8 =
        allowutf8
            && (Boolean.parseBoolean(config.get(CONFIG_REQUIRE_SMTPUTF8_FOR_TEST))
                || containsNonAscii(convertedAddress)
                || containsNonAscii(from)
                || containsNonAscii(config.get("replyTo"))
                || containsNonAscii(config.get("envelopeFrom"))
                || containsNonAscii(config.get("fromDisplayName"))
                || (isNotBlank(config.get("replyTo"))
                    && containsNonAscii(config.get("replyToDisplayName"))));

    Session session = Session.getInstance(buildEmailProperties(config, from));

    Multipart multipart = buildMultipartBody(textBody, htmlBody);
    Message message = buildMessage(session, convertedAddress, from, subject, config, multipart);
    runMessageBuilder(message, multipart);

    try (Transport transport = session.getTransport("smtp")) {

      EmailAuthenticator selectedAuthenticator = selectAuthenticatorBasedOnConfig(config);
      selectedAuthenticator.connect(this.session, config, transport);

      if (requiresSmtpUtf8
          && !(transport instanceof SMTPTransport smtpTransport
              && smtpTransport.supportsExtension("SMTPUTF8"))) {
        throw new EmailException(
            "SMTP server does not advertise SMTPUTF8, which is required for this email");
      }

      transport.sendMessage(message, new InternetAddress[] {new InternetAddress(convertedAddress)});

    } catch (Exception e) {
      ServicesLogger.LOGGER.failedToSendEmail(e);
      throw new EmailException(
          "Error when attempting to send the email to the server. More information is available in the server log.",
          e);
    }
  }

  private Properties buildEmailProperties(Map<String, String> config, String from)
      throws EmailException {
    Properties props = new Properties();

    if (config.containsKey("host")) {
      props.setProperty("mail.smtp.host", config.get("host"));
    }

    if (config.containsKey("port") && config.get("port") != null) {
      props.setProperty("mail.smtp.port", config.get("port"));
    }

    if (isAuthConfigured(config)) {
      props.setProperty("mail.smtp.auth", "true");
    }

    if (isAuthTypeTokenConfigured(config)) {
      props.put("mail.smtp.auth.mechanisms", "XOAUTH2");
    }

    if (isDebugEnabled(config)) {
      props.put("mail.debug", "true");
    }

    if (isSslConfigured(config)) {
      props.setProperty("mail.smtp.ssl.enable", "true");
    }

    if (isStarttlsConfigured(config)) {
      props.setProperty("mail.smtp.starttls.enable", "true");
    }

    if (isSslConfigured(config) || isStarttlsConfigured(config) || isAuthConfigured(config)) {
      props.put("mail.smtp.ssl.protocols", SUPPORTED_SSL_PROTOCOLS);

      setupTruststore(props);
    }

    props.setProperty("mail.smtp.timeout", "10000");
    props.setProperty("mail.smtp.connectiontimeout", "10000");
    props.setProperty("mail.smtp.writetimeout", "10000");

    String envelopeFrom = config.get("envelopeFrom");
    if (isNotBlank(envelopeFrom)) {
      props.setProperty(
          "mail.smtp.from",
          "<>".equals(envelopeFrom)
              ? envelopeFrom
              : checkFromAddress(envelopeFrom, isAllowUTF8(config)));
    }

    final boolean allowutf8 = isAllowUTF8(config);
    if (allowutf8) {
      props.setProperty("mail.mime.allowutf8", "true");
    }

    // Specify 'mail.from' as InternetAddress.getLocalAddress() would otherwise do a
    // InetAddress.getCanonicalHostName
    // and add this as a mail header. This would both be slow, and would reveal internal IP
    // addresses that we don't want.
    // https://jakarta.ee/specifications/mail/2.0/jakarta-mail-spec-2.0#a823
    props.setProperty("mail.from", from);

    return props;
  }

  private Message buildMessage(
      Session session,
      String address,
      String from,
      String subject,
      Map<String, String> config,
      Multipart multipart)
      throws EmailException {

    String fromDisplayName = config.get("fromDisplayName");
    String replyTo = config.get("replyTo");
    String replyToDisplayName = config.get("replyToDisplayName");

    try {
      Message msg = new MimeMessage(session);
      msg.setFrom(toInternetAddress(from, fromDisplayName));
      msg.setReplyTo(new Address[] {toInternetAddress(from, fromDisplayName)});

      if (isNotBlank(replyTo)) {
        msg.setReplyTo(new Address[] {toInternetAddress(replyTo, replyToDisplayName)});
      }

      msg.setHeader("To", address);
      msg.setSubject(MimeUtility.encodeText(subject, StandardCharsets.UTF_8.name(), null));
      msg.setContent(multipart);
      msg.saveChanges();
      msg.setSentDate(new Date());

      return msg;
    } catch (UnsupportedEncodingException e) {
      throw new EmailException("Failed to encode email address", e);
    } catch (AddressException e) {
      throw new EmailException("Invalid email address format", e);
    } catch (MessagingException e) {
      throw new EmailException("MessagingException occurred", e);
    }
  }

  private void runMessageBuilder(Message msg, Multipart multipart) throws EmailException {
    MessageBuilderProvider mb = null;
    try {
      mb = session.getProvider(MessageBuilderProvider.class);
    } catch (Exception e) {
      log.debug("Can't load MessageBuilderProvider", e);
      return;
    }
    log.debugf("Running MessageBuilder with %s %s", msg, multipart);
    mb.updateMessage(msg, multipart);
  }

  private Multipart buildMultipartBody(String textBody, String htmlBody) throws EmailException {
    Multipart multipart = new MimeMultipart("alternative");

    try {
      if (textBody != null) {
        MimeBodyPart textPart = new MimeBodyPart();
        textPart.setText(textBody, "UTF-8");
        multipart.addBodyPart(textPart);
      }

      if (htmlBody != null) {
        MimeBodyPart htmlPart = new MimeBodyPart();
        htmlPart.setContent(htmlBody, "text/html; charset=UTF-8");
        multipart.addBodyPart(htmlPart);
      }
    } catch (MessagingException e) {
      throw new EmailException("Error encoding email body parts", e);
    }

    return multipart;
  }

  private EmailAuthenticator selectAuthenticatorBasedOnConfig(Map<String, String> config) {
    if (isAuthConfigured(config)) {
      String authType = config.getOrDefault("authType", "basic");
      return authenticators.get(
          EmailAuthenticator.AuthenticatorType.valueOf(authType.toUpperCase()));
    }

    return authenticators.get(EmailAuthenticator.AuthenticatorType.NONE);
  }

  private static boolean isStarttlsConfigured(Map<String, String> config) {
    return "true".equals(config.get("starttls"));
  }

  private static boolean isSslConfigured(Map<String, String> config) {
    return "true".equals(config.get("ssl"));
  }

  private static boolean isAllowUTF8(Map<String, String> config) {
    return "true".equals(config.get(CONFIG_ALLOW_UTF8));
  }

  private static boolean containsNonAscii(String value) {
    return value != null && value.chars().anyMatch(c -> c > 127);
  }

  private static boolean isDebugEnabled(Map<String, String> config) {
    return "true".equals(config.get("debug"));
  }

  private boolean isAuthConfigured(Map<String, String> config) {
    return "true".equals(config.get("auth"));
  }

  private boolean isAuthTypeTokenConfigured(Map<String, String> config) {
    return "token".equals(config.get("authType"));
  }

  private String checkUserAddress(String address, boolean allowutf8) throws EmailException {
    return convertEmail(address, allowutf8, "user");
  }

  private String checkFromAddress(String from, boolean allowutf8) throws EmailException {
    return convertEmail(from, allowutf8, "sender");
  }

  private String checkReplyToAddress(String replyTo, boolean allowutf8) throws EmailException {
    return convertEmail(replyTo, allowutf8, "reply-to");
  }

  private String convertEmail(String email, boolean allowutf8, String type) throws EmailException {
    if (!EmailValidationUtil.isValidEmail(email)) {
      throw new EmailException(String.format("Invalid %s address '%s'", type, email));
    }

    if (allowutf8) {
      // if allowutf8 the extension will manage both parts
      return email;
    }

    // check domain
    final String domain = email.substring(email.lastIndexOf('@') + 1);
    if (!allowLegacyIdnConversion && !domain.chars().allMatch(c -> c < 128)) {
      throw new EmailException(
          String.format(
              "Email domain in %s address '%s' contains non-ASCII characters. Enable 'Allow UTF-8' and use an SMTPUTF8-capable server to send to this address, or configure the address with its correct ASCII-compatible domain.",
              type, email));
    }

    // if no allowutf8 and legacy, do the IDN conversion over the domain part
    final String convertedEmail = SMTPUtil.convertIDNEmailAddress(email);
    if (convertedEmail == null) {
      throw new EmailException(
          String.format(
              "Email domain in %s address '%s' cannot be safely converted to ASCII. Enable 'Allow UTF-8' and use an SMTPUTF8-capable server, or provide the domain in its correct ASCII-compatible form.",
              type, email));
    }

    if (!convertedEmail.chars().allMatch(c -> c < 128)) {
      // now if there are non-ascii characters, we should send an error
      throw new EmailException(
          String.format(
              "Invalid %s address '%s'. If the address contains UTF-8 characters in the local part please ensure the SMTP server supports the SMTPUTF8 extension and enable 'Allow UTF-8' in the email realm configuration.",
              type, email));
    }

    return convertedEmail;
  }

  protected InternetAddress toInternetAddress(String email, String displayName)
      throws UnsupportedEncodingException, AddressException, EmailException {
    if (email == null || "".equals(email.trim())) {
      throw new EmailException("Please provide a valid address", null);
    }
    if (displayName == null || "".equals(displayName.trim())) {
      return new InternetAddress(email);
    }
    return new InternetAddress(email, displayName, "utf-8");
  }

  protected String retrieveEmailAddress(UserModel user) {
    return user.getEmail();
  }

  private void setupTruststore(Properties props) {
    JSSETruststoreConfigurator configurator = new JSSETruststoreConfigurator(session);

    SSLSocketFactory factory = configurator.getSSLSocketFactory();
    if (factory != null) {
      props.put("mail.smtp.ssl.socketFactory", factory);
      if (configurator.getProvider().getPolicy() == HostnameVerificationPolicy.ANY) {
        props.setProperty("mail.smtp.ssl.trust", "*");
        props.put(
            "mail.smtp.ssl.checkserveridentity",
            Boolean.FALSE
                .toString()); // this should be the default but seems to be impl specific, so set it
        // explicitly just to be sure
      } else {
        props.put("mail.smtp.ssl.checkserveridentity", Boolean.TRUE.toString());
      }
    }
  }

  private static String getSupportedSslProtocols() {
    try {
      String[] protocols = SSLContext.getDefault().getSupportedSSLParameters().getProtocols();
      if (protocols != null) {
        return String.join(" ", protocols);
      }
    } catch (Exception e) {
      log.warn("Failed to get list of supported SSL protocols", e);
    }
    return null;
  }
}
