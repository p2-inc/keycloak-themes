package io.phasetwo.keycloak.themes.resource.workflow;

import static io.phasetwo.keycloak.Helpers.createUser;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.emptyString;
import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.hasItems;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;

import com.fasterxml.jackson.databind.JsonNode;
import io.phasetwo.keycloak.LegacySimpleHttp;
import io.phasetwo.keycloak.themes.resource.AbstractResourceTest;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.keycloak.admin.client.Keycloak;
import org.keycloak.representations.idm.CredentialRepresentation;
import org.keycloak.representations.idm.UserRepresentation;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * {@code GET /admin/realms/{realm}/workflow-catalog}, which the visual workflow builder reads to
 * know the events, conditions and steps the server has and how to edit them. The browser tests
 * (themes/phasetwo-ui/e2e/api/workflow-catalog.spec.ts) check that what the builder writes from
 * it is accepted; this checks the endpoint itself, inside the server, so its code is covered.
 */
@Testcontainers
public class WorkflowCatalogResourceTest extends AbstractResourceTest {

  private String catalogUrl(String realm) {
    return String.format(
        "%s/admin/realms/%s/%s",
        container.getAuthServerUrl(), realm, WorkflowCatalogResourceProviderFactory.ID);
  }

  private JsonNode catalog() throws Exception {
    LegacySimpleHttp.Response res =
        LegacySimpleHttp.doGet(catalogUrl("master"), httpClient)
            .auth(getKeycloak().tokenManager().getAccessTokenString())
            .acceptJson()
            .asResponse();
    assertThat(res.getStatus(), is(200));
    return res.asJson();
  }

  private static Set<String> ids(JsonNode list) {
    Set<String> out = new HashSet<>();
    list.forEach(n -> out.add(n.get("id").asText()));
    return out;
  }

  private static JsonNode byId(JsonNode list, String id) {
    for (JsonNode n : list) if (id.equals(n.get("id").asText())) return n;
    throw new AssertionError("no entry " + id);
  }

  private static Set<String> providerIds(String spi) {
    var spiInfo = getKeycloak().serverInfo().getInfo().getProviders().get(spi);
    return spiInfo == null ? Set.of() : spiInfo.getProviders().keySet();
  }

  @Test
  public void listsEveryWorkflowProviderTheServerHas() throws Exception {
    JsonNode catalog = catalog();
    assertThat(
        ids(catalog.get("events")), hasItems(providerIds("workflow-event").toArray(String[]::new)));
    assertThat(
        ids(catalog.get("conditions")),
        hasItems(providerIds("workflow-condition").toArray(String[]::new)));
    assertThat(
        ids(catalog.get("steps")), hasItems(providerIds("workflow-step").toArray(String[]::new)));
    assertThat(catalog.get("steps").size(), greaterThan(0));
  }

  @Test
  public void describesEventsConditionsAndSteps() throws Exception {
    JsonNode catalog = catalog();

    JsonNode created = byId(catalog.get("events"), "user-created");
    assertThat(created.get("label").asText(), not(emptyString()));
    assertThat(created.get("resourceType").asText(), is("USERS"));
    assertThat(created.get("known").asBoolean(), is(true));

    JsonNode joined = byId(catalog.get("events"), "user-group-membership-added");
    assertThat(joined.get("argument").get("lookup").asText(), is("group"));

    JsonNode hasRole = byId(catalog.get("conditions"), "has-role");
    assertThat(hasRole.get("argument").get("required").asBoolean(), is(true));
    assertThat(hasRole.get("argument").get("lookup").asText(), is("role"));

    JsonNode notify = byId(catalog.get("steps"), "notify-user");
    assertThat(notify.get("category").asText(), is("user"));
    assertThat(notify.get("resourceTypes").get(0).asText(), is("USERS"));
    List<String> keys = notify.get("params").findValuesAsText("key");
    assertThat(keys, hasItems("subject", "message"));

    JsonNode grant = byId(catalog.get("steps"), "grant-role");
    JsonNode role = grant.get("params").get(0);
    assertThat(role.get("key").asText(), is("role"));
    assertThat(role.get("lookup").asText(), is("role"));
    assertThat(role.get("required").asBoolean(), is(true));

    JsonNode restart = byId(catalog.get("steps"), "restart");
    assertThat(restart.get("category").asText(), is("flow"));

    JsonNode disableClient = byId(catalog.get("steps"), "disable-client");
    assertThat(disableClient.get("category").asText(), is("client"));
    assertThat(disableClient.get("resourceTypes").get(0).asText(), is("CLIENTS"));
  }

  @Test
  public void offersTheRealmsEnabledRequiredActions() throws Exception {
    JsonNode catalog = catalog();
    Set<String> actions = new HashSet<>();
    catalog.get("requiredActions").forEach(n -> actions.add(n.asText()));
    assertThat(actions, hasItems("UPDATE_PASSWORD", "VERIFY_EMAIL"));

    // the required-action parameter of add-required-action lists them as options
    JsonNode add = byId(catalog.get("steps"), "add-required-action");
    JsonNode action = add.get("params").get(0);
    Set<String> options = new HashSet<>();
    action.get("options").forEach(n -> options.add(n.asText()));
    assertThat(options, is(actions));
  }

  @Test
  public void requiresAnAuthenticatedCaller() throws Exception {
    int status = LegacySimpleHttp.doGet(catalogUrl("master"), httpClient).asStatus();
    assertThat(status, is(401));
  }

  @Test
  public void requiresViewRealm() throws Exception {
    String username = "wf-catalog-no-roles";
    createUser(getKeycloak(), "master", username);
    UserRepresentation user =
        getKeycloak().realm("master").users().searchByUsername(username, true).get(0);
    CredentialRepresentation password = new CredentialRepresentation();
    password.setType(CredentialRepresentation.PASSWORD);
    password.setValue("password");
    password.setTemporary(false);
    getKeycloak().realm("master").users().get(user.getId()).resetPassword(password);
    try (Keycloak noRoles =
        Keycloak.getInstance(
            container.getAuthServerUrl(), "master", username, "password", "admin-cli")) {
      int status =
          LegacySimpleHttp.doGet(catalogUrl("master"), httpClient)
              .auth(noRoles.tokenManager().getAccessTokenString())
              .asStatus();
      assertThat(status, is(403));
    } finally {
      getKeycloak().realm("master").users().get(user.getId()).remove();
    }
  }
}
