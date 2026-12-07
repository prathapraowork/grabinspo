import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'GrabInspo',
    description: 'Capture video frames and motion references.',
    permissions: ['activeTab', 'scripting', 'storage', 'clipboardWrite', 'downloads'],
    icons: { 16: 'icon-128.png', 32: 'icon-128.png', 48: 'icon-128.png', 128: 'icon-128.png' },
    action: { default_title: 'Open GrabInspo', default_icon: 'icon-128.png' },
    web_accessible_resources: [
      { resources: ['floating.html', 'chunks/*', 'assets/*', 'branding/*', 'vendor/*', 'icon-*.png'], matches: ['<all_urls>'] },
    ],
  },
  vite: () => ({ plugins: [tailwindcss()] }),
});