import { describe, it, expect, afterEach } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { SignJWT, generateKeyPair } from "jose";
import { SupabaseTokenVerifier } from "@kpss/service-core";
import {
  STUB_IDENTITY_HEADER,
  STUB_IDENTITY_VALUE,
  STUB_NOT_SUPPORTED_CODE,
  createIdentityStubServer,
  type IdentityStubHandle,
} from "../../../../scripts/final/identity-stub";

describe("FP-A2: local identity stub", () => {
  const handles: IdentityStubHandle[] = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop();
      if (h) await h.close();
    }
  });

  it("refuses to start without KPSS_FINAL_LOCAL=1", async () => {
    await expect(
      createIdentityStubServer({
        host: "127.0.0.1",
        port: 0,
        env: { KPSS_FINAL_LOCAL: "0" },
      }),
    ).rejects.toThrow(/IDENTITY_STUB_DISABLED/);

    await expect(
      createIdentityStubServer({
        host: "127.0.0.1",
        port: 0,
        env: {},
      }),
    ).rejects.toThrow(/IDENTITY_STUB_DISABLED/);
  });

  it("refuses a non-loopback bind host", async () => {
    await expect(
      createIdentityStubServer({
        host: "0.0.0.0",
        port: 0,
        env: { KPSS_FINAL_LOCAL: "1" },
      }),
    ).rejects.toThrow(/IDENTITY_STUB_NON_LOOPBACK_BIND/);

    await expect(
      createIdentityStubServer({
        host: "192.168.1.25",
        port: 0,
        env: { KPSS_FINAL_LOCAL: "1" },
      }),
    ).rejects.toThrow(/IDENTITY_STUB_NON_LOOPBACK_BIND/);
  });

  it("issues ES256 JWTs that verify with service-core SupabaseTokenVerifier and supports Supabase Auth + Storage flows", async () => {
    const stub = await createIdentityStubServer({
      host: "127.0.0.1",
      port: 0,
      env: { KPSS_FINAL_LOCAL: "1" },
    });
    handles.push(stub);

    const adminClient = createClient(stub.baseUrl, stub.serviceRoleToken, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const created = await adminClient.auth.admin.createUser({
      email: "learner1@kpss.local",
      password: "StrongPassword!123",
      email_confirm: true,
    });
    expect(created.error).toBeNull();
    expect(created.data.user?.email).toBe("learner1@kpss.local");

    const client = createClient(stub.baseUrl, stub.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const signIn = await client.auth.signInWithPassword({
      email: "learner1@kpss.local",
      password: "StrongPassword!123",
    });
    expect(signIn.error).toBeNull();
    expect(signIn.data.session?.access_token).toBeTruthy();

    const accessToken = signIn.data.session!.access_token;

    // Verify with service-core SupabaseTokenVerifier using localJwks and issuer
    const verifier = new SupabaseTokenVerifier({
      localJwks: stub.jwks,
      expectedIssuer: stub.issuer,
      expectedAudience: "authenticated",
      algorithms: ["ES256"],
    });
    const verified = await verifier.verifyToken(accessToken);
    expect(verified.valid).toBe(true);
    expect(verified.claims?.sub).toBe(created.data.user!.id);
    expect(verified.claims?.email).toBe("learner1@kpss.local");

    // Verify with remote JWKS URL
    const remoteVerifier = new SupabaseTokenVerifier({
      supabaseUrl: stub.baseUrl,
      supabaseAnonKey: stub.anonKey,
      algorithms: ["ES256"],
    });
    const remoteVerified = await remoteVerifier.verifyToken(accessToken);
    expect(remoteVerified.valid).toBe(true);
    expect(remoteVerified.claims?.sub).toBe(created.data.user!.id);

    // Storage upload -> signed URL -> download -> remove
    const path = `${created.data.user!.id}/wrong-1.jpg`;
    const upload = await client.storage
      .from("wrong-answer-photos")
      .upload(path, new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
        upsert: true,
        contentType: "image/jpeg",
      });
    expect(upload.error).toBeNull();

    const signed = await client.storage.from("wrong-answer-photos").createSignedUrl(path, 60);
    expect(signed.error).toBeNull();
    expect(signed.data?.signedUrl).toContain("/object/sign/wrong-answer-photos/");

    const downloadRes = await fetch(signed.data!.signedUrl);
    expect(downloadRes.status).toBe(200);
    expect(downloadRes.headers.get(STUB_IDENTITY_HEADER)).toBe(STUB_IDENTITY_VALUE);
    const bytes = new Uint8Array(await downloadRes.arrayBuffer());
    expect(Array.from(bytes)).toEqual([0xff, 0xd8, 0xff, 0xe0]);

    const removed = await client.storage.from("wrong-answer-photos").remove([path]);
    expect(removed.error).toBeNull();
  });

  it("rejects foreign-key JWT tokens", async () => {
    const stub = await createIdentityStubServer({
      host: "127.0.0.1",
      port: 0,
      env: { KPSS_FINAL_LOCAL: "1" },
    });
    handles.push(stub);

    const { privateKey: foreignKey } = await generateKeyPair("ES256");
    const foreignJwt = await new SignJWT({
      role: "authenticated",
      email: "attacker@kpss.local",
    })
      .setProtectedHeader({ alg: "ES256", typ: "JWT", kid: "foreign-kid" })
      .setIssuer(stub.issuer)
      .setAudience("authenticated")
      .setSubject("99999999-9999-4999-8999-999999999999")
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(foreignKey);

    const verifier = new SupabaseTokenVerifier({
      localJwks: stub.jwks,
      expectedIssuer: stub.issuer,
      algorithms: ["ES256"],
    });
    const verified = await verifier.verifyToken(foreignJwt);
    expect(verified.valid).toBe(false);

    const userRes = await fetch(`${stub.baseUrl}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${foreignJwt}` },
    });
    expect(userRes.status).toBe(401);
    expect(userRes.headers.get(STUB_IDENTITY_HEADER)).toBe(STUB_IDENTITY_VALUE);
  });

  it("returns 404 for unknown endpoints and typed NOT_SUPPORTED_UNDER_STUB for OAuth and code exchange", async () => {
    const stub = await createIdentityStubServer({
      host: "127.0.0.1",
      port: 0,
      env: { KPSS_FINAL_LOCAL: "1" },
    });
    handles.push(stub);

    const unknownRes = await fetch(`${stub.baseUrl}/auth/v1/does-not-exist`);
    expect(unknownRes.status).toBe(404);
    expect(unknownRes.headers.get(STUB_IDENTITY_HEADER)).toBe(STUB_IDENTITY_VALUE);

    const oauthRes = await fetch(`${stub.baseUrl}/auth/v1/authorize?provider=google`);
    expect(oauthRes.status).toBe(501);
    expect(oauthRes.headers.get(STUB_IDENTITY_HEADER)).toBe(STUB_IDENTITY_VALUE);
    const oauthBody = await oauthRes.json();
    expect(oauthBody.code).toBe(STUB_NOT_SUPPORTED_CODE);

    const pkceRes = await fetch(`${stub.baseUrl}/auth/v1/token?grant_type=pkce`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ auth_code: "fake", code_verifier: "fake" }),
    });
    expect(pkceRes.status).toBe(501);
    expect(pkceRes.headers.get(STUB_IDENTITY_HEADER)).toBe(STUB_IDENTITY_VALUE);
    const pkceBody = await pkceRes.json();
    expect(pkceBody.code).toBe(STUB_NOT_SUPPORTED_CODE);
  });

  it("attaches x-kpss-identity: LOCAL_IDENTITY_STUB on every response and enforces service_role on admin endpoints", async () => {
    const stub = await createIdentityStubServer({
      host: "127.0.0.1",
      port: 0,
      env: { KPSS_FINAL_LOCAL: "1" },
    });
    handles.push(stub);

    // JWKS response header
    const jwksRes = await fetch(stub.jwksUrl);
    expect(jwksRes.status).toBe(200);
    expect(jwksRes.headers.get(STUB_IDENTITY_HEADER)).toBe(STUB_IDENTITY_VALUE);

    // Create a normal user via admin endpoint using service_role token
    const adminCreate = await fetch(`${stub.baseUrl}/auth/v1/admin/users`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${stub.serviceRoleToken}`,
      },
      body: JSON.stringify({
        email: "regular@kpss.local",
        password: "RegularPassword!123",
      }),
    });
    expect(adminCreate.status).toBe(200);
    expect(adminCreate.headers.get(STUB_IDENTITY_HEADER)).toBe(STUB_IDENTITY_VALUE);
    const userJson = await adminCreate.json();

    const userJwt = await stub.issueUserToken({
      id: userJson.id,
      email: userJson.email,
      appMetadata: { provider: "email" },
      userMetadata: { email: userJson.email },
    });

    // Reject missing token on admin endpoint
    const noAuthAdmin = await fetch(`${stub.baseUrl}/auth/v1/admin/users`);
    expect(noAuthAdmin.status).toBe(401);
    expect(noAuthAdmin.headers.get(STUB_IDENTITY_HEADER)).toBe(STUB_IDENTITY_VALUE);

    // Reject anon key on admin endpoint
    const anonAdmin = await fetch(`${stub.baseUrl}/auth/v1/admin/users`, {
      headers: { authorization: `Bearer ${stub.anonKey}` },
    });
    expect(anonAdmin.status).toBe(403);
    expect(anonAdmin.headers.get(STUB_IDENTITY_HEADER)).toBe(STUB_IDENTITY_VALUE);

    // Reject authenticated (non-service_role) user JWT on admin endpoints
    const userListAdmin = await fetch(`${stub.baseUrl}/auth/v1/admin/users`, {
      headers: { authorization: `Bearer ${userJwt}` },
    });
    expect(userListAdmin.status).toBe(403);
    expect(userListAdmin.headers.get(STUB_IDENTITY_HEADER)).toBe(STUB_IDENTITY_VALUE);

    const userDeleteAdmin = await fetch(`${stub.baseUrl}/auth/v1/admin/users/${userJson.id}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${userJwt}` },
    });
    expect(userDeleteAdmin.status).toBe(403);
    expect(userDeleteAdmin.headers.get(STUB_IDENTITY_HEADER)).toBe(STUB_IDENTITY_VALUE);

    // Accept signed service_role JWT on admin endpoint
    const signedServiceJwt = await stub.issueServiceRoleToken();
    const okListAdmin = await fetch(`${stub.baseUrl}/auth/v1/admin/users`, {
      headers: { authorization: `Bearer ${signedServiceJwt}` },
    });
    expect(okListAdmin.status).toBe(200);
    expect(okListAdmin.headers.get(STUB_IDENTITY_HEADER)).toBe(STUB_IDENTITY_VALUE);
  });
});
