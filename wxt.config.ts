import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'GrabInspo',
    description: 'Capture video frames and motion references.',
    permissions: ['activeTab', 'scripting', 'storage'],
    web_accessible_resources: [
      {
        resources: ['floating.html', 'chunks/*', 'assets/*'],
        matches: ['<all_urls>'],
      },
    ],
    action: { default_title: 'Open GrabInspo' },
  },
  vite: () => ({ plugins: [tailwindcss()] }),
});