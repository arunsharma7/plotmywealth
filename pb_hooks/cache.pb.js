// Build output under /assets/ has a content hash in its name, so browsers can keep it.
// Everything else in the web app is revalidated, so an updated container shows up on the next load.
routerUse((e) => {
    const path = e.request.url.path;
    if (path.startsWith("/assets/")) {
        e.response.header().set("Cache-Control", "public, max-age=31536000, immutable");
    } else if (!path.startsWith("/api/") && !path.startsWith("/_/")) {
        e.response.header().set("Cache-Control", "no-cache");
    }
    return e.next();
});
