/**
 * An RPC client that asks again when the public server has a passing problem
 * or gets too many requests, so that one lost answer neither ends a run of
 * forty transactions nor leaves a blank on a page. Written by hand, shared by
 * the app and the scripts.
 */
import { rpc } from "@stellar/stellar-sdk";

/** Requests per call, the first one included, and the wait before the second one. Each wait is about twice the one before. */
export interface Retries {
  attempts: number;
  waitMs: number;
}
const RETRIES: Retries = { attempts: 5, waitMs: 1_000 };
/** Longest wait for one answer. */
const TIMEOUT_MS = 30_000;

/** JSON-RPC errors that say the request itself is wrong: asking again gives the same answer. */
const WRONG_REQUEST = new Set([-32700, -32600, -32601, -32602]);

interface RpcRequest {
  method?: string;
  params?: unknown;
}
interface RpcAnswer {
  error?: { code?: number; message?: string };
  result?: { status?: string; hash?: string };
}
type Post = (url: string, request: RpcRequest) => Promise<{ data: RpcAnswer }>;

/** Why the same request deserves another try, or undefined when `answer` is final. */
function passingProblem({ error, result }: RpcAnswer): string | undefined {
  if (error) return WRONG_REQUEST.has(error.code ?? 0) ? undefined : errorText(error);
  // Not an error: the network's queue is full, or another transaction of the account is in it.
  return result?.status === "TRY_AGAIN_LATER" ? "the network asked to try again later" : undefined;
}

/**
 * Whether a transaction sent again had arrived the first time. While it waits
 * the network answers `DUPLICATE`. Once it ran, the network refuses its
 * sequence number, used by then: the transaction itself must be looked up.
 */
async function hadArrived(post: Post, url: string, { status, hash }: NonNullable<RpcAnswer["result"]>): Promise<boolean> {
  if (status !== "ERROR" || !hash) return status === "DUPLICATE";
  const { data } = await post(url, { ...LOOKUP, params: { hash } });
  return data.result?.status === "SUCCESS" || data.result?.status === "FAILED";
}
const LOOKUP = { jsonrpc: "2.0", id: 1, method: "getTransaction" };

/**
 * Wraps the function that posts requests to the RPC. A transaction sent twice
 * cannot run twice, because it is the same signed transaction. It counts as
 * sent when the first try did arrive.
 */
export function withRetries(post: Post, { attempts, waitMs } = RETRIES): Post {
  return async (url, request) => {
    for (let attempt = 1; ; attempt++) {
      const last = attempt === attempts;
      try {
        const response = await post(url, request);
        if (last || passingProblem(response.data) === undefined) {
          const { result } = response.data;
          if (attempt > 1 && request.method === "sendTransaction" && result && (await hadArrived(post, url, result))) result.status = "PENDING";
          return response;
        }
      } catch (error) {
        if (last) throw new Error(`the RPC server did not answer: ${errorText(error)}`, { cause: error });
      }
      // Requests refused together do not come back together.
      const spread = 0.75 + Math.random() / 2;
      await new Promise((resolve) => setTimeout(resolve, waitMs * spread * 2 ** (attempt - 1)));
    }
  };
}

/** How long the clients made here wait for one answer. */
export const PATIENCE: rpc.Server.Options = { timeout: TIMEOUT_MS };

/** Adds these retries to an RPC client. */
export function withPatience<Client extends rpc.Server>(client: Client, retries = RETRIES): Client {
  const { httpClient } = client;
  httpClient.post = withRetries(httpClient.post.bind(httpClient) as Post, retries) as typeof httpClient.post;
  return client;
}

/** What an error says. The RPC client also throws plain JSON-RPC errors, `{ code, message }`. */
export function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (typeof error === "object" && error !== null) {
    if ("message" in error && typeof error.message === "string" && error.message !== "") {
      return "code" in error && typeof error.code === "number" ? `${error.message} (${error.code})` : error.message;
    }
    return JSON.stringify(error);
  }
  return String(error);
}
