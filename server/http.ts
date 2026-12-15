/** Small helpers shared by the Cloudflare Pages Functions in functions/. */

export function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/**
 * Answers with JSON that may take a minute to compute. Proxies and VPNs between
 * the browser and Cloudflare may cut a silent connection and answer 502, so the
 * reply is streamed: a space every few seconds keeps it alive, then the JSON.
 * JSON.parse ignores the leading spaces. Errors thrown by `work` become
 * `{ error }` with `errorPrefix` in front.
 */
export function streamJson(work: () => Promise<unknown>, errorPrefix: string): Response {
  const stream = new TransformStream<Uint8Array, Uint8Array>();
  const writer = stream.writable.getWriter();
  const encoder = new TextEncoder();
  const heartbeat = setInterval(() => void writer.write(encoder.encode(" ")).catch(() => undefined), 5_000);

  const finish = async (value: unknown) => {
    clearInterval(heartbeat);
    try {
      await writer.write(encoder.encode(JSON.stringify(value)));
      await writer.close();
    } catch {
      // The browser went away.
    }
  };

  void (async () => {
    try {
      await writer.write(encoder.encode(" "));
      await finish(await work());
    } catch (error) {
      await finish({ error: `${errorPrefix}${(error as Error).message}` });
    }
  })();

  return new Response(stream.readable, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
