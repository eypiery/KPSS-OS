import {
  createHmac,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import fs from "node:fs/promises";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import {
  SignJWT,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  jwtVerify,
  type JWK,
} from "jose";
import postgres from "postgres";

export const STUB_IDENTITY_HEADER = "x-kpss-identity";
export const STUB_IDENTITY_VALUE = "LOCAL_IDENTITY_STUB";
export const STUB_NOT_SUPPORTED_CODE = "NOT_SUPPORTED_UNDER_STUB";

const ALLOWED_LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

export interface StubUserRecord {
  id: string;
  aud: string;
  role: string;
  email: string;
  passwordHash: string;
  emailConfirmedAt: string | null;
  appMetadata: Record<string, unknown>;
  userMetadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface IdentityStubUserStore {
  createUser(input: {
    id?: string;
    email: string;
    passwordHash: string;
    emailConfirmedAt: string | null;
    appMetadata: Record<string, unknown>;
    userMetadata: Record<string, unknown>;
  }): Promise<StubUserRecord>;
  findByEmail(email: string): Promise<StubUserRecord | null>;
  findById(id: string): Promise<StubUserRecord | null>;
  listUsers(): Promise<StubUserRecord[]>;
  updateUser(
    id: string,
    patch: Partial<{
      email: string;
      passwordHash: string;
      emailConfirmedAt: string | null;
      appMetadata: Record<string, unknown>;
      userMetadata: Record<string, unknown>;
    }>,
  ): Promise<StubUserRecord | null>;
  deleteUser(id: string): Promise<StubUserRecord | null>;
  close(): Promise<void>;
}

export interface IdentityStubOptions {
  host?: string;
  port?: number;
  coreDbUrl?: string;
  storageDir?: string;
  anonKey?: string;
  serviceRoleToken?: string;
  issuerBaseUrl?: string;
  userStore?: IdentityStubUserStore;
  env?: Record<string, string | undefined>;
}

export interface IdentityStubHandle {
  server: http.Server;
  host: string;
  port: number;
  baseUrl: string;
  issuer: string;
  jwksUrl: string;
  jwks: { keys: JWK[] };
  anonKey: string;
  serviceRoleToken: string;
  storageDir: string;
  issueUserToken(user: Pick<StubUserRecord, "id" | "email" | "appMetadata" | "userMetadata">): Promise<string>;
  issueServiceRoleToken(): Promise<string>;
  close(): Promise<void>;
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 32).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hex] = parts;
  const candidate = scryptSync(password, salt, 32);
  const expected = Buffer.from(hex, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

function assertLoopbackBindHost(host: string): string {
  const normalized = host.trim().toLowerCase();
  if (!ALLOWED_LOOPBACK_HOSTS.has(normalized)) {
    throw new Error(
      `IDENTITY_STUB_NON_LOOPBACK_BIND: host must be loopback (127.0.0.1, localhost, ::1), got "${host}"`,
    );
  }
  return host.trim();
}

function assertLocalEnabled(env: Record<string, string | undefined>): void {
  if (env.KPSS_FINAL_LOCAL !== "1") {
    throw new Error("IDENTITY_STUB_DISABLED: KPSS_FINAL_LOCAL=1 is required to start the local identity stub");
  }
}

export function createInMemoryUserStore(): IdentityStubUserStore {
  const byId = new Map<string, StubUserRecord>();
  const idByEmail = new Map<string, string>();

  return {
    async createUser(input) {
      const email = input.email.trim().toLowerCase();
      if (idByEmail.has(email)) {
        throw new Error("USER_ALREADY_EXISTS");
      }
      const now = new Date().toISOString();
      const record: StubUserRecord = {
        id: input.id ?? randomUUID(),
        aud: "authenticated",
        role: "authenticated",
        email,
        passwordHash: input.passwordHash,
        emailConfirmedAt: input.emailConfirmedAt,
        appMetadata: { provider: "email", providers: ["email"], ...input.appMetadata },
        userMetadata: { email, email_verified: Boolean(input.emailConfirmedAt), ...input.userMetadata },
        createdAt: now,
        updatedAt: now,
      };
      record.userMetadata.sub = record.id;
      byId.set(record.id, record);
      idByEmail.set(email, record.id);
      return record;
    },
    async findByEmail(email) {
      const id = idByEmail.get(email.trim().toLowerCase());
      return id ? (byId.get(id) ?? null) : null;
    },
    async findById(id) {
      return byId.get(id) ?? null;
    },
    async listUsers() {
      return [...byId.values()];
    },
    async updateUser(id, patch) {
      const existing = byId.get(id);
      if (!existing) return null;
      if (patch.email && patch.email.trim().toLowerCase() !== existing.email) {
        const nextEmail = patch.email.trim().toLowerCase();
        if (idByEmail.has(nextEmail)) throw new Error("USER_ALREADY_EXISTS");
        idByEmail.delete(existing.email);
        idByEmail.set(nextEmail, id);
        existing.email = nextEmail;
      }
      if (patch.passwordHash !== undefined) existing.passwordHash = patch.passwordHash;
      if (patch.emailConfirmedAt !== undefined) existing.emailConfirmedAt = patch.emailConfirmedAt;
      if (patch.appMetadata !== undefined) {
        existing.appMetadata = { ...existing.appMetadata, ...patch.appMetadata };
      }
      if (patch.userMetadata !== undefined) {
        existing.userMetadata = { ...existing.userMetadata, ...patch.userMetadata };
      }
      existing.updatedAt = new Date().toISOString();
      return existing;
    },
    async deleteUser(id) {
      const existing = byId.get(id);
      if (!existing) return null;
      byId.delete(id);
      idByEmail.delete(existing.email);
      return existing;
    },
    async close() {},
  };
}

export function createPostgresAuthUserStore(coreDbUrl: string): IdentityStubUserStore {
  const parsed = new URL(coreDbUrl);
  assertLoopbackBindHost(parsed.hostname);
  const sql = postgres(coreDbUrl, { max: 4, prepare: false, onnotice: () => {} });

  function mapRow(row: Record<string, unknown>): StubUserRecord {
    const appMeta = (row.raw_app_meta_data as Record<string, unknown> | null) ?? {};
    const userMeta = (row.raw_user_meta_data as Record<string, unknown> | null) ?? {};
    return {
      id: String(row.id),
      aud: String(row.aud ?? "authenticated"),
      role: String(row.role ?? "authenticated"),
      email: String(row.email ?? ""),
      passwordHash: String(row.encrypted_password ?? ""),
      emailConfirmedAt: row.email_confirmed_at ? new Date(String(row.email_confirmed_at)).toISOString() : null,
      appMetadata: appMeta,
      userMetadata: userMeta,
      createdAt: new Date(String(row.created_at)).toISOString(),
      updatedAt: new Date(String(row.updated_at)).toISOString(),
    };
  }

  return {
    async createUser(input) {
      const id = input.id ?? randomUUID();
      const email = input.email.trim().toLowerCase();
      const appMeta = { provider: "email", providers: ["email"], ...input.appMetadata };
      const userMeta = {
        email,
        email_verified: Boolean(input.emailConfirmedAt),
        sub: id,
        ...input.userMetadata,
      };
      const rows = await sql<Record<string, unknown>[]>`
        INSERT INTO auth.users (
          id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data
        )
        VALUES (
          ${id}::uuid,
          'authenticated',
          'authenticated',
          ${email},
          ${input.passwordHash},
          ${input.emailConfirmedAt},
          ${sql.json(appMeta as unknown as postgres.JSONValue)},
          ${sql.json(userMeta as unknown as postgres.JSONValue)}
        )
        RETURNING *
      `;
      return mapRow(rows[0]);
    },
    async findByEmail(email) {
      const rows = await sql<Record<string, unknown>[]>`
        SELECT * FROM auth.users WHERE lower(email) = ${email.trim().toLowerCase()} AND deleted_at IS NULL LIMIT 1
      `;
      return rows[0] ? mapRow(rows[0]) : null;
    },
    async findById(id) {
      const rows = await sql<Record<string, unknown>[]>`
        SELECT * FROM auth.users WHERE id = ${id}::uuid AND deleted_at IS NULL LIMIT 1
      `;
      return rows[0] ? mapRow(rows[0]) : null;
    },
    async listUsers() {
      const rows = await sql<Record<string, unknown>[]>`
        SELECT * FROM auth.users WHERE deleted_at IS NULL ORDER BY created_at ASC
      `;
      return rows.map(mapRow);
    },
    async updateUser(id, patch) {
      const existing = await this.findById(id);
      if (!existing) return null;
      const nextEmail = patch.email ? patch.email.trim().toLowerCase() : existing.email;
      const nextHash = patch.passwordHash ?? existing.passwordHash;
      const nextConfirmed =
        patch.emailConfirmedAt !== undefined ? patch.emailConfirmedAt : existing.emailConfirmedAt;
      const nextAppMeta = patch.appMetadata
        ? { ...existing.appMetadata, ...patch.appMetadata }
        : existing.appMetadata;
      const nextUserMeta = patch.userMetadata
        ? { ...existing.userMetadata, ...patch.userMetadata }
        : existing.userMetadata;

      const rows = await sql<Record<string, unknown>[]>`
        UPDATE auth.users
        SET
          email = ${nextEmail},
          encrypted_password = ${nextHash},
          email_confirmed_at = ${nextConfirmed},
          raw_app_meta_data = ${sql.json(nextAppMeta as unknown as postgres.JSONValue)},
          raw_user_meta_data = ${sql.json(nextUserMeta as unknown as postgres.JSONValue)},
          updated_at = now()
        WHERE id = ${id}::uuid
        RETURNING *
      `;
      return rows[0] ? mapRow(rows[0]) : null;
    },
    async deleteUser(id) {
      const rows = await sql<Record<string, unknown>[]>`
        DELETE FROM auth.users WHERE id = ${id}::uuid RETURNING *
      `;
      return rows[0] ? mapRow(rows[0]) : null;
    },
    async close() {
      await sql.end({ timeout: 3 });
    },
  };
}

function toGoTrueUser(user: StubUserRecord) {
  return {
    id: user.id,
    aud: user.aud,
    role: user.role,
    email: user.email,
    email_confirmed_at: user.emailConfirmedAt,
    confirmed_at: user.emailConfirmedAt,
    phone: "",
    last_sign_in_at: user.updatedAt,
    app_metadata: user.appMetadata,
    user_metadata: user.userMetadata,
    identities: [
      {
        identity_id: user.id,
        id: user.id,
        user_id: user.id,
        identity_data: {
          email: user.email,
          email_verified: Boolean(user.emailConfirmedAt),
          sub: user.id,
        },
        provider: "email",
        last_sign_in_at: user.updatedAt,
        created_at: user.createdAt,
        updated_at: user.updatedAt,
        email: user.email,
      },
    ],
    created_at: user.createdAt,
    updated_at: user.updatedAt,
    is_anonymous: false,
  };
}

function sendJson(res: ServerResponse, status: number, payload: unknown, extraHeaders: Record<string, string> = {}): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    [STUB_IDENTITY_HEADER]: STUB_IDENTITY_VALUE,
    ...extraHeaders,
  });
  res.end(body);
}

