import type { Connect, Plugin } from 'vite';

/** The page of the web app; `index.html` is the landing page. */
export const APP_PAGE = '/app.html';

/**
 * The URL to serve instead of `url`, or `url` itself. The landing page exists
 * only in browsers, so the desktop app gets the web app for `/` too.
 */
export function resolvePage(
  url: string,
  accept: string | undefined,
  desktop: boolean,
): string {
  const [path = '/'] = url.split(/[?#]/, 1);
  // Scripts and styles are requested without naming HTML.
  if (!accept?.includes('text/html')) {
    return url;
  }
  if (path === '/' || path === '/index.html') {
    return desktop ? APP_PAGE : url;
  }
  const isFile = path.slice(path.lastIndexOf('/')).includes('.');
  // Paths such as /@vite/client belong to Vite.
  return isFile || path.startsWith('/@') ? url : APP_PAGE;
}

/** Makes Vite's servers answer routes the way production hosting must. */
export function appPages(desktop: boolean): Plugin {
  const servePages: Connect.NextHandleFunction = (request, _response, next) => {
    if (request.url && ['GET', 'HEAD'].includes(request.method ?? '')) {
      request.url = resolvePage(request.url, request.headers.accept, desktop);
    }
    next();
  };
  return {
    name: 'guildcore:app-pages',
    configureServer: ({ middlewares }) => {
      middlewares.use(servePages);
    },
    configurePreviewServer: ({ middlewares }) => {
      middlewares.use(servePages);
    },
  };
}
