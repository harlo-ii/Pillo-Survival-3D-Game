import { defineConfig } from 'vite';

// base: './' → GitHub Pages(하위 경로)와 Vercel(루트) 모두에서 동작
// --mode artifact: 에셋을 번들에 포함한 단일 페이지 빌드 (public 폴더 복사 안 함)
export default defineConfig(({ mode }) => ({
  base: './',
  publicDir: mode === 'artifact' ? false : 'public',
  build: { target: 'es2022', chunkSizeWarningLimit: 2600 },
}));
