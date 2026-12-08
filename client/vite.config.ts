import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Origine de l'API pour `connect-src`. Une base relative (`/api`, derrière un proxy de même
 * origine) est déjà couverte par `'self'`.
 */
function apiOrigin(apiUrl: string): string[] {
  try {
    return [new URL(apiUrl).origin];
  } catch {
    return [];
  }
}

/**
 * Politique de sécurité du document du jeu (docs/securite.md, côté front).
 * Le build n'a ni script ni style en ligne : tout vient de l'origine du jeu, et le seul
 * appel réseau va à NOTRE back (`VITE_API_URL`). Jamais au hub : c'est le back qui l'appelle.
 */
function contentSecurityPolicy(apiUrl: string): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    ['connect-src', "'self'", ...apiOrigin(apiUrl)].join(' '),
    // Mock Service Worker, si quelqu'un construit en mode maquette.
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ');
}

/** En build seulement : le serveur de dev injecte des scripts en ligne (rechargement à chaud). */
function cspMeta(csp: string): Plugin {
  return {
    name: 'fps-csp-meta',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp }, injectTo: 'head-prepend' },
    ],
  };
}

export default defineConfig(({ mode }) => {
  // Le .env est partagé à la racine du monorepo. Lue au build : la CSP suit le bundle.
  const env = loadEnv(mode, '..', 'VITE_');
  const csp = contentSecurityPolicy(env.VITE_API_URL || 'http://localhost:43124');
  return {
    plugins: [react(), cspMeta(csp)],
    envDir: '..',
    server: { port: 43123, strictPort: true },
    // La CSP reste la seule balise meta du build : un en-tête calculé ici suivrait l'environnement
    // de `vite preview`, pas celui du build, et le navigateur appliquerait les deux.
    preview: {
      port: 43123,
      strictPort: true,
      headers: { 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' },
    },
    // Three.js pèse ~900 ko : il vit dans le chunk de la scène, chargé seulement au lancement d'une partie.
    build: { chunkSizeWarningLimit: 1000 },
  };
});
