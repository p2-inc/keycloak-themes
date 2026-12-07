package io.phasetwo.keycloak.themes.resource.workflow;

import jakarta.ws.rs.GET;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import org.keycloak.common.Profile;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.RealmModel;
import org.keycloak.services.resources.admin.fgap.AdminPermissionEvaluator;

/**
 * {@code GET /admin/realms/{realm}/workflow-catalog}: the events, conditions and steps a workflow
 * definition can use in this realm, with what the visual workflow builder needs to edit them.
 *
 * <p>The admin root has already authenticated the caller; this requires view-realm.
 */
public class WorkflowCatalogResource {

  private final KeycloakSession session;
  private final RealmModel realm;
  private final AdminPermissionEvaluator auth;

  public WorkflowCatalogResource(
      KeycloakSession session, RealmModel realm, AdminPermissionEvaluator auth) {
    this.session = session;
    this.realm = realm;
    this.auth = auth;
  }

  @GET
  @Produces(MediaType.APPLICATION_JSON)
  public WorkflowCatalog.Catalog getCatalog() {
    if (!Profile.isFeatureEnabled(Profile.Feature.WORKFLOWS)) {
      throw new NotFoundException("Workflows are not enabled");
    }
    auth.realm().requireViewRealm();
    return WorkflowCatalog.build(session, realm);
  }
}
