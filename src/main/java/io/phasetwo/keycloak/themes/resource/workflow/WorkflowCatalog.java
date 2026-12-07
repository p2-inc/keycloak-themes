package io.phasetwo.keycloak.themes.resource.workflow;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.extern.jbosslog.JBossLog;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.KeycloakSessionFactory;
import org.keycloak.models.RealmModel;
import org.keycloak.models.RequiredActionProviderModel;
import org.keycloak.models.workflow.ResourceType;
import org.keycloak.models.workflow.WorkflowConditionProvider;
import org.keycloak.models.workflow.WorkflowConditionProviderFactory;
import org.keycloak.models.workflow.WorkflowEventProvider;
import org.keycloak.models.workflow.WorkflowEventProviderFactory;
import org.keycloak.models.workflow.WorkflowStepProvider;
import org.keycloak.models.workflow.WorkflowStepProviderFactory;
import org.keycloak.provider.ProviderConfigProperty;
import org.keycloak.provider.ProviderFactory;

/**
 * Describes the building blocks of a workflow definition for the visual builder in the admin UI.
 *
 * <p>{@code serverinfo} lists the ids of the {@code workflow-event}, {@code workflow-condition}
 * and {@code workflow-step} providers and the help text of the steps, but nothing a form can be
 * built from: which resource type an event or condition applies to, whether it takes an argument,
 * or which {@code with:} keys a step reads. The providers do not declare their parameters either
 * ({@link WorkflowStepProviderFactory#getConfigProperties()} is empty for every stock step), so
 * this combines what can be discovered at runtime with a table of the stock providers' arguments.
 * A provider that is not in the table (a custom extension) is still listed, with its help text and
 * any config properties it declares, and the builder edits its {@code with:} block as free
 * key/value pairs.
 */
@JBossLog
public final class WorkflowCatalog {

  private WorkflowCatalog() {}

  // ---------- representation ----------

  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Catalog(
      List<EventDescriptor> events,
      List<ConditionDescriptor> conditions,
      List<StepDescriptor> steps,
      List<String> requiredActions) {}

  /** The argument an event or condition takes in parentheses, e.g. {@code has-role(admin)}. */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Argument(String label, String placeholder, boolean required, String lookup) {}

  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record EventDescriptor(
      String id,
      String label,
      String description,
      String resourceType,
      Argument argument,
      boolean known) {}

  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ConditionDescriptor(
      String id,
      String label,
      String description,
      String resourceType,
      Argument argument,
      boolean known) {}

