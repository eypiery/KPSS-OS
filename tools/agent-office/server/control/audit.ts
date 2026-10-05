// The dashboard's own audit trail of control requests. It is NOT the orchestrator's event stream and never writes
// into the orchestration root: entries live in memory (bounded) and, in local mode, are appended to one fixed file
// inside this tool (.local/control-audit.jsonl, git-ignored), rotated once at 512 KB.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { type ControlAction, type ControlAuditEvent, controlEventType } from "../../shared/control";
import { redactString } from "../../shared/redact";

export const AUDIT_MEMORY = 200;
const ROTATE_BYTES = 512 * 1024;

export class AuditLog {
  private readonly entries: ControlAuditEvent[] = [];
  private seq = 0;

  constructor(private readonly opts: { file: string | null; demo: boolean; now?: () => number }) {}

  record(action: ControlAction, phase: "REQUESTED" | "ACCEPTED" | "REJECTED" | "COMPLETED" | "FAILED", code: string | null = null, message: string | null = null): ControlAuditEvent {
    const now = this.opts.now?.() ?? Date.now();
    const e: ControlAuditEvent = {
      id: `ctl-${now.toString(36)}-${(this.seq++).toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
      timestamp: new Date(now).toISOString(),
      event: controlEventType(action, phase),
      action,
      code,
      message: message ? redactString(message).slice(0, 600) : null,
      demo: this.opts.demo,
    };
    this.entries.push(e);
    if (this.entries.length > AUDIT_MEMORY) this.entries.splice(0, this.entries.length - AUDIT_MEMORY);
    this.persist(e);
    return e;
  }

  recent(n = 50): ControlAuditEvent[] {
    return this.entries.slice(-n);
  }

  private persist(e: ControlAuditEvent): void {
    const file = this.opts.file;
    if (!file) return;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      if (fs.existsSync(file) && fs.statSync(file).size > ROTATE_BYTES) fs.renameSync(file, `${file}.1`);
      fs.appendFileSync(file, JSON.stringify(e) + "\n", "utf8");
    } catch {
      /* the audit file is best effort; the in-memory trail is what the UI shows */
    }
  }
}
