import { describe, it, expect } from "vitest";
import { assertSafeWebhookUrl, isPrivateIp } from "../src/security/webhook.js";

describe("Webhook SSRF Protection", () => {
  it("identifies private, loopback, link-local, and mapped IPv6 addresses", () => {
    expect(isPrivateIp("127.0.0.1")).toBe(true);
    expect(isPrivateIp("10.0.0.5")).toBe(true);
    expect(isPrivateIp("172.16.0.1")).toBe(true);
    expect(isPrivateIp("192.168.1.10")).toBe(true);
    expect(isPrivateIp("169.254.169.254")).toBe(true);
    expect(isPrivateIp("::1")).toBe(true);
    expect(isPrivateIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateIp("::ffff:7f00:1")).toBe(true);
    expect(isPrivateIp("fc00::1")).toBe(true);
    expect(isPrivateIp("fe80::1")).toBe(true);

    expect(isPrivateIp("8.8.8.8")).toBe(false);
    expect(isPrivateIp("1.1.1.1")).toBe(false);
    expect(isPrivateIp("2606:4700:4700::1111")).toBe(false);
  });

  it("rejects non-http protocols, credentials, localhost, and private IPs", async () => {
    const blocked = [
      "file:///etc/passwd",
      "ftp://hooks.slack.com/services/123",
      "https://user:pass@hooks.slack.com/services/123",
      "http://localhost:4000/hook",
      "http://api.internal/hook",
      "http://metadata.google.internal/computeMetadata/v1/",
      "http://169.254.169.254/latest/meta-data/",
      "http://127.0.0.1:8080/admin",
      "http://10.1.2.3/hook",
      "http://[::1]:4000/hook",
    ];

    for (const url of blocked) {
      await expect(assertSafeWebhookUrl(url, { resolveDns: false })).rejects.toThrow();
    }
  });

  it("accepts public webhook URLs", async () => {
    const url = await assertSafeWebhookUrl("https://hooks.slack.com/services/T00/B00/XXX", {
      resolveDns: false,
    });
    expect(url.hostname).toBe("hooks.slack.com");

    const publicIpUrl = await assertSafeWebhookUrl("https://1.1.1.1/webhook", {
      resolveDns: false,
    });
    expect(publicIpUrl.hostname).toBe("1.1.1.1");
  });
});