  /**
   * One key of a step's {@code with:} block. {@code type} is one of text, textarea, select, list,
   * number, boolean or kv (any number of free key/value pairs, as set-user-attribute takes).
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Param(
      String key,
      String label,
      String type,
      boolean required,
      String placeholder,
      String help,
      List<String> options,
      String lookup) {}

  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record StepDescriptor(
      String id,
      String label,
      String description,
      List<String> resourceTypes,
      String category,
      String tone,
      List<Param> params,
      String note,
      boolean known) {}

  // ---------- table of the stock providers ----------

  private record EventInfo(String label, String description, Argument argument) {}

  private record StepInfo(String label, String description, String tone, List<Param> params) {}

  private static final String LIST_HELP =
      "One or more, comma separated. Several values are sent as a YAML list.";

  private static Argument arg(String label, String placeholder, boolean required, String lookup) {
    return new Argument(label, placeholder, required, lookup);
  }

  private static Param param(
      String key, String label, String type, boolean required, String placeholder, String help) {
    return new Param(key, label, type, required, placeholder, help, null, null);
  }

  private static Param lookupParam(
      String key,
      String label,
      String type,
      boolean required,
      String placeholder,
      String help,
      String lookup) {
    return new Param(key, label, type, required, placeholder, help, null, lookup);
  }

  static final Map<String, EventInfo> EVENTS = new LinkedHashMap<>();
  static final Map<String, EventInfo> CONDITIONS = new LinkedHashMap<>();
  static final Map<String, StepInfo> STEPS = new LinkedHashMap<>();

  static {
    EVENTS.put(
        "user-created", new EventInfo("User created", "A user is added to the realm.", null));
    EVENTS.put(
        "user-authenticated",
        new EventInfo(
            "User authenticated",
            "A user authenticates to the realm.",
            arg("Client ID (optional)", "account-console", false, "client")));
    EVENTS.put(
        "user-group-membership-added",
        new EventInfo(
            "Joined group",
            "A user joins a group.",
            arg("Group name or path", "/Contractors", true, "group")));
    EVENTS.put(
        "user-group-membership-removed",
        new EventInfo(
            "Left group",
            "A user is removed from a group.",
            arg("Group name or path", "/Contractors", true, "group")));
    EVENTS.put(
        "user-role-granted",
        new EventInfo(
            "Role granted",
            "A role is granted to a user.",
            arg("Role name", "admin", true, "role")));
    EVENTS.put(
        "user-role-revoked",
        new EventInfo(
            "Role revoked",
            "A role is revoked from a user.",
            arg("Role name", "admin", true, "role")));
    EVENTS.put(
        "user-federated-identity-added",
        new EventInfo(
            "Identity provider linked",
            "A user is federated, or the account is linked to an identity provider.",
            arg("Identity provider alias (optional)", "google", false, "idp")));
    EVENTS.put(
        "user-federated-identity-removed",
        new EventInfo(
            "Identity provider unlinked",
            "A user's federated identity is removed or unlinked.",
            arg("Identity provider alias (optional)", "google", false, "idp")));
    EVENTS.put(
        "client-created", new EventInfo("Client created", "A client is added to the realm.", null));
    EVENTS.put(
        "client-authenticated",
        new EventInfo("Client authenticated", "A client authenticates to the realm.", null));

    CONDITIONS.put(
        "has-user-attribute",
        new EventInfo(
            "Has attribute",
            "The user has an attribute, optionally with a given value.",
            arg("name or name=value", "department=engineering", true, null)));
    CONDITIONS.put(
        "has-role",
        new EventInfo(
            "Has role", "The user is granted a role.", arg("Role name", "admin", true, "role")));
    CONDITIONS.put(
        "is-member-of",
        new EventInfo(
            "Is member of",
            "The user is a member of a group.",
            arg("Group name or path", "/Engineering", true, "group")));
    CONDITIONS.put(
        "has-identity-provider-link",
        new EventInfo(
            "Has identity provider link",
            "The user is linked to an identity provider.",
            arg("Identity provider alias", "google", true, "idp")));

    STEPS.put(
        "notify-user",
        new StepInfo(
            "Notify user",
            "Send the user an email.",
            "notify",
            List.of(
                param("subject", "Subject", "text", false, "Welcome!", null),
                param(
                    "message",
                    "Message (text or HTML)",
                    "textarea",
                    false,
                    "<p>Hi ${user.firstName},</p>",
                    "Supports ${user.firstName}, ${realm.displayName},"
                        + " ${workflow.daysUntilNextStep} and others."),
                param("to", "To (optional)", "text", false, "the user's email address", null))));
    STEPS.put(
        "grant-role",
        new StepInfo(
            "Grant role",
            "Grant one or more roles.",
            null,
            List.of(lookupParam("role", "Roles", "list", true, "developer", LIST_HELP, "role"))));
    STEPS.put(
        "revoke-role",
        new StepInfo(
            "Revoke role",
            "Revoke one or more roles.",
            null,
            List.of(lookupParam("role", "Roles", "list", true, "developer", LIST_HELP, "role"))));
    STEPS.put(
        "join-group",
        new StepInfo(
            "Join group",
            "Add the user to one or more groups.",
            null,
            List.of(
                lookupParam("group", "Groups", "list", true, "/Engineering", LIST_HELP, "group"))));
    STEPS.put(
        "leave-group",
        new StepInfo(
            "Leave group",
            "Remove the user from one or more groups.",
            null,
            List.of(
                lookupParam("group", "Groups", "list", true, "/Engineering", LIST_HELP, "group"))));
    STEPS.put(
        "add-required-action",
        new StepInfo(
            "Add required action",
            "Add a required action to the user.",
            null,
            List.of(
                lookupParam(
                    "action", "Required action", "select", true, null, null, "required-action"))));
    STEPS.put(
        "remove-required-action",
        new StepInfo(
            "Remove required action",
            "Remove a required action from the user.",
            null,
            List.of(
                lookupParam(
                    "action", "Required action", "select", true, null, null, "required-action"))));
    STEPS.put(
        "set-user-attribute",
        new StepInfo(
            "Set attribute",
            "Set one or more attributes on the user.",
            null,
            List.of(param("*", "Attributes", "kv", true, null, null))));
    STEPS.put(
        "remove-user-attribute",
        new StepInfo(
            "Remove attribute",
            "Remove one or more attributes from the user.",
            null,
            List.of(param("attribute", "Attributes", "list", true, "onboarding", LIST_HELP))));
    STEPS.put(
        "unlink-user",
        new StepInfo(
            "Unlink identity provider",
            "Unlink the user from identity providers.",
            null,
            List.of(
                lookupParam(
                    "idp",
                    "Identity provider aliases",
                    "list",
                    true,
                    "* (all)",
                    "Comma separated, or * for every linked provider.",
                    "idp"))));
    STEPS.put(
        "invite-user",
        new StepInfo(
            "Invite user",
            "Email the user an invitation link that runs required actions.",
            "notify",
            List.of(
                lookupParam(
                    "actions",
                    "Required actions",
                    "list",
                    false,
                    "UPDATE_PASSWORD, VERIFY_EMAIL",
                    "Defaults to UPDATE_PASSWORD and VERIFY_EMAIL.",
                    "required-action"),
                lookupParam(
                    "client-id", "Client ID", "text", false, "realm system client", null, "client"),
                param(
                    "redirect-uri",
                    "Redirect URI",
                    "text",
                    false,
                    "https://app.example.com",
                    "Requires client-id."))));
    STEPS.put(
        "disable-user", new StepInfo("Disable user", "Disable the user.", "danger", List.of()));
    STEPS.put(
        "delete-user",
        new StepInfo(
            "Delete user",
            "Delete the user.",
            "danger",
            List.of(
                param(
                    "propagate-to-provider",
                    "Delete from the user federation provider too",
                    "boolean",
                    false,
                    null,
                    "For federated users. Off deletes the local copy only."))));
    STEPS.put(
        "disable-client",
        new StepInfo("Disable client", "Disable the client.", "danger", List.of()));
    STEPS.put(
        "delete-client", new StepInfo("Delete client", "Delete the client.", "danger", List.of()));
    STEPS.put(
        "restart",
        new StepInfo(
            "Restart",
            "Loop back to an earlier step.",
            "flow",
            List.of(
                param(
                    "position",
                    "Restart at step",
                    "number",
                    true,
                    "0",
                    "0-based index into the step chain."))));
  }

  private static final Map<String, String> NOTES =
      Map.of(
          "invite-user",
          "Needs the realm frontendUrl attribute or a full --hostname URL, or Keycloak rejects the"
              + " workflow with a 400.");

  // ---------- assembly ----------

  public static Catalog build(KeycloakSession session, RealmModel realm) {
    KeycloakSessionFactory sf = session.getKeycloakSessionFactory();

    List<EventDescriptor> events =
        sorted(sf.getProviderFactoriesStream(WorkflowEventProvider.class).toList(), EVENTS.keySet())
            .stream()
            .map(f -> describeEvent(session, f))
            .toList();

    List<ConditionDescriptor> conditions =
        sorted(
                sf.getProviderFactoriesStream(WorkflowConditionProvider.class).toList(),
                CONDITIONS.keySet())
            .stream()
            .map(f -> describeCondition(session, f))
            .toList();

    List<String> requiredActions =
        realm
            .getRequiredActionProvidersStream()
            .filter(RequiredActionProviderModel::isEnabled)
            .map(RequiredActionProviderModel::getAlias)
            .filter(Objects::nonNull)
            .toList();

    List<StepDescriptor> steps =
        sorted(sf.getProviderFactoriesStream(WorkflowStepProvider.class).toList(), STEPS.keySet())
            .stream()
            .filter(f -> f instanceof WorkflowStepProviderFactory<?>)
            .map(f -> describeStep((WorkflowStepProviderFactory<?>) f, requiredActions))
            .toList();

    return new Catalog(events, conditions, steps, requiredActions);
  }

  /** Stock providers in the order of the table, then any others by id. */
  private static List<ProviderFactory> sorted(List<ProviderFactory> factories, Set<String> order) {
    List<String> ordered = new ArrayList<>(order);
    Function<ProviderFactory, Integer> rank =
        f -> ordered.contains(f.getId()) ? ordered.indexOf(f.getId()) : Integer.MAX_VALUE;
    return factories.stream()
        .sorted(Comparator.comparing(rank).thenComparing(ProviderFactory::getId))
        .collect(Collectors.toList());
  }

