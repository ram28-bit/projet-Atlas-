import {defineConfig} from 'vite';
import tailwind from '@tailwindcss/vite';
export default defineConfig({root:'ui',base:'/atlas/',plugins:[tailwind()],build:{outDir:'../dist/atlas',emptyOutDir:true},esbuild:{jsx:'automatic'}});
