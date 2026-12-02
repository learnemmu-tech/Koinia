import {
  tlsProbePlan,
  type TlsObservation,
} from "./hostname";

export { sslReadyFromEvidence } from "./hostname";

function tlsErrorText(error: unknown): string | undefined {
  if (!error) return undefined;
  if (typeof error === "string") return error;
  if (error instanceof Error) {
    const code = "code" in error && typeof error.code === "string" ? error.code : "";
    return code || error.message;
  }
  return undefined;
}

export async function probeHostnameTls(hostname: string): Promise<TlsObservation> {
  const plan = tlsProbePlan(hostname);
  if (!plan) return { authorized: false, authorizationError: "invalid-hostname" };

  const { connect } = await import("node:tls");
  return new Promise((resolve) => {
    let settled = false;
    const socket = connect({
      host: plan.host,
      port: plan.port,
      servername: plan.servername,
      rejectUnauthorized: plan.rejectUnauthorized,
    });
    const finish = (observation: TlsObservation) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(observation);
    };
    socket.setTimeout(plan.timeoutMs);
    socket.once("secureConnect", () => {
      finish({
        authorized: socket.authorized,
        authorizationError: tlsErrorText(socket.authorizationError),
      });
    });
    socket.once("timeout", () => finish({ authorized: false, timedOut: true }));
    socket.once("error", (error: NodeJS.ErrnoException) => {
      finish({
        authorized: false,
        authorizationError: error.code || error.message,
      });
    });
  });
}