function sendEmpty(res: ServerResponse, status: number, extraHeaders: Record<string, string> = {}): void {
  res.writeHead(status, {
    [STUB_IDENTITY_HEADER]: STUB_IDENTITY_VALUE,
    ...extraHeaders,
  });
  res.end();
}

async function readRawBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const raw = await readRawBody(req);
  if (raw.length === 0) return {};
  try {
    const parsed = JSON.parse(raw.toString("utf8"));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function extractBearerToken(req: IncomingMessage): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string") {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

function parseMultipartFile(rawBody: Buffer, contentType: string): { bytes: Buffer; fileContentType: string } | null {
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!boundaryMatch) return null;
  const boundary = boundaryMatch[1] ?? boundaryMatch[2];
  const delimiter = Buffer.from(`--${boundary}`);

  let pos = rawBody.indexOf(delimiter);
  while (pos !== -1) {
    const nextPos = rawBody.indexOf(delimiter, pos + delimiter.length);
    if (nextPos === -1) break;
    const part = rawBody.subarray(pos + delimiter.length + 2, nextPos - 2); // strip CRLF around body
    const headerEnd = part.indexOf(Buffer.from("\r\n\r\n"));
    if (headerEnd !== -1) {
      const headerText = part.subarray(0, headerEnd).toString("utf8");
      const content = part.subarray(headerEnd + 4);
      if (/filename=/i.test(headerText) || (!/name="cacheControl"/i.test(headerText) && !/name="metadata"/i.test(headerText))) {
        const ctMatch = headerText.match(/content-type:\s*([^\r\n]+)/i);
        return {
          bytes: content,
          fileContentType: ctMatch?.[1]?.trim() ?? "application/octet-stream",
        };
      }
    }
    pos = nextPos;
  }
  return null;
}

