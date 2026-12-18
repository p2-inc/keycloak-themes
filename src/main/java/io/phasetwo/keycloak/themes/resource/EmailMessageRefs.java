package io.phasetwo.keycloak.themes.resource;

import com.google.common.collect.ImmutableList;
import com.google.common.collect.ImmutableMap;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Finds the message keys an email template renders, so the admin UI can offer the copy itself for
 * editing instead of the template that wraps it.
 *
 * <p>A FreeMarker template pulls its text from the message bundle with {@code msg("key", arg0,
 * arg1, ...)}; the arguments fill the {@code {0}}, {@code {1}}, ... placeholders of the message. The
 * argument expressions are reported alongside the key so the UI can show what each placeholder
 * stands for. Mustache templates carry their copy inline and yield no references.
 *
 * <p>Subjects are not in the templates: the code that sends each email names the subject key and
 * its arguments, so they are listed here per template.
 */
public final class EmailMessageRefs {

  private EmailMessageRefs() {}

  /** One message a template uses: its key and the expressions passed as its arguments. */
  public record Ref(String key, List<String> args) {}

  /**
   * Subject keys and their argument names, as passed by the sender of each email: Keycloak's
   * FreeMarkerEmailTemplateProvider, keycloak-orgs (invitation) and keycloak-magic-link (magic
   * link, OTP). Templates whose sender is not known here get no subject entry.
   */
  public static final Map<String, List<Ref>> SUBJECTS =
      new ImmutableMap.Builder<String, List<Ref>>()
          .put("email-verification", subject("emailVerificationSubject"))
          .put("password-reset", subject("passwordResetSubject"))
          .put("executeActions", subject("executeActionsSubject"))
          .put("email-update-confirmation", subject("emailUpdateConfirmationSubject"))
          .put(
              "identity-provider-link",
              subject("identityProviderLinkSubject", "identityProviderDisplayName"))
          .put("event-login_error", subject("eventLoginErrorSubject"))
          .put("event-update_password", subject("eventUpdatePasswordSubject"))
          .put("event-remove_totp", subject("eventRemoveTotpSubject"))
          .put("event-update_totp", subject("eventUpdateTotpSubject"))
          .put(
              "invitation-email",
              subject("invitationEmailSubject", "realmName", "orgName", "inviterName"))
          .put("magic-link-email", subject("magicLinkSubject", "realmName", "clientName"))
          .put(
              "magic-link-continuation-email",
              subject("magicLinkContinuationSubject", "realmName", "clientName"))
          .put(
              "otp-email",
              ImmutableList.of(
                  new Ref("otpSubject", ImmutableList.of("realmName", "clientName", "code")),
                  new Ref(
                      "otpSubjectWithCode", ImmutableList.of("realmName", "clientName", "code"))))
          .build();

  private static List<Ref> subject(String key, String... args) {
    return ImmutableList.of(new Ref(key, ImmutableList.copyOf(args)));
  }

  /** {@code msg(} not preceded by an identifier character, then the quoted key. */
  private static final Pattern MSG_CALL = Pattern.compile("(?<![\\w.])msg\\(\\s*\"([^\"\\\\]+)\"");

  /**
   * The {@code msg("...")} calls in a template, in order of first use, one entry per key. A call
   * whose argument list cannot be parsed (unbalanced parentheses) is reported with no arguments.
   */
  public static List<Ref> find(String template) {
    Map<String, Ref> refs = new LinkedHashMap<>();
    if (template == null) return new ArrayList<>();
    Matcher m = MSG_CALL.matcher(template);
    while (m.find()) {
      String key = m.group(1);
      if (refs.containsKey(key)) continue;
      refs.put(key, new Ref(key, parseArgs(template, m.end())));
    }
    return new ArrayList<>(refs.values());
  }

  /**
   * The comma-separated arguments that follow the key, up to the call's closing parenthesis.
   * Commas inside nested calls or string literals do not split.
   */
  static List<String> parseArgs(String s, int from) {
    List<String> args = new ArrayList<>();
    StringBuilder cur = null; // null until the first top-level comma after the key
    int depth = 0;
    char quote = 0;
    for (int i = from; i < s.length(); i++) {
      char c = s.charAt(i);
      if (quote != 0) {
        if (c == '\\' && i + 1 < s.length()) {
          if (cur != null) cur.append(c).append(s.charAt(i + 1));
          i++;
          continue;
        }
        if (c == quote) quote = 0;
        if (cur != null) cur.append(c);
        continue;
      }
      if (c == '"' || c == '\'') {
        quote = c;
        if (cur != null) cur.append(c);
      } else if (c == '(') {
        depth++;
        if (cur != null) cur.append(c);
      } else if (c == ')') {
        if (depth == 0) {
          if (cur != null) args.add(cur.toString().trim());
          return args;
        }
        depth--;
        if (cur != null) cur.append(c);
      } else if (c == ',' && depth == 0) {
        if (cur != null) args.add(cur.toString().trim());
        cur = new StringBuilder();
      } else if (cur != null) {
        cur.append(c);
      }
    }
    return new ArrayList<>();
  }

  private static final Pattern IDENTIFIER = Pattern.compile("[A-Za-z_][\\w.]*");
  private static final Pattern CALL = Pattern.compile("([A-Za-z_]\\w*)\\s*\\(.*", Pattern.DOTALL);

  /**
   * A short name for an argument expression, for display: an identifier as-is ({@code realmName},
   * {@code event.date}), a call by its function name ({@code linkExpirationFormatter}), anything
   * else by its position.
   */
  public static String argName(String expression, int index) {
    String e = expression.trim();
    if (IDENTIFIER.matcher(e).matches()) return e;
    Matcher m = CALL.matcher(e);
    if (m.matches()) return m.group(1);
    return "arg" + index;
  }
}
