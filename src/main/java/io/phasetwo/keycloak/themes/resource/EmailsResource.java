package io.phasetwo.keycloak.themes.resource;

import static io.phasetwo.keycloak.themes.theme.AttributeTheme.templateKey;
import static jakarta.ws.rs.core.MediaType.MULTIPART_FORM_DATA_TYPE;

import com.google.common.collect.ImmutableMap;
import io.phasetwo.keycloak.themes.theme.AttributeOverlayTheme;
import io.phasetwo.keycloak.themes.theme.AttributeTheme;
import io.phasetwo.keycloak.themes.theme.MustacheProvider;
import jakarta.ws.rs.BadRequestException;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.ForbiddenException;
import jakarta.ws.rs.FormParam;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.InternalServerErrorException;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.MultivaluedMap;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.extern.jbosslog.JBossLog;
import org.keycloak.http.FormPartValue;
import org.keycloak.http.HttpRequest;
import org.keycloak.models.KeycloakSession;
import org.keycloak.theme.Theme;
import org.keycloak.utils.StringUtil;

@JBossLog
public class EmailsResource extends AbstractAdminResource {

  public EmailsResource(KeycloakSession session) {
    super(session);
  }

  public static final Map<String, Object> EMAIL_TEMPLATES =
      new ImmutableMap.Builder<String, Object>()
          .put("email-verification", "Verification")
          .put("event-login_error", "Login error")
          .put("event-update_password", "Update Password")
          .put("executeActions", "Execute Required Actions")
          .put("password-reset", "Password Reset")
          .put("email-update-confirmation", "Update confirmation")
          .put("email-verification-with-code", "Verification with code")
          .put("event-remove_totp", "Remove OTP")
          .put("event-update_totp", "Update OTP")
          .put("identity-provider-link", "Link to Identity Provider")
          .put("magic-link-email", "Magic link")
          .put("invitation-email", "Organization invitation")
          .put("otp-email", "OTP Code")
          .put("magic-link-continuation-email", "Magic link continuation")
          .build();

  @GET
  @Produces(MediaType.APPLICATION_JSON)
  @Path("templates")
  public Map<String, Object> listEmailTemplates(
      @Context HttpHeaders headers, @Context UriInfo uriInfo) {
    if (!permissions.realm().canViewRealm()) {
      throw new ForbiddenException("Get email templates requires view-realm");
    }
    return EMAIL_TEMPLATES;
  }

  /**
   * Path of the template a realm's override stands in for, and therefore the attribute key it is
   * stored under. A theme rendered with FreeMarker (phasetwo-ui) is keyed on {@code .ftl}, the
   * legacy mustache themes on {@code .mustache}, so an override is always the same kind of thing as
   * the template it replaces.
   */
  private String getTemplatePath(Theme theme, String templateType, String templateName) {
    String extension = "mustache";
    try {
      if (theme != null && !MustacheProvider.rendersWithMustache(theme, templateName + ".ftl")) {
        extension = "ftl";
      }
    } catch (IOException e) {
      log.debugf("Error resolving the engine for %s, assuming mustache", templateName);
    }
    return String.format("%s/%s.%s", templateType, templateName, extension);
  }

  /**
   * The editable part of a FreeMarker body: what sits inside {@code <@layout.emailLayout>}, with the
   * generated header comment, the {@code <#ftl>} directive and the layout import removed. The admin
   * edits the action content; the shell stays the theme's, and AttributeOverlayTheme puts the
   * content back inside it when rendering.
   */
  static String editableContent(String templatePath, String template) {
    if (!templatePath.endsWith(".ftl")) return template;
    Matcher m = FTL_LAYOUT_BODY.matcher(template);
    if (m.find()) return m.group(1).trim();
    return FTL_PREAMBLE.matcher(template).replaceAll("").trim();
  }

