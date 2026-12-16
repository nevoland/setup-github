import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";

import type {
  BotManifest,
  GitHub,
  NewApp,
  Reporter,
  Target,
} from "../types.ts";
import { convertManifest } from "./convertManifest.ts";
import { manifestPage } from "./manifestPage.ts";

function serverAddress(server: Server): string {
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}

/**
 * Creates a GitHub App from a manifest: a local page posts the manifest to GitHub, where the user confirms, then GitHub sends back a code, exchanged for the app's identifiers and private key. The browser then goes to the app's installation page.
 */
export function createApp({
  github,
  manifest,
  openBrowser,
  reporter,
  target,
}: {
  github: GitHub;
  manifest: BotManifest;
  openBrowser: (address: string) => void;
  reporter: Reporter;
  target: Target;
}): Promise<NewApp> {
  const state = crypto.randomUUID();
  const creationPage = target.isOrganization
    ? `${github.serverUrl}/organizations/${target.owner}/settings/apps/new`
    : `${github.serverUrl}/settings/apps/new`;
  return new Promise((resolveApp, rejectApp) => {
    const server = createServer(function handleRequest(request, response) {
      const address = serverAddress(server);
      const url = new URL(request.url ?? "/", address);
      if (url.pathname === "/") {
        response
          .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
          .end(
            manifestPage({
              action: `${creationPage}?state=${state}`,
              manifest: { ...manifest, redirect_url: `${address}/callback` },
            }),
          );
        return;
      }
      const code = url.searchParams.get("code");
      if (
        url.pathname !== "/callback" ||
        url.searchParams.get("state") !== state ||
        code == null
      ) {
        response.writeHead(400).end("Unexpected request");
        return;
      }
      convertManifest({ code, github }).then(
        (app) => {
          response
            .writeHead(302, {
              Location: `${github.serverUrl}/apps/${app.slug}/installations/new`,
            })
            .end();
          server.close();
          resolveApp(app);
        },
        (error: unknown) => {
          response
            .writeHead(500)
            .end("Creating the app failed: see the terminal");
          server.close();
          rejectApp(error);
        },
      );
    });
    server.on("error", rejectApp);
    server.listen(0, "127.0.0.1", () => {
      const address = serverAddress(server);
      reporter.info(
        `Create the ${manifest.name} GitHub App from ${address}, opening in your browser. Waiting for GitHub (Ctrl+C to cancel)`,
      );
      openBrowser(address);
    });
  });
}