  private static String resourceTypeOf(Object provider) {
    try {
      ResourceType type = null;
      if (provider instanceof WorkflowEventProvider p) type = p.getSupportedResourceType();
      if (provider instanceof WorkflowConditionProvider p) type = p.getSupportedResourceType();
      return type == null ? null : type.name();
    } catch (RuntimeException e) {
      return null;
    }
  }

  private static EventDescriptor describeEvent(KeycloakSession session, ProviderFactory f) {
    String resourceType = null;
    if (f instanceof WorkflowEventProviderFactory<?> ef) {
      try {
        WorkflowEventProvider p = ef.create(session, null);
        resourceType = resourceTypeOf(p);
        p.close();
      } catch (RuntimeException e) {
        log.debugf(e, "Could not resolve the resource type of workflow event %s", f.getId());
      }
    }
    EventInfo info = EVENTS.get(f.getId());
    if (info == null) {
      return new EventDescriptor(
          f.getId(),
          f.getId(),
          null,
          resourceType,
          arg("Argument (optional)", "", false, null),
          false);
    }
    return new EventDescriptor(
        f.getId(), info.label(), info.description(), resourceType, info.argument(), true);
  }

  private static ConditionDescriptor describeCondition(KeycloakSession session, ProviderFactory f) {
    String resourceType = null;
    if (f instanceof WorkflowConditionProviderFactory<?> cf) {
      try {
        WorkflowConditionProvider p = cf.create(session, null);
        resourceType = resourceTypeOf(p);
        p.close();
      } catch (RuntimeException e) {
        log.debugf(e, "Could not resolve the resource type of workflow condition %s", f.getId());
      }
    }
    EventInfo info = CONDITIONS.get(f.getId());
    if (info == null) {
      return new ConditionDescriptor(
          f.getId(), f.getId(), null, resourceType, arg("Argument", "", false, null), false);
    }
    return new ConditionDescriptor(
        f.getId(), info.label(), info.description(), resourceType, info.argument(), true);
  }