  private static final Pattern FTL_LAYOUT_BODY =
      Pattern.compile("<@layout\\.emailLayout>(.*)</@layout\\.emailLayout>", Pattern.DOTALL);

  private static final Pattern FTL_PREAMBLE =
      Pattern.compile("(?s)^\\s*(<#ftl[^>]*>|<#--.*?-->|<#import[^>]*>)\\s*", Pattern.MULTILINE);

  private boolean templateExists(String templateName) {
    return (EMAIL_TEMPLATES.get(templateName) != null);
  }

  private Theme getEmailThemeForRealm(KeycloakSession session) throws IOException {
    log.debugf("get email theme for realm %s", realm.getName());
    session.setAttribute(AttributeTheme.REALM_ATTRIBUTE_KEY, realm.getName());
    String emailTheme = realm.getEmailTheme();
    Theme theme =
        StringUtil.isBlank(emailTheme)
            ? session.theme().getTheme(Theme.Type.EMAIL)
            : session.theme().getTheme(emailTheme, Theme.Type.EMAIL);
    // Overlay the realm-attribute overrides so a saved template reads back as saved, whatever
    // email theme the realm is on.
    return AttributeOverlayTheme.wrap(theme);
  }

  @GET
  @Produces(MediaType.TEXT_PLAIN)
  @Path("templates/{templateType}/{templateName}")
  public String getEmailTemplate(
      @PathParam("templateType") String templateType,
      @PathParam("templateName") String templateName) {
    if (!permissions.realm().canViewRealm()) {
      throw new ForbiddenException("Get email template requires view-realm");
    }
    if (!templateExists(templateName)) {
      throw new NotFoundException(templateName + " not found");
    }
    try {
      Theme theme = getEmailThemeForRealm(session);
      String templatePath = getTemplatePath(theme, templateType, templateName);
      log.debugf("getEmailTempate for %s", templatePath);
      if (theme == null || theme.getTemplate(templatePath) == null) {
        throw new NotFoundException(
            String.format(
                "Template %s not found in email theme %s", templatePath, realm.getEmailTheme()));
      }
      return editableContent(templatePath, MustacheProvider.templateToString(templatePath, theme));
    } catch (IOException e) {
      throw new NotFoundException("Unable to get template " + templateName, e);
    }
  }

  /**
   * The messages a template's copy comes from, for the admin UI to edit as text: the subject, then
   * every {@code msg("key", ...)} the HTML and text bodies render. Each entry carries the theme's
   * text for the locale ({@code defaultValue}), the realm's localization override if it has one
   * ({@code value}), and the names of the arguments that fill its {@code {0}}, {@code {1}}, ...
   * placeholders.
   *
   * <p>Overrides are read from, and saved by the UI to, Keycloak's realm localization texts, which
   * take precedence over the theme on both the FreeMarker and the mustache rendering paths. A
   * mustache body writes its copy inline, so for the legacy themes only the subject is listed.
   */
  @GET
  @Produces(MediaType.APPLICATION_JSON)
  @Path("templates/{templateName}/messages")
  public Map<String, Object> getEmailTemplateMessages(
      @PathParam("templateName") String templateName, @QueryParam("locale") String localeParam) {
    if (!permissions.realm().canViewRealm()) {
      throw new ForbiddenException("Get email template messages requires view-realm");
    }
    if (!templateExists(templateName)) {
      throw new NotFoundException(templateName + " not found");
    }
    String locale = StringUtil.isNotBlank(localeParam) ? localeParam.trim() : defaultLocale();
    try {
      Theme theme = getEmailThemeForRealm(session);
      Properties defaults = theme.getMessages(Locale.forLanguageTag(locale));
      Map<String, String> overrides = realm.getRealmLocalizationTextsByLocale(locale);

      List<Map<String, Object>> messages = new ArrayList<>();
      Set<String> seen = new HashSet<>();
      for (EmailMessageRefs.Ref ref :
          EmailMessageRefs.SUBJECTS.getOrDefault(templateName, List.of())) {
        if (seen.add(ref.key())) messages.add(message(ref, "subject", defaults, overrides));
      }
      for (String type : new String[] {"html", "text"}) {
        String path = getTemplatePath(theme, type, templateName);
        if (!path.endsWith(".ftl") || theme.getTemplate(path) == null) continue;
        for (EmailMessageRefs.Ref ref :
            EmailMessageRefs.find(MustacheProvider.templateToString(path, theme))) {
          if (seen.add(ref.key())) messages.add(message(ref, type, defaults, overrides));
        }
      }

      Map<String, Object> out = new LinkedHashMap<>();
      out.put("templateName", templateName);
      out.put("locale", locale);
      out.put("messages", messages);
      return out;
    } catch (IOException e) {
      throw new NotFoundException("Unable to get messages for template " + templateName, e);
    }
  }

