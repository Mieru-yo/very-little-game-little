import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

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
    `connect-src 'self' ${new URL(apiUrl).origin}`,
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
  // Le .env est partagé à la racine du monorepo.
  const env = loadEnv(mode, '..', 'VITE_');
  const csp = contentSecurityPolicy(env.VITE_API_URL || 'http://localhost:43124');
  return {
    plugins: [react(), cspMeta(csp)],
    envDir: '..',
    server: { port: 43123, strictPort: true },
    // `vite preview` sert le build comme en production : en-têtes en plus de la balise meta.
    preview: {
      port: 43123,
      strictPort: true,
      headers: {
        'Content-Security-Policy': csp,
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
      },
    },
    // Three.js pèse ~900 ko : il vit dans le chunk de la scène, chargé seulement au lancement d'une partie.
    build: { chunkSizeWarningLimit: 1000 },
  };
});
