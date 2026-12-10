// Browser-independent lifecycle token for one explicitly selected debugger target.
// Attachment identity protects against late CDP results after detach/re-attach;
// generation invalidates work from a previous navigation or rule configuration.
export type SessionToken = { tabId: number; attachment: number; generation: number };
export class SessionLifecycle {
  private owner: number | null = null;
  private attachment = 0;
  private generation = 0;
  private modes = { recording: false, injection: false, monitoring: false };

  get tabId() { return this.owner; }
  get recording() { return this.modes.recording; }
  get injection() { return this.modes.injection; }
  get monitoring() { return this.modes.monitoring; }

  attach(tabId: number): void {
    if (this.owner !== null) throw new Error("Stop the current session before attaching another tab");
    this.owner = tabId;
    this.attachment += 1;
    this.generation += 1;
  }
  configure(modes: typeof this.modes, rulesChanged: boolean): void {
    if (this.owner === null) throw new Error("No attached session");
    if (rulesChanged) this.generation += 1;
    this.modes = { ...modes };
  }
  navigate(tabId: number): boolean {
    if (this.owner !== tabId) return false;
    this.generation += 1;
    return true;
  }
  detach(tabId: number): boolean {
    if (this.owner !== tabId) return false;
    this.owner = null;
    this.generation += 1;
    this.modes = { recording: false, injection: false, monitoring: false };
    return true;
  }
  token(tabId: number): SessionToken | null {
    return this.owner === tabId ? { tabId, attachment: this.attachment, generation: this.generation } : null;
  }
  sameAttachment(token: SessionToken): boolean {
    return this.owner === token.tabId && this.attachment === token.attachment;
  }
  isCurrent(token: SessionToken): boolean {
    return this.sameAttachment(token) && this.generation === token.generation;
  }
}
