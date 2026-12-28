import { createReadStream, existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type HtmlTagDescriptor, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
// Relative paths: the config bundler inlines them, while workspace packages would be loaded untranspiled by Node.
import { colors } from '../../packages/app/src/theme.ts';
import { bg } from '../../packages/i18n/src/bg.ts';
import { isBundledMediaFile } from './src/videoFile.ts';

const MEDIA_DIR = fileURLToPath(new URL('../../packages/content/media/video/', import.meta.url));
const RN_SHIM = fileURLToPath(new URL('./src/rn/index.ts', import.meta.url));
const WEB_EXTENSIONS = ['.web.tsx', '.web.ts', '.web.mjs', '.web.js', '.tsx', '.ts', '.mjs', '.js', '.jsx', '.json'];
const CONTENT_TYPES: Record<string, string> = { mp4: 'video/mp4', jpg: 'image/jpeg' };

function appBase(value = '/'): string {
  if (!/^\/([\w.-]+\/)*$/.test(value)) throw new Error(`FC_BASE must start and end with "/", got "${value}"`);
  return value;
}

function mediaFiles(): string[] {
  return existsSync(MEDIA_DIR) ? readdirSync(MEDIA_DIR).filter(isBundledMediaFile) : [];
}

/** Serves packages/content/media/video at <base>video/ in dev and copies it into the build, without a second copy in Git. */
function bundledMedia(): Plugin {
  return {
    name: 'fc-bundled-media',
    configureServer(server) {
      server.middlewares.use(`${server.config.base}video`, (req, res, next) => {
        const name = (req.url ?? '').split('?')[0]?.slice(1) ?? '';
        if (!isBundledMediaFile(name) || !existsSync(MEDIA_DIR + name)) return next();
        res.setHeader('Content-Type', CONTENT_TYPES[name.slice(-3)] ?? 'application/octet-stream');
        createReadStream(MEDIA_DIR + name).pipe(res);
      });
    },
    generateBundle() {
      for (const file of mediaFiles()) this.emitFile({ type: 'asset', fileName: `video/${file}`, source: readFileSync(MEDIA_DIR + file) });
    },
  };
}

/** iOS home-screen and theme tags built from the shared theme and dictionary. */
function homeScreenTags(base: string): Plugin {
  const tags: HtmlTagDescriptor[] = [
    { tag: 'meta', attrs: { name: 'description', content: bg.web.description } },
    { tag: 'meta', attrs: { name: 'theme-color', content: colors.primary } },
    { tag: 'meta', attrs: { name: 'apple-mobile-web-app-capable', content: 'yes' } },
    { tag: 'meta', attrs: { name: 'mobile-web-app-capable', content: 'yes' } },
    { tag: 'meta', attrs: { name: 'apple-mobile-web-app-status-bar-style', content: 'default' } },
    { tag: 'meta', attrs: { name: 'apple-mobile-web-app-title', content: bg.app.name } },
    { tag: 'link', attrs: { rel: 'apple-touch-icon', href: `${base}icons/apple-touch-icon.png` } },
    { tag: 'link', attrs: { rel: 'icon', type: 'image/png', href: `${base}icons/icon-192.png` } },
    {
      tag: 'style',
      children: `html,body,#root{height:100%;margin:0}body{background:${colors.background};overscroll-behavior:none;-webkit-text-size-adjust:100%}#root{display:flex;flex-direction:column}`,
    },
  ];
  return { name: 'fc-home-screen-tags', transformIndexHtml: () => tags.map((tag) => ({ ...tag, injectTo: 'head' })) };
}

export default defineConfig(({ command }) => {
  const base = appBase(process.env.FC_BASE);
  return {
    base,
    plugins: [
      react(),
      bundledMedia(),
      homeScreenTags(base),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        injectRegister: false,
        manifest: {
          id: base,
          name: bg.app.name,
          short_name: bg.app.name,
          description: bg.web.description,
          lang: 'bg',
          dir: 'ltr',
          start_url: base,
          scope: base,
          display: 'standalone',
          theme_color: colors.primary,
          background_color: colors.background,
          icons: [
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,png,webmanifest,mp4,jpg}'],
          maximumFileSizeToCacheInBytes: 50 * 1024 * 1024,
          rollupFormat: 'iife',
        },
        devOptions: { enabled: false },
      }),
    ],
    define: { __DEV__: JSON.stringify(command === 'serve') },
    // One bundle on purpose: everything is precached for offline use anyway.
    build: { chunkSizeWarningLimit: 1024 },
    resolve: {
      alias: [{ find: /^react-native$/, replacement: RN_SHIM }],
      extensions: WEB_EXTENSIONS,
      dedupe: ['react', 'react-dom', 'react-native-web'],
    },
    optimizeDeps: {
      include: ['react-native-web'],
    },
  };
});