  private String defaultLocale() {
    String l = realm.getDefaultLocale();
    return StringUtil.isNotBlank(l) ? l : Locale.ENGLISH.toLanguageTag();
  }

  private static Map<String, Object> message(
      EmailMessageRefs.Ref ref, String usage, Properties defaults, Map<String, String> overrides) {
    List<String> names = new ArrayList<>();
    Set<String> used = new HashSet<>();
    for (int i = 0; i < ref.args().size(); i++) {
      String name = EmailMessageRefs.argName(ref.args().get(i), i);
      if (!used.add(name)) {
        name = name + i;
        used.add(name);
      }
      names.add(name);
    }
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("key", ref.key());
    m.put("usage", usage);
    m.put("args", names);
    m.put("defaultValue", defaults == null ? null : defaults.getProperty(ref.key()));
    m.put("value", overrides == null ? null : overrides.get(ref.key()));
    return m;
  }

  @PUT
  @Path("templates/{templateType}/{templateName}")
  @Consumes(MediaType.MULTIPART_FORM_DATA)
  public Response updateEmailTemplate(
      @PathParam("templateType") String templateType,
      @PathParam("templateName") String templateName,
      @FormParam("noop") String noop) {
    if (!permissions.realm().canManageRealm()) {
      throw new ForbiddenException("Update email template requires manage-realm");
    }
    if (!templateExists(templateName)) {
      throw new NotFoundException(templateName + " not found");
    }

    MultivaluedMap<String, FormPartValue> formDataMap =
        session.getContext().getHttpRequest().getMultiPartFormParameters();
    if (log.isTraceEnabled()) {
      HttpRequest req = session.getContext().getHttpRequest();
      log.tracef("mediaType %s", req.getHttpHeaders().getMediaType());
      log.tracef("contentType %s", req.getHttpHeaders().getHeaderString("content-type"));
      MediaType mediaType = req.getHttpHeaders().getMediaType();
      log.tracef("isCompatible %b", MULTIPART_FORM_DATA_TYPE.isCompatible(mediaType));
      log.tracef("hasBoundary %b", mediaType.getParameters().containsKey("boundary"));
      if (formDataMap != null) {
        log.tracef("formDataMap %s", formDataMap);
        for (String k : formDataMap.keySet()) {
          log.tracef("key %s", k);
        }
      }
    }

    if (!formDataMap.containsKey("template")) {
      throw new BadRequestException("No template part present");
    }

    String key;
    try {
      key =
          templateKey(getTemplatePath(getEmailThemeForRealm(session), templateType, templateName));
    } catch (IOException e) {
      throw new InternalServerErrorException("Error resolving email theme for " + templateName, e);
    }

    try {
      String template = formDataMap.getFirst("template").asString();
      log.debugf("setting realm attribute %s to %s", key, template);
      realm.setAttribute(key, template);
      return Response.noContent().build();
    } catch (Exception e) {
      throw new InternalServerErrorException("Error updating attribute for template " + key, e);
    }
  }
}
