package io.phasetwo.keycloak.themes.resource;

import static io.phasetwo.keycloak.Helpers.updateRealmAttribute;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.endsWith;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;

import io.phasetwo.keycloak.LegacySimpleHttp;
import java.util.HashMap;
import java.util.Map;
import lombok.extern.jbosslog.JBossLog;
import org.apache.http.client.methods.CloseableHttpResponse;
import org.apache.http.client.methods.HttpGet;
import org.apache.http.impl.client.CloseableHttpClient;
import org.apache.http.impl.client.HttpClients;
import org.junit.jupiter.api.Test;
import org.keycloak.admin.client.resource.RealmResource;
import org.keycloak.representations.idm.RealmRepresentation;
import org.testcontainers.junit.jupiter.Testcontainers;

@JBossLog
@Testcontainers
public class AssetsResourceTest extends AbstractResourceTest {

  @Test
  public void testCss() throws Exception {
    String url =
        String.format("%s/realms/master/assets/css/login.css", container.getAuthServerUrl());
    String css = LegacySimpleHttp.doGet(url, httpClient).asString();
    assertThat(css, notNullValue());

    updateRealmAttribute(
        getKeycloak(), "master", AssetsResourceProvider.ASSETS_LOGIN_PRIMARY_COLOR, "#000000");
    css = LegacySimpleHttp.doGet(url, httpClient).asString();
    assertThat(css, notNullValue());
    assertThat(
        css, containsString(AssetsResourceProvider.CSS_VAR_LOGIN_PRIMARY_COLOR + ": #000000;"));
    assertThat(css, containsString("--pf-v5-global--primary-color--100: #000000;"));
    assertThat(css, containsString("--pf-v5-global--active-color--100: #000000"));
    assertThat(css, containsString("--pf-v5-global--primary-color--dark-100: #000000"));
    assertThat(css, containsString("--pf-v5-global--link--Color: #000000"));
    assertThat(css, containsString("--pf-v5-global--link--Color--dark: #000000"));
    assertThat(css, containsString("--pf-global--primary-color--100: #000000;"));
    assertThat(css, containsString("--pf-global--active-color--100: #000000"));
    assertThat(css, containsString("--pf-global--primary-color--dark-100: #000000"));
    assertThat(css, containsString("--pf-global--link--Color: #000000"));
    assertThat(css, containsString("--pf-global--link--Color--dark: #000000"));
    assertThat(css, containsString("--keycloak-card-top-color: #000000"));

    updateRealmAttribute(
        getKeycloak(), "master", AssetsResourceProvider.ASSETS_LOGIN_SECONDARY_COLOR, "#0AF0AF");
    css = LegacySimpleHttp.doGet(url, httpClient).asString();
    assertThat(css, notNullValue());
    assertThat(
        css, containsString(AssetsResourceProvider.CSS_VAR_LOGIN_PRIMARY_COLOR + ": #000000;"));
    assertThat(
        css, containsString(AssetsResourceProvider.CSS_VAR_LOGIN_SECONDARY_COLOR + ": #0AF0AF;"));
    assertThat(css, containsString("--pf-v5-global--primary-color--100: #000000;"));
    assertThat(css, containsString("--pf-v5-global--active-color--100: #000000"));
    assertThat(css, containsString("--pf-v5-global--primary-color--dark-100: #000000"));
    assertThat(css, containsString("--pf-v5-global--link--Color: #000000"));
    assertThat(css, containsString("--pf-v5-global--link--Color--dark: #000000"));
    assertThat(css, containsString("--keycloak-card-top-color: #000000"));
    assertThat(css, containsString("--pf-v5-global--primary-color--200: #0AF0AF;"));
    assertThat(css, containsString("--pf-v5-global--link--Color--hover: #0AF0AF;"));
    assertThat(css, containsString("--pf-v5-global--link--Color--dark--hover: #0AF0AF;"));

    assertThat(css, containsString("--pf-global--primary-color--100: #000000;"));
    assertThat(css, containsString("--pf-global--active-color--100: #000000"));
    assertThat(css, containsString("--pf-global--primary-color--dark-100: #000000"));
    assertThat(css, containsString("--pf-global--link--Color: #000000"));
    assertThat(css, containsString("--pf-global--link--Color--dark: #000000"));
    assertThat(css, containsString("--pf-global--primary-color--200: #0AF0AF;"));
    assertThat(css, containsString("--pf-global--link--Color--hover: #0AF0AF;"));
    assertThat(css, containsString("--pf-global--link--Color--dark--hover: #0AF0AF;"));

    updateRealmAttribute(
        getKeycloak(), "master", AssetsResourceProvider.ASSETS_LOGIN_BACKGROUND_COLOR, "#FAAFAA");
    css = LegacySimpleHttp.doGet(url, httpClient).asString();
    assertThat(css, notNullValue());
    assertThat(
        css, containsString(AssetsResourceProvider.CSS_VAR_LOGIN_PRIMARY_COLOR + ": #000000;"));
    assertThat(
        css, containsString(AssetsResourceProvider.CSS_VAR_LOGIN_SECONDARY_COLOR + ": #0AF0AF;"));
    assertThat(
        css, containsString(AssetsResourceProvider.CSS_VAR_LOGIN_BACKGROUND_COLOR + ": #FAAFAA;"));
    assertThat(css, containsString("--pf-v5-global--primary-color--100: #000000;"));
    assertThat(css, containsString("--pf-v5-global--active-color--100: #000000"));
    assertThat(css, containsString("--pf-v5-global--primary-color--dark-100: #000000"));
    assertThat(css, containsString("--pf-v5-global--link--Color: #000000"));
    assertThat(css, containsString("--pf-v5-global--link--Color--dark: #000000"));
    assertThat(css, containsString("--keycloak-card-top-color: #000000"));
    assertThat(css, containsString("--pf-v5-global--primary-color--200: #0AF0AF;"));
    assertThat(css, containsString("--pf-v5-global--link--Color--hover: #0AF0AF;"));
    assertThat(css, containsString("--pf-v5-global--link--Color--dark--hover: #0AF0AF;"));
    assertThat(css, containsString("--pf-v5-global--BackgroundColor--100: #FAAFAA;"));

    assertThat(css, containsString("--pf-global--primary-color--100: #000000;"));
    assertThat(css, containsString("--pf-global--active-color--100: #000000"));
    assertThat(css, containsString("--pf-global--primary-color--dark-100: #000000"));
    assertThat(css, containsString("--pf-global--link--Color: #000000"));
    assertThat(css, containsString("--pf-global--link--Color--dark: #000000"));
    assertThat(css, containsString("--pf-global--primary-color--200: #0AF0AF;"));
    assertThat(css, containsString("--pf-global--link--Color--hover: #0AF0AF;"));
    assertThat(css, containsString("--pf-global--link--Color--dark--hover: #0AF0AF;"));
    assertThat(css, containsString("--pf-global--BackgroundColor--100: #FAAFAA;"));

    log.infof(css);
    String newCss = "/* foobar */";
    updateRealmAttribute(getKeycloak(), "master", AssetsResourceProvider.ASSETS_LOGIN_CSS, newCss);
    css = LegacySimpleHttp.doGet(url, httpClient).asString();
    assertThat(css, notNullValue());
    assertThat(
        css, containsString(AssetsResourceProvider.CSS_VAR_LOGIN_PRIMARY_COLOR + ": #000000;"));
    assertThat(
        css, containsString(AssetsResourceProvider.CSS_VAR_LOGIN_SECONDARY_COLOR + ": #0AF0AF;"));
    assertThat(
        css, containsString(AssetsResourceProvider.CSS_VAR_LOGIN_BACKGROUND_COLOR + ": #FAAFAA;"));
    assertThat(css, containsString(newCss));
  }

