import type { Config } from 'tailwindcss';
const config: Config = { content: ['./app/**/*.{js,ts,jsx,tsx}', './components/**/*.{js,ts,jsx,tsx}'], theme: { extend: { colors: { ink: '#101827', muted: '#718096', accent: '#57D6C2', panel: '#141F30' }, boxShadow: { glow: '0 0 60px rgba(87,214,194,.12)' } } }, plugins: [] };
export default config;
