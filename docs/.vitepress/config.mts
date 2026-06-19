import { defineConfig } from 'vitepress';
export default defineConfig({
  title: 'NexusGrid',
  description: 'Infrastructure intelligence, from event to verified action.',
  appearance: 'dark',
  cleanUrls: true,
  lastUpdated: false,
  themeConfig: {
    logo: '/nexusgrid.svg',
    siteTitle: 'NexusGrid / Engineering',
    nav: [
      { text: 'Start here', link: '/getting-started' },
      { text: 'Architecture', link: '/architecture' },
      { text: 'Walkthrough', link: '/walkthrough' },
    ],
    sidebar: [
      {
        text: 'Explore',
        items: [
          { text: 'Project guide', link: '/' },
          { text: 'Run locally', link: '/getting-started' },
          { text: 'Product walkthrough', link: '/walkthrough' },
        ],
      },
      {
        text: 'Understand',
        items: [
          { text: 'System architecture', link: '/architecture' },
          { text: 'Event contract & data model', link: '/data-contracts' },
          { text: 'Resource intelligence', link: '/intelligence' },
          { text: 'Design system', link: '/design-system' },
        ],
      },
      {
        text: 'Operate',
        items: [
          { text: 'API reference', link: '/api' },
          { text: 'Operator runbook', link: '/runbook' },
          { text: 'Testing & measurement', link: '/testing' },
          { text: 'Deployment handoff', link: '/deployment' },
        ],
      },
      {
        text: 'Decisions',
        items: [
          { text: 'Architecture decisions', link: '/decisions/' },
          { text: 'ADR 001 · Persistence', link: '/decisions/001-persistence' },
          { text: 'ADR 002 · Transport', link: '/decisions/002-transport' },
          { text: 'ADR 003 · Runtime modes', link: '/decisions/003-runtime-modes' },
          { text: 'ADR 004 · Advisory ML', link: '/decisions/004-intelligence' },
          { text: 'ADR 005 · Workload authority', link: '/decisions/005-workload-authority' },
        ],
      },
    ],
    socialLinks: [{ icon: 'github', link: 'https://github.com/VineetLoyer/nexusgrid' }],
    search: { provider: 'local' },
    outline: { level: [2, 3] },
    footer: {
      message: 'NexusGrid · Infrastructure Management & Intelligence',
      copyright: 'Vineet Kumar Loyer · June 2026',
    },
  },
});
