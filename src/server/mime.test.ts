import { describe, expect, it } from "vitest";
import { parseEmail, threadSubject } from "./mime";

describe("parseEmail", () => {
  it("reads sender, subject and the plain text part without the quoted reply", () => {
    const raw = [
      'From: "Daniel Kim" <Daniel@Example.net>',
      "To: hello@bakery.test",
      "Subject: =?UTF-8?B?UmU6IFdob2xlc2FsZSBicmVhZCDinJM=?=",
      "Message-ID: <abc123@example.net>",
      'Content-Type: multipart/alternative; boundary="b1"',
      "",
      "--b1",
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: quoted-printable",
      "",
      "Thirty loaves on Friday, caf=C3=A9 pickup.",
      "",
      "On Mon, 1 Dec 2026, Bakery wrote:",
      "> earlier text",
      "--b1",
      "Content-Type: text/html",
      "",
      "<p>ignored</p>",
      "--b1--",
    ].join("\r\n");
    const mail = parseEmail(raw);
    expect(mail.fromAddress).toBe("daniel@example.net");
    expect(mail.fromName).toBe("Daniel Kim");
    expect(mail.subject).toBe("Re: Wholesale bread ✓");
    expect(mail.messageId).toBe("abc123@example.net");
    expect(mail.text).toBe("Thirty loaves on Friday, café pickup.");
  });

  it("falls back to the HTML part", () => {
    const mail = parseEmail(
      "From: a@b.test\nContent-Type: text/html\n\n<p>Hello<br>there</p>",
    );
    expect(mail.text).toBe("Hello\nthere");
  });
});

describe("threadSubject", () => {
  it("drops reply and forward prefixes", () => {
    expect(threadSubject("RE: Fwd: Re: Cake order")).toBe("cake order");
    expect(threadSubject("Cake order")).toBe("cake order");
  });
});