function sanitizeStorageRelativePath(rawPath: string): string | null {
  const cleaned = decodeURIComponent(rawPath).replace(/^\/+/, "");
  if (!cleaned || cleaned.includes("..") || cleaned.includes("\\")) return null;
  return cleaned;
}

export async function createIdentityStubServer(options: IdentityStubOptions = {}): Promise<IdentityStubHandle> {
  const env = options.env ?? process.env;
  assertLocalEnabled(env);

  const host = assertLoopbackBindHost(options.host ?? env.KPSS_FINAL_STUB_HOST ?? "127.0.0.1");
  const requestedPort = options.port ?? Number.parseInt(env.KPSS_FINAL_STUB_PORT ?? "43101", 10);
  const anonKey = options.anonKey ?? env.KPSS_FINAL_STUB_ANON_KEY ?? "local-dev-only-stub-anon-key";
  const configuredServiceRoleToken =
    options.serviceRoleToken ?? env.KPSS_FINAL_STUB_SERVICE_ROLE_TOKEN ?? "local-dev-only-stub-service-role-token";

  const coreDbUrl = options.coreDbUrl ?? env.KPSS_FINAL_CORE_DB_URL;
  const userStore = options.userStore ?? (coreDbUrl ? createPostgresAuthUserStore(coreDbUrl) : createInMemoryUserStore());

  const storageDir =
    options.storageDir ??
    env.KPSS_FINAL_STUB_STORAGE_DIR ??
    (await fs.mkdtemp(path.join(os.tmpdir(), "kpss-final-stub-storage-")));
  await fs.mkdir(storageDir, { recursive: true });

  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const kid = `kpss-final-stub-${randomUUID().slice(0, 8)}`;
  const publicJwk: JWK = {
    ...(await exportJWK(publicKey)),
    kid,
    alg: "ES256",
    use: "sig",
  };
  const jwks = { keys: [publicJwk] };
  const localJwks = createLocalJWKSet(jwks);
  const signedUrlSecret = randomBytes(32);

  // Refresh tokens: token -> { userId, sessionId }
  const refreshTokens = new Map<string, { userId: string; sessionId: string }>();
  // OTP token_hash -> { userId, type }
  const otpTokens = new Map<string, { userId: string; type: string }>();
  // Metadata sidecar for uploaded files
  const storageMeta = new Map<string, { id: string; contentType: string }>();

  let boundPort = requestedPort;
  const resolveBaseUrl = () =>
    options.issuerBaseUrl?.replace(/\/+$/, "") ?? `http://${host === "::1" ? "[::1]" : host}:${boundPort}`;

  async function signJwt(
    claims: Record<string, unknown>,
    subject: string,
    expiresInSec = 3600,
  ): Promise<string> {
    const issuer = `${resolveBaseUrl()}/auth/v1`;
    return new SignJWT(claims)
      .setProtectedHeader({ alg: "ES256", typ: "JWT", kid })
      .setIssuer(issuer)
      .setAudience("authenticated")
      .setSubject(subject)
      .setIssuedAt()
      .setExpirationTime(`${expiresInSec}s`)
      .sign(privateKey);
  }

  async function issueUserSession(user: StubUserRecord) {
    const sessionId = randomUUID();
    const expiresIn = 3600;
    const expiresAt = Math.floor(Date.now() / 1000) + expiresIn;
    const accessToken = await signJwt(
      {
        aal: "aal1",
        amr: [{ method: "password", timestamp: Math.floor(Date.now() / 1000) }],
        app_metadata: user.appMetadata,
        email: user.email,
        is_anonymous: false,
        role: "authenticated",
        session_id: sessionId,
        user_metadata: user.userMetadata,
      },
      user.id,
      expiresIn,
    );
    const refreshToken = `stub_rt_${randomUUID()}`;
    refreshTokens.set(refreshToken, { userId: user.id, sessionId });
    return {
      access_token: accessToken,
      token_type: "bearer",
      expires_in: expiresIn,
      expires_at: expiresAt,
      refresh_token: refreshToken,
      user: toGoTrueUser(user),
    };
  }

  async function verifyBearerJwt(token: string) {
    const issuer = `${resolveBaseUrl()}/auth/v1`;
    return jwtVerify(token, localJwks, {
      algorithms: ["ES256"],
      issuer,
      audience: "authenticated",
    });
  }

  async function isServiceRoleAuthorized(req: IncomingMessage): Promise<{ ok: boolean; status: number }> {
    const bearer = extractBearerToken(req);
    if (!bearer) {
      return { ok: false, status: 401 };
    }
    if (bearer === configuredServiceRoleToken) {
      return { ok: true, status: 200 };
    }
    try {
      const { payload } = await verifyBearerJwt(bearer);
      if (payload.role === "service_role") {
        return { ok: true, status: 200 };
      }
      return { ok: false, status: 403 };
    } catch {
      return { ok: false, status: 403 };
    }
  }

  async function resolveAuthenticatedActor(req: IncomingMessage): Promise<
    | { ok: true; kind: "service_role" }
    | { ok: true; kind: "user"; user: StubUserRecord; sessionId: string }
    | { ok: false; status: number; message: string }
  > {
    const bearer = extractBearerToken(req);
    if (!bearer) {
      return { ok: false, status: 401, message: "Missing bearer token" };
    }
    if (bearer === configuredServiceRoleToken) {
      return { ok: true, kind: "service_role" };
    }
    try {
      const { payload } = await verifyBearerJwt(bearer);
      if (payload.role === "service_role") {
        return { ok: true, kind: "service_role" };
      }
      if (!payload.sub) {
        return { ok: false, status: 401, message: "Missing sub claim" };
      }
      const user = await userStore.findById(payload.sub);
      if (!user) {
        return { ok: false, status: 401, message: "User not found" };
      }
      return {
        ok: true,
        kind: "user",
        user,
        sessionId: typeof payload.session_id === "string" ? payload.session_id : "",
      };
    } catch {
      return { ok: false, status: 401, message: "Invalid or expired JWT" };
    }
  }

  function signStorageUrlToken(bucket: string, objectPath: string, expiresInSec: number): string {
    const exp = Math.floor(Date.now() / 1000) + Math.max(1, expiresInSec);
    const payload = Buffer.from(JSON.stringify({ bucket, objectPath, exp })).toString("base64url");
    const sig = createHmac("sha256", signedUrlSecret).update(payload).digest("base64url");
    return `${payload}.${sig}`;
  }

  function verifyStorageUrlToken(token: string, bucket: string, objectPath: string): boolean {
    const parts = token.split(".");
    if (parts.length !== 2) return false;
    const [payload, sig] = parts;
    const expectedSig = createHmac("sha256", signedUrlSecret).update(payload).digest("base64url");
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) return false;
    try {
      const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
        bucket?: string;
        objectPath?: string;
        exp?: number;
      };
      if (decoded.bucket !== bucket || decoded.objectPath !== objectPath) return false;
      if (typeof decoded.exp !== "number" || decoded.exp < Math.floor(Date.now() / 1000)) return false;
      return true;
    } catch {
      return false;
    }
  }

  const server = http.createServer(async (req, res) => {
    try {
      const method = (req.method ?? "GET").toUpperCase();
      const url = new URL(req.url ?? "/", resolveBaseUrl());
      const pathname = url.pathname;

      // 1. JWKS endpoint
      if (method === "GET" && pathname === "/auth/v1/.well-known/jwks.json") {
        sendJson(res, 200, jwks, { "cache-control": "no-store" });
        return;
      }

      // 2. OAuth authorize — explicitly unsupported under stub
      if (method === "GET" && pathname === "/auth/v1/authorize") {
        sendJson(res, 501, {
          code: STUB_NOT_SUPPORTED_CODE,
          error: STUB_NOT_SUPPORTED_CODE,
          message: "OAuth sign-in is not supported under LOCAL_IDENTITY_STUB.",
        });
        return;
      }

      // 3. Token grants (password, refresh_token, pkce refused)
      if (method === "POST" && pathname === "/auth/v1/token") {
        const grantType = url.searchParams.get("grant_type");
        if (grantType === "pkce") {
          sendJson(res, 501, {
            code: STUB_NOT_SUPPORTED_CODE,
            error: STUB_NOT_SUPPORTED_CODE,
            message: "PKCE code exchange is not supported under LOCAL_IDENTITY_STUB.",
          });
          return;
        }
        const body = await readJsonBody(req);

        if (grantType === "password") {
          const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
          const password = typeof body.password === "string" ? body.password : "";
          const user = email ? await userStore.findByEmail(email) : null;
          if (!user || !verifyPassword(password, user.passwordHash)) {
            sendJson(res, 400, {
              code: "invalid_credentials",
              error: "invalid_grant",
              error_description: "Invalid login credentials",
            });
            return;
          }
          const session = await issueUserSession(user);
          sendJson(res, 200, session);
          return;
        }

        if (grantType === "refresh_token") {
          const rt = typeof body.refresh_token === "string" ? body.refresh_token : "";
          const entry = refreshTokens.get(rt);
          if (!entry) {
            sendJson(res, 400, {
              code: "refresh_token_not_found",
              error: "invalid_grant",
              error_description: "Invalid Refresh Token",
            });
            return;
          }
          const user = await userStore.findById(entry.userId);
          if (!user) {
            refreshTokens.delete(rt);
            sendJson(res, 400, {
              code: "user_not_found",
              error: "invalid_grant",
              error_description: "User not found",
            });
            return;
          }
          refreshTokens.delete(rt);
          const session = await issueUserSession(user);
          sendJson(res, 200, session);
          return;
        }

        sendJson(res, 400, {
          code: "unsupported_grant_type",
          error: "unsupported_grant_type",
          error_description: `Unsupported grant_type: ${grantType ?? ""}`,
        });
        return;
      }

      // 4. SignUp
      if (method === "POST" && pathname === "/auth/v1/signup") {
        const body = await readJsonBody(req);
        const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
        const password = typeof body.password === "string" ? body.password : "";
        if (!email || !password) {
          sendJson(res, 400, { code: "validation_failed", msg: "Email and password required" });
          return;
        }
        const existing = await userStore.findByEmail(email);
        if (existing) {
          sendJson(res, 422, { code: "user_already_exists", msg: "User already registered" });
          return;
        }
        const userMeta =
          body.data && typeof body.data === "object" ? (body.data as Record<string, unknown>) : {};
        const user = await userStore.createUser({
          email,
          passwordHash: hashPassword(password),
          emailConfirmedAt: new Date().toISOString(),
          appMetadata: {},
          userMetadata: userMeta,
        });
        const tokenHash = randomBytes(16).toString("hex");
        otpTokens.set(tokenHash, { userId: user.id, type: "email" });
        const session = await issueUserSession(user);
        sendJson(res, 200, session);
        return;
      }

      // 5. Verify OTP
      if (method === "POST" && pathname === "/auth/v1/verify") {
        const body = await readJsonBody(req);
        const tokenHash = typeof body.token_hash === "string" ? body.token_hash : "";
        const type = typeof body.type === "string" ? body.type : "";
        const otp = otpTokens.get(tokenHash);
        if (!otp || otp.type !== type) {
          sendJson(res, 400, { code: "otp_expired", error: "invalid_grant", msg: "Invalid or expired OTP" });
          return;
        }
        otpTokens.delete(tokenHash);
        const user = await userStore.findById(otp.userId);
        if (!user) {
          sendJson(res, 404, { code: "user_not_found", msg: "User not found" });
          return;
        }
        const updated = await userStore.updateUser(user.id, {
          emailConfirmedAt: new Date().toISOString(),
        });
        const session = await issueUserSession(updated ?? user);
        sendJson(res, 200, session);
        return;
      }

      // 6. Get / Update current user
      if (pathname === "/auth/v1/user" && (method === "GET" || method === "PUT")) {
        const actor = await resolveAuthenticatedActor(req);
        if (!actor.ok) {
          sendJson(res, actor.status, { code: "bad_jwt", msg: actor.message });
          return;
        }
        if (actor.kind !== "user") {
          sendJson(res, 403, { code: "bad_jwt", msg: "Requires user JWT" });
          return;
        }
        if (method === "GET") {
          sendJson(res, 200, toGoTrueUser(actor.user));
          return;
        }
        const body = await readJsonBody(req);
        const patch: Parameters<IdentityStubUserStore["updateUser"]>[1] = {};
        if (typeof body.password === "string" && body.password.length > 0) {
          patch.passwordHash = hashPassword(body.password);
        }
        if (typeof body.email === "string" && body.email.trim().length > 0) {
          patch.email = body.email.trim().toLowerCase();
        }
        if (body.data && typeof body.data === "object") {
          patch.userMetadata = body.data as Record<string, unknown>;
        }
        const updated = await userStore.updateUser(actor.user.id, patch);
        sendJson(res, 200, toGoTrueUser(updated ?? actor.user));
        return;
      }

      // 7. Logout
      if (method === "POST" && pathname === "/auth/v1/logout") {
        const scope = url.searchParams.get("scope") ?? "global";
        const actor = await resolveAuthenticatedActor(req);
        if (!actor.ok) {
          sendJson(res, actor.status, { code: "bad_jwt", msg: actor.message });
          return;
        }
        if (actor.kind === "user") {
          for (const [rt, entry] of refreshTokens.entries()) {
            if (entry.userId !== actor.user.id) continue;
            if (scope === "others" && entry.sessionId === actor.sessionId) continue;
            if (scope === "local" && entry.sessionId !== actor.sessionId) continue;
            refreshTokens.delete(rt);
          }
        }
        sendEmpty(res, 204);
        return;
      }

      // 8. Admin user endpoints (service_role required)
      if (pathname === "/auth/v1/admin/users" || pathname.startsWith("/auth/v1/admin/users/")) {
        const authz = await isServiceRoleAuthorized(req);
        if (!authz.ok) {
          sendJson(res, authz.status, {
            code: "not_admin",
            error: "forbidden",
            msg: "User not allowed: service_role required",
          });
          return;
        }

        if (pathname === "/auth/v1/admin/users" && method === "GET") {
          const users = (await userStore.listUsers()).map(toGoTrueUser);
          sendJson(res, 200, { users, aud: "authenticated" }, { "x-total-count": String(users.length) });
          return;
        }

        if (pathname === "/auth/v1/admin/users" && method === "POST") {
          const body = await readJsonBody(req);
          const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
          const password = typeof body.password === "string" ? body.password : randomUUID();
          if (!email) {
            sendJson(res, 400, { code: "validation_failed", msg: "Email is required" });
            return;
          }
          const existing = await userStore.findByEmail(email);
          if (existing) {
            sendJson(res, 422, { code: "email_exists", msg: "A user with this email address has already been registered" });
            return;
          }
          const user = await userStore.createUser({
            id: typeof body.id === "string" ? body.id : undefined,
            email,
            passwordHash: hashPassword(password),
            emailConfirmedAt: body.email_confirm === false ? null : new Date().toISOString(),
            appMetadata: (body.app_metadata as Record<string, unknown>) ?? {},
            userMetadata: (body.user_metadata as Record<string, unknown>) ?? {},
          });
          sendJson(res, 200, toGoTrueUser(user));
          return;
        }

        const userIdMatch = pathname.match(/^\/auth\/v1\/admin\/users\/([^/]+)$/);
        if (userIdMatch) {
          const targetId = decodeURIComponent(userIdMatch[1]);
          if (method === "GET") {
            const user = await userStore.findById(targetId);
            if (!user) {
              sendJson(res, 404, { code: "user_not_found", msg: "User not found" });
              return;
            }
            sendJson(res, 200, toGoTrueUser(user));
            return;
          }
          if (method === "PUT") {
            const body = await readJsonBody(req);
            const updated = await userStore.updateUser(targetId, {
              email: typeof body.email === "string" ? body.email : undefined,
              passwordHash: typeof body.password === "string" ? hashPassword(body.password) : undefined,
              emailConfirmedAt: body.email_confirm === true ? new Date().toISOString() : undefined,
              appMetadata:
                body.app_metadata && typeof body.app_metadata === "object"
                  ? (body.app_metadata as Record<string, unknown>)
                  : undefined,
              userMetadata:
                body.user_metadata && typeof body.user_metadata === "object"
                  ? (body.user_metadata as Record<string, unknown>)
                  : undefined,
            });
            if (!updated) {
              sendJson(res, 404, { code: "user_not_found", msg: "User not found" });
              return;
            }
            sendJson(res, 200, toGoTrueUser(updated));
            return;
          }
          if (method === "DELETE") {
            const deleted = await userStore.deleteUser(targetId);
            if (!deleted) {
              sendJson(res, 404, { code: "user_not_found", msg: "User not found" });
              return;
            }
            for (const [rt, entry] of refreshTokens.entries()) {
              if (entry.userId === targetId) refreshTokens.delete(rt);
            }
            sendJson(res, 200, toGoTrueUser(deleted));
            return;
          }
        }
      }

      // 9. Storage: createSignedUrl & serve signed download
      const signMatch = pathname.match(/^\/storage\/v1\/object\/sign\/([^/]+)\/(.+)$/);
      if (signMatch) {
        const bucket = decodeURIComponent(signMatch[1]);
        const objectPath = sanitizeStorageRelativePath(signMatch[2]);
        if (!objectPath) {
          sendJson(res, 400, { error: "Invalid path", message: "Invalid storage object path" });
          return;
        }
        if (method === "POST") {
          const actor = await resolveAuthenticatedActor(req);
          if (!actor.ok) {
            sendJson(res, actor.status, { error: "Unauthorized", message: actor.message });
            return;
          }
          if (actor.kind === "user" && !objectPath.startsWith(`${actor.user.id}/`)) {
            sendJson(res, 403, { error: "Forbidden", message: "Object path not owned by caller" });
            return;
          }
          const body = await readJsonBody(req);
          const expiresIn = typeof body.expiresIn === "number" && body.expiresIn > 0 ? body.expiresIn : 60;
          const token = signStorageUrlToken(bucket, objectPath, expiresIn);
          sendJson(res, 200, {
            signedURL: `/object/sign/${bucket}/${objectPath}?token=${encodeURIComponent(token)}`,
          });
          return;
        }
        if (method === "GET") {
          const token = url.searchParams.get("token") ?? "";
          if (!verifyStorageUrlToken(token, bucket, objectPath)) {
            sendJson(res, 403, { error: "Forbidden", message: "Invalid or expired signed URL token" });
            return;
          }
          const filePath = path.join(storageDir, bucket, objectPath);
          try {
            const bytes = await fs.readFile(filePath);
            const meta = storageMeta.get(`${bucket}/${objectPath}`);
            res.writeHead(200, {
              "content-type": meta?.contentType ?? "application/octet-stream",
              "content-length": String(bytes.byteLength),
              [STUB_IDENTITY_HEADER]: STUB_IDENTITY_VALUE,
            });
            res.end(bytes);
          } catch {
            sendJson(res, 404, { error: "Not found", message: "Object not found" });
          }
          return;
        }
      }

      // 10. Storage: remove objects
      const deleteBucketMatch = pathname.match(/^\/storage\/v1\/object\/([^/]+)$/);
      if (deleteBucketMatch && method === "DELETE") {
        const bucket = decodeURIComponent(deleteBucketMatch[1]);
        const actor = await resolveAuthenticatedActor(req);
        if (!actor.ok) {
          sendJson(res, actor.status, { error: "Unauthorized", message: actor.message });
          return;
        }
        const body = await readJsonBody(req);
        const prefixes = Array.isArray(body.prefixes)
          ? body.prefixes.filter((p): p is string => typeof p === "string")
          : [];
        const removed: Array<{ name: string }> = [];
        for (const rawPrefix of prefixes) {
          const safe = sanitizeStorageRelativePath(rawPrefix);
          if (!safe) continue;
          if (actor.kind === "user" && !safe.startsWith(`${actor.user.id}/`)) {
            sendJson(res, 403, { error: "Forbidden", message: "Object path not owned by caller" });
            return;
          }
          const target = path.join(storageDir, bucket, safe);
          await fs.rm(target, { force: true });
          storageMeta.delete(`${bucket}/${safe}`);
          removed.push({ name: safe });
        }
        sendJson(res, 200, removed);
        return;
      }

      // 11. Storage: upload / update object
      const uploadMatch = pathname.match(/^\/storage\/v1\/object\/([^/]+)\/(.+)$/);
      if (uploadMatch && (method === "POST" || method === "PUT")) {
        const bucket = decodeURIComponent(uploadMatch[1]);
        const objectPath = sanitizeStorageRelativePath(uploadMatch[2]);
        if (!objectPath) {
          sendJson(res, 400, { error: "Invalid path", message: "Invalid storage object path" });
          return;
        }
        const actor = await resolveAuthenticatedActor(req);
        if (!actor.ok) {
          sendJson(res, actor.status, { error: "Unauthorized", message: actor.message });
          return;
        }
        if (actor.kind === "user" && !objectPath.startsWith(`${actor.user.id}/`)) {
          sendJson(res, 403, { error: "Forbidden", message: "Object path not owned by caller" });
          return;
        }

        const rawBody = await readRawBody(req);
        const contentTypeHeader = String(req.headers["content-type"] ?? "application/octet-stream");
        let fileBytes = rawBody;
        let fileContentType = contentTypeHeader;
        if (contentTypeHeader.toLowerCase().includes("multipart/form-data")) {
          const parsedPart = parseMultipartFile(rawBody, contentTypeHeader);
          if (parsedPart) {
            fileBytes = parsedPart.bytes;
            fileContentType = parsedPart.fileContentType;
          }
        }

        const targetPath = path.join(storageDir, bucket, objectPath);
        await fs.mkdir(path.dirname(targetPath), { recursive: true });
        await fs.writeFile(targetPath, fileBytes);
        const objectId = randomUUID();
        storageMeta.set(`${bucket}/${objectPath}`, { id: objectId, contentType: fileContentType });

        sendJson(res, 200, {
          Id: objectId,
          Key: `${bucket}/${objectPath}`,
        });
        return;
      }

      // 12. Unknown endpoint -> 404
      sendJson(res, 404, {
        error: "not_found",
        message: `Unknown endpoint ${method} ${pathname} under ${STUB_IDENTITY_VALUE}`,
      });
    } catch (err) {
      sendJson(res, 500, {
        error: "stub_internal_error",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(requestedPort, host, () => {
      server.off("error", reject);
      const addr = server.address();
      if (addr && typeof addr === "object") {
        boundPort = addr.port;
      }
      resolve();
    });
  });

  const baseUrl = resolveBaseUrl();
  const issuer = `${baseUrl}/auth/v1`;
  const jwksUrl = `${issuer}/.well-known/jwks.json`;

  return {
    server,
    host,
    port: boundPort,
    baseUrl,
    issuer,
    jwksUrl,
    jwks,
    anonKey,
    serviceRoleToken: configuredServiceRoleToken,
    storageDir,
    async issueUserToken(user) {
      return signJwt(
        {
          aal: "aal1",
          app_metadata: user.appMetadata,
          email: user.email,
          is_anonymous: false,
          role: "authenticated",
          session_id: randomUUID(),
          user_metadata: user.userMetadata,
        },
        user.id,
      );
    },
    async issueServiceRoleToken() {
      return signJwt(
        {
          role: "service_role",
          is_anonymous: false,
        },
        "00000000-0000-0000-0000-000000000000",
      );
    },
    async close() {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      await userStore.close();
      if (!options.storageDir) {
        await fs.rm(storageDir, { recursive: true, force: true }).catch(() => {});
      }
    },
  };
}

async function main() {
  const handle = await createIdentityStubServer();
  process.stdout.write(
    `[identity-stub] listening at ${handle.baseUrl} (issuer=${handle.issuer})\n`,
  );

  const shutdown = async () => {
    await handle.close();
    process.exit(0);
  };
  process.once("SIGTERM", () => void shutdown());
  process.once("SIGINT", () => void shutdown());
}

const isEntrypoint =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  main().catch((err) => {
    process.stderr.write(`[identity-stub] FAILED: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
}
