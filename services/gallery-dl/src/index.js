import { DurableObject } from "cloudflare:workers";

export class GalleryDlContainer extends DurableObject {
  async fetch(request) {
    const container = this.ctx.container;
    if (!container.running) {
      await container.start({
        image: container.images.base,
        instance: "lite",
        enableInternet: true,
        env: {
          GALLERY_DL_TOKEN: this.env.GALLERY_DL_TOKEN,
          PORT: "8080",
        },
      });
    }

    const url = new URL(request.url);
    url.protocol = "http:";
    url.host = "container";
    const forwarded = new Request(url, request);
    forwarded.headers.delete("host");
    return container.getTcpPort(8080).fetch(forwarded);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!["/healthz", "/profile", "/extract"].includes(url.pathname)) {
      return new Response("Not found", { status: 404 });
    }
    const id = env.GALLERY_DL_CONTAINER.idFromName("gallery-dl-singleton");
    return env.GALLERY_DL_CONTAINER.get(id).fetch(request);
  },
};
