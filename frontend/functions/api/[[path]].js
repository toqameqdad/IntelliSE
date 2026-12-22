const backendOrigin = "https://intellise-api.runasp.net";

export async function onRequest({ request }) {
    const incomingUrl = new URL(request.url);
    const upstreamUrl = new URL(backendOrigin);
    upstreamUrl.pathname = incomingUrl.pathname;
    upstreamUrl.search = incomingUrl.search;
    const upstreamRequest = new Request(upstreamUrl, request);

    return fetch(upstreamRequest);
}