  /** With no image set, each image redirects to the default in the realm's login theme. */
  @Test
  public void testImagesRedirectToTheThemeDefaults() throws Exception {
    String realm = createRealm("assets-defaults");
    assertThat(redirectFor(realm, "img/logo"), endsWith("/img/default-logo.svg"));
    assertThat(redirectFor(realm, "img/favicon"), endsWith("/img/default-favicon.svg"));
    assertThat(redirectFor(realm, "img/appicon"), endsWith("/img/default-appicon.svg"));
    assertThat(redirectFor(realm, "img/logo"), containsString("/resources/"));
  }

  @Test
  public void testImagesRedirectToTheRealmsUrls() throws Exception {
    String realm = createRealm("assets-urls");
    setAttribute(realm, AssetsResourceProvider.ASSETS_LOGO_URL, " https://example.com/logo.png ");
    setAttribute(realm, AssetsResourceProvider.ASSETS_FAVICON_URL, "https://example.com/fav.ico");
    setAttribute(realm, AssetsResourceProvider.ASSETS_APPICON_URL, "https://example.com/app.png");

    assertThat(redirectFor(realm, "img/logo"), is("https://example.com/logo.png"));
    assertThat(redirectFor(realm, "img/favicon"), is("https://example.com/fav.ico"));
    assertThat(redirectFor(realm, "img/appicon"), is("https://example.com/app.png"));
  }

  @Test
  public void testAnInvalidImageUrlIsNotFound() throws Exception {
    String realm = createRealm("assets-invalid");
    setAttribute(realm, AssetsResourceProvider.ASSETS_LOGO_URL, "not a url");

    try (CloseableHttpResponse response = get(realm, "img/logo")) {
      assertThat(response.getStatusLine().getStatusCode(), is(404));
    }
  }

  String createRealm(String name) {
    RealmRepresentation r = new RealmRepresentation();
    r.setRealm(name);
    r.setEnabled(true);
    getKeycloak().realms().create(r);
    return name;
  }

  void setAttribute(String realm, String key, String value) {
    RealmResource res = getKeycloak().realm(realm);
    RealmRepresentation rep = res.toRepresentation();
    Map<String, String> attributes =
        rep.getAttributes() == null ? new HashMap<>() : new HashMap<>(rep.getAttributes());
    attributes.put(key, value);
    rep.setAttributes(attributes);
    res.update(rep);
  }

  CloseableHttpResponse get(String realm, String path) throws Exception {
    CloseableHttpClient noRedirects = HttpClients.custom().disableRedirectHandling().build();
    return noRedirects.execute(
        new HttpGet(
            String.format("%s/realms/%s/assets/%s", container.getAuthServerUrl(), realm, path)));
  }

  String redirectFor(String realm, String path) throws Exception {
    try (CloseableHttpResponse response = get(realm, path)) {
      assertThat(response.getStatusLine().getStatusCode(), is(303));
      return response.getFirstHeader("Location").getValue();
    }
  }
}
