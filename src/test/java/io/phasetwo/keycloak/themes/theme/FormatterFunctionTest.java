package io.phasetwo.keycloak.themes.theme;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.is;

import java.util.HashMap;
import java.util.Locale;
import java.util.Properties;
import org.junit.jupiter.api.Test;

/** The mustache email templates format link expiry and required actions with these. */
class FormatterFunctionTest {

  private static Properties messages() {
    Properties rb = new Properties();
    rb.setProperty("requiredAction.UPDATE_PASSWORD", "Update Password");
    rb.setProperty(
        "linkExpirationFormatter.timePeriodUnit.minutes",
        "{0,choice,0#minutes|1#minute|1<minutes}");
    rb.setProperty(
        "linkExpirationFormatter.timePeriodUnit.hours", "{0,choice,0#hours|1#hour|1<hours}");
    return rb;
  }

  @Test
  void requiredActionsAreShownByTheirMessage() {
    RequiredActionFormatterFunction f =
        new RequiredActionFormatterFunction(messages(), Locale.ENGLISH, new HashMap<>());
    assertThat(f.apply("UPDATE_PASSWORD"), is("Update Password"));
    // an action without a message is shown as is
    assertThat(f.apply("CUSTOM_ACTION"), is("CUSTOM_ACTION"));
  }

  @Test
  void aBrokenMessageFormatsAsEmpty() {
    Properties rb = new Properties();
    rb.setProperty("requiredAction.BROKEN", "{");
    assertThat(
        new RequiredActionFormatterFunction(rb, Locale.ENGLISH, new HashMap<>()).apply("BROKEN"),
        is(""));
  }

  @Test
  void linkExpiryIsGivenInMinutesAndShownInTheLargestWholeUnit() {
    LinkExpirationFormatterFunction f =
        new LinkExpirationFormatterFunction(messages(), Locale.ENGLISH, new HashMap<>());
    assertThat(f.apply("5"), is("5 minutes"));
    assertThat(f.apply("1"), is("1 minute"));
    assertThat(f.apply("120"), is("2 hours"));
    // a value that is not a number of minutes is shown as is
    assertThat(f.apply("not a number"), is("not a number"));
  }
}
