package io.phasetwo.keycloak.themes.resource;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.is;

import java.util.List;
import org.junit.jupiter.api.Test;

public class EmailMessageRefsTest {

  @Test
  public void findsKeyAndArgumentsIncludingNestedCalls() {
    String ftl =
        "<#import \"template.ftl\" as layout>\n"
            + "<@layout.emailLayout>\n"
            + "${kcSanitize(msg(\"emailVerificationBodyHtml\",link, linkExpiration, realmName,"
            + " linkExpirationFormatter(linkExpiration)))?no_esc}\n"
            + "</@layout.emailLayout>";
    List<EmailMessageRefs.Ref> refs = EmailMessageRefs.find(ftl);
    assertThat(refs.size(), is(1));
    assertThat(refs.get(0).key(), is("emailVerificationBodyHtml"));
    assertThat(
        refs.get(0).args(),
        contains("link", "linkExpiration", "realmName", "linkExpirationFormatter(linkExpiration)"));
  }

  @Test
  public void findsEveryKeyOnceInOrder() {
    String ftl =
        "${msg(\"a\")} ${msg(\"b\", x)} ${msg(\"a\", y)} ${kcSanitize(msg(\"c\", \"q,(\", z))}";
    List<EmailMessageRefs.Ref> refs = EmailMessageRefs.find(ftl);
    assertThat(refs.stream().map(EmailMessageRefs.Ref::key).toList(), contains("a", "b", "c"));
    assertThat(refs.get(0).args(), is(empty()));
    assertThat(refs.get(1).args(), contains("x"));
    assertThat(refs.get(2).args(), contains("\"q,(\"", "z"));
  }

  @Test
  public void ignoresOtherFunctionsEndingInMsg() {
    assertThat(EmailMessageRefs.find("${advancedMsg(\"x\")} ${kc.msg(\"y\")}"), is(empty()));
  }

  @Test
  public void mustacheTemplatesHaveNoRefs() {
    assertThat(EmailMessageRefs.find("<p>Hello {{realmName}}</p>"), is(empty()));
    assertThat(EmailMessageRefs.find(null), is(empty()));
  }

  @Test
  public void unbalancedCallYieldsNoArgs() {
    List<EmailMessageRefs.Ref> refs = EmailMessageRefs.find("${msg(\"a\", b, fn(c)");
    assertThat(refs.get(0).key(), is("a"));
    assertThat(refs.get(0).args(), is(empty()));
  }

  @Test
  public void argNames() {
    assertThat(EmailMessageRefs.argName("realmName", 0), is("realmName"));
    assertThat(EmailMessageRefs.argName(" event.date ", 0), is("event.date"));
    assertThat(
        EmailMessageRefs.argName("linkExpirationFormatter(linkExpiration)", 3),
        is("linkExpirationFormatter"));
    assertThat(EmailMessageRefs.argName("\"literal\"", 2), is("arg2"));
  }
}