  private static StepDescriptor describeStep(
      WorkflowStepProviderFactory<?> f, List<String> requiredActions) {
    List<String> resourceTypes =
        f.getSupportedResourceTypes() == null
            ? List.of()
            : f.getSupportedResourceTypes().stream().map(Enum::name).sorted().toList();
    String category =
        "restart".equals(f.getId())
            ? "flow"
            : resourceTypes.equals(List.of(ResourceType.CLIENTS.name())) ? "client" : "user";
    StepInfo info = STEPS.get(f.getId());
    String description = f.getHelpText();
    if (info == null) {
      List<Param> params = new ArrayList<>();
      List<ProviderConfigProperty> props = f.getConfigProperties();
      if (props != null) props.forEach(p -> params.add(fromConfigProperty(p)));
      return new StepDescriptor(
          f.getId(), f.getId(), description, resourceTypes, category, null, params, null, false);
    }
    List<Param> params = info.params().stream().map(p -> withOptions(p, requiredActions)).toList();
    return new StepDescriptor(
        f.getId(),
        info.label(),
        description == null || description.isBlank() ? info.description() : description,
        resourceTypes,
        category,
        info.tone(),
        params,
        NOTES.get(f.getId()),
        true);
  }

  private static Param withOptions(Param p, List<String> requiredActions) {
    if (!"required-action".equals(p.lookup())) return p;
    return new Param(
        p.key(),
        p.label(),
        p.type(),
        p.required(),
        p.placeholder(),
        p.help(),
        requiredActions,
        p.lookup());
  }

  private static Param fromConfigProperty(ProviderConfigProperty p) {
    String type =
        switch (p.getType() == null ? "" : p.getType()) {
          case ProviderConfigProperty.BOOLEAN_TYPE -> "boolean";
          case ProviderConfigProperty.LIST_TYPE -> "select";
          case ProviderConfigProperty.MULTIVALUED_LIST_TYPE,
              ProviderConfigProperty.MULTIVALUED_STRING_TYPE ->
              "list";
          case ProviderConfigProperty.TEXT_TYPE -> "textarea";
          case ProviderConfigProperty.INTEGER_TYPE -> "number";
          default -> "text";
        };
    return new Param(
        p.getName(),
        p.getLabel() == null ? p.getName() : p.getLabel(),
        type,
        p.isRequired(),
        p.getDefaultValue() == null ? null : String.valueOf(p.getDefaultValue()),
        p.getHelpText(),
        p.getOptions(),
        null);
  }
}
