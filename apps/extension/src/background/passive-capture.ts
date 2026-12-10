import { getGraphqlOperationName, normalizeHttpEndpoint, type RecordedRequest } from "@faultlab/core";

const MAX_REQUESTS = 500;
const MAX_POST_DATA = 16_384;
type RequestEvent = {
  requestId?: unknown;
  timestamp?: unknown;
  type?: unknown;
  request?: { url?: unknown; method?: unknown; postData?: unknown };
  redirectResponse?: { status?: unknown };
};
type ResponseEvent = {
  requestId?: unknown;
  timestamp?: unknown;
  response?: { status?: unknown };
};
type Pending = { id: string; started: number };
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

export function requestGroupKey(request: Pick<RecordedRequest,"url"|"method"|"graphqlOperationName">): string {
  return JSON.stringify([request.method.toUpperCase(),normalizeHttpEndpoint(request.url)??request.url,request.graphqlOperationName??null]);
}

// Only metadata is retained. CDP postData is inspected synchronously for the
// operation name, never stored. IDs are unique across captures and redirects.
export class PassiveCapture {
  private records = new Map<string,RecordedRequest>();
  private pending = new Map<string,Pending>();
  private scope = "";
  private sequence = 0;
  private active = false;
  constructor(private readonly capacity = MAX_REQUESTS) {}

  start(scope: string): void {
    this.scope = scope;
    this.sequence = 0;
    this.pending.clear();
    this.active = true;
  }
  stop(): void { this.active = false; this.pending.clear(); }
  navigate(): void { this.pending.clear(); }
  clear(): void { this.records.clear(); this.pending.clear(); }
  restore(requests: RecordedRequest[]): void {
    this.clear();
    for (const request of requests.slice(-this.capacity)) this.records.set(request.id,{...request});
  }
  list(): RecordedRequest[] { return [...this.records.values()].map(request=>({...request})); }

  request(event: RequestEvent): RecordedRequest | undefined {
    const { requestId, timestamp, request } = event;
    if (!this.active || typeof requestId !== "string" || requestId.length > 100 ||
        !finite(timestamp) || !request || typeof request.url !== "string" ||
        request.url.length > 4000 || !normalizeHttpEndpoint(request.url) ||
        typeof request.method !== "string" || request.method.length > 20) return;
    if (event.redirectResponse) this.finish(requestId, timestamp, event.redirectResponse.status);
    else if (this.pending.has(requestId)) return;
    // Do not retain URL credentials, fragments or query values in new captures.
    // The existing exact matcher already works with origin + pathname.
    const url = normalizeHttpEndpoint(request.url)!;
    const operation = typeof request.postData === "string" && request.postData.length <= MAX_POST_DATA
      ? getGraphqlOperationName(request.postData) : undefined;
    const record: RecordedRequest = {
      id: this.scope + ":" + (++this.sequence),
      url, method: request.method.toUpperCase(),
      ...(typeof event.type === "string" && event.type.length <= 20 ? {resourceType:event.type.toLowerCase()} : {}),
      ...(operation && /^[_A-Za-z][_0-9A-Za-z]{0,99}$/.test(operation) ? {graphqlOperationName:operation} : {}),
    };
    this.records.set(record.id,record);
    this.pending.set(requestId,{id:record.id,started:timestamp});
    while(this.records.size > this.capacity) {
      const oldest = this.records.keys().next().value as string;
      this.records.delete(oldest);
      for(const [key,pending] of this.pending) if(pending.id===oldest) this.pending.delete(key);
    }
    return {...record};
  }
  response(event: ResponseEvent): void {
    if (!this.active || typeof event.requestId !== "string") return;
    const pending = this.pending.get(event.requestId);
    const record = pending && this.records.get(pending.id);
    const status = event.response?.status;
    if(record && finite(status) && Number.isInteger(status) && status >= 100 && status <= 599) record.status = status;
  }
  finish(requestId: unknown,timestamp: unknown,status?: unknown): void {
    if(!this.active || typeof requestId !== "string") return;
    const pending=this.pending.get(requestId);
    if(!pending)return;
    this.pending.delete(requestId);
    const record=this.records.get(pending.id);
    if(!record)return;
    if(finite(status) && Number.isInteger(status) && status >= 100 && status <= 599) record.status=status;
    if(finite(timestamp) && timestamp >= pending.started) record.durationMs=Math.round((timestamp-pending.started)*1000);
  }
}
